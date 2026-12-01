# Exercise Library Design

## Architecture Overview

Extends RepRepo to support both rep-based and hold-based exercises. Rep-based exercises (lunges, crunches) reuse the existing rep counter logic; hold exercises (plank) use new hold timer and fault detector modules.

```
EXERCISE_CONFIGS (src/vision/exerciseAnalysis.js)
├── squat, pushup, curl (existing)
├── lunge, crunch (new: rep-based, mode omitted)
└── plank (new: hold-based, mode: "hold")

Vision Engine (src/vision/)
├── analyzeExercisePose() → rep-based pose data
├── holdAnalysis.js (new)
│   ├── analyzePlankPose() → hold-based pose data
│   └── createHoldTimer() → accumulates hold time
└── [repCounter unchanged]

Coach Interface (src/coach/)
├── mistakeDetector.js (extended with lunge/crunch cues)
├── holdDetector.js (new: fault detection for holds)
├── scoring.js (extended: sag/pike faults cost 5 points)
├── session.js (extended: holdSec field)
└── useCoachSession (future: routes based on exercise mode)
```

## Module: holdAnalysis.js

**Location:** `src/vision/holdAnalysis.js` (new)

**Purpose:** Plank-specific pose analysis and hold time accumulation.

### analyzePlankPose(landmarks, config)

Analyzes a plank pose by picking the more visible side and computing body-line angle.

**Algorithm:**
1. Return null if landmarks.length < 29
2. Extract three points per side (shoulder, hip, ankle) from config.leftJoints and config.rightJoints
3. Pick side with higher average visibility
4. If ANY of the three points has visibility < 0.5, return { isVisible: false, side, bodyAngle: null, inPosition: false, fault: null, holding: false, posture: 'unknown', depthPercent: 0 }
5. Compute angle at hip (middle joint)
6. Compute horizontal alignment: abs(dy)/abs(dx) where dy = ankle.y - shoulder.y, dx = ankle.x - shoulder.x
7. Set inPosition = visible and alignment <= 0.6
8. Set fault based on angle:
   - null if bodyAngle >= straightAngle
   - Determine if hip is above or below the shoulder-ankle line:
     - If ankle.x === shoulder.x: "sag" if hip.y > (shoulder.y + ankle.y) / 2, else "pike"
     - Else: lineY = shoulder.y + (ankle.y - shoulder.y) * (hip.x - shoulder.x) / (ankle.x - shoulder.x); "sag" if hip.y > lineY, else "pike"
9. Set holding = inPosition and fault is null
10. Set posture based on holding state
11. Compute depthPercent from 140° (0%) to 180° (100%)

**Data Contract:**
```javascript
{
  isVisible: boolean,
  side: "left" | "right",
  bodyAngle: number,        // rounded
  inPosition: boolean,      // visible and roughly horizontal
  fault: null | "sag" | "pike",
  holding: boolean,
  posture: "bottom" | "partial" | "unknown",
  depthPercent: number      // 0–100
}
```

### createHoldTimer()

Tracks cumulative hold time, pausing and resuming on frame-by-frame visibility.

**State:**
- holdMs: accumulated time (never decreases)
- lastNow: performance timestamp from previous frame
- lastHolding: holding state from previous frame

**Algorithm:**
- On each update(data, now):
  - If data.holding is true and lastHolding is true: add (now - lastNow) to holdMs
  - If data.holding is false: do not update holdMs (paused)
  - Update lastNow and lastHolding for next frame
  - Return { holdMs, holding: data.holding }
- On reset(): zero holdMs, clear state

**Key Property:** holdMs is monotonically non-decreasing; it only grows when holding is true on consecutive frames.

## Module: holdDetector.js

**Location:** `src/coach/holdDetector.js` (new)

**Purpose:** Detects and reports form faults during plank holds.

### createHoldDetector(options)

Monitors plank data for fault episodes. Each distinct fault (sag or pike) is reported once per episode; a new episode begins only after the fault clears.

