# Requirements Document

## Introduction

Progress Memory (Tracy) persists each workout session as an immutable JSON file and
commits it to a Git repository that lives in IndexedDB. It receives every completed
session from the Coach Interface via the `onSessionEnd(record)` callback, writes the
file, and commits it with a human-readable message. It also reads that history so the
user can compare any two matching-exercise sessions from the Summary screen.

All storage is local. No video, images, or audio are ever stored. The user owns the
data and it survives page reloads.

---

## Requirements

### R1: Save Session Record on Session End

**Actors:** Progress Memory, Coach Interface, IndexedDB (via LightningFS)

**Precondition:** `onSessionEnd(record)` has been called with a valid `SessionRecord`
(version 1) by `useCoachSession` after the user clicks Stop.

**Main Flow:**
1. Progress Memory receives the `SessionRecord`.
2. It derives a filename: `sessions/<startedAt>-<exercise>.json`
   where `<startedAt>` is the ISO 8601 timestamp with colons replaced by hyphens
   (e.g. `sessions/2026-11-30T14-22-00Z-squat.json`).
3. It serialises the record to indented JSON (2-space indent).
4. It writes the file into the LightningFS virtual filesystem backed by IndexedDB.
5. It stages the file and commits with the message:
   `Add session: <reps> reps <exercise>, score <score>`
   (e.g. `Add session: 15 reps squat, score 92`).
6. It calls `fs.flush()` if that method is available on the LightningFS instance,
   to ensure the commit is durably persisted to IndexedDB before resolving.
7. It resolves successfully; the UI transitions to a saved state.

**Postcondition:** The file exists in the virtual repository, the commit is recorded in
Git history, and the IndexedDB write has been flushed.

**Notes:**
- The `SessionRecord` schema is defined in `src/coach/session.js` and must not be
  modified by this module.
- Saving is fire-and-forget from the Coach's perspective; the Coach does not wait for
  the commit to finish before showing the Summary screen.

---

### R2: Idempotent Save — One Commit per Session

**Actors:** Progress Memory, IndexedDB

**Precondition:** A `SessionRecord` with a given `startedAt` timestamp is submitted once
or more (e.g. user retries after an error, or two tabs complete near-simultaneously).

**Main Flow:**
1. Before writing, Progress Memory checks whether a file at the target path already
   exists in the filesystem.
2. If the file already exists and its content matches the incoming record, the save is
   skipped (no second write), the file is re-staged, and a commit is attempted. This
   handles the partial-failure case where a previous attempt wrote the file but failed
   before committing.
3. If the file exists but its content differs, the save is treated as an error (conflict;
   do not overwrite).
4. If the file does not exist, the normal save flow (R1) proceeds.

**Postcondition:** Exactly one commit exists for each unique `startedAt` value.

---

### R3: Save State Feedback in the UI

**Actors:** User, SummaryPanel, Progress Memory

**Precondition:** A session has ended and Progress Memory is working.

**Main Flow — Saving:**
1. As soon as `onSessionEnd` is called, Progress Memory signals `saving`.
2. The Summary screen shows a saving indicator.

**Main Flow — Success:**
3. When the commit and flush complete, Progress Memory signals `saved`.
4. The saving indicator is replaced by a success indicator.

**Main Flow — Error:**
5. If saving fails (filesystem error, Git error, flush error, or conflict), Progress
   Memory signals `error` with a short human-readable message.
6. The Summary screen shows the error message and a Retry button.

**Main Flow — Retry:**
7. User clicks Retry.
8. Progress Memory re-attempts the full save + commit + flush flow.
9. If it succeeds, state becomes `saved`. If it fails again, `error` is shown again.

**Postcondition:** The user always knows whether their session was saved.

**Notes:**
- The saving indicator must not block the user from clicking "Train again".
- States are: `idle` | `saving` | `saved` | `error`.

---

### R4: Persist History Across Reloads

**Actors:** Progress Memory, IndexedDB, User

**Precondition:** The user has completed at least one session in a previous page load.

**Main Flow:**
1. On initialisation, Progress Memory opens (or creates) the LightningFS repository
   stored in IndexedDB under the key `reprepo`.
2. If the repository does not exist, it is initialised with `git init`.
3. All previously committed session files are readable from the Git object store.

**Postcondition:** Sessions saved in earlier page loads are accessible without any user
action.

**Notes:**
- LightningFS data persists in IndexedDB; no server round-trip is needed.
- The repository root is `/` within LightningFS; it is completely independent of the
  host filesystem.

---

### R5: Read Commit History

**Actors:** Progress Memory, User

**Precondition:** At least one session has been committed.

**Main Flow:**
1. Progress Memory walks the Git log (all commits, newest first).
2. For each commit it reads the associated session JSON blob directly from the Git
   object store using `git.readBlob`, not from the working-tree filesystem. This
   ensures that only durably committed sessions are returned, not uncommitted or
   partially-written files.
3. It returns a list of `SessionRecord` objects in reverse-chronological order.

**Postcondition:** The caller receives an ordered list of committed sessions only.

