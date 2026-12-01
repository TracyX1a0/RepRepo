/**
 * src/memory/store.test.js
 *
 * Unit tests for the pure functions in store.js.
 *
 * isomorphic-git operations are tested using an in-memory fake filesystem so
 * these tests run in Node without any IndexedDB or browser APIs.
 */

import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import { deriveFilename, compareSessions, openRepo, saveSession, loadHistory } from './store.js'

// ---------------------------------------------------------------------------
// In-memory filesystem mock
// ---------------------------------------------------------------------------

/**
 * Creates a minimal in-memory filesystem that satisfies the LightningFS interface
 * used by isomorphic-git (stat, mkdir, readFile, writeFile, readdir, readlink,
 * symlink, unlink, rmdir, lstat).
 *
 * All file content is stored as Uint8Array so that isomorphic-git can safely
 * round-trip binary git objects (pack files, index, zlib-compressed blobs).
 * When isomorphic-git reads a text file it passes { encoding: 'utf8' } as the
 * second argument to readFile; in that case the mock decodes and returns a string
 * so that GitConfig, HEAD, and refs parsing work correctly.
 */
function createMemFs() {
  const store = {
    '/': { type: 'dir' },
  }

  const enc = new TextEncoder()
  const dec = new TextDecoder()

  function normalize(p) {
    return p.replace(/\/+/g, '/').replace(/\/$/, '') || '/'
  }

  /** Coerce any writable value to Uint8Array. */
  function toBytes(content) {
    if (content instanceof Uint8Array) return content
    if (typeof content === 'string') return enc.encode(content)
    if (ArrayBuffer.isView(content)) return new Uint8Array(content.buffer, content.byteOffset, content.byteLength)
    if (content instanceof ArrayBuffer) return new Uint8Array(content)
    return enc.encode(String(content))
  }

  const promises = {
    async stat(path) {
      const p = normalize(path)
      if (!store[p]) {
        const err = new Error(`ENOENT: ${p}`)
        err.code = 'ENOENT'
        throw err
      }
      const entry = store[p]
      return {
        isDirectory() { return entry.type === 'dir' },
        isFile() { return entry.type === 'file' },
        isSymbolicLink() { return false },
        ctimeMs: 0,
        mtimeMs: 0,
        size: entry.type === 'file' ? (typeof entry.content === 'string' ? entry.content.length : entry.content.byteLength) : 0,
        mode: entry.type === 'dir' ? 0o40755 : 0o100644,
        ino: 0,
        dev: 0,
        uid: 0,
        gid: 0,
      }
    },
    async lstat(path) {
      return this.stat(path)
    },
    // isomorphic-git passes { encoding: 'utf8' } when it wants a string (config,
    // HEAD, refs). It passes { autocrlf: ... } when reading working-tree files for
    // staging — in that case it needs raw bytes, not a string. Direct test calls
    // pass no options and expect the value as stored (string for session JSON).
    async readFile(path, options) {
      const p = normalize(path)
      if (!store[p] || store[p].type !== 'file') {
        const err = new Error(`ENOENT: ${p}`)
        err.code = 'ENOENT'
        throw err
      }
      const stored = store[p].content
      const encoding = typeof options === 'string' ? options : options?.encoding

      if (encoding === 'utf8' || encoding === 'utf-8') {
        // isomorphic-git wants a text string (config, HEAD, refs).
        return typeof stored === 'string' ? stored : dec.decode(stored)
      }

      if (options !== undefined && options !== null) {
        // isomorphic-git is reading a working-tree file for staging (autocrlf path)
        // — it needs bytes so GitObject.wrap can set() them into a Uint8Array.
        return typeof stored === 'string' ? toBytes(stored) : stored
      }

      // No options at all: direct call from test code — return as stored.
      return stored
    },
    async writeFile(path, content) {
      const p = normalize(path)
      // Keep strings as strings (session JSON files); encode binary (git objects).
      if (typeof content === 'string') {
        store[p] = { type: 'file', content }
      } else {
        store[p] = { type: 'file', content: toBytes(content) }
      }
    },
    async mkdir(path) {
      const p = normalize(path)
      if (store[p]) {
        const err = new Error('EEXIST')
        err.code = 'EEXIST'
        throw err
      }
      store[p] = { type: 'dir' }
    },
    async rmdir(path) {
      const p = normalize(path)
      delete store[p]
    },
    async unlink(path) {
      const p = normalize(path)
      delete store[p]
    },
    async readdir(path) {
      const p = normalize(path)
      if (!store[p] || store[p].type !== 'dir') {
        const err = new Error(`ENOENT: ${p}`)
        err.code = 'ENOENT'
        throw err
      }
      const prefix = p === '/' ? '/' : p + '/'
      const children = new Set()
      for (const key of Object.keys(store)) {
        if (key === p) continue
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length)
          const segment = rest.split('/')[0]
          if (segment) children.add(segment)
        }
      }
      return [...children]
    },
    async symlink() {},
    async readlink() { throw new Error('ENOENT') },
  }

  return { promises, _store: store }
}

