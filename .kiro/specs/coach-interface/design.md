# Design Document

## Overview

The Coach Interface is built on the **Hook + Component + Utility Functions** pattern:

- **useCoachSession** (hook): Core state machine that orchestrates the session lifecycle
- **Components** (StartPanel, LivePanel, SummaryPanel): React UI that renders state and handles user input
- **Utility Functions** (mistakeDetector, voiceCoach, scoring, session): Pure functions and factories that compute logic without React state

Data flows **downward** as props and **upward** as callbacks. No global state or event emitters.

```
useCoachSession (session state machine)
  ├── videoRef, canvasRef (camera stream, overlay canvas)
  ├── Vision Engine integration (landmark detection + pose analysis)
  ├── repCounter (rep tracking)
  ├── mistakeDetector (form faults)
  ├── voiceCoach (speech synthesis)
  └── UI State: status, countdown, live, lastCue, summary
      └── Components render state and call callbacks
          ├── StartPanel (exercise selection)
          ├── LivePanel (rep counter, form metrics)
          └── SummaryPanel (results)
```

## Architecture

### State Machine: useCoachSession

**States:** `idle` → `countdown` → `active` → `summary` → `idle`

| State | Meaning | Allowed Transitions |
|-------|---------|-------------------|
| **idle** | No session in progress; engine is initialized | → countdown (start click) |
| **countdown** | 3-second timer before rep tracking begins | → active (timer done) OR → idle (stop click) |
| **active** | Rep counting and mistake detection run | → summary (stop click) |
| **summary** | Results are displayed | → idle (back to start click) |

**Key State Values:**

- `engine`: 'loading' \| 'ready' \| 'error' — MediaPipe and camera health
- `status`: 'idle' \| 'countdown' \| 'active' \| 'summary' — session phase
- `countdown`: integer 0–3 — seconds remaining before active
- `live`: { reps, phase, primaryAngle, depthPercent, isVisible } — current rep metrics
- `lastCue`: { type, cue, label } — most recent voice feedback (or null)
- `elapsedSec`: integer — elapsed time in active state
- `summary`: SessionRecord — session results (or null if not done)

### Camera and MediaPipe Initialization

**Lifetime:**
- Runs once on component mount
- Errors block the Start button (engine = 'error')
- Cleanup on unmount (stop detection, close landmarker, stop stream)

**Contract:** Vision Engine provides:
- `initializePoseLandmarker()` → MediaPipe landmarker instance
- `startPoseDetection(landmarker, videoEl, callback)` → callback(landmarks) every frame
- `analyzeExercisePose(landmarks, exerciseName)` → `{ isVisible, primaryAngle, ... }`
- `drawPoseOverlay(canvas, video, landmarks, data)` → (no return, draws skeleton)

### Session Record Handoff

When the user clicks Stop:

1. `useCoachSession.stop()` is called
2. Session is frozen (status = 'summary')
3. Final rep count and mistakes are collected
4. `buildSessionRecord()` creates the record
5. `onSessionEnd(record)` callback is invoked
6. Progress Memory (Tracy) receives the record for saving/committing

## Components and Interfaces

### StartPanel Component

**Props:**
- `exercise` (string) — selected exercise name
- `onExerciseChange(name)` — called when user picks a different exercise
- `onStart()` — called when "Start session" clicked
- `engine` ('loading' | 'ready' | 'error')
- `engineError` (string | null)
- `isVisible` (boolean) — skeleton is in frame

**Renders:**
- Exercise picker buttons (from EXERCISE_CONFIGS)
- Setup tips for selected exercise
- Readiness checklist (camera ready, in frame, sound on)
- Error message (if engine error)
- Start button (disabled unless engine ready)

### LivePanel Component

**Props:**
- `reps` (number) — reps completed
- `phase` ('standing' | 'descending' | ...) — current rep phase
- `primaryAngle` (number | null) — knee or elbow angle (degrees)
- `depthPercent` (number) — how far down the rep is (0–100)
- `isVisible` (boolean) — skeleton visible
- `lastCue` ({ type, cue, label } | null) — last voice feedback
- `elapsedSec` (number) — time elapsed
- `onStop()` — called when user clicks Stop

