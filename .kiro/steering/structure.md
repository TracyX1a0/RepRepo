# RepRepo Structure

## Directory Layout

```
src/
├── App.jsx                    # Root component; routes between panels
├── index.css                  # CSS variables: colors, fonts, spacing, radius
├── coach/                     # Coach Interface (Caleb)
│   ├── useCoachSession.js     # Main hook; orchestrates the session lifecycle
│   ├── session.js             # Session record schema and builders
│   ├── mistakeDetector.js     # Form mistake detection
│   ├── voiceCoach.js          # Speech synthesis
│   ├── scoring.js             # Form score calculation
│   ├── coach.css              # Coach UI styles
│   └── components/
│       ├── CameraStage.jsx    # Video + canvas overlay
│       ├── StartPanel.jsx     # Exercise selection + start button
│       ├── LivePanel.jsx      # Rep counter, time, form metrics
│       └── SummaryPanel.jsx   # Session results
└── vision/                    # Vision Engine (Affan)
    ├── index.js               # Public exports
    ├── poseDetection.js       # MediaPipe setup and frame loop
    ├── squatAnalysis.js       # Angle calculations
    ├── exerciseAnalysis.js    # Exercise configs and pose data extraction
    ├── repCounter.js          # Rep phase tracking and counting
    └── poseOverlay.js         # Canvas drawing

(src/memory/ — Progress Memory, Tracy — not yet implemented)
```

## Module Boundaries

### Vision Engine (`src/vision/`) — Affan

**Responsibility:** pose tracking and exercise analysis.

**Input:** video stream from browser camera.

**Output:** per-frame landmarks, angles, depth, visibility, rep phase and count.

**Contract:**
- `initializePoseLandmarker()` → MediaPipe landmarker instance
- `startPoseDetection(landmarker, videoEl, callback)` → callback fired each frame with landmarks
- `analyzeExercisePose(landmarks, exerciseName)` → `{isVisible, side, primaryAngle, posture, depthPercent}`
- `createRepCounter(config)` → `{update(data) → {phase, reps, justCompletedRep}}`
- `drawPoseOverlay(canvas, video, landmarks, data)` → no return; draws skeleton

**Rules:**
- Functions are pure; no component state.
- Keep modules focused on one job; split a file when it mixes concerns.
- Exercise configs live in `exerciseAnalysis.js`; add new exercises there.

### Coach Interface (`src/coach/`) — Caleb

**Responsibility:** session orchestration, UI, and coaching feedback.

**Input:** user clicks (start, stop), live pose data from Vision Engine.

**Output:** spoken cues, session record when done.

**Main Hook:** `useCoachSession({ exercise, onSessionEnd })`
- Manages session lifecycle: idle → countdown → active → summary
- Runs the per-frame loop, feeding Vision Engine data to mistake detection
- Calls `onSessionEnd(record)` when user stops (Progress Memory picks it up)

**Session Record Schema** (`src/coach/session.js`):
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

**Mistake Types:**
- `shallow` — rep didn't reach full depth
- `tooFast` — rep completed too quickly
- `outOfFrame` — joints hidden > 1.5 seconds

**Rules:**
- No global state; all session data flows through `useCoachSession` state.
- Modules talk via function calls: `createMistakeDetector()` returns object with `update(data, repState, now)`.
- Voice cues are queued; speech synthesis handles them.

### Progress Memory (`src/memory/`) — Tracy (Not Yet Built)

**Responsibility:** save session records and commit them to Git.

**Expected Contract:**
- `onSessionEnd(record)` callback receives the SessionRecord from Coach
- Saves `record` as JSON: `sessions/<timestamp>-<exercise>.json`
- Commits to Git with message: "Add session: 15 reps squat, score 92"

**Session Ownership:**
- Records are owned by the user; stored locally in the repo.
- No upload, no cloud, no external service.

## Data Flow

```
Camera
  ↓
Vision Engine (poseDetection)
  ↓ [landmarks, angles, depth, visibility every frame]
  ↓
useCoachSession (frame loop)
  ├→ drawPoseOverlay (canvas)
  ├→ createRepCounter.update() → repState {phase, reps, justCompletedRep}
  ├→ createMistakeDetector.update(data, repState, now) → event {type, cue, scored}
  ├→ voiceCoach.say(event.cue)
  └→ [UI state: live.reps, live.phase, lastCue, etc.]
  ↓ [when user stops]
  ↓
buildSessionRecord() → SessionRecord
  ↓
onSessionEnd(record)
  ↓
Progress Memory (Tracy) → save + commit
```

## File Size Constraint

Keep modules focused on one primary responsibility. If a file mixes concerns (e.g., pose detection + mistake flagging, or UI rendering + session logic), split it into separate files. This applies to:
- `.js` files with functions
- `.jsx` components
- Utility helpers

**Why:** Focused modules are easier to test, understand, and modify. If a file feels like it's doing too much, refactor it into smaller, single-purpose pieces.

## Coding Rules

1. **Pure functions over side effects.** Use `useCallback` and `useRef` in hooks to manage state; keep helpers pure.
2. **No global state.** Pass data as function arguments and React props.
3. **Plain CSS variables.** All colors and spacing from `src/index.css`; no hardcoded values.
4. **Short, focused components.** One responsibility per component; pass data down, callbacks up.
5. **High-resolution timing.** Use `performance.now()` for rep detection, not `Date.now()`.
