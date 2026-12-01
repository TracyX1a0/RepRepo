import { EXERCISE_CONFIGS } from '../../vision/index.js'
import { MISTAKE_LABELS } from '../mistakeDetector.js'
import { countMistakes, formatDuration } from '../session.js'
import { isHoldExercise } from '../useCoachSession.js'

function scoreTone(score) {
  if (score >= 90) return 'great'
  if (score >= 70) return 'ok'
  return 'low'
}

export function SummaryPanel({ summary, onRestart }) {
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

      <button type="button" className="btn btn--primary btn--big" onClick={onRestart}>
        Train again
      </button>
    </section>
  )
}