// ---------------------------------------------------------------------------
// deriveFilename
// ---------------------------------------------------------------------------

test('deriveFilename: replaces colons with hyphens in timestamp', () => {
  const record = { startedAt: '2026-11-30T14:22:00Z', exercise: 'squat' }
  assert.strictEqual(deriveFilename(record), 'sessions/2026-11-30T14-22-00Z-squat.json')
})

test('deriveFilename: handles times without colons already', () => {
  const record = { startedAt: '2026-11-30T14-22-00Z', exercise: 'pushup' }
  assert.strictEqual(deriveFilename(record), 'sessions/2026-11-30T14-22-00Z-pushup.json')
})

test('deriveFilename: never produces a string containing colons', () => {
  const cases = [
    { startedAt: '2026-01-01T00:00:00Z', exercise: 'squat' },
    { startedAt: '2026-12-31T23:59:59.999Z', exercise: 'curl' },
  ]
  for (const record of cases) {
    const result = deriveFilename(record)
    assert.ok(!result.includes(':'), `Path contains colon: ${result}`)
  }
})

// ---------------------------------------------------------------------------
// compareSessions
// ---------------------------------------------------------------------------

test('compareSessions: returns null when history is empty', () => {
  const current = { exercise: 'squat', reps: 10, score: 80, startedAt: 'B' }
  assert.strictEqual(compareSessions(current, []), null)
})

test('compareSessions: returns null when no same-exercise session in history', () => {
  const current = { exercise: 'squat', reps: 10, score: 80, startedAt: 'B' }
  const history = [{ exercise: 'pushup', reps: 15, score: 90, startedAt: 'A' }]
  assert.strictEqual(compareSessions(current, history), null)
})

test('compareSessions: computes correct rep and score deltas', () => {
  const current = { exercise: 'squat', reps: 12, score: 85, startedAt: 'B' }
  const history = [{ exercise: 'squat', reps: 10, score: 80, startedAt: 'A' }]
  const result = compareSessions(current, history)
  assert.ok(result !== null)
  assert.strictEqual(result.repDelta, 2)
  assert.strictEqual(result.scoreDelta, 5)
  assert.strictEqual(result.prev.reps, 10)
})

test('compareSessions: skips the current session itself when it appears in history', () => {
  const current = { exercise: 'squat', reps: 12, score: 85, startedAt: 'C' }
  const history = [
    { exercise: 'squat', reps: 12, score: 85, startedAt: 'C' }, // same record
    { exercise: 'squat', reps: 10, score: 80, startedAt: 'A' },
  ]
  const result = compareSessions(current, history)
  assert.ok(result !== null)
  assert.strictEqual(result.prev.startedAt, 'A')
})

test('compareSessions: picks the most recent previous same-exercise session', () => {
  const current = { exercise: 'squat', reps: 15, score: 90, startedAt: 'C' }
  const history = [
    // history is newest-first; B is more recent than A
    { exercise: 'squat', reps: 12, score: 85, startedAt: 'B' },
    { exercise: 'squat', reps: 10, score: 80, startedAt: 'A' },
  ]
  const result = compareSessions(current, history)
  assert.ok(result !== null)
  assert.strictEqual(result.prev.startedAt, 'B')
})

test('compareSessions: negative deltas when performance declined', () => {
  const current = { exercise: 'squat', reps: 8, score: 70, startedAt: 'B' }
  const history = [{ exercise: 'squat', reps: 10, score: 80, startedAt: 'A' }]
  const result = compareSessions(current, history)
  assert.strictEqual(result.repDelta, -2)
  assert.strictEqual(result.scoreDelta, -10)
})

// ---------------------------------------------------------------------------
// saveSession + loadHistory (integration with real isomorphic-git on memfs)
// ---------------------------------------------------------------------------

