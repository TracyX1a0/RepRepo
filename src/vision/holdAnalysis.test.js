import { test } from 'node:test'
import * as assert from 'node:assert'
import fc from 'fast-check'
import { analyzePlankPose, createHoldTimer } from './holdAnalysis.js'

// ============================================================================
// Helper: Build test landmarks as array of 33 points
// ============================================================================

function buildLandmarks(config = {}) {
  const landmarks = Array(33).fill(null).map(() => ({
    x: 0,
    y: 0,
    visibility: 1,
  }))

  // Set specific points as requested
  const {
    leftShoulder = { x: 0, y: 0, visibility: 1 },
    leftHip = { x: 1, y: 2, visibility: 1 },
    leftAnkle = { x: 2, y: 4, visibility: 1 },
    rightShoulder = { x: 0, y: 0, visibility: 1 },
    rightHip = { x: 1, y: 2, visibility: 1 },
    rightAnkle = { x: 2, y: 4, visibility: 1 },
  } = config

  landmarks[11] = leftShoulder
  landmarks[23] = leftHip
  landmarks[27] = leftAnkle
  landmarks[12] = rightShoulder
  landmarks[24] = rightHip
  landmarks[28] = rightAnkle

  return landmarks
}

// ============================================================================
// Hold Timer Property Tests
// ============================================================================

test('holdTimer: holdMs never decreases across updates', () => {
  fc.assert(
    fc.property(
      fc.array(fc.boolean(), { minLength: 10, maxLength: 100 }),
      (holdingSequence) => {
        const timer = createHoldTimer()
        let prevHoldMs = 0

        for (let i = 0; i < holdingSequence.length; i++) {
          const result = timer.update({ holding: holdingSequence[i] }, 1000 + i * 100)
          assert.ok(
            result.holdMs >= prevHoldMs,
            `holdMs decreased from ${prevHoldMs} to ${result.holdMs}`
          )
          prevHoldMs = result.holdMs
        }
      }
    ),
    { numRuns: 50 }
  )
})

test('holdTimer: holdMs never grows when holding is false', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constant(false), { minLength: 5, maxLength: 50 }),
      (falseSequence) => {
        const timer = createHoldTimer()

        for (let i = 0; i < falseSequence.length; i++) {
          const result = timer.update({ holding: false }, 1000 + i * 100)
          assert.strictEqual(result.holdMs, 0, 'holdMs should remain 0 when holding is false')
        }
      }
    ),
    { numRuns: 50 }
  )
})

test('holdTimer: holdMs grows by approximately (now - previousNow) when holding is true consecutively', () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 10, max: 100 }), { minLength: 5, maxLength: 20 }),
      (intervals) => {
        const timer = createHoldTimer()
        let now = 1000
        let totalExpected = 0

        for (let i = 0; i < intervals.length; i++) {
          now += intervals[i]
          const result = timer.update({ holding: true }, now)

          if (i === 0) {
            // First frame with holding=true contributes nothing (no previous frame)
            assert.strictEqual(result.holdMs, 0)
          } else {
            // Subsequent frames should accumulate
            totalExpected += intervals[i]
            assert.strictEqual(
              result.holdMs,
              totalExpected,
              `After ${i + 1} frames, expected ${totalExpected}ms, got ${result.holdMs}ms`
            )
          }
        }
      }
    ),
    { numRuns: 50 }
  )
})

test('holdTimer: handles null/undefined data as not holding', () => {
  const timer = createHoldTimer()

  // Start with data present and holding
  timer.update({ holding: true }, 1000)
  let result = timer.update({ holding: true }, 1100)
  assert.strictEqual(result.holdMs, 100, 'Should accumulate with two holding frames')

  // Update with null data
  result = timer.update(null, 1200)
  assert.strictEqual(result.holdMs, 100, 'holdMs should not grow when data is null')
  assert.strictEqual(result.holding, false, 'holding should be false when data is null')

  // Update with undefined data
  result = timer.update(undefined, 1300)
  assert.strictEqual(result.holdMs, 100, 'holdMs should not grow when data is undefined')
  assert.strictEqual(result.holding, false, 'holding should be false when data is undefined')

  // Resume with holding
  result = timer.update({ holding: true }, 1400)
  assert.strictEqual(result.holdMs, 100, 'First frame after null should not accumulate')

  result = timer.update({ holding: true }, 1500)
  assert.strictEqual(result.holdMs, 200, 'Should resume accumulating after data returns')
})

