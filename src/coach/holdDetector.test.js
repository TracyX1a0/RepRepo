import { test } from 'node:test'
import * as assert from 'node:assert'
import fc from 'fast-check'
import { createHoldDetector } from './holdDetector.js'

// ============================================================================
// Hold Detector Property Tests
// ============================================================================

test('holdDetector: one event per fault episode; never reports same fault twice while it persists', () => {
  const detector = createHoldDetector({ faultMs: 100 })

  // Fault starts at t=1000, persists until t=1200
  let event = detector.update({ isVisible: true, fault: 'sag' }, 1000)
  assert.strictEqual(event, null, 'First frame of fault should not trigger event yet')

  // At t=1050, fault still ongoing but not yet faultMs duration
  event = detector.update({ isVisible: true, fault: 'sag' }, 1050)
  assert.strictEqual(event, null, 'Fault under threshold should not trigger event')

  // At t=1150, faultMs threshold reached, event should fire
  event = detector.update({ isVisible: true, fault: 'sag' }, 1150)
  assert.ok(event, 'Event should fire after faultMs')
  assert.strictEqual(event.type, 'sag', 'Event type should match fault')

  // At t=1200, fault still ongoing, event should NOT fire again
  event = detector.update({ isVisible: true, fault: 'sag' }, 1200)
  assert.strictEqual(event, null, 'Second call during same fault should not trigger another event')

  // At t=1250, fault clears
  event = detector.update({ isVisible: true, fault: null }, 1250)
  assert.strictEqual(event, null, 'Fault clearing should not produce event')

  // At t=1350, fault returns, new episode should allow new event
  event = detector.update({ isVisible: true, fault: 'sag' }, 1350)
  assert.strictEqual(event, null, 'First frame of new episode should not trigger yet')

  event = detector.update({ isVisible: true, fault: 'sag' }, 1500)
  assert.ok(event, 'New fault episode should fire after faultMs')
  assert.strictEqual(event.type, 'sag', 'New episode event should fire')
})

test('holdDetector: different faults are tracked separately', () => {
  const detector = createHoldDetector({ faultMs: 100 })

  // First fault: sag
  detector.update({ isVisible: true, fault: 'sag' }, 1000)
  let event = detector.update({ isVisible: true, fault: 'sag' }, 1150)
  assert.ok(event, 'Sag event should fire')
  assert.strictEqual(event.type, 'sag')

  // Fault clears
  detector.update({ isVisible: true, fault: null }, 1200)

  // Different fault: pike
  detector.update({ isVisible: true, fault: 'pike' }, 1250)
  event = detector.update({ isVisible: true, fault: 'pike' }, 1400)
  assert.ok(event, 'Pike event should fire after different fault')
  assert.strictEqual(event.type, 'pike', 'Should be pike, not sag')
})

test('holdDetector: outOfFrame reported once per visibility loss >= outOfFrameMs', () => {
  const detector = createHoldDetector({ outOfFrameMs: 100, faultMs: 500 })

  // Plank data visible
  detector.update({ isVisible: true, fault: null }, 1000)

  // Plank goes out of frame
  let event = detector.update(null, 1050)
  assert.strictEqual(event, null, 'First frame of hidden should not report')

  // Still hidden, within outOfFrameMs threshold
  event = detector.update(null, 1080)
  assert.strictEqual(event, null, 'Hidden but under threshold should not report')

  // Hidden long enough, outOfFrame should fire
  event = detector.update(null, 1150)
  assert.ok(event, 'OutOfFrame should fire after outOfFrameMs')
  assert.strictEqual(event.type, 'outOfFrame')
  assert.strictEqual(event.scored, false, 'OutOfFrame is unscored')

  // Still hidden, should NOT report again
  event = detector.update(null, 1200)
  assert.strictEqual(event, null, 'OutOfFrame should not report twice in same episode')

  // Data becomes visible again
  event = detector.update({ isVisible: true, fault: null }, 1250)
  assert.strictEqual(event, null)

  // Goes hidden again (new episode)
  detector.update(null, 1300)
  event = detector.update(null, 1450)
  assert.ok(event, 'New visibility loss should trigger outOfFrame again')
  assert.strictEqual(event.type, 'outOfFrame')
})

