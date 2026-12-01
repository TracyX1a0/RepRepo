/**
 * src/memory/HistoryPanel.jsx
 *
 * Renders the session-comparison delta below the existing SummaryPanel content.
 * Returns null when comparison is null (no previous session for this exercise).
 */

import './memory.css'

/**
 * @param {{ comparison: { prev: object, repDelta: number, scoreDelta: number }|null, current: object, hold?: boolean }} props
 */
export function HistoryPanel({ comparison, current, hold = false }) {
  if (!comparison) return null

  const { prev, repDelta, scoreDelta } = comparison
  const previousValue = hold ? (prev.holdSec ?? 0) : prev.reps
  const currentValue = hold ? (current.holdSec ?? 0) : current.reps
  const delta = hold ? currentValue - previousValue : repDelta
  const unit = hold ? ' s' : ''

  return (
    <div className="history-panel">
      <p className="history-panel__heading">
        vs last {prev.exercise} &middot; {formatDate(prev.startedAt)}
      </p>

      <div className="history-panel__rows">
        <div className="history-panel__row">
          <span className="history-panel__label">{hold ? 'Held' : 'Reps'}</span>
          <span className="history-panel__values">
            <span>{previousValue}{unit} &rarr; {currentValue}{unit}</span>
            <span className={`diff ${deltaClass(delta)}`}>
              {formatDelta(delta)}{hold ? 's' : ' reps'}
            </span>
          </span>
        </div>

        <div className="history-panel__row">
          <span className="history-panel__label">Score</span>
          <span className="history-panel__values">
            <span>{prev.score} &rarr; {current.score}</span>
            <span className={`diff ${deltaClass(scoreDelta)}`}>
              {formatDelta(scoreDelta)}
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Returns +N, -N, or ±0 label. */
function formatDelta(n) {
  if (n > 0) return `+${n}`
  if (n < 0) return String(n)
  return '±0'
}

/** Picks the diff badge tone for a delta (styled in memory.css). */
function deltaClass(n) {
  if (n > 0) return 'diff--pos'
  if (n < 0) return 'diff--neg'
  return 'diff--zero'
}

/** Formats an ISO timestamp as a short date, e.g. "30 Nov 2026". */
function formatDate(iso) {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return iso
  }
}