**Renders:**
- Video + canvas overlay (from videoRef, canvasRef)
- Rep counter, phase indicator
- Primary angle and depth metrics
- Last spoken cue (if any)
- Elapsed time
- Stop button

### SummaryPanel Component

**Props:**
- `exercise` (string) — exercise name
- `reps` (number) — total reps
- `mistakes` (array) — { type, t, rep }
- `score` (number) — form score 0–100
- `durationSec` (number) — session length
- `startedAt` (string ISO 8601) — when session started
- `onBackToStart()` — called when user clicks "Back to Start"

**Renders:**
- Session title (exercise)
- Reps completed
- Mistakes by type (e.g., "2 partial reps, 1 rushed rep")
- Form score (large, prominent)
- Elapsed time and date/time started
- "Back to Start" button

## Data Models

### SessionRecord Schema

```javascript
{
  version: 1,
  exercise: 'squat',
  reps: 15,
  mistakes: [
    { type: 'shallow', t: 12.3, rep: 5 },
    { type: 'tooFast', t: 28.1, rep: 10 }
  ],
  score: 92,
  startedAt: '2024-11-30T14:22:00Z',
  durationSec: 180
}
```

### Live State Model

```javascript
{
  reps: 15,
  phase: 'descending',
  primaryAngle: 85,
  depthPercent: 60,
  isVisible: true
}
```

### Voice Event Model

```javascript
{
  type: 'shallow' | 'tooFast' | 'outOfFrame',
  cue: 'Go deeper...',           // spoken feedback
  scored: true | false,          // counts against form score
  label: 'Partial rep'           // human-readable category
}
```

## Module Contracts

### createRepCounter(options)

**Input:** `{ startAngle?, bottomAngle? }`

**Output:** `{ update(data) → { phase, reps, justCompletedRep } }`

**Behavior:**
- Tracks rep phases: standing → descending → bottom → ascending → standing
- Counts each time a rep completes (returns to standing after reaching bottom)
- Phase and justCompletedRep are used by Mistake Detector to flag form breaks

### createMistakeDetector(options)

**Input:** `{ exercise?, startAngle?, attemptMargin?, minRepMs?, outOfFrameMs? }`

**Output:** `{ update(data, repState, now) → event | null }`

**Behavior:**
- Watches rep phase changes to flag form breaks
- **shallow:** rep came back up before reaching bottom
- **tooFast:** rep completed faster than minRepMs (default 1000ms)
- **outOfFrame:** skeleton hidden for outOfFrameMs (default 1500ms)
- Scored events (shallow, tooFast) count against form score
- Unscored events (outOfFrame) are guidance only

### createVoiceCoach(options)

**Input:** `{ now?: () => number, speech?: SpeechSynthesis, makeUtterance?: (text) => SpeechSynthesisUtterance }` (optional for testing)

**Output:** `{ say(text) → boolean, cancel() → void }`

**Behavior:**
- `say(text)`: uses `window.speechSynthesis.speak()` to synthesize and play audio
  - Cancels any line still speaking before starting a new one
  - Enforces 5-second cooldown: won't speak any line until 5 seconds have passed since last speech started
  - Enforces 15-second repeat prevention: the same text may not be spoken again within 15 seconds
  - Always speaks the first line, even if it comes within 5 seconds of initialization
  - Different cues only need the 5-second cooldown
  - Returns `true` if speech started, `false` if skipped (cooldown or repeat)
  - If skipped, does NOT queue the speech
- `cancel()`: calls `window.speechSynthesis.cancel()` to silence pending cues
- `now` parameter: injected clock for testing (default: `performance.now`)
- `speech` parameter: injected SpeechSynthesis instance for testing (default: `window.speechSynthesis`)
- `makeUtterance` parameter: injected factory for creating utterances for testing (default: `(t) => new SpeechSynthesisUtterance(t)`)