**Options:**
- faultMs: minimum fault duration to trigger a scored event (default 1000)
- outOfFrameMs: minimum visibility loss to trigger guidance (default 1500)

**State:**
- currentFault: null or { type: "sag" | "pike", startedAt: number }
- faultReported: boolean (true if current fault has been reported)
- hiddenSince: timestamp or null
- outOfFrameReported: boolean

**Algorithm on update(plankData, now):**
1. If plankData is null or isVisible is false:
   - Set hiddenSince = now (if first frame of hiding)
   - If not outOfFrameReported and (now - hiddenSince) >= outOfFrameMs, return outOfFrame event and set outOfFrameReported
   - Return null
2. If plankData.isVisible is true:
   - Clear hiddenSince, outOfFrameReported
   - If plankData.fault is null and currentFault was not null:
     - Clear currentFault, faultReported (fault episode ended)
   - If plankData.fault is not null:
     - If not currently tracking this fault: set currentFault = { type, startedAt: now }, faultReported = false
     - If faultReported is false and (now - currentFault.startedAt) >= faultMs:
       - Set faultReported = true
       - Return scored event with cue for the fault type
   - Return null

**Events Returned:**
- outOfFrame (unscored): "Step back so I can see your whole body."
- sag (scored): "Lift your hips. Keep a straight line from head to heels."
- pike (scored): "Lower your hips. Keep a straight line from head to heels."

## Changes to Existing Modules

### src/vision/exerciseAnalysis.js
Add three entries to EXERCISE_CONFIGS:
```javascript
{
  lunge: { label: "Lunges", leftJoints: [23, 25, 27], rightJoints: [24, 26, 28], startAngle: 160, bottomAngle: 100, baselineAngle: 170 },
  crunch: { label: "Crunches", leftJoints: [11, 23, 25], rightJoints: [12, 24, 26], startAngle: 120, bottomAngle: 100, baselineAngle: 130 },
  plank: { label: "Plank", mode: "hold", leftJoints: [11, 23, 27], rightJoints: [12, 24, 28], straightAngle: 160 }
}
```

No changes to analyzeExercisePose(); it ignores mode and straightAngle.

### src/vision/index.js
Export new functions:
```javascript
export { analyzePlankPose, createHoldTimer } from './holdAnalysis.js'
```

### src/coach/mistakeDetector.js
Extend CUES object:
```javascript
{
  ...existing,
  lunge: {
    shallow: 'Drop your back knee closer to the floor.',
    tooFast: 'Slow down. Control each lunge.',
  },
  crunch: {
    shallow: 'Lift your shoulders higher off the floor.',
    tooFast: 'Slow down. Squeeze at the top.',
  },
}
```

Extend MISTAKE_LABELS:
```javascript
{
  ...existing,
  sag: 'Hips sagging',
  pike: 'Hips too high',
}
```

### src/coach/scoring.js
Update computeFormScore():
```javascript
for (const mistake of mistakes) {
  if (['shallow', 'tooFast', 'sag', 'pike'].includes(mistake.type)) {
    score -= 5
  }
}
```

### src/coach/session.js
Update buildSessionRecord():
- Accept holdSec in input
- Include holdSec in returned record (default 0)
- Update SessionRecord JSDoc

## Testing Strategy

Property-based tests using node:test and fast-check validate:

1. **Hold Timer:** holdMs never decreases; never grows when holding is false
2. **Plank Analysis:** fault is null iff bodyAngle >= straightAngle
3. **Hold Detector:** one event per fault episode; no double-reporting
4. **Score Bounds:** score stays in [0, 100]; each scored mistake costs exactly 5 points

## Future Integration (Caleb's Task)

useCoachSession will check config.mode:
- "reps" (default/omitted): analyzeExercisePose, createRepCounter, createMistakeDetector
- "hold": analyzePlankPose, createHoldTimer, createHoldDetector
- Live/summary UI switches between rep count and seconds held
- Exercise selection panel gains setup tips for three new exercises
