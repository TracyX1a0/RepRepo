# Requirements Document

## Introduction

The Coach Interface orchestrates browser-based workout sessions. It routes between exercise selection (Start), live tracking and feedback (Live), and results summary (Summary). It consumes pose data from the Vision Engine and coordinates rep counting, mistake detection, voice feedback, and form scoring.

## Requirements

### R1: Start Screen — Exercise Selection and Engine Health Check

**Actors:** User

**Precondition:** Camera and MediaPipe model have initialized (or encountered an error).

**Main Flow:**
- User sees exercise options (squat, pushup, curl, etc.) from Vision Engine configs
- User selects an exercise
- System displays setup tips and a readiness checklist:
  - Camera and pose model loaded (or error message if not)
  - User is in frame (skeleton visible)
  - Sound is enabled
- User clicks "Start session"

**Postcondition:** Session transitions to countdown (3-second timer).

**Notes:**
- Exercise selection determines rep counter angles and mistake detection cues
- Engine errors block the Start button

### R2: Live Screen — Real-Time Rep Counting and Form Feedback

**Actors:** User, Coach Interface, Vision Engine, Rep Counter, Mistake Detector, Voice Coach

**Precondition:** Countdown has finished; session is active.

**Main Flow:**
- Skeleton overlay displays live pose on video canvas
- Rep counter, elapsed time, and live form metrics update every frame
- Each completed rep increments counter
- Mistake Detector flags form breaks (shallow rep, too fast, out of frame)
- Voice Coach speaks cues for each mistake
- Last spoken cue is displayed on screen
- User can stop the session at any time

**Postcondition:** User clicks Stop → session ends and transitions to Summary.

**Notes:**
- Rep counter only runs during active state (not during setup or summary)
- Voice cues are human-readable instructions tied to exercise type
- Mistake detection logs both scored (form faults) and unscored (out of frame) events
- Form metrics shown: primary angle, depth %, skeleton visibility

### R3: Voice Coach — Real-Time Speech Feedback

**Actors:** Voice Coach, Web Speech API

**Precondition:** Mistake Detector has flagged an event (shallow, tooFast, outOfFrame).

**Main Flow:**
- Voice Coach's say(text) method speaks the text using Web Speech API
- say(text) cancels any line still speaking before starting a new one
- say(text) enforces a 5-second cooldown: won't speak any line until 5 seconds have passed since the last speech started
- say(text) enforces a 15-second repeat prevention: the same text may not be spoken again within 15 seconds
- say(text) always speaks the first line, even if it comes within 5 seconds of initialization
- Different cues only need the 5-second cooldown (not 15-second repeat prevention)
- If a call is skipped (cooldown or repeat), say() returns false and does NOT queue the speech
- Browser's built-in Web Speech API synthesizes and plays audio
- Cue is displayed on the Live screen
- Voice Coach can be injected with a clock (now function), a speech object, and a makeUtterance(text) factory for testing

**Postcondition:** User hears the feedback (or skipped if rate-limited); the last cue is displayed.

**Notes:**
- Speech synthesis must be initiated from a user gesture (click/start event) to comply with browser autoplay policy
- Cues are exercise-specific (defined in Mistake Detector configs)
- Silence (cancel) is allowed if the session is stopped
- Always returns success/failure status

### R4: Form Score — Session-Based Quality Metric

**Actors:** Form Scorer, Session Record

**Precondition:** Session has ended; mistakes have been collected.

**Main Flow:**
- Form Score algorithm receives list of mistakes (shallow, tooFast, outOfFrame)
- Score starts at 100
- Each scored mistake reduces the score: shallow costs 5 points, tooFast costs 5 points
- outOfFrame mistakes are never included in the mistakes list and cost nothing
- Score is clamped to [0, 100]

**Postcondition:** Session record includes the form score (integer 0–100).

**Notes:**
- Both shallow and tooFast mistakes have the same penalty: 5 points each
- outOfFrame mistakes are unscored (do not count against form)
- Score reflects the quality of reps completed, not the quantity

### R5: Summary Screen — Session Results and Metrics

**Actors:** User, Coach Interface

**Precondition:** Session has ended; session record is available.

