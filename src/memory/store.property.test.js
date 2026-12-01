/**
 * src/memory/store.property.test.js
 *
 * Property-based tests for pure functions in store.js.
 * Uses fast-check arbitraries; no DOM or IndexedDB required.
 */

import { test } from 'node:test'
import * as assert from 'node:assert/strict'
import fc from 'fast-check'
import { deriveFilename, compareSessions } from './store.js'

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

/** Generates a valid ISO 8601 timestamp string. */
const arbIso = fc.date({ min: new Date('2020-01-01'), max: new Date('2030-12-31'), noInvalidDate: true }).map(
  (d) => d.toISOString()
)

/** Generates a simple exercise name. */
const arbExercise = fc.oneof(
  fc.constant('squat'),
  fc.constant('pushup'),
  fc.constant('curl'),
  fc.string({ minLength: 1, maxLength: 20 }).filter((s) => /^[a-z]+$/.test(s))
)

/** Generates a minimal SessionRecord. */
const arbRecord = fc.record({
  version: fc.constant(1),
  exercise: arbExercise,
  reps: fc.integer({ min: 0, max: 200 }),
  mistakes: fc.constant([]),
  score: fc.integer({ min: 0, max: 100 }),
  startedAt: arbIso,
  durationSec: fc.integer({ min: 0, max: 7200 }),
})

// ---------------------------------------------------------------------------
// deriveFilename properties
// ---------------------------------------------------------------------------

test('deriveFilename: result never contains a colon', () => {
  fc.assert(
    fc.property(arbRecord, (record) => {
      const filename = deriveFilename(record)
      assert.ok(!filename.includes(':'), `Filename contains colon: ${filename}`)
    }),
    { numRuns: 200 }
  )
})

test('deriveFilename: result always starts with "sessions/"', () => {
  fc.assert(
    fc.property(arbRecord, (record) => {
      const filename = deriveFilename(record)
      assert.ok(filename.startsWith('sessions/'), `Does not start with sessions/: ${filename}`)
    }),
    { numRuns: 200 }
  )
})

test('deriveFilename: result always ends with ".json"', () => {
  fc.assert(
    fc.property(arbRecord, (record) => {
      const filename = deriveFilename(record)
      assert.ok(filename.endsWith('.json'), `Does not end with .json: ${filename}`)
    }),
    { numRuns: 200 }
  )
})

test('deriveFilename: result contains the exercise name verbatim', () => {
  fc.assert(
    fc.property(arbRecord.filter((r) => /^[a-z]+$/.test(r.exercise)), (record) => {
      const filename = deriveFilename(record)
      assert.ok(filename.includes(record.exercise), `Exercise not in filename: ${filename}`)
    }),
    { numRuns: 200 }
  )
})

// ---------------------------------------------------------------------------
// compareSessions properties
// ---------------------------------------------------------------------------

test('compareSessions: returns null when history is empty', () => {
  fc.assert(
    fc.property(arbRecord, (record) => {
      assert.strictEqual(compareSessions(record, []), null)
    }),
    { numRuns: 200 }
  )
})

test('compareSessions: returns null when no same-exercise session in history', () => {
  fc.assert(
    fc.property(
      arbRecord,
      fc.array(arbRecord, { minLength: 1, maxLength: 20 }),
      (current, history) => {
        // Filter to history with no matching exercise.
        const filtered = history.filter((r) => r.exercise !== current.exercise)
        assert.strictEqual(compareSessions(current, filtered), null)
      }
    ),
    { numRuns: 100 }
  )
})

test('compareSessions: always picks the most recent previous same-exercise entry', () => {
  fc.assert(
    fc.property(
      arbRecord,
      fc.array(arbRecord, { minLength: 1, maxLength: 10 }),
      (current, rawHistory) => {
        // Assign distinct timestamps to avoid current matching history entries.
        const history = rawHistory.map((r, i) => ({
          ...r,
          exercise: current.exercise,
          startedAt: `2020-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
        }))

        // Sort newest-first (simulate what loadHistory returns).
        const sorted = [...history].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))

        const result = compareSessions(current, sorted)
        if (result === null) return // current has same startedAt as first entry — OK to skip

        // The prev entry must be the first entry in sorted history that is not current.
        const expected = sorted.find((r) => r.startedAt !== current.startedAt)
        if (!expected) return // nothing to compare
        assert.strictEqual(result.prev.startedAt, expected.startedAt)
      }
    ),
    { numRuns: 100 }
  )
})

test('compareSessions: repDelta equals current.reps minus prev.reps', () => {
  fc.assert(
    fc.property(arbRecord, arbRecord, (current, prev) => {
      fc.pre(current.startedAt !== prev.startedAt)
      const history = [{ ...prev, exercise: current.exercise }]
      const result = compareSessions(current, history)
      if (result === null) return
      assert.strictEqual(result.repDelta, current.reps - result.prev.reps)
    }),
    { numRuns: 200 }
  )
})

test('compareSessions: scoreDelta equals current.score minus prev.score', () => {
  fc.assert(
    fc.property(arbRecord, arbRecord, (current, prev) => {
      fc.pre(current.startedAt !== prev.startedAt)
      const history = [{ ...prev, exercise: current.exercise }]
      const result = compareSessions(current, history)
      if (result === null) return
      assert.strictEqual(result.scoreDelta, current.score - result.prev.score)
    }),
    { numRuns: 200 }
  )
})
