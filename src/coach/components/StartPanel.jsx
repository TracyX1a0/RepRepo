import { EXERCISE_CONFIGS } from '../../vision/index.js'
import { isHoldExercise } from '../useCoachSession.js'

const SETUP_TIPS = {
  squat: 'Stand side-on to the camera, about 2 m away, feet hip-width apart.',
  pushup: 'Put the camera at floor level, side-on, so your whole body fits.',
  curl: 'Stand side-on with your working arm closest to the camera.',
  lunge: 'Stand side-on, about 2.5 m away, so both legs stay in view as you step forward.',
  crunch: 'Lie on your back side-on to the camera, knees bent, camera at floor level.',
  plank: 'Camera at floor level, side-on, with your whole body from head to heels in view.',
}

export function StartPanel({ exercise, onExerciseChange, onStart, engine, engineError, isVisible }) {
  const ready = engine === 'ready'

  return (
    <section className="panel" aria-labelledby="start-title">
      <h2 id="start-title" className="panel__title">Pick your exercise</h2>

      <p className="eyebrow" aria-hidden="true">Exercise</p>
      <div className="exercise-picker" role="radiogroup" aria-label="Exercise">
        {Object.entries(EXERCISE_CONFIGS).map(([key, config]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={key === exercise}
            className={`exercise-picker__option${key === exercise ? ' is-selected' : ''}`}
            onClick={() => onExerciseChange(key)}
          >
            <span className="exercise-picker__label">{config.label}</span>
            <span
              className={`exercise-picker__tag${isHoldExercise(key) ? ' exercise-picker__tag--hold' : ''}`}
              aria-hidden="true"
            >
              {isHoldExercise(key) ? 'Hold timer' : 'Reps'}
            </span>
          </button>
        ))}
      </div>

      <p className="panel__tip">{SETUP_TIPS[exercise] || SETUP_TIPS.squat}</p>

      <ul className="checklist">
        <li className={ready ? 'is-done' : ''}>
          {engine === 'error' ? 'Camera unavailable' : ready ? 'Camera and pose model ready' : 'Loading camera and pose model…'}
        </li>
        <li className={isVisible ? 'is-done' : ''}>
          {isVisible ? 'You are in frame' : 'Get your joints in frame'}
        </li>
        <li>Sound on: the coach talks to you</li>
      </ul>

      {engineError && <p className="panel__error" role="alert">{engineError}</p>}

      <button type="button" className="btn btn--primary btn--big" onClick={onStart} disabled={!ready}>
        Start session
      </button>
    </section>
  )
}