test('holdTimer: reset clears all state', () => {
  const timer = createHoldTimer()

  // Accumulate some time
  timer.update({ holding: true }, 1000)
  timer.update({ holding: true }, 1100)
  const afterAccum = timer.update({ holding: true }, 1200)
  assert.strictEqual(afterAccum.holdMs, 200)

  // Reset
  timer.reset()

  // After reset, holding false should keep it at 0
  let result = timer.update({ holding: false }, 1300)
  assert.strictEqual(result.holdMs, 0, 'holdMs should be 0 after reset')

  // And starting to hold again should not carry over previous time
  result = timer.update({ holding: true }, 1400)
  assert.strictEqual(result.holdMs, 0, 'First frame of holding after reset should have 0 holdMs')

  result = timer.update({ holding: true }, 1500)
  assert.strictEqual(result.holdMs, 100, 'Second frame should accumulate properly after reset')
})

// ============================================================================
// Plank Analysis Property Tests
// ============================================================================

test('analyzePlankPose: returns null if landmarks.length < 29', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 28 }), (count) => {
      const landmarks = Array(count).fill({ x: 0, y: 0, visibility: 1 })
      const config = {
        leftJoints: [11, 23, 27],
        rightJoints: [12, 24, 28],
        straightAngle: 160,
      }
      const result = analyzePlankPose(landmarks, config)
      assert.strictEqual(result, null, `Should return null for ${count} landmarks`)
    }),
    { numRuns: 50 }
  )
})

test('analyzePlankPose: fault is null iff bodyAngle >= straightAngle', () => {
  const config = {
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  }

  // Test with bodyAngle >= straightAngle (fault should be null)
  const landmarks1 = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 1 },
    leftHip: { x: 1, y: 0.5, visibility: 1 },
    leftAnkle: { x: 2, y: 1, visibility: 1 },
  })
  const result1 = analyzePlankPose(landmarks1, config)
  assert.strictEqual(result1.fault, null, 'fault should be null when bodyAngle >= straightAngle')

  // Test with bodyAngle < straightAngle (fault should not be null)
  const landmarks2 = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 1 },
    leftHip: { x: 1, y: 2, visibility: 1 },
    leftAnkle: { x: 2, y: 2, visibility: 1 },
  })
  const result2 = analyzePlankPose(landmarks2, config)
  assert.ok(result2.fault !== null, 'fault should not be null when bodyAngle < straightAngle')
})

test('analyzePlankPose: isVisible is true iff all three points have visibility >= 0.5', () => {
  const config = {
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  }

  // All visible on left side
  const landmarks1 = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 1 },
    leftHip: { x: 1, y: 0.5, visibility: 1 },
    leftAnkle: { x: 2, y: 1, visibility: 1 },
    rightShoulder: { x: 0, y: 0, visibility: 0.3 },
    rightHip: { x: 1, y: 0.5, visibility: 0.3 },
    rightAnkle: { x: 2, y: 1, visibility: 0.3 },
  })
  const result1 = analyzePlankPose(landmarks1, config)
  assert.strictEqual(result1.isVisible, true, 'isVisible should be true when all points visible')

  // One point below threshold on left side
  const landmarks2 = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 1 },
    leftHip: { x: 1, y: 0.5, visibility: 0.4 },
    leftAnkle: { x: 2, y: 1, visibility: 1 },
    rightShoulder: { x: 0, y: 0, visibility: 0.3 },
    rightHip: { x: 1, y: 0.5, visibility: 0.3 },
    rightAnkle: { x: 2, y: 1, visibility: 0.3 },
  })
  const result2 = analyzePlankPose(landmarks2, config)
  assert.strictEqual(result2.isVisible, false, 'isVisible should be false when any point below 0.5')
})