**Main Flow:**
- Display session title (exercise type)
- Show reps completed
- List mistakes by type with counts (e.g., "3 partial reps, 1 rushed rep")
- Display form score (0–100)
- Show elapsed time and date/time started
- Provide "Back to Start" button to begin a new session

**Postcondition:** User can start a new session or leave the app.

**Notes:**
- Session record is passed to onSessionEnd callback (Progress Memory integration point)
- Mistakes are counted and labeled clearly for the user
- All numerical data only; no video or image data is stored or transmitted

### R6: Session Record Handoff — Integration with Progress Memory

**Actors:** Coach Interface, Progress Memory (Tracy)

**Precondition:** User clicks Stop during active or countdown state; summary is built.

**Main Flow:**
- Coach Interface builds SessionRecord (version 1) containing:
  - exercise name
  - reps completed
  - mistakes list (type, timestamp, rep number)
  - form score
  - started-at timestamp (ISO 8601)
  - duration in seconds
- Coach Interface calls onSessionEnd(record) callback
- Progress Memory receives the record and handles saving/committing

**Postcondition:** Record is handed off; Coach Interface returns to idle state for next session.

**Notes:**
- SessionRecord is JSON-serializable
- No video, audio, or image data included
- Timestamps are in seconds (elapsed) and ISO 8601 strings (absolute)
- Record version allows future schema evolution

## Implementation Status

| Requirement | Status | Location |
|-------------|--------|----------|
| R1: Start Screen | Complete | `src/coach/components/StartPanel.jsx` |
| R2: Live Screen | Complete | `src/coach/components/LivePanel.jsx`, `useCoachSession` |
| R3: Voice Coach | Placeholder | `src/coach/voiceCoach.js` → **TODO: Implement** |
| R4: Form Score | Placeholder | `src/coach/scoring.js` → **TODO: Implement** |
| R5: Summary Screen | Complete | `src/coach/components/SummaryPanel.jsx` |
| R6: Session Record Handoff | Complete | `src/coach/session.js`, `useCoachSession` |

## Acceptance Criteria

### AC1.1 (R1): Start screen displays all exercises from Vision Engine configs
- Precondition: Page loads, camera is ready
- When: User views the start screen
- Then: All exercises in EXERCISE_CONFIGS appear as selectable buttons
- AND: Selected exercise is visually highlighted

### AC1.2 (R1): Camera error prevents session start
- Precondition: getUserMedia or MediaPipe initialization fails
- When: Error message is set
- Then: "Start session" button is disabled
- AND: Error text is visible to the user (e.g., "Camera unavailable")

### AC2.1 (R2): Rep counter updates live every frame during active state
- Precondition: Session is active (countdown complete)
- When: Pose data is received from Vision Engine
- Then: Rep counter's internal state is updated
- AND: Rep count is incremented exactly once per completed rep
- AND: Rep count never increments before the bottom of the rep

### AC2.2 (R2): Skeleton overlay draws without blocking interaction
- Precondition: Live screen is active
- When: Canvas draws pose landmarks
- Then: Canvas updates do not freeze the UI
- AND: Canvas is positioned behind or over the video without layout shift

### AC2.3 (R2): Session stops and transitions to summary immediately
- Precondition: Session is active
- When: User clicks Stop
- Then: Rep counter stops updating
- AND: Voice Coach is silenced (pending cues are cancelled)
- AND: Summary is built and displayed
- AND: Session record is passed to onSessionEnd callback

### AC3.1 (R3): Voice Coach says text using Web Speech API
- Precondition: Mistake has been detected; session is active
- When: Voice Coach's say(text) is called
- Then: Browser's speechSynthesis.speak() is invoked with the text
- AND: Function returns true if synthesis started, false if skipped
- AND: First line is always spoken, even if it comes within 5 seconds of initialization

### AC3.2 (R3): Voice Coach cancels pending speech when session stops
- Precondition: Speech is queued or playing
- When: Session stops
- Then: Voice Coach's cancel() is called
- AND: speechSynthesis.cancel() is invoked
- AND: No further speech is played

