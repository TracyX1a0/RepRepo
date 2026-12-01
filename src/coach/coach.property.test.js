import { test } from 'node:test'
import * as assert from 'node:assert'
import fc from 'fast-check'
import { computeFormScore } from './scoring.js'
import { createVoiceCoach } from './voiceCoach.js'

// ============================================================================
// Property Tests for Coach Interface
// ============================================================================

test('computeFormScore: returns integer in [0, 100]', () => {
  fc.assert(
    fc.property(fc.array(fc.oneof(
      fc.constant({ type: 'shallow' }),
      fc.constant({ type: 'tooFast' }),
      fc.constant({ type: 'unknown' })
    )), (mistakes) => {
      const score = computeFormScore(mistakes)
      assert.ok(Number.isInteger(score), 'Score must be an integer')
      assert.ok(score >= 0 && score <= 100, `Score ${score} must be in [0, 100]`)
    }),
    { numRuns: 100 }
  )
})

test('computeFormScore: equals max(0, 100 - 5*n) for n scored mistakes', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 30 }), (n) => {
      const mistakes = Array(n).fill(null).map(() => ({ type: 'shallow' }))
      const score = computeFormScore(mistakes)
      const expected = Math.max(0, 100 - 5 * n)
      assert.strictEqual(score, expected, `Score for ${n} mistakes should be ${expected}`)
    }),
    { numRuns: 50 }
  )
})

test('computeFormScore: ignores unknown mistake types', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 20 }),
      fc.array(fc.constant({ type: 'unknown' }), { minLength: 0, maxLength: 10 }),
      (n, unknownMistakes) => {
        const scoredMistakes = Array(n).fill(null).map(() => ({ type: 'shallow' }))
        const allMistakes = [...scoredMistakes, ...unknownMistakes]
        
        const scoreWithScored = computeFormScore(scoredMistakes)
        const scoreWithUnknown = computeFormScore(allMistakes)
        
        assert.strictEqual(scoreWithUnknown, scoreWithScored, 
          'Unknown mistake types should not affect score')
      }
    ),
    { numRuns: 50 }
  )
})

test('voiceCoach: never speaks twice within 5000 ms', () => {
  const mockNow = fc.sample(fc.integer({ min: 0, max: 1000000 }), 1)[0]
  let currentTime = mockNow
  
  const fakeNow = () => currentTime
  const fakeUtterances = []
  const fakeSpeech = {
    speak(utterance) {
      fakeUtterances.push(utterance)
    },
    cancel() {}
  }
  const makeUtterance = (text) => ({ text })
  
  const coach = createVoiceCoach({ now: fakeNow, speech: fakeSpeech, makeUtterance })
  
  // First speech should succeed
  const result1 = coach.say('First')
  assert.strictEqual(result1, true, 'First speech should always succeed')
  assert.strictEqual(fakeUtterances.length, 1)
  
  // Second speech within 5s should fail
  currentTime += 2000
  const result2 = coach.say('Second')
  assert.strictEqual(result2, false, 'Speech within 5s should be skipped')
  assert.strictEqual(fakeUtterances.length, 1, 'Should not queue skipped speech')
  
  // Third speech after 5s should succeed
  currentTime += 3100
  const result3 = coach.say('Third')
  assert.strictEqual(result3, true, 'Speech after 5s should succeed')
  assert.strictEqual(fakeUtterances.length, 2)
})

test('voiceCoach: never repeats same text within 15000 ms', () => {
  let currentTime = 0
  
  const fakeNow = () => currentTime
  const fakeUtterances = []
  const fakeSpeech = {
    speak(utterance) {
      fakeUtterances.push(utterance)
    },
    cancel() {}
  }
  const makeUtterance = (text) => ({ text })
  
  const coach = createVoiceCoach({ now: fakeNow, speech: fakeSpeech, makeUtterance })
  
  // First 'Go deeper' should succeed
  const result1 = coach.say('Go deeper')
  assert.strictEqual(result1, true)
  assert.strictEqual(fakeUtterances.length, 1)
  
  // Different text after 5s should succeed (even though same text would fail)
  currentTime += 5100
  const result2 = coach.say('Slow down')
  assert.strictEqual(result2, true, 'Different text should succeed after 5s')
  assert.strictEqual(fakeUtterances.length, 2)
  
  // Same text 'Go deeper' within 15s should fail
  currentTime += 2000
  const result3 = coach.say('Go deeper')
  assert.strictEqual(result3, false, 'Same text within 15s should fail')
  assert.strictEqual(fakeUtterances.length, 2, 'Should not queue repeat')
  
  // Same text after 15s should succeed
  currentTime += 10100
  const result4 = coach.say('Go deeper')
  assert.strictEqual(result4, true, 'Same text after 15s should succeed')
  assert.strictEqual(fakeUtterances.length, 3)
})