test('analyzePlankPose: depthPercent is clamped to [0, 100]', () => {
  const config = {
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  }

  // Test various bodyAngles to ensure depthPercent is always [0, 100]
  for (let angle = 120; angle <= 200; angle += 10) {
    const landmarks = buildLandmarks({
      leftShoulder: { x: 0, y: 0, visibility: 1 },
      leftHip: { x: Math.cos((angle * Math.PI) / 180), y: Math.sin((angle * Math.PI) / 180), visibility: 1 },
      leftAnkle: { x: 2, y: 0, visibility: 1 },
    })
    const result = analyzePlankPose(landmarks, config)
    assert.ok(
      result.depthPercent >= 0 && result.depthPercent <= 100,
      `depthPercent ${result.depthPercent} should be in [0, 100] for angle ${angle}`
    )
  }
})

test('analyzePlankPose: holding is true iff inPosition and fault is null', () => {
  const config = {
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  }

  // Perfect plank: inPosition, no fault
  const landmarks1 = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 1 },
    leftHip: { x: 1, y: 0.3, visibility: 1 },
    leftAnkle: { x: 2, y: 0.6, visibility: 1 },
  })
  const result1 = analyzePlankPose(landmarks1, config)
  assert.ok(result1.inPosition && result1.fault === null && result1.holding, 'Should be holding in perfect plank')

  // Sagging hips: inPosition but has fault
  const landmarks2 = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 1 },
    leftHip: { x: 1, y: 2, visibility: 1 },
    leftAnkle: { x: 2, y: 1, visibility: 1 },
  })
  const result2 = analyzePlankPose(landmarks2, config)
  assert.strictEqual(result2.holding, false, 'Should not be holding with fault')
})

test('analyzePlankPose: sag/pike detection works for head-on-left facing', () => {
  const config = {
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  }

  // Head on the right, hips low (sagging): shoulder {x:0.8,y:0.5}, hip {x:0.5,y:0.65}, ankle {x:0.2,y:0.5}
  const landmarks = buildLandmarks({
    leftShoulder: { x: 0.8, y: 0.5, visibility: 1 },
    leftHip: { x: 0.5, y: 0.65, visibility: 1 },
    leftAnkle: { x: 0.2, y: 0.5, visibility: 1 },
    rightShoulder: { x: 0, y: 0, visibility: 0.3 },
    rightHip: { x: 0, y: 0, visibility: 0.3 },
    rightAnkle: { x: 0, y: 0, visibility: 0.3 },
  })
  const result = analyzePlankPose(landmarks, config)
  assert.strictEqual(result.fault, 'sag', 'Hips below the shoulder-ankle line should be sag')
})

test('analyzePlankPose: pike/sag detection works for head-on-right facing', () => {
  const config = {
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  }

  // Head on the left, hips high (pike): shoulder {x:0.2,y:0.5}, hip {x:0.5,y:0.35}, ankle {x:0.8,y:0.5}
  const landmarks = buildLandmarks({
    leftShoulder: { x: 0, y: 0, visibility: 0.3 },
    leftHip: { x: 0, y: 0, visibility: 0.3 },
    leftAnkle: { x: 0, y: 0, visibility: 0.3 },
    rightShoulder: { x: 0.2, y: 0.5, visibility: 1 },
    rightHip: { x: 0.5, y: 0.35, visibility: 1 },
    rightAnkle: { x: 0.8, y: 0.5, visibility: 1 },
  })
  const result = analyzePlankPose(landmarks, config)
  assert.strictEqual(result.fault, 'pike', 'Hips above the shoulder-ankle line should be pike')
})

