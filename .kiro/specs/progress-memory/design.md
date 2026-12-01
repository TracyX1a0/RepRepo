# Design Document

## Overview

Progress Memory is a small module (`src/memory/`) that sits between the Coach Interface
and the browser's IndexedDB. Its job is to:

1. Receive a `SessionRecord` from the Coach via `onSessionEnd`.
2. Write the record as a JSON file into a LightningFS virtual filesystem.
3. Stage the file and commit it with isomorphic-git.
4. Call `fs.flush()` to durably persist the commit to IndexedDB.
5. Return history (all past, committed sessions) on demand.
6. Surface save state to the Summary screen so the user knows whether the commit succeeded.

The module uses a **hook + pure-function** split that matches the rest of the codebase:

- `useMemory` (React hook) — manages save state, calls the pure save/load functions,
  and exposes state and callbacks to the UI.
- `src/memory/store.js` (pure async functions) — all filesystem and Git operations.
  No React; injectable dependencies for unit tests.
- `HistoryPanel.jsx` (new component) — renders the session-comparison delta that
  appears below the existing SummaryPanel content.

App.jsx wires them together: it creates the `useMemory` hook, passes `memory.saveSession`
to `handleSessionEnd`, and passes save state plus comparison data down to SummaryPanel.

---

## Architecture

```
App.jsx
  ├── useMemory()          ← manages save state; wraps store.js
  │     ├── saveSession(record) → promise
  │     └── retry()             → void
  │
  ├── handleSessionEnd(record)
  │     └── calls useMemory.saveSession(record)
  │
  └── <SummaryPanel>
        ├── saveState: 'idle'|'saving'|'saved'|'error'
        ├── saveError: string|null
        ├── onRetry: () => void
        └── comparison: { prev: SessionRecord, repDelta: number, scoreDelta: number }|null
              └── <HistoryPanel comparison={...} current={summary} />
```

---

## Module: `src/memory/store.js`

This is the only place that calls isomorphic-git and LightningFS. All functions are
plain async functions — no React, no global state.

### Initialisation

```js
export async function openRepo(fs, dir)
```

- Checks whether `.git` already exists at `dir` using `fs.promises.stat`.
- If `.git` does not exist, calls `git.init({ fs, dir })`.
- Returns the `{ fs, dir }` context object used by all other functions.

The repo context is created once in `useMemory` via a lazy `useRef` + `useEffect` and
passed to every store call. It is never a module-level global.

### Save

```js
export async function saveSession(ctx, record)
```

**Algorithm:**

1. Derive path: replace `:` in `record.startedAt` with `-`, append `-<exercise>.json`.
   Full path: `<dir>/sessions/<derived>.json`.
2. Ensure the `sessions/` directory exists (`mkdir -p` equivalent using `fs.promises`).
3. Check whether the file already exists:
   - If it exists and content matches → skip the write, re-stage, and attempt a commit
     (handles the partial-failure case where a previous attempt wrote but did not commit).
     Return `{ status: 'duplicate' }`.
   - If it exists and content differs → throw `Error('conflict')`.
4. Write the file: `fs.promises.writeFile(path, JSON.stringify(record, null, 2))`.
5. Stage: `git.add({ fs, dir, filepath: 'sessions/<filename>' })`.
6. Commit: `git.commit({ fs, dir, message, author: { name: 'RepRepo', email: 'reprepo@local' } })`.
7. Flush: call `await fs.flush()` if the method exists on `fs`. This forces LightningFS
   to persist the pending IndexedDB transaction before the promise resolves. If `flush`
   is absent (e.g. a mock or the host `node:fs`), skip silently.
8. Return `{ status: 'ok', sha }`.

### Derive filename

```js
export function deriveFilename(record)
```

Pure function. Replaces `:` in `record.startedAt` with `-` and returns:

```
sessions/<safe-timestamp>-<exercise>.json
```

Example: `startedAt='2026-11-30T14:22:00Z'`, `exercise='squat'`
→ `sessions/2026-11-30T14-22-00Z-squat.json`

Colons are replaced because they are invalid in Windows paths and cause issues in some
Git implementations.

### Load history

```js
export async function loadHistory(ctx)
```

**Algorithm:**

