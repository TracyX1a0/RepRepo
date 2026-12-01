# Implementation Plan: Progress Memory

## Overview

Progress Memory (Tracy) is fully implemented except for two items: `loadHistory` reads
from the working-tree filesystem instead of from committed Git blobs, and `saveSession`
does not call `fs.flush()` after committing. Everything else — the hook, the UI
components, App.jsx wiring, and the full test suite — is in place.

This plan reflects that reality: completed tasks are marked `[x]`, the two tasks that
need code changes are marked `[ ]`, and the full task history is preserved for reference.

---

## Task Dependency Graph

```json
{
  "waves": [
    {"id": 0, "tasks": ["1.1"]},
    {"id": 1, "tasks": ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8"]},
    {"id": 2, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5", "4.1", "4.2", "4.3", "5.1", "5.2", "5.3", "5.4"]},
    {"id": 3, "tasks": ["6.1", "6.2", "6.3", "6.4"]},
    {"id": 4, "tasks": ["7.1", "7.2", "7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9"]}
  ]
}
```

---

## Task 1 — Install Dependencies

- [x] 1.1 Install `isomorphic-git` and `lightning-fs` as production dependencies
  - Both packages are present in `dependencies` in `package.json`.
  - **Requirement:** NF5

---

## Task 2 — Implement `src/memory/store.js`

All functions in this file are plain async functions — no React, no global state.
Every function accepts injected dependencies (fs, git) for unit testing.

- [x] 2.1 Implement `openRepo(fs, dir)`
  - Checks for `.git` with `fs.promises.stat`; calls `git.init` only if absent.
  - Returns `{ fs, dir }` context object.
  - **Requirement:** R4
  - **Design Ref:** Module: store.js > Initialisation

- [x] 2.2 Implement `deriveFilename(record)` pure function
  - Replaces `:` in `record.startedAt` with `-`.
  - Returns `sessions/<derived>-<exercise>.json`.
  - **Requirement:** AC1.1
  - **Design Ref:** Data Models > Session filename convention

- [x] 2.3 Implement idempotency check in `saveSession(ctx, record)`
  - Reads the target file if it exists.
  - Returns `{ status: 'duplicate' }` path (re-stage + re-commit) when content matches.
  - Throws `Error('conflict')` when file exists but content differs.
  - **Requirement:** R2, AC2.1, AC2.2

- [x] 2.4 Implement the write step in `saveSession`
  - Creates `sessions/` directory if it does not exist.
  - Writes `JSON.stringify(record, null, 2)` to the target path.
  - **Requirement:** R1, AC1.2

- [x] 2.5 Implement the commit step in `saveSession`
  - Stages the file with `git.add`.
  - Commits with message `Add session: <reps> reps <exercise>, score <score>`.
  - Author: `{ name: 'RepRepo', email: 'reprepo@local' }`.
  - Returns `{ status: 'ok', sha }`.
  - **Requirement:** R1, AC1.3, AC1.4

- [ ] 2.6 Rewrite `loadHistory(ctx)` to read from committed Git blobs
  - **Current behaviour (incorrect):** reads from `fs.promises.readdir('sessions/')`,
    which includes uncommitted and modified files.
  - **Required behaviour:** walk `git.log({ fs, dir, depth: 500 })`, then for each
    commit read the session blob from the Git object store using `git.readTree` and
    `git.readBlob`. Only blobs that have been committed are returned.
  - Parse JSON; skip entries that fail to parse (console.warn, do not throw).
  - Return array of `SessionRecord` objects, newest-first (Git log order).
  - If `git.log` throws (empty repo), return `[]` and log a warning.
  - **Requirement:** R5, AC5.1, AC5.2, AC5.3
  - **Design Ref:** Module: store.js > Load history
  - **Notes:**
    - The integration test `store.integration.test.js` already validates the
      committed-only behaviour. The current filesystem-based implementation fails
      that test because it returns uncommitted writes.
    - Recommended approach: for each log entry, call
      `git.readTree({ fs, dir, oid: commit.oid })` to get the tree, filter entries
      under `sessions/`, then call `git.readBlob({ fs, dir, oid: entry.oid })` to
      get the content.

