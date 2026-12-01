# Exercise Library Requirements

## Overview

Add three home-workout exercises to RepRepo: two rep-based (Lunges, Crunches) and one timed hold (Plank). The rep-based exercises reuse the existing rep counter; the hold exercise uses a new hold timer and fault detector.

## Functional Requirements

### R1: Lunges Exercise Config
Add a new EXERCISE_CONFIGS entry:
- Key: `"lunge"`
- Label: `"Lunges"`
- Joints: left `[23, 25, 27]`, right `[24, 26, 28]` (hip, knee, ankle)
- Angles: startAngle 160, bottomAngle 100, baselineAngle 170
- Uses existing rep counter with these angle thresholds

### R2: Crunches Exercise Config
Add a new EXERCISE_CONFIGS entry:
- Key: `"crunch"`
- Label: `"Crunches"`
- Joints: left `[11, 23, 25]`, right `[12, 24, 26]` (shoulder, hip, knee)
- Angles: startAngle 120, bottomAngle 100, baselineAngle 130
- Notes: Lying on back with knees bent; hip angle ~130° at rest, drops to ~100° at top of crunch
- Uses existing rep counter with these angle thresholds

### R3: Plank Exercise Config
Add a new EXERCISE_CONFIGS entry:
- Key: `"plank"`
- Label: `"Plank"`
- Mode: `"hold"` (new field; missing/null means "reps" for existing entries)
- Joints: left `[11, 23, 27]`, right `[12, 24, 28]` (shoulder, hip, ankle)
- Angle: straightAngle 160 (target body-line angle for horizontal plank)

### R4: Plank Pose Analysis (`src/vision/holdAnalysis.js`)
Create new module `analyzePlankPose(landmarks, config)`:
- Input: landmarks array (MediaPipe pose), exercise config with straightAngle
- Output: object or null
  - Return null if landmarks has fewer than 29 points
  - `isVisible`: true if all three points (shoulder, hip, ankle) have visibility >= 0.5
  - `side`: `"left"` or `"right"` (pick more visible side)
  - `bodyAngle`: angle at hip (rounded to integer)
  - `inPosition`: visible and body line is roughly horizontal (abs(dy)/abs(dx) <= 0.6)
  - `fault`: null when bodyAngle >= straightAngle; otherwise `"sag"` (hip below line) or `"pike"` (hip above line)
  - `holding`: true when inPosition and fault is null
  - `posture`: `"bottom"` when holding, `"partial"` when inPosition with fault, `"unknown"` otherwise
  - `depthPercent`: alignment from 0 at 140° to 100 at 180°, clamped 0..100

### R5: Hold Timer (`src/vision/holdAnalysis.js`)
Create `createHoldTimer()` returning `{update(data, now) -> {holdMs, holding}, reset()}`:
- `update(data, now)`: data is the result from analyzePlankPose
  - Accumulates time (in milliseconds) only while data.holding is true on consecutive frames
  - Any non-holding frame pauses accumulation; resumes when holding returns
  - holdMs never decreases
  - Returns object with current holdMs and boolean holding
- `reset()`: zeros holdMs, resets internal state

### R6: Coach Cues for Rep Exercises
Extend CUES in `src/coach/mistakeDetector.js`:
- Lunges:
  - shallow: `"Drop your back knee closer to the floor."`
  - tooFast: `"Slow down. Control each lunge."`
- Crunches:
  - shallow: `"Lift your shoulders higher off the floor."`
  - tooFast: `"Slow down. Squeeze at the top."`

### R7: Hold Detector (`src/coach/holdDetector.js`)
Create new module `createHoldDetector({faultMs = 1000, outOfFrameMs = 1500})`:
- Monitors plank data and reports form faults as scoring events
- `update(plankData, now) -> event | null`
  - event: `{type, cue, scored, label}` or null
  - Fault types: `"sag"` (hips sagging), `"pike"` (hips too high)
  - Each fault episode produces one scored event when it lasts >= faultMs
  - Same fault is never reported twice in one episode; new episode only after fault clears
  - Cues:
    - sag: `"Lift your hips. Keep a straight line from head to heels."`
    - pike: `"Lower your hips. Keep a straight line from head to heels."`
  - Hidden joints for outOfFrameMs trigger unscored outOfFrame event once (reuses existing message)

### R8: Scoring Update (`src/coach/scoring.js`)
Update `computeFormScore(mistakes)`:
- Existing: subtract 5 for each shallow, tooFast
- New: subtract 5 for each sag, pike (hold exercise faults)
- outOfFrame costs 0 (guidance only)
- Clamp result to [0, 100]

### R9: Session Record Update (`src/coach/session.js`)
Extend SessionRecord schema:
- Add field `holdSec`: integer seconds held (0 for rep exercises)
- For plank: reps is 0, holdSec contains the hold duration
- For lunges/crunches: reps is populated, holdSec is 0
- version remains 1

### R10: Vision Engine Exports
Update `src/vision/index.js` exports:
- Export `analyzePlankPose` from holdAnalysis.js
- Export `createHoldTimer` from holdAnalysis.js

### R11: UI Integration (manual task for Caleb)
Coach interface switches behavior based on exercise config:
- Rep-based exercises: use analyzeExercisePose, createRepCounter, createMistakeDetector
- Hold exercises (mode: "hold"): use analyzePlankPose, createHoldTimer, createHoldDetector
- Live and summary panels show:
  - Rep exercises: rep count
  - Hold exercises: seconds held
- Setup tips for lunges, crunches, plank

## Data Privacy & Constraints

- No video, images, or pose coordinates stored; only numerical results
- Session records store exercise, reps/holdSec, mistake list, score, timestamp, duration
- Local-first; Git version history builds training log

## Success Criteria

1. All three exercises configurable and deployable
2. Plank analysis correctly detects body-line angle, horizontal alignment, and faults
3. Hold timer accumulates time only during holding; never decreases
4. Hold detector reports one event per fault episode
5. Form score correctly reflects all 4 mistake types (shallow, tooFast, sag, pike)
6. Session records distinguish between reps and holdSec
7. Property tests validate hold timer, fault detection, and score bounds