### AC3.3 (R3): Voice cues are exercise-specific
- Given: Mistake Detector has configs for squat, pushup, curl
- When: Voice Coach builds a cue for each exercise type
- Then: Cue text matches the exercise's configured message (from CUES table)

### AC4.1 (R4): Form score is 100 when no mistakes occur
- Precondition: Session ends with zero mistakes
- When: computeFormScore([]) is called
- Then: Return value is 100

### AC4.2 (R4): Form score is 0 when many mistakes occur
- Precondition: Session ends with many mistakes (e.g., 20 shallow reps)
- When: computeFormScore(mistakes) is called
- Then: Return value is 0 (clamped, not negative)

### AC4.3 (R4): Form score penalizes shallow and tooFast mistakes equally
- Precondition: Two sessions with equal mistake counts (1 shallow, 1 tooFast)
- When: computeFormScore() is called on each
- Then: Returned scores are equal (both 95: 100 - 5 = 95)

### AC5.1 (R5): Summary displays all session data
- Precondition: Session has ended; summary is built
- When: Summary screen is rendered
- Then: Exercise name, rep count, mistakes by type, score, and elapsed time are visible
- AND: All text is human-readable

### AC5.2 (R5): Summary "Back to Start" button returns to exercise selection
- Precondition: Summary is displayed
- When: User clicks "Back to Start"
- Then: Coach Interface state returns to idle
- AND: Exercise selection defaults to the previous exercise (or squat)
- AND: Start button is enabled (if engine is ready)

### AC6.1 (R6): Session record includes version, exercise, reps, mistakes, score, timestamps
- Precondition: Session has ended
- When: buildSessionRecord() is called
- Then: Returned object has fields: version (1), exercise, reps, mistakes[], score, startedAt, durationSec
- AND: All fields are present and populated

### AC6.2 (R6): Session record mistakes include type, time, and rep number
- Precondition: Mistakes have been detected during session
- When: buildSessionRecord() is called
- Then: Each mistake in record has { type, t (seconds), rep }
- AND: t is relative to session start (seconds elapsed)
- AND: rep is the rep number when the mistake occurred

### AC6.3 (R6): onSessionEnd callback is invoked with the session record
- Precondition: User clicks Stop
- When: Session ends
- Then: onSessionEnd(record) is called (if callback provided)
- AND: Callback receives the complete SessionRecord object

## Non-Functional Requirements

### NF1: Rep Detection Accuracy
- Rep counter detects 10+ reps per session with zero false counts
- Rep is counted exactly once at the bottom of the rep

### NF2: Mistake Detection Coverage
- Mistake Detector catches 80%+ of common form breaks (shallow reps, too fast)

### NF3: Voice Feedback Latency
- Voice cue is queued within 100ms of mistake detection
- Speech synthesis latency is handled by the browser (typically 50–300ms)

### NF4: Privacy
- No video or image data leaves the client
- Only numerical pose data and session records are stored locally
- Session records are numbers only: exercise, reps, mistakes, score, timestamps

### NF5: Browser Compatibility
- Primary target: Chrome (MediaPipe best support)
- Fallback: Firefox, Safari (with graceful degradation)
- Voice synthesis requires Web Speech API support (all modern browsers)

### NF6: Performance
- UI updates every 4 frames (not every frame) to reduce React re-renders
- Pose detection runs at video FPS (~30fps on most devices)
- Canvas drawing does not block the UI thread

## Glossary

| Term | Definition |
|------|-----------|
| Rep | One complete cycle of an exercise (e.g., down and up for a squat) |
| Phase | The current stage of a rep (standing, descending, bottom, ascending) |
| Mistake | A form break detected during a rep (shallow, tooFast, outOfFrame) |
| Scored Mistake | A mistake that counts against the form score (shallow, tooFast) |
| Unscored Mistake | A mistake that is logged but does not affect score (outOfFrame) |
| Session Record | JSON object containing exercise, reps, mistakes, score, and timestamps |
| Vision Engine | Browser-side pose detection using MediaPipe and camera |
| Mistake Detector | Module that identifies form breaks and generates coaching cues |
| Voice Coach | Module that speaks cues using Web Speech API |
| Form Score | Integer 0–100 representing session quality based on mistakes |
