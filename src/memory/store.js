/**
 * src/memory/store.js
 *
 * Pure async functions for LightningFS + isomorphic-git operations.
 * No React, no global state. All dependencies are injected so unit tests
 * can substitute mocks without touching the DOM or IndexedDB.
 */

import git from 'isomorphic-git'

// Fields that are written to disk — exactly the SessionRecord schema.
const SESSION_FIELDS = ['version', 'exercise', 'reps', 'holdSec', 'mistakes', 'score', 'startedAt', 'durationSec']

// ---------------------------------------------------------------------------
// openRepo
// ---------------------------------------------------------------------------

/**
 * Opens (or creates) the Git repository at `dir` on the given `fs` instance.
 * Calls `git.init` only when `.git` does not already exist.
 *
 * @param {object} fs   LightningFS instance (or compatible mock)
 * @param {string} dir  Repository root path, e.g. '/'
 * @returns {Promise<{ fs: object, dir: string }>}
 */
export async function openRepo(fs, dir) {
  let dotGitExists
  try {
    await fs.promises.stat(`${dir}/.git`.replace('//', '/'))
    dotGitExists = true
  } catch {
    dotGitExists = false
  }

  if (!dotGitExists) {
    await git.init({ fs, dir })
  }

  return { fs, dir }
}

// ---------------------------------------------------------------------------
// deriveFilename
// ---------------------------------------------------------------------------

/**
 * Derives the relative session filename from a SessionRecord.
 * Colons in the ISO timestamp are replaced with hyphens so the path is safe
 * on Windows and in all Git implementations.
 *
 * @param {{ startedAt: string, exercise: string }} record
 * @returns {string}  e.g. 'sessions/2026-11-30T14-22-00Z-squat.json'
 */
export function deriveFilename(record) {
  const safeTimestamp = record.startedAt.replace(/:/g, '-')
  return `sessions/${safeTimestamp}-${record.exercise}.json`
}

// ---------------------------------------------------------------------------
// saveSession
// ---------------------------------------------------------------------------

/**
 * Writes `record` as indented JSON (schema fields only) and commits it.
 *
 * Idempotency rules:
 *  - File exists, content matches → { status: 'duplicate' } (no extra commit)
 *  - File exists, content differs → throws Error('conflict')
 *  - File absent → writes, stages, commits, flushes → { status: 'ok', sha }
 *
 * On partial failure (write succeeded, commit failed) a retry will find the
 * file already present with matching content (duplicate path), skip the write,
 * and re-attempt the commit.
 *
 * @param {{ fs: object, dir: string }} ctx
 * @param {import('../coach/session.js').SessionRecord} record
 * @returns {Promise<{ status: 'ok'|'duplicate', sha?: string }>}
 */
export async function saveSession(ctx, record) {
  const { fs, dir } = ctx
  const relpath = deriveFilename(record)
  const fullpath = joinPath(dir, relpath)

  // Strip the record to the defined schema fields only (R8 / AC8.1).
  const stripped = pickFields(record, SESSION_FIELDS)
  // Mistakes are also stripped to their defined sub-fields.
  stripped.mistakes = (record.mistakes ?? []).map(({ type, t, rep }) => ({ type, t, rep }))
  const content = JSON.stringify(stripped, null, 2)

  // Ensure the sessions/ directory exists.
  const sessionsDir = joinPath(dir, 'sessions')
  try {
    await fs.promises.mkdir(sessionsDir)
  } catch (err) {
    if (!isEexist(err)) throw err
  }

  // Idempotency check.
  let existingContent
  try {
    const bytes = await fs.promises.readFile(fullpath)
    existingContent = typeof bytes === 'string' ? bytes : new TextDecoder().decode(bytes)
  } catch {
    existingContent = null
  }

  if (existingContent !== null) {
    if (existingContent.trim() === content.trim()) {
      // Content matches — file already saved. Check whether the commit was also
      // completed; if not (partial failure: write succeeded, commit failed), stage
      // and commit now. Either way, flush to ensure IndexedDB durability.
      const alreadyCommitted = await isFileCommitted(ctx, relpath)
      if (!alreadyCommitted) {
        await stageAndCommit(ctx, relpath, stripped)
      } else {
        // Commit already exists — just flush so the caller gets a durability guarantee.
        await flushFs(ctx.fs)
      }
      return { status: 'duplicate' }
    }
    throw new Error('conflict')
  }

  // Write the file.
  await fs.promises.writeFile(fullpath, content)

  // Stage and commit (includes flush).
  const sha = await stageAndCommit(ctx, relpath, stripped)

  return { status: 'ok', sha }
}

/**
 * Returns true if `relpath` is already present in the most recent commit's tree.
 * Returns false when the repo has no commits yet.
 */
async function isFileCommitted(ctx, relpath) {
  const { fs, dir } = ctx
  try {
    const log = await git.log({ fs, dir, depth: 1 })
    if (!log.length) return false
    const headOid = log[0].oid
    // Try to resolve the blob for this path in HEAD.
    await git.readBlob({ fs, dir, oid: headOid, filepath: relpath })
    return true
  } catch {
    return false
  }
}

/**
 * Stages `relpath` and creates a commit, then flushes if fs.flush is available.
 * @param {{ fs: object, dir: string }} ctx
 * @param {string} relpath
 * @param {object} stripped  — the already-stripped record (used for the message)
 * @returns {Promise<string>} commit SHA
 */
