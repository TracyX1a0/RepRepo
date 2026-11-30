import { useState, useEffect, useRef } from 'react'
import {
  initializePoseLandmarker,
  startPoseDetection,
  EXERCISE_CONFIGS,
  analyzeExercisePose,
  createRepCounter,
  drawPoseOverlay,
} from './vision/index.js'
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
  exerciseButtons: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '16px',
  },
  exerciseButton: {
    padding: '10px 16px',
    fontSize: '1.1rem',
    cursor: 'pointer',
    borderRadius: '8px',
    border: '2px solid #888',
  },
  exerciseButtonActive: {
    background: '#4ade80',
    color: '#000',
    borderColor: '#4ade80',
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
  const [selectedExercise, setSelectedExercise] = useState('squat')
  const selectedExerciseRef = useRef('squat')
  const [trackingState, setTrackingState] = useState({
    reps: 0,
    phase: 'standing',
    primaryAngle: null,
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

            const exerciseData = analyzeExercisePose(
              landmarks,
              selectedExerciseRef.current
            )
            drawPoseOverlay(
              canvasRef.current,
              videoRef.current,
              landmarks,
              exerciseData
            )
            const repState = repCounterRef.current.update(exerciseData)

            frameCount++
            if (repState.justCompletedRep || frameCount % 5 === 0) {
              setTrackingState({
                reps: repState.reps,
                phase: repState.phase,
                primaryAngle: exerciseData?.primaryAngle ?? null,
                depthPercent: exerciseData?.depthPercent ?? 0,
                isVisible: exerciseData?.isVisible ?? false,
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

  function handleExerciseChange(newKey) {
    setSelectedExercise(newKey)
    selectedExerciseRef.current = newKey

    const cfg = EXERCISE_CONFIGS[newKey]
    repCounterRef.current = createRepCounter({
      startAngle: cfg.startAngle,
      bottomAngle: cfg.bottomAngle,
    })

    setTrackingState({
      reps: 0,
      phase: 'standing',
      primaryAngle: null,
      depthPercent: 0,
      isVisible: false,
    })
  }

  const { reps, phase, primaryAngle, depthPercent, isVisible } = trackingState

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
        <div style={styles.exerciseButtons}>
          {Object.entries(EXERCISE_CONFIGS).map(([key, cfg]) => (
            <button
              key={key}
              type="button"
              style={{
                ...styles.exerciseButton,
                ...(key === selectedExercise ? styles.exerciseButtonActive : {}),
              }}
              onClick={() => handleExerciseChange(key)}
            >
              {cfg.label}
            </button>
          ))}
        </div>
        <div style={styles.row}>
          <span>Reps</span>
          <span style={styles.value}>{reps}</span>
        </div>
        <div style={styles.row}>
          <span>Phase</span>
          <span style={styles.value}>{phase}</span>
        </div>
        <div style={styles.row}>
          <span>Joint Angle</span>
          <span style={styles.value}>
            {primaryAngle !== null ? `${primaryAngle}°` : '--'}
          </span>
        </div>
        <div style={styles.row}>
          <span>Depth (%)</span>
          <span style={styles.value}>{depthPercent}%</span>
        </div>
        <div style={styles.row}>
          <span>Joints Visible</span>
          <span style={styles.value}>
            {isVisible ? 'Yes' : 'No - adjust frame'}
          </span>
        </div>
        <button type="button" style={styles.reset} onClick={handleReset}>
          Reset
        </button>
      </section>
    </main>
  )
}

export default App