- [x] 2.7 Implement `compareSessions(current, history)` pure synchronous function
  - Finds the most recent entry in `history` where `entry.exercise === current.exercise`
    and `entry.startedAt !== current.startedAt`.
  - Returns `{ prev, repDelta: current.reps - prev.reps, scoreDelta: current.score - prev.score }`.
  - Returns `null` if no matching exercise found.
  - **Requirement:** R6, AC6.1, AC6.2, AC6.3

- [ ] 2.8 Add `fs.flush()` call after each successful commit in `saveSession`
  - After `git.commit` returns, check whether `ctx.fs.flush` is a function.
  - If so, `await ctx.fs.flush()` before returning.
  - If not (mock or Node `fs`), skip silently.
  - If `flush()` throws, let the error propagate unchanged.
  - **Requirement:** R9, AC9.1, AC9.2, AC9.3
  - **Design Ref:** Module: store.js > Save > Step 7
  - **Notes:**
    - The integration test has a `flush` test that injects a custom `storage` with
      `promises: { ...fs.promises, flush() { ... } }`. The flush is currently never
      called, so that test fails. After this change it must pass.
    - LightningFS exposes `flush()` on the instance itself (`fs.flush()`), not on
      `fs.promises`.

---

## Task 3 — Implement `src/memory/useMemory.js`

- [x] 3.1 Create `useMemory()` hook with state machine
  - Declares `saveState` (`'idle'`), `saveError` (`null`), `comparison` (`null`).
  - Opens the repository once on mount using `openRepo`; stores context in `ctxRef`.
  - LightningFS instance created once: `new LightningFS('reprepo')`.
  - **Design Ref:** Hook: useMemory.js

- [x] 3.2 Implement `saveSession(record)` in `useMemory`
  - Sets `saveState` to `'saving'` before async work begins.
  - Calls `loadHistory` before writing (for comparison).
  - Calls `compareSessions(record, history)` and stores result in state.
  - Calls `store.saveSession(ctx, record)`.
  - On success: sets `saveState` to `'saved'`.
  - On error: sets `saveState` to `'error'`, sets `saveError` to `friendlyMessage(err)`.
  - **Requirement:** R1, R3, AC3.1, AC3.2

- [x] 3.3 Cache the last submitted record in `useRef` for retry
  - **Requirement:** AC3.4

- [x] 3.4 Implement `retry()` in `useMemory`
  - Resets `saveState` to `'saving'`, clears `saveError`.
  - Re-runs the save + commit + flush step using the cached record.
  - **Requirement:** R3, AC3.4

- [x] 3.5 Implement `friendlyMessage(err)` in `useMemory`
  - Returns a fixed string for `'conflict'` errors.
  - Returns a generic fallback for all other errors.
  - **Design Ref:** Error Handling > Human-readable error messages

---

## Task 4 — Implement `src/memory/HistoryPanel.jsx`

- [x] 4.1 Create `src/memory/HistoryPanel.jsx`
  - Accepts `comparison` and `current` props.
  - Returns `null` when `comparison` is null.
  - **Requirement:** R6, AC6.1, AC6.2

- [x] 4.2 Render comparison content
  - Shows previous session's exercise and formatted date (`prev.startedAt`).
  - Shows reps: `<prev.reps> → <current.reps>  (+N)` or `(-N)` or `(±0)`.
  - Shows score: `<prev.score> → <current.score>  (+N)` or `(-N)` or `(±0)`.
  - **Requirement:** AC6.1, AC6.3

- [x] 4.3 Colour-code deltas
  - Positive: `color: var(--bolt)`.
  - Negative: `color: var(--danger)`.
  - Zero: `color: var(--muted)`.
  - Inline styles with CSS variables only — no hardcoded values.
  - **Requirement:** NF6

---