async function stageAndCommit(ctx, relpath, stripped) {
  const { fs, dir } = ctx
  const message = `Add session: ${stripped.reps} reps ${stripped.exercise}, score ${stripped.score}`

  await git.add({ fs, dir, filepath: relpath })
  const sha = await git.commit({
    fs,
    dir,
    message,
    author: { name: 'RepRepo', email: 'reprepo@local' },
  })

  // Flush IndexedDB writes if LightningFS exposes flush() (R9).
  await flushFs(fs)

  return sha
}

// ---------------------------------------------------------------------------
// loadHistory
// ---------------------------------------------------------------------------

/**
 * Reads all committed session records from the Git object store, newest-first.
 *
 * Reads blobs directly from the committed tree — not from the working-tree
 * filesystem — so uncommitted writes and post-commit edits are excluded.
 *
 * Corrupted or unreadable blobs are skipped with a console.warn; the function
 * never rejects (returns [] on empty repo).
 *
 * @param {{ fs: object, dir: string }} ctx
 * @returns {Promise<import('../coach/session.js').SessionRecord[]>}
 */
export async function loadHistory(ctx) {
  const { fs, dir } = ctx

  let commits
  try {
    commits = await git.log({ fs, dir, depth: 500 })
  } catch {
    // Repository exists but has no commits yet.
    console.warn('[memory] git.log returned no commits — repository may be empty')
    return []
  }

  if (!commits.length) return []

  // Collect one record per unique session file, newest-first.
  // Iterate commits newest-first; the first time we encounter a path is from
  // the most recent commit that contains it — that's the version we keep.
  const seenPaths = new Set()
  const records = []

  for (const { oid: commitOid } of commits) {
    let rootTree
    try {
      const commitObj = await git.readCommit({ fs, dir, oid: commitOid })
      rootTree = commitObj.commit.tree
    } catch (err) {
      console.warn('[memory] Could not read commit', commitOid, err.message)
      continue
    }

    // Walk the root tree to find the 'sessions' subtree.
    let sessionEntries
    try {
      const { tree: rootEntries } = await git.readTree({ fs, dir, oid: rootTree })
      const sessionsEntry = rootEntries.find(e => e.path === 'sessions' && e.type === 'tree')
      if (!sessionsEntry) continue
      const { tree: sessTree } = await git.readTree({ fs, dir, oid: sessionsEntry.oid })
      sessionEntries = sessTree.filter(e => e.type === 'blob' && e.path.endsWith('.json'))
      // Sort descending so newer timestamps come first within the same commit's tree.
      sessionEntries.sort((a, b) => (a.path < b.path ? 1 : a.path > b.path ? -1 : 0))
    } catch (err) {
      console.warn('[memory] Could not read sessions tree for commit', commitOid, err.message)
      continue
    }

    for (const entry of sessionEntries) {
      if (seenPaths.has(entry.path)) continue // already captured from a newer commit
      seenPaths.add(entry.path)
      try {
        const { blob } = await git.readBlob({ fs, dir, oid: entry.oid })
        const text = new TextDecoder().decode(blob)
        records.push(JSON.parse(text))
      } catch (err) {
        console.warn('[memory] Skipping unreadable session blob:', entry.path, err.message)
      }
    }
  }

  // git.log returns newest-first, so records are already in the right order.
  return records
}

// ---------------------------------------------------------------------------
// compareSessions
// ---------------------------------------------------------------------------

/**
 * Finds the most recent previous session in `history` for the same exercise
 * as `current`, then computes rep and score deltas.
 *
 * Pure and synchronous — no side effects.
 *
 * @param {import('../coach/session.js').SessionRecord} current
 * @param {import('../coach/session.js').SessionRecord[]} history
 *   History should be newest-first (as returned by loadHistory).
 * @returns {{ prev: object, repDelta: number, scoreDelta: number } | null}
 */
export function compareSessions(current, history) {
  // history may include the current session (if loaded after save), so skip it.
  const prev = history.find(
    (entry) => entry.exercise === current.exercise && entry.startedAt !== current.startedAt
  )
  if (!prev) return null

  return {
    prev,
    repDelta: current.reps - prev.reps,
    scoreDelta: current.score - prev.score,
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Flushes LightningFS's IndexedDB write buffer if the API is available.
 *
 * LightningFS exposes two flush styles:
 *   - fs.promises.flush()  — async, preferred (PromisifiedFS)
 *   - fs.flush(cb)         — callback-only on the top-level instance
 *
 * Some test mocks expose flush on fs.promises; some don't expose it at all.
 * We try fs.promises.flush first, then wrap the callback form, then skip.
 */
async function flushFs(fs) {
  if (typeof fs.promises?.flush === 'function') {
    await fs.promises.flush()
  } else if (typeof fs.flush === 'function') {
    // Callback-only style — wrap in a Promise.
    await new Promise((resolve, reject) => {
      fs.flush((err) => (err ? reject(err) : resolve()))
    })
  }
  // If neither form exists (e.g. plain test mock without flush) — skip silently.
}

/** Joins path segments, collapsing double slashes. */
function joinPath(...segments) {
  return segments.join('/').replace(/\/+/g, '/')
}

/** Returns true when an error indicates the directory already exists. */
function isEexist(err) {
  return (
    err.code === 'EEXIST' ||
    err.message === 'EEXIST' ||
    (err.message && err.message.includes('EEXIST'))
  )
}

/** Returns a new object with only the listed keys from `src`. */
function pickFields(src, keys) {
  const out = {}
  for (const k of keys) {
    if (k in src) out[k] = src[k]
  }
  return out
}