**Notes:**
- History is read lazily on demand, not eagerly on startup.
- Corrupted or unreadable blobs are skipped with a warning; they do not break the list.
- Working-tree files that have not been committed are excluded from history.
- Files that were modified after committing are returned in their committed form, not
  their current working-tree form.

---

### R6: Compare Two Sessions

**Actors:** User, Progress Memory, SummaryPanel

**Precondition:** At least two sessions with the same exercise exist in history.

**Main Flow:**
1. After a session is saved, Progress Memory retrieves the most recent previous session
   for the same exercise (if one exists).
2. It computes a delta: rep change (`reps - prev.reps`) and score change
   (`score - prev.score`).
3. It surfaces the delta to the Summary screen.
4. The Summary screen shows before/after values:
   - Reps: previous → current, with ±N label.
   - Score: previous → current, with ±N label (colour-coded: green for positive, red
     for negative, neutral for zero).

**Postcondition:** The user sees how the current session compares to their last attempt
at the same exercise.

**Notes:**
- Comparison is always same-exercise only; a squat session is never compared to a curl
  session.
- If no previous session for the exercise exists, no comparison is shown.

---

### R7: Exercise Scope

**Actors:** Progress Memory, Vision Engine

**Precondition:** A session record for any supported exercise arrives.

**Main Flow:**
1. Progress Memory accepts records for `squat`, `pushup`, and `curl` without exercise-
   specific logic.
2. The exercise key is passed through to the filename and commit message verbatim.
3. When new exercises are added to `EXERCISE_CONFIGS`, no changes to Progress Memory
   are required.

**Postcondition:** Sessions for all current and future exercises are stored identically.

---

### R8: Privacy and Data Minimisation

**Actors:** Progress Memory

**Precondition:** A `SessionRecord` is about to be saved.

**Main Flow:**
1. Progress Memory writes only the fields defined in the `SessionRecord` schema
   (version, exercise, reps, mistakes, score, startedAt, durationSec).
2. It does not add any extra fields to the stored JSON.
3. It never reads, stores, or logs camera frames, audio, or any other media.

**Postcondition:** The committed file contains only the defined summary fields.

---

### R9: Post-Commit Flush

**Actors:** Progress Memory, LightningFS, IndexedDB

**Precondition:** A Git commit has been created successfully.

**Main Flow:**
1. After `git.commit` returns, `saveSession` checks whether the `fs` instance exposes
   a `flush()` method.
2. If `flush()` is present, it is called and awaited. This triggers LightningFS to
   write its pending IndexedDB transaction before the promise chain resolves.
3. If `flush()` throws, the error propagates like any other save error: the hook sets
   state to `error` and the user can retry.
4. If `flush()` is absent (e.g. a mock filesystem in unit tests), the step is skipped
   silently.

**Postcondition:** When `saveSession` resolves with `{ status: 'ok' }`, the commit is
durably in IndexedDB, not merely in an in-memory buffer.

**Notes:**
- LightningFS exposes `flush()` on its instance, not on `fs.promises`. The call is
  `await fs.flush()` (not `await fs.promises.flush()`).
- This requirement exists because IndexedDB writes are asynchronous and a page reload
  immediately after a commit would otherwise lose data.

---

## Acceptance Criteria

### AC1.1 (R1): Session file is written at the correct path
- Given: `startedAt = '2026-11-30T14:22:00Z'`, `exercise = 'squat'`
- When: `onSessionEnd(record)` is called
- Then: the file `sessions/2026-11-30T14-22-00Z-squat.json` exists in the filesystem

### AC1.2 (R1): Session file contains the full record as indented JSON
- Given: a valid `SessionRecord`
- When: the file is written
- Then: `JSON.parse(fileContent)` deep-equals the original record
- AND: the file uses 2-space indentation

### AC1.3 (R1): Commit message follows the specified format
- Given: `reps = 15`, `exercise = 'squat'`, `score = 92`
- When: the commit is created
- Then: the commit message is exactly `Add session: 15 reps squat, score 92`

### AC1.4 (R1): Git log contains exactly one new commit after each save
- Given: N commits exist before the session ends
- When: the session is saved successfully
- Then: the log contains N + 1 commits

### AC2.1 (R2): Duplicate save is a no-op when file already matches
- Given: a file for `startedAt` already exists with matching content
- When: `onSessionEnd` is called again with the same record
- Then: no additional commit is created
- AND: the final state is `saved`

### AC2.2 (R2): Conflict is surfaced as an error, not a silent overwrite
- Given: a file for `startedAt` exists with different content
- When: `onSessionEnd` is called with a differing record
- Then: state transitions to `error`
- AND: the existing file is unchanged

### AC3.1 (R3): UI shows saving state immediately on session end
- Given: a session ends
- When: `onSessionEnd` is called
- Then: save state becomes `saving` before the filesystem operation completes

### AC3.2 (R3): UI shows saved state after successful commit
- Given: filesystem, Git, and flush operations succeed
- When: the commit and flush complete
- Then: save state becomes `saved`

### AC3.3 (R3): UI shows error state and Retry button on failure
- Given: a filesystem, Git, or flush error occurs
- When: the error is caught
- Then: save state becomes `error` with a non-empty message
- AND: a Retry button is visible

