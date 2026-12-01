/**
 * Mistake detection for the Coach Interface.
 *
 * The Vision Engine (src/vision) reports angles, phases and completed reps,
 * but it silently drops a partial rep. This module watches the rep counter's
 * phase changes and turns them into coaching events.
 *
 * Events:
 *  - shallow:    the user started a rep but came back up before reaching the bottom
 *  - tooFast:    a full rep took less than `minRepMs`
 *  - outOfFrame: the tracked joints were not visible for `outOfFrameMs`
 *
 * `scored` events count against the form score; `outOfFrame` is guidance only.
 */

export const CUES = {
  squat: {
    shallow: 'Go deeper. Hips down to knee level.',
    tooFast: 'Slow down. Control the way down.',
  },
  pushup: {
    shallow: 'Lower your chest closer to the floor.',
    tooFast: 'Slow down. Two seconds on the way down.',
  },
  curl: {
    shallow: 'Curl all the way up and squeeze.',
    tooFast: 'Slow down. No swinging.',
  },
  lunge: {
    shallow: 'Drop your back knee closer to the floor.',
    tooFast: 'Slow down. Control each lunge.',
  },
  crunch: {
    shallow: 'Lift your shoulders higher off the floor.',
    tooFast: 'Slow down. Squeeze at the top.',
  },
}

export const OUT_OF_FRAME_CUE = 'Step back so I can see your whole body.'

export const MISTAKE_LABELS = {
  shallow: 'Partial rep',
  tooFast: 'Rushed rep',
  outOfFrame: 'Out of frame',
  sag: 'Hips sagging',
  pike: 'Hips too high',
}

/**
 * @param {{
 *   exercise?: string,
 *   startAngle?: number,    angle at which a rep starts/ends (from EXERCISE_CONFIGS)
 *   attemptMargin?: number, degrees below startAngle that count as a real attempt
 *   minRepMs?: number,      a full rep faster than this is "tooFast"
 *   outOfFrameMs?: number,  joints hidden this long trigger "outOfFrame"
 * }} [options]
 */
export function createMistakeDetector(options = {}) {
  const {
    exercise = 'squat',
    startAngle = 160,
    attemptMargin = 15,
    minRepMs = 1000,
    outOfFrameMs = 1500,
  } = options

  const cues = CUES[exercise] || CUES.squat

  let prevPhase = 'standing'
  let repStartedAt = null
  let minAngle = Infinity
  let hiddenSince = null
  let outOfFrameReported = false

  function makeEvent(type, scored) {
    const cue = type === 'outOfFrame' ? OUT_OF_FRAME_CUE : cues[type]
    return { type, cue, scored, label: MISTAKE_LABELS[type] }
  }

  function resetRep() {
    repStartedAt = null
    minAngle = Infinity
  }

  /**
   * @param {{isVisible: boolean, primaryAngle: number|null}|null} exerciseData
   * @param {{phase: string, justCompletedRep: boolean}} repState
   * @param {number} now milliseconds (performance.now())
   * @returns {{type: string, cue: string, scored: boolean, label: string}|null}
   */
  function update(exerciseData, repState, now) {
    if (!exerciseData || !exerciseData.isVisible || exerciseData.primaryAngle === null) {
      if (hiddenSince === null) hiddenSince = now
      if (!outOfFrameReported && now - hiddenSince >= outOfFrameMs) {
        outOfFrameReported = true
        return makeEvent('outOfFrame', false)
      }
      return null
    }

    hiddenSince = null
    outOfFrameReported = false

    const { phase, justCompletedRep } = repState
    const angle = exerciseData.primaryAngle
    let event = null

    if (prevPhase === 'standing' && phase !== 'standing') {
      repStartedAt = now
      minAngle = angle
    }
    if (phase !== 'standing') minAngle = Math.min(minAngle, angle)

    if (justCompletedRep) {
      if (repStartedAt !== null && now - repStartedAt < minRepMs) {
        event = makeEvent('tooFast', true)
      }
      resetRep()
    } else if (prevPhase === 'descending' && phase === 'standing') {
      // Came back up without reaching the bottom. Ignore tiny wobbles near
      // the start angle so standing still never counts as a partial rep.
      if (minAngle <= startAngle - attemptMargin) {
        event = makeEvent('shallow', true)
      }
      resetRep()
    }

    prevPhase = phase
    return event
  }

  function reset() {
    prevPhase = 'standing'
    hiddenSince = null
    outOfFrameReported = false
    resetRep()
  }

  return { update, reset }
}