test('voiceCoach: always speaks the first line', () => {
  let currentTime = 0
  
  const fakeNow = () => currentTime
  const fakeUtterances = []
  const fakeSpeech = {
    speak(utterance) {
      fakeUtterances.push(utterance)
    },
    cancel() {}
  }
  const makeUtterance = (text) => ({ text })
  
  const coach = createVoiceCoach({ now: fakeNow, speech: fakeSpeech, makeUtterance })
  
  // First line should always speak, even at time 0 (no delay)
  const result = coach.say('First line')
  assert.strictEqual(result, true, 'First line must always be spoken')
  assert.strictEqual(fakeUtterances.length, 1)
  assert.strictEqual(fakeUtterances[0].text, 'First line')
})

test('voiceCoach: returns false whenever it skips', () => {
  let currentTime = 0
  
  const fakeNow = () => currentTime
  const fakeSpeech = {
    speak() {},
    cancel() {}
  }
  const makeUtterance = (text) => ({ text })
  
  const coach = createVoiceCoach({ now: fakeNow, speech: fakeSpeech, makeUtterance })
  
  // First speech succeeds
  const result1 = coach.say('Go deeper')
  assert.strictEqual(result1, true)
  
  // Cooldown skip returns false
  currentTime += 1000
  const result2 = coach.say('Different')
  assert.strictEqual(result2, false, 'Cooldown skip should return false')
  
  // After cooldown, different text succeeds
  currentTime += 4100
  const result3 = coach.say('Different')
  assert.strictEqual(result3, true)
  
  // Repeat skip returns false
  currentTime += 100
  const result4 = coach.say('Go deeper')
  assert.strictEqual(result4, false, 'Repeat skip should return false')
})

test('voiceCoach: cancel() calls speech.cancel()', () => {
  let cancelCalled = false
  
  const fakeSpeech = {
    speak() {},
    cancel() {
      cancelCalled = true
    }
  }
  
  const coach = createVoiceCoach({ speech: fakeSpeech })
  coach.cancel()
  
  assert.strictEqual(cancelCalled, true, 'cancel() must call speech.cancel()')
})

test('voiceCoach: different cues only need 5-second cooldown (not 15-second repeat)', () => {
  let currentTime = 0
  
  const fakeNow = () => currentTime
  const fakeUtterances = []
  const fakeSpeech = {
    speak(utterance) {
      fakeUtterances.push(utterance)
    },
    cancel() {}
  }
  const makeUtterance = (text) => ({ text })
  
  const coach = createVoiceCoach({ now: fakeNow, speech: fakeSpeech, makeUtterance })
  
  // First 'Go deeper'
  coach.say('Go deeper')
  assert.strictEqual(fakeUtterances.length, 1)
  
  // After 5s, 'Slow down' should succeed (different text, only needs 5s cooldown)
  currentTime += 5100
  const result = coach.say('Slow down')
  assert.strictEqual(result, true, 'Different text after 5s should succeed')
  assert.strictEqual(fakeUtterances.length, 2)
  
  // After another 5.1s, same text 'Slow down' must fail (within 15s repeat window)
  currentTime += 5100
  const result2 = coach.say('Slow down')
  assert.strictEqual(result2, false, 'Same text within 15s must fail')
  assert.strictEqual(fakeUtterances.length, 2, 'Should not queue repeat')
  
  // But a different line 'Chest up' should succeed (5s cooldown passed, different text)
  const result3 = coach.say('Chest up')
  assert.strictEqual(result3, true, 'Different cue after 5s should succeed')
  assert.strictEqual(fakeUtterances.length, 3)
})

test('voiceCoach: cooldown window resets with each speech', () => {
  let currentTime = 0
  
  const fakeNow = () => currentTime
  const fakeUtterances = []
  const fakeSpeech = {
    speak(utterance) {
      fakeUtterances.push(utterance)
    },
    cancel() {}
  }
  const makeUtterance = (text) => ({ text })
  
  const coach = createVoiceCoach({ now: fakeNow, speech: fakeSpeech, makeUtterance })
  
  // Speech 1 at t=0
  coach.say('A')
  assert.strictEqual(fakeUtterances.length, 1)
  
  // Speech 2 at t=5100 (after cooldown)
  currentTime = 5100
  coach.say('B')
  assert.strictEqual(fakeUtterances.length, 2)
  
  // Speech 3 at t=5100+2000=7100 (cooldown resets from speech 2, so needs t > 5100+5000=10100)
  currentTime = 7100
  const result = coach.say('C')
  assert.strictEqual(result, false, 'Cooldown window should reset with each speech')
  assert.strictEqual(fakeUtterances.length, 2, 'Should not queue')
})
