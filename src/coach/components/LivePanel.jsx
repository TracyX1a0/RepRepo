import { EXERCISE_CONFIGS } from '../../vision/index.js'
import { formatDuration } from '../session.js'

const PHASE_LABELS = {
  standing: 'Ready',
  descending: 'Going down',
  bottom: 'Bottom',
  ascending: 'Coming up',
}

export function LivePanel({ exercise, status, live, elapsedSec, onStop }) {
  const label = EXERCISE_CONFIGS[exercise]?.label ?? 'Squats'
  const isCountdown = status === 'countdown'

  return (
    <section className="panel panel--live" aria-label="Live session">
      <div className="live__header">
        <span className="live__exercise">{label}</span>
        <span className="live__clock" aria-label="Elapsed time">{formatDuration(elapsedSec)}</span>
      </div>

      <div className="live__reps" aria-live="polite">
        <span className="live__reps-number">{live.reps}</span>
        <span className="live__reps-label">reps</span>
      </div>

      <div className="live__phase">{isCountdown ? 'Get ready' : PHASE_LABELS[live.phase] ?? live.phase}</div>

      <div className="meter" aria-label={`Depth ${live.depthPercent} percent`}>
        <div className="meter__fill" style={{ width: `${live.depthPercent}%` }} />
      </div>
      <div className="meter__caption">
        <span>Depth</span>
        <span>{live.depthPercent}%</span>
      </div>

      <dl className="live__stats">
        <div>
          <dt>Joint angle</dt>
          <dd>{live.primaryAngle !== null ? `${live.primaryAngle}°` : '--'}</dd>
        </div>
        <div>
          <dt>Tracking</dt>
          <dd>{live.isVisible ? 'Locked' : 'Lost'}</dd>
        </div>
      </dl>

      <button type="button" className="btn btn--stop btn--big" onClick={onStop}>
        {isCountdown ? 'Cancel' : 'Stop'}
      </button>
    </section>
  )
}