### computeFormScore(mistakes)

**Input:** `mistakes` array of `{ type: 'shallow' | 'tooFast', ... }`

**Output:** integer 0–100

**Algorithm:**
```
score = 100
for each mistake in mistakes:
  if mistake.type === 'shallow':
    score -= 5    // penalty per shallow rep
  if mistake.type === 'tooFast':
    score -= 5    // penalty per rushed rep
score = max(0, min(100, score))  // clamp to [0, 100]
```

**Notes:**
- Both shallow and tooFast mistakes have equal penalty: 5 points each
- outOfFrame mistakes are never included in the mistakes list
- Result is always an integer in [0, 100]

### buildSessionRecord(params)

**Input:** `{ exercise, reps, mistakes, score, startedAt, durationSec }`

**Output:** SessionRecord object (JSON-serializable)

**Behavior:**
- Validates that all fields are present
- Formats mistakes with relative time (t in seconds) and rep number
- startedAt is ISO 8601 string
- Output is passed to onSessionEnd callback

## Per-Frame Data Flow

During active state, Vision Engine fires onFrame callback every ~30ms:

```
Vision Engine onFrame(landmarks)
  ↓
analyzeExercisePose(landmarks, exerciseName)
  ↓ { isVisible, primaryAngle, depthPercent, ... }
  ↓
drawPoseOverlay(canvas, video, landmarks, data)  [canvas render]
  ↓
repCounter.update(data)
  ↓ { phase, reps, justCompletedRep }
  ↓
mistakeDetector.update(data, repState, now)
  ↓ event (or null)
  ↓
voiceCoach.say(event.cue)  [speech synthesis queued]
  ↓
setLive({ reps, phase, primaryAngle, depthPercent, isVisible })  [React update]
```

**Performance:** UI updates every 4 frames (not every frame) to reduce React re-renders. Pose detection and rep counting run every frame.

## Styling

All colors, spacing, and fonts use CSS variables from `src/index.css`:
- Colors: `var(--bolt)`, `var(--text)`, `var(--bg)`, etc.
- Spacing: `var(--gap)`, `var(--pad)`, etc.
- Radius: `var(--radius)`

Component styles are scoped in `src/coach/coach.css` and component files. No utility classes; semantic CSS only.

## Error Handling

| Error | Location | Recovery |
|-------|----------|----------|
| Camera not allowed | useCoachSession init | Show error message; disable Start button |
| MediaPipe load fails | useCoachSession init | Show error message; disable Start button |
| Speech synthesis unavailable | createVoiceCoach | Log warning; say() returns false (no-op) |
| Session stops during active | useCoachSession | Freeze rep count; build summary from current state |

## Correctness Properties

The Coach Interface must satisfy these properties to meet acceptance criteria:

### Property 1: Rep Counting Correctness

**Validates: Requirements NF1**

- Rep counter detects 10+ reps with zero false counts
- Rep is counted exactly once per complete cycle (down and up to bottom)
- No rep is counted before the bottom angle is reached

### Property 2: Mistake Detection Accuracy

**Validates: Requirements NF2**

- Shallow mistakes are flagged when rep doesn't reach bottom
- TooFast mistakes are flagged when rep completes in < minRepMs
- OutOfFrame mistakes are flagged after outOfFrameMs of hidden joints
- Each mistake type generates the correct voice cue

### Property 3: Scoring Determinism

**Validates: Requirements R4, AC4.1, AC4.2, AC4.3**

- Form score is deterministic (same mistakes always produce same score)
- Score is in [0, 100] for any mistake count
- Shallow and tooFast mistakes have correct penalty weights

### Property 4: Session Lifecycle Integrity

**Validates: Requirements R2, AC2.3, R6, AC6.3**

- Session transitions follow the state machine (no invalid transitions)
- Session record is built correctly at end
- onSessionEnd callback is invoked exactly once per session