1. Walk commits: `git.log({ fs, dir, depth: 500 })`.
2. For each commit, determine the session filename from the commit message. The message
   format is `Add session: <reps> reps <exercise>, score <score>`, and the filename
   follows the convention `sessions/<timestamp>-<exercise>.json`. Extract the filename
   by reading the commit's tree using `git.readTree` and taking the single file under
   `sessions/`, or by resolving the filepath from the tree using `git.readBlob` with
   the known path derived from the commit author timestamp.

   **Recommended approach (simpler and reliable):** walk the commit's tree to list all
   blobs under `sessions/`. Each commit in this repository touches exactly one session
   file (one file per commit, enforced by the save algorithm). Read the blob SHA from
   the tree entry and fetch the content with `git.readBlob({ fs, dir, oid: blobSha })`.

3. Parse the blob content as JSON; skip entries that fail to parse (log a warning).
4. Return the array in the order returned by `git.log` (newest-first).

**Why blobs, not working-tree files:**
Reading from committed blobs (Git object store) means the returned data is exactly what
was committed. Uncommitted writes, partially-written files, or working-tree edits that
happened after the commit are invisible to history. This is what `store.integration.test.js`
validates.

**Fallback:** If `git.log` throws (e.g. empty repository with no commits), return `[]`
and log a warning. Do not propagate.

### Compare

```js
export function compareSessions(current, history)
```

Pure synchronous function. `history` must be newest-first (as returned by `loadHistory`).
Finds the first entry where `entry.exercise === current.exercise` and
`entry.startedAt !== current.startedAt` (skips the current session if it was loaded
after saving).

Returns:

```js
{ prev: SessionRecord, repDelta: number, scoreDelta: number }
// or null if no prior same-exercise session exists
```

---

## Hook: `src/memory/useMemory.js`

```js
export function useMemory()
```

**State:**

| State field | Type | Meaning |
|-------------|------|---------|
| `saveState` | `'idle'\|'saving'\|'saved'\|'error'` | Current save progress |
| `saveError` | `string\|null` | Human-readable error message, or null |
| `comparison` | `{prev, repDelta, scoreDelta}\|null` | Comparison data for SummaryPanel |

**Returned surface:**

```js
{
  saveState,     // string
  saveError,     // string | null
  comparison,    // object | null
  saveSession,   // async (record) => void  — called by App.jsx
  retry,         // () => void              — called by SummaryPanel Retry button
}
```

