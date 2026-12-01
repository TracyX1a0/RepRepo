# Implementation Plan: Coach Interface

## Overview

The Coach Interface feature is **mostly complete**: the session lifecycle hook, state machine, and UI components are implemented. Three tasks remain:

1. **Implement the Voice Coach** — replace placeholder with real speech synthesis
2. **Implement Form Scoring** — replace placeholder with penalty-based scoring algorithm
3. **Write Property-Based Tests** — verify rep counting, mistake detection, and scoring logic

All tasks must pass the requirements and design specifications.

## Task Dependency Graph

```json
{
  "waves": [
    {"id": 0, "tasks": ["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9", "1.10", "2.1", "2.2", "2.3", "2.4", "2.5", "2.6", "2.7", "2.8", "2.9"]},
    {"id": 1, "tasks": ["3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "3.7", "3.8"]}
  ]
}
```

Tasks 1 and 2 (implementing Voice Coach and Form Score) run in parallel in wave 0. Task 3 (Property-Based Tests) runs in wave 1 after tasks 1 and 2 complete.

## Completed

The following components and features are already implemented and tracked here for reference:

- [x] R1: Start Screen — [`src/coach/components/StartPanel.jsx`](../../../src/coach/components/StartPanel.jsx)
  - Exercise selection from Vision Engine configs, camera health check, readiness checklist
- [x] R2: Live Screen — [`src/coach/components/LivePanel.jsx`](../../../src/coach/components/LivePanel.jsx), `useCoachSession`
  - Skeleton overlay, rep counter, form metrics, live feedback, stop button
- [x] R5: Summary Screen — [`src/coach/components/SummaryPanel.jsx`](../../../src/coach/components/SummaryPanel.jsx)
  - Session results, mistakes by type, form score, elapsed time, back to start
- [x] R6: Session Record — [`src/coach/session.js`](../../../src/coach/session.js)
  - SessionRecord schema, buildSessionRecord() factory, onSessionEnd callback integration

## Tasks

- [x] 1.1 Replace placeholder `createVoiceCoach()` with real Web Speech API implementation
- [x] 1.2 `say(text)` calls `window.speechSynthesis.speak()` with an `SpeechSynthesisUtterance`
- [x] 1.3 `say(text)` returns `true` if speech started, `false` if skipped
- [x] 1.4 `say(text)` cancels any line still speaking before starting a new one
- [x] 1.5 `say(text)` enforces a 5-second cooldown (won't speak again until 5 seconds have passed since last speech started)
- [x] 1.6 `say(text)` never speaks the same text twice in a row (skips if text matches previous, returns false)
- [x] 1.7 `cancel()` calls `window.speechSynthesis.cancel()` to silence pending cues
- [x] 1.8 Inject a `now` function and a `speech` object as optional options for unit testing without a browser
- [x] 1.9 Graceful fallback if `window.speechSynthesis` unavailable (log warning, return false)
- [x] 1.10 Integrates cleanly with existing `useCoachSession` hook (no breaking changes)
  - **Task 1 Summary:** Implement the Voice Coach in `src/coach/voiceCoach.js`
  - **Requirement:** R3 (Voice Coach — Real-Time Speech Feedback)
  - **Design Ref:** Module Contracts > createVoiceCoach()
  - **Complexity:** Low | **Est. Time:** 45 min

- [x] 2.1 Replace placeholder `computeFormScore(mistakes)` with penalty-based algorithm
- [x] 2.2 Return an integer from 0 to 100
- [x] 2.3 Empty mistakes array returns 100
- [x] 2.4 Each shallow mistake reduces score by 5
- [x] 2.5 Each tooFast mistake reduces score by 5
- [x] 2.6 outOfFrame mistakes are never in the mistakes list and do not reduce the score
- [x] 2.7 Score is clamped at 0 (never negative) and 100 (never exceeds)
- [x] 2.8 Algorithm is deterministic (same input always produces same output)
- [x] 2.9 Integrates cleanly with `buildSessionRecord()` and `useCoachSession` (no breaking changes)
  - **Task 2 Summary:** Implement Form Scoring in `src/coach/scoring.js`
  - **Requirement:** R4 (Form Score — Session-Based Quality Metric)
  - **Design Ref:** Module Contracts > computeFormScore()
  - **Complexity:** Low | **Est. Time:** 20 min
  - **Algorithm:** score = max(0, min(100, 100 - (shallow_count × 5 + toofast_count × 5)))

- [ ] 3.1 Create test file `src/coach/coach.property.test.js` with property tests for voiceCoach and scoring
- [ ] 3.2 Use node:test with fast-check for property-based testing
- [ ] 3.3 Test voiceCoach: 5-second cooldown, no-repeat rule, return values
- [ ] 3.4 Test scoring: score always in [0, 100], shallow penalties are 5 points each, tooFast penalties are 5 points each, outOfFrame does not affect score
- [ ] 3.5 All property tests pass locally (npm run test)
- [ ] 3.6 Each property generates 100+ test cases with no failures
- [ ] 3.7 Framework shrinks to minimal counterexamples on failure
- [ ] 3.8 Install fast-check: `npm install --save-dev fast-check`
  - **Task 3 Summary:** Write Property-Based Tests for Coach Interface
  - **File:** `src/coach/coach.property.test.js`
  - **Requirements:** R3 (Voice Coach), R4 (Form Score)
  - **Complexity:** Medium | **Est. Time:** 1–2 hours
  - **Properties Covered:** voiceCoach (5-second cooldown, no-repeat), scoring (range, penalties, outOfFrame)

## Task Summary Table

| Task | File | Complexity | Est. Time | Status |
|------|------|-----------|-----------|--------|
| Task 1: Voice Coach | `src/coach/voiceCoach.js` | Low | 45 min | Open |
| Task 2: Form Score | `src/coach/scoring.js` | Low | 20 min | Open |
| Task 3: Property-Based Tests | `src/coach/coach.property.test.js` | Medium | 1–2 hours | Open |

## Notes and Guidance

Each task must satisfy the following criteria before marking as complete:

- Code written and tested locally
- All acceptance criteria met
- No regressions in existing tests
- Code follows tech stack rules (pure functions, CSS variables, no global state)
- Code is documented (comments for complex logic)
- Integrates cleanly with `useCoachSession` hook
- Ready for integration with Progress Memory (Tracy) when complete

**Task 1 and 2** are independent and can be done in any order.

**Task 3** can run in parallel; it exercises Tasks 1 and 2 as well as existing code.

All code must follow the RepRepo tech stack rules (React 19, Vite, plain CSS variables, pure functions).

No new dependencies beyond fast-check for testing.