### AC3.4 (R3): Retry re-attempts the save
- Given: state is `error`
- When: user clicks Retry
- Then: state transitions back to `saving` and the save + commit + flush flow runs again

### AC3.5 (R3): "Train again" button is not blocked by save state
- Given: state is `saving` or `error`
- When: user clicks "Train again"
- Then: the app navigates back to exercise selection without waiting for the save

### AC4.1 (R4): Repository persists between page loads
- Given: a session was committed in a previous page load
- When: the page is reloaded and the repository is opened
- Then: the previously committed file is readable

### AC5.1 (R5): History returns sessions newest-first
- Given: sessions A (older) and B (newer) have both been committed
- When: history is read
- Then: B appears before A in the returned list

### AC5.2 (R5): Corrupted blob is skipped, others still returned
- Given: one session blob is invalid JSON
- When: history is read
- Then: the invalid entry is omitted and the rest of the list is complete

### AC5.3 (R5): Uncommitted and modified files are excluded from history
- Given: a session file was written to the filesystem but never committed, or was
  modified after the commit
- When: history is read
- Then: the uncommitted or modified content does not appear in the returned list;
  only the committed version is returned

### AC6.1 (R6): Comparison shows rep and score deltas for same exercise
- Given: previous squat session had reps=10, score=80; current has reps=12, score=85
- When: the summary renders
- Then: rep delta displayed is +2 and score delta is +5

### AC6.2 (R6): No comparison shown when no previous same-exercise session exists
- Given: this is the first squat session
- When: the summary renders
- Then: no comparison section is shown

### AC6.3 (R6): Comparison uses most recent previous session for the same exercise
- Given: two prior squat sessions exist
- When: the summary renders after a third squat session
- Then: the comparison is against the second session, not the first

### AC8.1 (R8): Stored file contains no extra fields
- Given: a valid `SessionRecord`
- When: the file is written and read back
- Then: `Object.keys(parsed)` matches exactly
  `['version', 'exercise', 'reps', 'mistakes', 'score', 'startedAt', 'durationSec']`

### AC9.1 (R9): Flush is called after every successful commit
- Given: the `fs` instance exposes a `flush()` method
- When: `saveSession` completes a commit successfully
- Then: `fs.flush()` is called before the function returns

### AC9.2 (R9): Flush error surfaces as a save error
- Given: `fs.flush()` throws after a successful commit
- When: `saveSession` is called
- Then: the error propagates to `useMemory`, which sets `saveState` to `error`

### AC9.3 (R9): Missing flush method is silently ignored
- Given: the `fs` instance does not expose a `flush()` method (e.g. a mock in tests)
- When: `saveSession` completes a commit
- Then: no error is thrown and `{ status: 'ok' }` is returned normally

---

## Non-Functional Requirements

### NF1: Save Latency
- The commit and flush must complete within 3 seconds on a typical device (excluding
  I/O outliers).
- The `saving` indicator must appear within one render cycle of `onSessionEnd` being called.

### NF2: Concurrent Tab Safety
- If two browser tabs each save a session at the same time, neither tab must corrupt the
  other's data. The idempotency check (R2) handles duplicate `startedAt` values; different
  sessions may both succeed independently.

### NF3: Partial Failure Recovery
- If the filesystem write succeeds but the Git commit fails, the error state is surfaced
  and retry begins from the write step (the file may already exist, triggering the
  idempotency check, which is harmless for a matching record).
- If the commit succeeds but `flush()` fails, the error state is surfaced and retry
  re-runs the full save + commit + flush flow. Because the file already exists with
  matching content, the idempotency check skips the write, re-stages, re-commits, and
  then re-flushes.

### NF4: Privacy
- No video, audio, or image data is ever read from or written to the filesystem.
- IndexedDB content is local to the browser; nothing is uploaded.

### NF5: Bundle Size
- `isomorphic-git` and `lightning-fs` are added as production dependencies.
- No other new runtime dependencies are introduced.

### NF6: Style Consistency
- All new UI elements use CSS variables from `src/index.css`; no hardcoded colour or
  spacing values.
- New styles follow the conventions in `src/coach/coach.css`.

---

## Glossary

| Term | Definition |
|------|------------|
| Session Record | JSON object produced by `buildSessionRecord()` in `src/coach/session.js` |
| LightningFS | In-browser filesystem backed by IndexedDB; used by isomorphic-git |
| isomorphic-git | Pure-JS Git implementation that runs in the browser |
| Virtual repository | The Git repository living inside LightningFS/IndexedDB; not a real directory |
| Commit message | Human-readable string attached to each Git commit describing the session |
| Save state | One of `idle`, `saving`, `saved`, `error`; drives the UI indicator in SummaryPanel |
| Delta / comparison | Rep change and score change between current session and the last session of the same exercise |
| Idempotent save | A save that produces the same result regardless of how many times it is attempted |
| Flush | LightningFS `flush()` call that forces pending IndexedDB writes to complete synchronously |
| Git blob | The raw file content stored inside the Git object store, addressable by SHA |
