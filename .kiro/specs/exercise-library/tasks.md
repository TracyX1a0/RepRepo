# Exercise Library Tasks

## Implementation Tasks

### E1: Lunge Config
Add lunge entry to EXERCISE_CONFIGS in `src/vision/exerciseAnalysis.js`:
- Key: "lunge", Label: "Lunges"
- Joints: left [23, 25, 27], right [24, 26, 28]
- Angles: startAngle 160, bottomAngle 100, baselineAngle 170
- Task type: config addition (no logic changes)

### E2: Crunch Config
Add crunch entry to EXERCISE_CONFIGS in `src/vision/exerciseAnalysis.js`:
- Key: "crunch", Label: "Crunches"
- Joints: left [11, 23, 25], right [12, 24, 26]
- Angles: startAngle 120, bottomAngle 100, baselineAngle 130
- Task type: config addition (no logic changes)

### E3: Plank Config
Add plank entry to EXERCISE_CONFIGS in `src/vision/exerciseAnalysis.js`:
- Key: "plank", Label: "Plank"
- Mode: "hold" (new field for hold-based exercises)
- Joints: left [11, 23, 27], right [12, 24, 28]
- Angle: straightAngle 160
- Note: mode field distinguishes hold exercises; existing entries omit it (mode defaults to "reps")
- Task type: config addition (no logic changes)

### E4: Plank Analysis Module
Create `src/vision/holdAnalysis.js` with `analyzePlankPose(landmarks, config)`:
- Input: landmarks array, exercise config with straightAngle
- Behavior:
  - Return null if landmarks.length < 29
  - Pick more visible side (left/right)
  - If ANY of the three points has visibility < 0.5, return { isVisible: false, side, bodyAngle: null, inPosition: false, fault: null, holding: false, posture: 'unknown', depthPercent: 0 }
  - Compute body angle at hip joint
  - Compute horizontal alignment: abs(dy)/abs(dx) <= 0.6 (roughly horizontal)
  - Determine inPosition (visible and roughly horizontal)
  - Determine fault: null if angle >= straightAngle, else "sag" (hip below line) or "pike" (hip above line)
  - Set holding = inPosition and fault is null
  - Determine posture: "bottom" (holding), "partial" (inPosition with fault), "unknown"
  - Compute depthPercent: 0% at 140°, 100% at 180°, clamped 0–100
- Output: { isVisible, side, bodyAngle, inPosition, fault, holding, posture, depthPercent }

### E5: Hold Timer Module
Add `createHoldTimer()` to `src/vision/holdAnalysis.js`:
- State: holds cumulative holdMs, never decreases
- Methods:
  - update(data, now): adds (now - previousNow) to holdMs only while data.holding is true on consecutive frames
    - Returns { holdMs, holding }
  - reset(): zeros holdMs and clears state
- Key invariant: holdMs is monotonically non-decreasing
- Export from `src/vision/index.js`

### E6: Coach Cues & Hold Detector
1. Extend CUES in `src/coach/mistakeDetector.js`:
   - lunge: shallow "Drop your back knee closer to the floor.", tooFast "Slow down. Control each lunge."
   - crunch: shallow "Lift your shoulders higher off the floor.", tooFast "Slow down. Squeeze at the top."
2. Extend MISTAKE_LABELS in `src/coach/mistakeDetector.js`:
   - sag: "Hips sagging", pike: "Hips too high"
3. Create `src/coach/holdDetector.js` with `createHoldDetector({faultMs = 1000, outOfFrameMs = 1500})`:
   - Method: update(plankData, now) returns event or null
   - Behavior:
     - Reports one scored event per fault episode (sag or pike)
     - Reports unscored outOfFrame event once per visibility loss
     - Fault must last >= faultMs to trigger event
     - New episode starts only after fault clears
   - Cues: sag "Lift your hips. Keep a straight line from head to heels.", pike "Lower your hips. Keep a straight line from head to heels."

### E7: Scoring Update
Update `computeFormScore(mistakes)` in `src/coach/scoring.js`:
- Deduct 5 points for shallow, tooFast, sag, pike
- outOfFrame costs 0 (guidance only)
- Clamp result to [0, 100]

### E8: Session Record Update
Update `src/coach/session.js`:
- Add holdSec field to SessionRecord (integer seconds held)
- buildSessionRecord() accepts holdSec parameter (default 0)
- For plank: reps = 0, holdSec = hold duration
- For rep exercises: reps = count, holdSec = 0
- version remains 1

### E9: Vision Engine Exports
Update `src/vision/index.js`:
- Export analyzePlankPose from holdAnalysis.js
- Export createHoldTimer from holdAnalysis.js

## Testing Tasks

### T1: Property Tests
Create `src/vision/holdAnalysis.test.js` and `src/coach/holdDetector.test.js` using node:test + fast-check:

**Hold Timer Properties:**
- holdMs never decreases across consecutive updates
- holdMs never grows when holding is false
- holdMs grows by approximately (now - previousNow) when holding is true on consecutive frames

**Plank Analysis Properties:**
- fault is null iff bodyAngle >= straightAngle (invariant)
- isVisible is true iff all three points have visibility >= 0.5
- depthPercent is clamped to [0, 100]

**Hold Detector Properties:**
- One event per fault episode; never reports same fault twice while it persists
- New episode starts only after fault clears
- outOfFrame reported once per visibility loss >= outOfFrameMs
- Event type matches fault type (sag or pike)

**Form Score Properties:**
- score is always in [0, 100]
- Each scored mistake (shallow, tooFast, sag, pike) costs exactly 5 points
- outOfFrame does not affect score

### T2: Update Test Script
Update package.json test script: `"test": "node --test src/coach src/vision"`
- Runs all .test.js files in both directories
- Tests must pass before merging

## UI Task (Manual — Caleb)

### UI: UI Integration
Task: modify `src/coach/useCoachSession.js` and components to support hold exercises (not part of this implementation):
- Check config.mode: if "hold", use analyzePlankPose + createHoldTimer + createHoldDetector; else use existing rep logic
- Update live and summary panels to show:
  - Rep exercises: reps completed
  - Hold exercises: seconds held
- Add setup tips in exercise selection:
  - Lunges: "Step forward, lower your back knee to the ground."
  - Crunches: "Lie on your back, knees bent. Lift your shoulders."
  - Plank: "Get horizontal from head to heels. Keep your hips level."

---

## Task Checklist

- [x] E1: Add lunge config
- [x] E2: Add crunch config
- [x] E3: Add plank config (with mode: "hold")
- [x] E4: Create holdAnalysis.js with analyzePlankPose
- [x] E5: Add createHoldTimer to holdAnalysis.js
- [x] E6: Add cues/labels to mistakeDetector.js, create holdDetector.js
- [x] E7: Update scoring.js for sag/pike faults
- [x] E8: Update session.js with holdSec field
- [x] E9: Update vision/index.js exports
- [x] T1: Write property tests for hold timer, plank analysis, hold detector, score bounds
- [x] T2: Update package.json test script
- [x] UI (manual): Caleb integrates hold mode in useCoachSession + UI
