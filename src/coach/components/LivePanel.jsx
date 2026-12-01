import { EXERCISE_CONFIGS } from '../../vision/index.js'
import { formatDuration } from '../session.js'
import { isHoldExercise } from '../useCoachSession.js'

const PHASE_LABELS = {
  standing: 'Ready',
  descending: 'Going down',
  bottom: 'Bottom',
  ascending: 'Coming up',
}

function holdLabel(live) {
  if (live.holding) return 'Holding'
  if (live.fault === 'sag') return 'Hips too low'
  if (live.fault === 'pike') return 'Hips too high'
  return 'Get into position'
}

export function LivePanel({ exercise, status, live, elapsedSec, onStop }) {
  const label = EXERCISE_CONFIGS[exercise]?.label ?? 'Squats'
  const isCountdown = status === 'countdown'
  const hold = isHoldExercise(exercise)
  const phaseLabel = isCountdown ? 'Get ready' : hold ? holdLabel(live) : PHASE_LABELS[live.phase] ?? live.phase
  const meterLabel = hold ? 'Body line' : 'Depth'
  // Badge tone only; the phase text and tracking logic are unchanged.
  let phaseTone = 'neutral'
  if (!isCountdown) {
    if (hold) {
      if (live.holding) phaseTone = 'good'
      else if (live.fault === 'sag' || live.fault === 'pike') phaseTone = 'danger'
    } else if (live.phase === 'bottom') {
      phaseTone = 'good'
    } else if (live.phase === 'descending' || live.phase === 'ascending') {
      phaseTone = 'warn'
    }
  }

  return (
    <section className="panel panel--live" aria-label="Live session">
      <div className="live__header">
        <span className="live__exercise">{label}</span>
        <span className="live__clock" aria-label="Elapsed time">{formatDuration(elapsedSec)}</span>
      </div>

      <div className="live__reps" aria-live="polite">
        <span className="live__reps-number">{hold ? formatDuration(live.holdSec) : live.reps}</span>
        <span className="live__reps-label">{hold ? 'held' : 'reps'}</span>
      </div>

      <div className={`live__phase live__phase--${phaseTone}`}>{phaseLabel}</div>

      <div className="meter" aria-label={`${meterLabel} ${live.depthPercent} percent`}>
        <div className="meter__fill" style={{ width: `${live.depthPercent}%` }} />
      </div>
      <div className="meter__caption">
        <span>{meterLabel}</span>
        <span>{live.depthPercent}%</span>
      </div>

      <dl className="live__stats">
        <div>
          <dt>{hold ? 'Body angle' : 'Joint angle'}</dt>
          <dd>{live.primaryAngle !== null ? `${live.primaryAngle}°` : '--'}</dd>
        </div>
        <div>
          <dt>Tracking</dt>
          <dd className={`live__tracking live__tracking--${live.isVisible ? 'on' : 'off'}`}>
            {live.isVisible ? 'Locked' : 'Lost'}
          </dd>
        </div>
      </dl>

      <button type="button" className="btn btn--stop btn--big" onClick={onStop}>
        {isCountdown ? 'Cancel' : 'Stop'}
      </button>
    </section>
  )
}
