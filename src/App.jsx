import { useState, useEffect, useRef } from 'react'
import { initializePoseLandmarker, startPoseDetection } from './vision/poseDetection.js'
import { analyzeSquatPose } from './vision/squatAnalysis.js'
import { createRepCounter } from './vision/repCounter.js'
import { drawPoseOverlay } from './vision/poseOverlay.js'
import './App.css'

const styles = {
  container: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '24px',
    justifyContent: 'center',
    alignItems: 'flex-start',
    padding: '24px',
  },
  video: {
    width: '100%',
    maxWidth: '640px',
    borderRadius: '12px',
    background: '#000',
  },
  panel: {
    minWidth: '280px',
    padding: '24px',
    borderRadius: '12px',
    border: '1px solid #888',
    textAlign: 'left',
  },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '24px',
    fontSize: '1.5rem',
    margin: '12px 0',
  },
  value: {
    fontWeight: 700,
  },
  reset: {
    marginTop: '16px',
    padding: '12px 24px',
    fontSize: '1.25rem',
    cursor: 'pointer',
  },
}

function App() {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const poseLandmarkerRef = useRef(null)
  const latestLandmarksRef = useRef(null)
  const repCounterRef = useRef(createRepCounter())
  const [trackingState, setTrackingState] = useState({
    reps: 0,
    phase: 'standing',
    kneeAngle: null,
    depthPercent: 0,
    isVisible: false,
  })

  // Webcam access test
  useEffect(() => {
    let stream

    async function startCamera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true })
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      } catch (err) {
        console.error('Webcam access failed:', err)
      }
    }

    startCamera()

    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop())
      }
    }
  }, [])

  // MediaPipe initialization and detection loop
  useEffect(() => {
    let isCancelled = false
    let stopDetection = null

    async function init() {
      try {
        const poseLandmarker = await initializePoseLandmarker()

        if (isCancelled) {
          poseLandmarker.close()
          return
        }

        poseLandmarkerRef.current = poseLandmarker
        console.log('MediaPipe initialized successfully')

        let frameCount = 0
        stopDetection = startPoseDetection(
          poseLandmarker,
          videoRef.current,
          (landmarks) => {
            latestLandmarksRef.current = landmarks

            const squatData = analyzeSquatPose(landmarks)
            drawPoseOverlay(
              canvasRef.current,
              videoRef.current,
              landmarks,
              squatData
            )
            const repState = repCounterRef.current.update(squatData)

            frameCount++
            if (repState.justCompletedRep || frameCount % 5 === 0) {
              setTrackingState({
                reps: repState.reps,
                phase: repState.phase,
                kneeAngle: squatData?.kneeAngle ?? null,
                depthPercent: squatData?.depthPercent ?? 0,
                isVisible: squatData?.isVisible ?? false,
              })
            }
          }
        )
      } catch (err) {
        console.error(err)
      }
    }

    init()

    return () => {
      isCancelled = true
      if (stopDetection) stopDetection()
      if (poseLandmarkerRef.current) {
        poseLandmarkerRef.current.close()
        poseLandmarkerRef.current = null
      }
    }
  }, [])

  function handleReset() {
    repCounterRef.current.reset()
    setTrackingState((prev) => ({ ...prev, reps: 0, phase: 'standing' }))
  }

  const { reps, phase, kneeAngle, depthPercent, isVisible } = trackingState

  return (
    <main style={styles.container}>
      <div style={{ position: 'relative', display: 'inline-block' }}>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          style={{ display: 'block', width: '100%' }}
        />
        <canvas
          ref={canvasRef}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
          }}
        />
      </div>

      <section style={styles.panel}>
        <div style={styles.row}>
          <span>Reps</span>
          <span style={styles.value}>{reps}</span>
        </div>
        <div style={styles.row}>
          <span>Phase</span>
          <span style={styles.value}>{phase}</span>
        </div>
        <div style={styles.row}>
          <span>Knee Angle</span>
          <span style={styles.value}>
            {kneeAngle !== null ? `${kneeAngle}°` : '--'}
          </span>
        </div>
        <div style={styles.row}>
          <span>Depth (%)</span>
          <span style={styles.value}>{depthPercent}%</span>
        </div>
        <div style={styles.row}>
          <span>Full Body Visible</span>
          <span style={styles.value}>{isVisible ? 'Yes' : 'No - step back'}</span>
        </div>
        <button type="button" style={styles.reset} onClick={handleReset}>
          Reset
        </button>
      </section>
    </main>
  )
}

export default App