test('holdDetector: event type matches fault type', () => {
  const detector = createHoldDetector({ faultMs: 50 })

  // Sag event
  detector.update({ isVisible: true, fault: 'sag' }, 1000)
  let event = detector.update({ isVisible: true, fault: 'sag' }, 1100)
  assert.strictEqual(event.type, 'sag', 'Event type should match sag fault')

  detector.reset()

  // Pike event
  detector.update({ isVisible: true, fault: 'pike' }, 2000)
  event = detector.update({ isVisible: true, fault: 'pike' }, 2100)
  assert.strictEqual(event.type, 'pike', 'Event type should match pike fault')
})

test('holdDetector: event properties include cue and scored flag', () => {
  const detector = createHoldDetector({ faultMs: 50 })

  // Sag event should have cue and scored=true
  detector.update({ isVisible: true, fault: 'sag' }, 1000)
  let event = detector.update({ isVisible: true, fault: 'sag' }, 1100)
  assert.ok(event.cue, 'Sag event should have cue')
  assert.strictEqual(event.scored, true, 'Sag event should be scored')

  detector.reset()

  // Pike event should have cue and scored=true
  detector.update({ isVisible: true, fault: 'pike' }, 2000)
  event = detector.update({ isVisible: true, fault: 'pike' }, 2100)
  assert.ok(event.cue, 'Pike event should have cue')
  assert.strictEqual(event.scored, true, 'Pike event should be scored')

  detector.reset()

  // OutOfFrame event should have cue and scored=false
  detector.update({ isVisible: true, fault: null }, 3000)
  detector.update(null, 3050)
  event = detector.update(null, 4550)
  assert.ok(event.cue, 'OutOfFrame event should have cue')
  assert.strictEqual(event.scored, false, 'OutOfFrame event should not be scored')
})

test('holdDetector: reset clears all state', () => {
  const detector = createHoldDetector({ faultMs: 50 })

  // Build up some state
  detector.update({ isVisible: true, fault: 'sag' }, 1000)
  let event = detector.update({ isVisible: true, fault: 'sag' }, 1100)
  assert.ok(event, 'Event fires')

  // Reset
  detector.reset()

  // After reset, same fault sequence should not fire again immediately
  // (new tracking should start fresh)
  detector.update({ isVisible: true, fault: 'sag' }, 1200)
  event = detector.update({ isVisible: true, fault: 'sag' }, 1240)
  assert.strictEqual(event, null, 'After reset, fault under threshold should not fire')

  // But reaching threshold again should fire
  event = detector.update({ isVisible: true, fault: 'sag' }, 1300)
  assert.ok(event, 'After reaching faultMs, event should fire')
})

test('holdDetector: handles alternating faults correctly', () => {
  const detector = createHoldDetector({ faultMs: 50 })

  // Sag starts and fires
  detector.update({ isVisible: true, fault: 'sag' }, 1000)
  let event = detector.update({ isVisible: true, fault: 'sag' }, 1100)
  assert.strictEqual(event.type, 'sag')

  // Fault clears
  detector.update({ isVisible: true, fault: null }, 1150)

  // Pike starts and fires (should be a new episode)
  detector.update({ isVisible: true, fault: 'pike' }, 1200)
  event = detector.update({ isVisible: true, fault: 'pike' }, 1300)
  assert.strictEqual(event.type, 'pike', 'Pike should fire in new episode')

  // Fault clears
  detector.update({ isVisible: true, fault: null }, 1350)

  // Sag returns (should be new episode, should fire again)
  detector.update({ isVisible: true, fault: 'sag' }, 1400)
  event = detector.update({ isVisible: true, fault: 'sag' }, 1500)
  assert.strictEqual(event.type, 'sag', 'Sag should fire again in new episode')
})

test('holdDetector: a fault that never clears is reported at most once (property)', () => {
  fc.assert(
    fc.property(
      fc.constantFrom('sag', 'pike'),
      fc.array(fc.integer({ min: 1, max: 400 }), { minLength: 1, maxLength: 60 }),
      (fault, gaps) => {
        const detector = createHoldDetector({ faultMs: 1000 })
        let now = 0
        let events = 0
        for (const gap of gaps) {
          now += gap
          if (detector.update({ isVisible: true, fault }, now)) events += 1
        }
        const elapsed = now - gaps[0]
        assert.ok(events <= 1, `expected at most one event, got ${events}`)
        assert.strictEqual(events, elapsed >= 1000 ? 1 : 0)
      }
    ),
    { numRuns: 200 }
  )
})