**Save flow (called by App.jsx's handleSessionEnd):**

```
saveSession(record):
  1. setSaveState('saving'), setSaveError(null)
  2. history = await loadHistory(ctx)         ← read before writing
  3. comparison = compareSessions(record, history)
  4. setComparison(comparison)
  5. result = await store.saveSession(ctx, record)   ← write + commit + flush
  6. if result.status === 'duplicate' or 'ok' → setSaveState('saved')
  7. catch(err) → setSaveState('error'), setSaveError(friendlyMessage(err))
```

**Retry:**

```
retry():
  1. setSaveState('saving'), setSaveError(null)
  2. re-run the save + commit + flush step (steps 5–7 above, using the cached record)
```

The last submitted record is kept in a `useRef` so retry can replay it without
re-reading history.

**Repository context:**

```
useEffect (once on mount):
  const fs = new LightningFS('reprepo')
  ctx = await openRepo(fs, '/')
  ctxRef.current = ctx
```

The LightningFS instance is created once: `new LightningFS('reprepo')`. The same
instance is reused across the component lifecycle. On unmount nothing special is needed
(IndexedDB connection stays open; LightningFS manages it).

**Error formatting:**

```js
function friendlyMessage(err) {
  if (err.message === 'conflict')
    return 'A different session was already saved at this timestamp.'
  return 'Could not save the session. Check your browser storage and try again.'
}
```

---

## Component: `src/memory/HistoryPanel.jsx`

Renders the comparison delta below the existing SummaryPanel content. It is only
rendered when `comparison` is non-null.

**Props:**

```js
{
  comparison: {
    prev:       SessionRecord,
    repDelta:   number,   // current.reps - prev.reps
    scoreDelta: number,   // current.score - prev.score
  },
  current: SessionRecord,
}
```

The `current` prop is passed from SummaryPanel's `summary` to display current values in
the before/after rows. The `comparison.prev` holds the previous session's values.

**Output:**

```
vs last <exercise>  •  <prev.startedAt formatted as date>
Reps   <prev.reps> → <current.reps>  (+2)      ← green/red/neutral
Score  <prev.score> → <current.score>  (+5)
```

Delta labels are colour-coded using existing CSS variables:
- Positive: `var(--bolt)` (green accent)
- Negative: `var(--danger)` (red)
- Zero: `var(--muted)`

No new CSS classes are introduced for colours; inline styles use the CSS variables.
A single new BEM block `.history-panel` is defined in `src/memory/memory.css`.

---

## Save State Indicator in SummaryPanel

SummaryPanel receives four new optional props: `saveState`, `saveError`, `onRetry`, and
`comparison`. When these are present, it renders a small status row below the existing
content and above the "Train again" button.

| State | Display |
|-------|---------|
| `idle` | (nothing) |
| `saving` | "Saving…" with `.panel__tip` class |
| `saved` | "✓ Saved" with `.summary__clean` class |
| `error` | Error message text (`.panel__error`) + Retry button (`.btn .btn--primary`) |

The "Train again" button is never disabled by save state — the user can always restart.

Existing SummaryPanel props (`summary`, `onRestart`) are unchanged. The new props are
optional and default to `undefined`; the panel renders identically if they are absent,
preserving backward compatibility.

---

## Integration: App.jsx changes

```jsx
// Add at top
import { useMemory } from './memory/useMemory.js'

// Inside App():
const memory = useMemory()

const handleSessionEnd = useCallback((record) => {
  memory.saveSession(record)
}, [memory.saveSession])

// In JSX, pass new props to SummaryPanel:
{status === 'summary' && session.summary && (
  <SummaryPanel
    summary={session.summary}
    onRestart={session.backToStart}
    saveState={memory.saveState}
    saveError={memory.saveError}
    onRetry={memory.retry}
    comparison={memory.comparison}
  />
)}
```

No other files in `src/coach/` are modified.

---

## Data Models

### SessionRecord (unchanged — owned by `src/coach/session.js`)

```js
{
  version:     1,
  exercise:    'squat',
  reps:        15,
  mistakes:    [{ type: 'shallow', t: 12.3, rep: 5 }],
  score:       92,
  startedAt:   '2026-11-30T14:22:00Z',
  durationSec: 180,
}
```

### Session filename convention

```
sessions/<startedAt with colons replaced by hyphens>-<exercise>.json
```

Example: `sessions/2026-11-30T14-22-00Z-squat.json`

Colons are replaced because they are invalid in Windows paths and cause issues in some
Git implementations.

### Save state model

```js
{
  saveState: 'idle' | 'saving' | 'saved' | 'error',
  saveError: string | null,
}
```

### Comparison model

```js
{
  prev:        SessionRecord,
  repDelta:    number,   // signed integer
  scoreDelta:  number,   // signed integer
}
// null when no prior same-exercise session exists
```

---

## Module Contracts

### `openRepo(fs, dir) → Promise<{ fs, dir }>`

**Input:** LightningFS instance (or compatible mock), directory string (always `'/'`)

**Side effects:** calls `git.init` if repository does not exist

**Returns:** context object used by all other store functions

---

### `deriveFilename(record) → string`

**Input:** object with `startedAt: string` and `exercise: string`

**Returns:** relative path `sessions/<safe-timestamp>-<exercise>.json`; never contains `:`

**Side effects:** none (pure function)

---

### `saveSession(ctx, record) → Promise<{ status: 'ok'|'duplicate', sha?: string }>`

**Input:** repo context, `SessionRecord`

**Algorithm summary:**
1. Idempotency check on the filesystem.
2. Write file (if not already present with matching content).
3. `git.add` + `git.commit`.
4. `fs.flush()` if available.

**Throws:**
- `Error('conflict')` if file exists with different content
- Any LightningFS, isomorphic-git, or flush error propagates unchanged

**Side effects:** writes file, stages, commits, flushes IndexedDB

---

### `loadHistory(ctx) → Promise<SessionRecord[]>`

**Input:** repo context

**Returns:** array of `SessionRecord` objects, newest-first; content read from committed
Git blobs, not from the working tree

**Errors:** individual corrupt blobs are skipped; the function returns `[]` if the
repository has no commits; it never rejects

---

### `compareSessions(current, history) → { prev, repDelta, scoreDelta } | null`

**Input:** current `SessionRecord`, array of past `SessionRecord` objects (newest-first)

**Returns:** comparison object or null — pure, synchronous, no side effects

---

## File Layout

```
src/
└── memory/
    ├── store.js                      # LightningFS + isomorphic-git operations (pure async)
    ├── useMemory.js                  # React hook; wraps store, manages save state
    ├── HistoryPanel.jsx              # Comparison delta component
    ├── memory.css                    # Styles for HistoryPanel and save-state indicator
    ├── store.test.js                 # Unit tests (node:test, in-memory mock fs)
    ├── store.property.test.js        # Property tests (node:test + fast-check)
    └── store.integration.test.js     # Integration tests (node:test, real git on tmp dir)
```

---

## Error Handling

| Error | Location | Recovery |
|-------|----------|----------|
| `git.init` fails | `openRepo` | Throw; `useMemory` surfaces as `error` on first save |
| `writeFile` fails | `saveSession` | Throw; hook sets `error` state; Retry re-attempts |
| `git.commit` fails | `saveSession` | Throw; hook sets `error` state; Retry re-attempts from write (file may already exist — idempotency check handles it) |
| `fs.flush()` fails | `saveSession` | Throw; hook sets `error` state; Retry re-runs write + commit + flush |
| File exists, content matches | `saveSession` | Re-stage and re-commit; return `{ status: 'duplicate' }`; treated as success |
| File exists, content differs | `saveSession` | Throw `Error('conflict')`; surfaced as error |
| `git.log` fails | `loadHistory` | Return empty array; log warning |
| Corrupt session blob | `loadHistory` | Skip entry; log warning; continue |

Human-readable error messages in `useMemory`:

```js
function friendlyMessage(err) {
  if (err.message === 'conflict')
    return 'A different session was already saved at this timestamp.'
  return 'Could not save the session. Check your browser storage and try again.'
}
```

---

## Styling

All colours use existing CSS variables from `src/index.css`. The `.history-panel` block
lives in `src/memory/memory.css` and follows the same BEM conventions as `coach.css`.

New save-state markup is added inside the existing `.panel--summary` section in
`SummaryPanel.jsx`. No new CSS class names for the save indicator — it reuses `.panel__tip`
(for "Saving…"), `.summary__clean` (for "Saved"), and `.panel__error` (for error text).
The Retry button reuses `.btn .btn--primary`.

---

## Concurrency and Edge Cases

**Two tabs saving the same `startedAt`:** One tab writes the file and commits; the
other tab finds the file already exists with matching content, skips the write,
re-stages, and attempts a commit. The re-commit may create a duplicate commit on the
second tab's Git history, but neither tab corrupts the other's data and no session
record is lost.

**Two tabs saving different sessions simultaneously:** Each derives a unique filename
from its `startedAt`. Both succeed independently. Git history may interleave.

**Partial write (write succeeds, commit fails):** On retry, `saveSession` finds the
file already exists with matching content (duplicate path), skips the write, re-stages,
and re-attempts the commit and flush.

**Partial commit (commit succeeds, flush fails):** On retry, the idempotency check finds
the file already written, re-stages, re-commits (Git may produce a second commit with
identical content), and re-flushes. The duplicate commit is harmless.

**No previous sessions (first ever use):** `git.log` returns an empty array.
`compareSessions` returns null. No comparison is shown.

**Empty repository (no commits yet):** `git.log` throws or returns nothing. `loadHistory`
catches this and returns `[]`.

---

## Testing Strategy

### Unit tests (`store.test.js`)
Use Node's built-in `node:test`. LightningFS and isomorphic-git are injected as
arguments to `openRepo`, making it possible to substitute a minimal in-memory mock.
Tests cover `deriveFilename`, `compareSessions`, `saveSession` (write, duplicate,
conflict), and `loadHistory` (ordering, empty, corrupt entries).

### Property tests (`store.property.test.js`)
Use `fast-check` with `node:test`. Verify:
- `deriveFilename` never produces a string containing `:`.
- `deriveFilename` always produces a path starting with `sessions/` and ending with `.json`.
- `compareSessions` returns null when history is empty.
- `compareSessions` always picks the most recent same-exercise entry.
- `compareSessions` computes correct `repDelta` and `scoreDelta` arithmetic.

### Integration tests (`store.integration.test.js`)
Use `node:test` with real `isomorphic-git` on a real temporary directory (Node `fs`
and a real on-disk Git repo). Tests confirm:
- Saving the same session twice creates exactly one Git commit.
- History reads committed blobs only — uncommitted writes and post-commit edits are
  excluded.
- The committed file contains no extra fields beyond the `SessionRecord` schema.
- A flush failure after a successful commit surfaces as an error; retry re-uses the
  committed session via the idempotency check.
- Two committed sessions produce the correct rep and score deltas when compared.