## Task 5 — Extend `SummaryPanel.jsx` and add `memory.css`

- [x] 5.1 Add optional props to `SummaryPanel`
  - `saveState?`, `saveError?`, `onRetry?`, `comparison?`.
  - Existing props and render output are unchanged when new props are absent.
  - **Requirement:** R3, AC3.5

- [x] 5.2 Render save-state indicator inside `SummaryPanel`
  - `saving`: `<p className="panel__tip">Saving…</p>`.
  - `saved`: `<p className="summary__clean">✓ Saved</p>`.
  - `error`: `<div className="panel__error">` with error text and Retry button.
  - `idle` or absent: render nothing.
  - **Requirement:** R3, AC3.1, AC3.2, AC3.3

- [x] 5.3 Render `<HistoryPanel comparison={comparison} current={summary} />` below the save indicator
  - Only when `comparison` prop is provided.
  - **Requirement:** R6

- [x] 5.4 Create `src/memory/memory.css` with `.history-panel` block
  - Imported into `HistoryPanel.jsx`.
  - Follows BEM conventions matching `coach.css`.
  - Uses only CSS variables from `src/index.css`.
  - **Requirement:** NF6

---

## Task 6 — Wire `App.jsx`

- [x] 6.1 Import and instantiate `useMemory` in `App.jsx`
  - `const memory = useMemory()`.
  - **Design Ref:** Integration: App.jsx changes

- [x] 6.2 Replace stub in `handleSessionEnd` with `memory.saveSession(record)`
  - Fire-and-forget.
  - **Requirement:** R1, R3, AC3.1

- [x] 6.3 Pass save-state props to `SummaryPanel`
  - `saveState`, `saveError`, `onRetry`, `comparison`.
  - **Requirement:** R3, R6

- [x] 6.4 Confirm no changes to `useCoachSession`, `session.js`, or any Vision Engine file
  - Coach Interface behaviour is unaffected.
  - **Requirement:** R7, NF5

---

## Task 7 — Write Tests

- [x] 7.1 Create `src/memory/store.test.js` using `node:test`
  - In-memory mock filesystem; no IndexedDB or browser APIs.
  - **Requirement:** NF3

- [x] 7.2 Test `deriveFilename` with known inputs
  - Colons replaced; exercise name present.
  - **Requirement:** AC1.1

- [x] 7.3 Test `saveSession` idempotency: same record twice produces one commit
  - **Requirement:** R2, AC2.1

- [x] 7.4 Test `saveSession` conflict: file exists with different content → throws
  - **Requirement:** AC2.2

- [x] 7.5 Test `loadHistory`: returns sessions newest-first
  - **Requirement:** AC5.1

- [x] 7.6 Test `loadHistory`: skips corrupt entries, returns the rest
  - **Requirement:** AC5.2

- [x] 7.7 Create `src/memory/store.property.test.js` using `node:test` + `fast-check`
  - Properties for `deriveFilename` (no colons, correct prefix/suffix).
  - Properties for `compareSessions` (empty history → null; correct delta arithmetic;
    most-recent-first selection).
  - **Requirement:** R6, AC6.1–AC6.3

- [x] 7.8 All unit and property tests pass: `npm.cmd run test`
  - **Requirement:** all

- [ ] 7.9 Verify `src/memory/store.integration.test.js` passes after Tasks 2.6 and 2.8
  - Five integration tests cover: (a) idempotent real Git commit, (b) committed-only
    history (excludes uncommitted writes and post-commit edits), (c) no extra fields in
    stored JSON, (d) flush failure surfaces and retry reuses committed session,
    (e) two sessions produce correct comparison deltas.
  - Run `node --test src/memory/store.integration.test.js` and confirm zero failures.
  - **Requirement:** R5 (AC5.3), R9 (AC9.1, AC9.2), R2 (AC2.1)
  - **Notes:**
    - Tests (b) and (d) will fail until Tasks 2.6 and 2.8 are complete.
    - Test (b) validates that `loadHistory` excludes uncommitted writes. This requires
      the git-blob approach (Task 2.6).
    - Test (d) validates that a flush failure is propagated as an error and that retry
      reuses the already-committed session. This requires the flush call (Task 2.8).

