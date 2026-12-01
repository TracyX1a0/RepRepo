/**
 * Session record handed from the Coach Interface to Progress Memory (Tracy).
 *
 * When the user presses Stop, the coach builds one of these and passes it to
 * the `onSessionEnd(record)` callback. Progress Memory saves it as a JSON file
 * and commits it. Only numbers are stored: never video or images.
 *
 * @typedef {{type: 'shallow'|'tooFast'|'sag'|'pike', t: number, rep: number}} SessionMistake
 *   t: seconds since the session started; rep: reps completed when it happened
 *
 * @typedef {{
 *   version: 1,
 *   exercise: string,
 *   reps: number,
 *   holdSec: number,
 *   mistakes: SessionMistake[],
 *   score: number,
 *   startedAt: string,
 *   durationSec: number
 * }} SessionRecord
 */

/** @returns {SessionRecord} */
export function buildSessionRecord({ exercise, reps, mistakes, score, startedAt, durationSec, holdSec = 0 }) {
  return {
    version: 1,
    exercise,
    reps,
    holdSec,
    mistakes: mistakes.map(({ type, t, rep }) => ({ type, t, rep })),
    score,
    startedAt,
    durationSec,
  }
}

/** Counts mistakes per type, e.g. { shallow: 2, tooFast: 1 }. */
export function countMistakes(mistakes) {
  return mistakes.reduce((counts, { type }) => {
    counts[type] = (counts[type] || 0) + 1
    return counts
  }, {})
}

export function formatDuration(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}
