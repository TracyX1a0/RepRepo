/**
 * Hold fault detection for the Coach Interface during plank exercises.
 *
 * Monitors plank data for form faults (sag, pike) and reports them as scoring events.
 * Each distinct fault is reported once per episode; a new episode begins only after
 * the fault clears.
 */

import { OUT_OF_FRAME_CUE, MISTAKE_LABELS } from './mistakeDetector.js'

const CUES = {
  sag: 'Lift your hips. Keep a straight line from head to heels.',
  pike: 'Lower your hips. Keep a straight line from head to heels.',
}

/**
 * @param {{faultMs?: number, outOfFrameMs?: number}} [options]
 *   faultMs: minimum fault duration to trigger a scored event (default 1000)
 *   outOfFrameMs: minimum visibility loss to trigger guidance (default 1500)
 */
export function createHoldDetector(options = {}) {
  const { faultMs = 1000, outOfFrameMs = 1500 } = options

  let currentFault = null
  let faultReported = false
  let hiddenSince = null
  let outOfFrameReported = false

  /**
   * @param {{isVisible: boolean, fault: null|'sag'|'pike'}|null} plankData
   * @param {number} now milliseconds (performance.now())
   * @returns {{type: string, cue: string, scored: boolean, label: string}|null}
   */
  function update(plankData, now) {
    if (!plankData || !plankData.isVisible) {
      if (hiddenSince === null) hiddenSince = now
      if (
        !outOfFrameReported &&
        now - hiddenSince >= outOfFrameMs
      ) {
        outOfFrameReported = true
        return { type: 'outOfFrame', cue: OUT_OF_FRAME_CUE, scored: false, label: MISTAKE_LABELS['outOfFrame'] }
      }
      return null
    }

    hiddenSince = null
    outOfFrameReported = false

    // If fault cleared, end current episode
    if (plankData.fault === null && currentFault !== null) {
      currentFault = null
      faultReported = false
    }

    // If a new fault is occurring
    if (plankData.fault !== null) {
      // Start new episode if not already tracking this fault
      if (currentFault === null) {
        currentFault = { type: plankData.fault, startedAt: now }
        faultReported = false
      }

      // Report one event per fault episode when fault duration threshold is met
      if (
        !faultReported &&
        now - currentFault.startedAt >= faultMs
      ) {
        faultReported = true
        return {
          type: plankData.fault,
          cue: CUES[plankData.fault],
          scored: true,
          label: MISTAKE_LABELS[plankData.fault],
        }
      }
    }

    return null
  }

  function reset() {
    currentFault = null
    faultReported = false
    hiddenSince = null
    outOfFrameReported = false
  }

  return { update, reset }
}
