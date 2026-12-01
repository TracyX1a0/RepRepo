import { EXERCISE_CONFIGS } from '../../vision/index.js'
import { MISTAKE_LABELS } from '../mistakeDetector.js'
import { countMistakes, formatDuration } from '../session.js'
import { HistoryPanel } from '../../memory/HistoryPanel.jsx'
import { isHoldExercise } from '../useCoachSession.js'

function scoreTone(score) {
  if (score >= 90) return 'great'
  if (score >= 70) return 'ok'
  return 'low'
}

/**
 * @param {{
 *   summary: import('../session.js').SessionRecord,
 *   onRestart: () => void,
 *   saveState?: 'idle'|'saving'|'saved'|'error',
 *   saveError?: string|null,
 *   onRetry?: () => void,
 *   comparison?: { prev: object, repDelta: number, scoreDelta: number }|null,
 * }} props
 */
export function SummaryPanel({ summary, onRestart, saveState, saveError, onRetry, comparison }) {
  const label = EXERCISE_CONFIGS[summary.exercise]?.label ?? summary.exercise
  const counts = Object.entries(countMistakes(summary.mistakes))
  const tone = scoreTone(summary.score)
  const hold = isHoldExercise(summary.exercise)

  return (
    <section className="panel panel--summary" aria-labelledby="summary-title">
      <h2 id="summary-title" className="panel__title">Session complete</h2>
      <p className="summary__subtitle">
        {label} · {formatDuration(summary.durationSec)}
      </p>

      <div className={`score score--${tone}`}>
        <span className="score__value">{summary.score}</span>
        <span className="score__label">form score</span>
      </div>

      <dl className="summary__grid">
        <div>
          <dt>{hold ? 'Held' : 'Reps'}</dt>
          <dd>{hold ? formatDuration(summary.holdSec) : summary.reps}</dd>
        </div>
        <div>
          <dt>Mistakes</dt>
          <dd>{summary.mistakes.length}</dd>
        </div>
      </dl>

      {counts.length > 0 ? (
        <ul className="summary__mistakes">
          {counts.map(([type, count]) => (
            <li key={type}>
              <span>{MISTAKE_LABELS[type] ?? type}</span>
              <span>×{count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="summary__clean">Clean set. No form mistakes caught.</p>
      )}

      {/* Save-state indicator */}
      {saveState === 'saving' && (
        <p className="panel__tip">Saving…</p>
      )}
      {saveState === 'saved' && (
        <p className="summary__clean">✓ Saved</p>
      )}
      {saveState === 'error' && (
        <div className="panel__error">
          <p>{saveError}</p>
          {onRetry && (
            <button type="button" className="btn btn--primary" onClick={onRetry} style={{ marginTop: '8px' }}>
              Retry
            </button>
          )}
        </div>
      )}

      {/* Session comparison delta */}
      {comparison && (
        <HistoryPanel comparison={comparison} current={summary} hold={hold} />
      )}

      <button type="button" className="btn btn--primary btn--big" onClick={onRestart}>
        Train again
      </button>
    </section>
  )
}
