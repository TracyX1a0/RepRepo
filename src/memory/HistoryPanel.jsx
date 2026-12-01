/**
 * src/memory/HistoryPanel.jsx
 *
 * Renders the session-comparison delta below the existing SummaryPanel content.
 * Returns null when comparison is null (no previous session for this exercise).
 */

import './memory.css'

/**
 * @param {{ comparison: { prev: object, repDelta: number, scoreDelta: number }|null, current: object }} props
 */
export function HistoryPanel({ comparison, current }) {
  if (!comparison) return null

  const { prev, repDelta, scoreDelta } = comparison

  return (
    <div className="history-panel">
      <p className="history-panel__heading">
        vs last {prev.exercise} &middot; {formatDate(prev.startedAt)}
      </p>

      <div className="history-panel__rows">
        <div className="history-panel__row">
          <span className="history-panel__label">Reps</span>
          <span className="history-panel__values">
            {prev.reps} &rarr; {current.reps}&nbsp;
            <span style={{ color: deltaColor(repDelta) }}>
              ({formatDelta(repDelta)})
            </span>
          </span>
        </div>

        <div className="history-panel__row">
          <span className="history-panel__label">Score</span>
          <span className="history-panel__values">
            {prev.score} &rarr; {current.score}&nbsp;
            <span style={{ color: deltaColor(scoreDelta) }}>
              ({formatDelta(scoreDelta)})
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

/** Colour-codes a delta value using existing CSS variables. */
function deltaColor(n) {
  if (n > 0) return 'var(--bolt)'
  if (n < 0) return 'var(--danger)'
  return 'var(--muted)'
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