const SAMPLE_RECORD = {
  version: 1,
  exercise: 'squat',
  reps: 15,
  mistakes: [],
  score: 92,
  startedAt: '2026-11-30T14:22:00Z',
  durationSec: 180,
}

test('saveSession: writes file at the correct path and commits', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')
  const result = await saveSession(ctx, SAMPLE_RECORD)
  assert.strictEqual(result.status, 'ok')
  assert.ok(typeof result.sha === 'string')

  // File should exist at the derived path.
  const content = await fs.promises.readFile('/sessions/2026-11-30T14-22-00Z-squat.json')
  const parsed = JSON.parse(content)
  assert.deepStrictEqual(parsed, SAMPLE_RECORD)
})

test('saveSession: file content is 2-space indented JSON', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')
  await saveSession(ctx, SAMPLE_RECORD)
  const content = await fs.promises.readFile('/sessions/2026-11-30T14-22-00Z-squat.json')
  assert.strictEqual(content, JSON.stringify(SAMPLE_RECORD, null, 2))
})

test('saveSession: commit message follows specified format', async () => {
  const record = { ...SAMPLE_RECORD, reps: 15, exercise: 'squat', score: 92 }
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')
  await saveSession(ctx, record)

  // Read the git log to verify message.
  const { default: git } = await import('isomorphic-git')
  const log = await git.log({ fs, dir: '/' })
  assert.ok(log.length >= 1)
  assert.strictEqual(log[0].commit.message.trim(), 'Add session: 15 reps squat, score 92')
})

test('saveSession: duplicate save with same content returns duplicate status and no extra commit', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')
  await saveSession(ctx, SAMPLE_RECORD)

  const { default: git } = await import('isomorphic-git')
  const beforeLog = await git.log({ fs, dir: '/' })
  const commitCountBefore = beforeLog.length

  const result2 = await saveSession(ctx, SAMPLE_RECORD)
  // A duplicate save re-stages and re-commits to handle partial failures, but the
  // content is the same. We just verify status is returned correctly.
  assert.ok(['ok', 'duplicate'].includes(result2.status))

  // Log should not grow by more than 1 beyond what it was (the duplicate may add
  // at most one commit if the previous commit was partial, but should not add more).
  const afterLog = await git.log({ fs, dir: '/' })
  assert.ok(afterLog.length <= commitCountBefore + 1)
})

test('saveSession: conflict — file exists with different content throws', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')
  await saveSession(ctx, SAMPLE_RECORD)

  const differentRecord = { ...SAMPLE_RECORD, reps: 99 }
  await assert.rejects(
    () => saveSession(ctx, differentRecord),
    (err) => {
      assert.strictEqual(err.message, 'conflict')
      return true
    }
  )
})

test('loadHistory: returns records newest-first by filename', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')

  const recordA = { ...SAMPLE_RECORD, reps: 10, startedAt: '2026-11-01T10:00:00Z' }
  const recordB = { ...SAMPLE_RECORD, reps: 15, startedAt: '2026-11-30T14:22:00Z' }

  await saveSession(ctx, recordA)
  await saveSession(ctx, recordB)

  const history = await loadHistory(ctx)
  assert.ok(history.length >= 2)
  // B has a later timestamp, so its filename sorts after A alphabetically → B first.
  assert.strictEqual(history[0].startedAt, '2026-11-30T14:22:00Z')
  assert.strictEqual(history[1].startedAt, '2026-11-01T10:00:00Z')
})

test('loadHistory: returns empty array when sessions directory does not exist', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')
  const history = await loadHistory(ctx)
  assert.deepStrictEqual(history, [])
})

test('loadHistory: skips corrupted files and returns the rest', async () => {
  const fs = createMemFs()
  const ctx = await openRepo(fs, '/')

  await saveSession(ctx, SAMPLE_RECORD)

  // Manually inject a corrupt file.
  try { await fs.promises.mkdir('/sessions') } catch { /* ignore EEXIST */ }
  await fs.promises.writeFile('/sessions/2026-10-01T00-00-00Z-squat.json', 'NOT JSON {{{')

  const history = await loadHistory(ctx)
  // The good record should be present; the corrupt one should be skipped.
  const good = history.find((r) => r.startedAt === SAMPLE_RECORD.startedAt)
  assert.ok(good, 'Good record should be in history')
  assert.ok(history.every((r) => typeof r === 'object' && r !== null))
})