---

## Remaining Work Summary

| Task | File | Status | Blocking tests |
|------|------|--------|----------------|
| 2.6 Rewrite `loadHistory` to use committed blobs | `src/memory/store.js` | **TODO** | 7.9 (b) |
| 2.8 Add `fs.flush()` after commit | `src/memory/store.js` | **TODO** | 7.9 (d) |
| 7.9 Confirm integration tests pass | `src/memory/store.integration.test.js` | **TODO** | — |

All other tasks are complete. Completing Tasks 2.6 and 2.8 unblocks Task 7.9 and
satisfies requirements R5 (AC5.3) and R9 in full.

---

## Notes and Guidance

**Wave ordering still matters.** Tasks 2.6 and 2.8 are both in wave 1 and are
independent of each other. Either can be done first.

**`loadHistory` rewrite (Task 2.6).** The recommended algorithm:

```js
export async function loadHistory(ctx) {
  const { fs, dir } = ctx
  let commits
  try {
    commits = await git.log({ fs, dir, depth: 500 })
  } catch {
    console.warn('[memory] git.log failed — no commits yet')
    return []
  }

  const records = []
  for (const { oid } of commits) {
    // Walk the commit's tree to find all blobs under sessions/.
    let treeEntries
    try {
      const { tree } = await git.readTree({ fs, dir, oid })
      // Find the 'sessions' subtree entry.
      const sessionsEntry = tree.find(e => e.path === 'sessions' && e.type === 'tree')
      if (!sessionsEntry) continue
      const { tree: sessionTree } = await git.readTree({ fs, dir, oid: sessionsEntry.oid })
      treeEntries = sessionTree.filter(e => e.type === 'blob' && e.path.endsWith('.json'))
    } catch (err) {
      console.warn('[memory] Could not read tree for commit', oid, err.message)
      continue
    }

    for (const entry of treeEntries) {
      try {
        const { blob } = await git.readBlob({ fs, dir, oid: entry.oid })
        const text = new TextDecoder().decode(blob)
        records.push(JSON.parse(text))
      } catch (err) {
        console.warn('[memory] Skipping unreadable session blob:', entry.path, err.message)
      }
    }
  }

  return records  // git.log is already newest-first
}
```

Each commit in this repository touches exactly one session file, so `treeEntries` will
typically have one item. The loop handles the case where a commit somehow added multiple
files.

**`fs.flush()` call (Task 2.8).** Add after the `git.commit` call in `stageAndCommit`:

```js
async function stageAndCommit(ctx, relpath, record) {
  const { fs, dir } = ctx
  const message = `Add session: ${record.reps} reps ${record.exercise}, score ${record.score}`
  await git.add({ fs, dir, filepath: relpath })
  const sha = await git.commit({
    fs, dir, message,
    author: { name: 'RepRepo', email: 'reprepo@local' },
  })
  if (typeof fs.flush === 'function') {
    await fs.flush()
  }
  return sha
}
```

**Testing approach.** `store.js` is fully injectable: `openRepo(fs, dir)` accepts any
`fs`-compatible object. The unit tests use an in-memory mock. The integration tests use
real `node:fs` with a real on-disk Git repository in a temp directory, so they test the
exact same code path that runs in the browser (minus IndexedDB).

**Backward compatibility.** The only files modified outside `src/memory/` are
`src/App.jsx` and `src/coach/components/SummaryPanel.jsx`. All changes to `SummaryPanel`
are additive (optional props). Camera, voice, rep counting, and exercise behaviour are
untouched.

**No push to GitHub.** The virtual repository lives only in IndexedDB (LightningFS).
No remote is configured and no `git.push` call is made anywhere.

**Style rules.** No hardcoded colours or spacing. All new CSS uses variables from
`src/index.css`. New styles go in `src/memory/memory.css`.
