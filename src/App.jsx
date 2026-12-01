import { useCallback, useState } from 'react'
import { useCoachSession } from './coach/useCoachSession.js'
import { useMemory } from './memory/useMemory.js'
import { CameraStage } from './coach/components/CameraStage.jsx'
import { StartPanel } from './coach/components/StartPanel.jsx'
import { LivePanel } from './coach/components/LivePanel.jsx'
import { SummaryPanel } from './coach/components/SummaryPanel.jsx'
import './coach/coach.css'

function App() {
  const [exercise, setExercise] = useState('squat')

  const memory = useMemory()

  const { saveSession, saveState, saveError, retry, comparison } = memory

  const handleSessionEnd = useCallback((record) => {
    saveSession(record)
  }, [saveSession])

  const session = useCoachSession({ exercise, onSessionEnd: handleSessionEnd })
  const { status, live } = session

  return (
    <div className="app">
      <header className="app__header">
        <h1 className="brand">
          <svg
            className="brand__icon"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              className="brand__icon-line"
              d="M5 4.5v8M15 8c0 3.5-10 2-10 4.5"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <circle className="brand__icon-node" cx="5" cy="3.5" r="2" />
            <circle className="brand__icon-node brand__icon-node--good" cx="15" cy="6.5" r="2" />
            <circle className="brand__icon-node" cx="5" cy="15.5" r="2" />
          </svg>
          Rep<span className="brand__accent">Repo</span>
        </h1>
        <p className="app__tagline">Your form coach, with a commit history.</p>
      </header>

      <main className={`app__main app__main--${status}`}>
        <div className="app__stage-col">
          <CameraStage
            videoRef={session.videoRef}
            canvasRef={session.canvasRef}
            status={status}
            countdown={session.countdown}
            lastCue={session.lastCue}
            isVisible={live.isVisible}
            engine={session.engine}
          />

          {status === 'idle' && (
            <ul className="stage-strip" aria-label="How RepRepo works">
              <li className="stage-strip__graphic" aria-hidden="true">
                <svg width="56" height="20" viewBox="0 0 56 20" fill="none" focusable="false">
                  <path
                    className="stage-strip__pulse"
                    d="M4 10h10l3-6 5 12 4-9 2 3h14"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle className="stage-strip__node" cx="4" cy="10" r="2" />
                  <circle className="stage-strip__node stage-strip__node--good" cx="52" cy="10" r="2" />
                </svg>
              </li>
              <li className="stage-strip__item">Local MediaPipe</li>
              <li className="stage-strip__item">Voice coach</li>
              <li className="stage-strip__item">Git memory</li>
            </ul>
          )}
        </div>

        {status === 'idle' && (
          <StartPanel
            exercise={exercise}
            onExerciseChange={setExercise}
            onStart={session.start}
            engine={session.engine}
            engineError={session.engineError}
            isVisible={live.isVisible}
          />
        )}

        {(status === 'countdown' || status === 'active') && (
          <LivePanel
            exercise={exercise}
            status={status}
            live={live}
            elapsedSec={session.elapsedSec}
            onStop={session.stop}
          />
        )}

        {status === 'summary' && session.summary && (
          <SummaryPanel
            summary={session.summary}
            onRestart={session.backToStart}
            saveState={saveState}
            saveError={saveError}
            onRetry={retry}
            comparison={comparison}
          />
        )}
      </main>
    </div>
  )
}

export default App
