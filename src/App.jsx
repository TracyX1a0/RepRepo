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
          Rep<span className="brand__accent">Repo</span>
        </h1>
        <p className="app__tagline">Your form coach, with a commit history.</p>
      </header>

      <main className="app__main">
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
