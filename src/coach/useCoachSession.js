import { useCallback, useEffect, useRef, useState } from 'react'
import {
  initializePoseLandmarker,
  startPoseDetection,
  EXERCISE_CONFIGS,
  analyzeExercisePose,
  analyzePlankPose,
  createRepCounter,
  createHoldTimer,
  drawPoseOverlay,
} from '../vision/index.js'
import { createMistakeDetector } from './mistakeDetector.js'
import { createHoldDetector } from './holdDetector.js'
import { createVoiceCoach } from './voiceCoach.js'
import { computeFormScore } from './scoring.js'
import { buildSessionRecord } from './session.js'

const COUNTDOWN_SECONDS = 3
const UI_UPDATE_EVERY_N_FRAMES = 4

const INITIAL_LIVE = {
  reps: 0,
  phase: 'standing',
  holdSec: 0,
  holding: false,
  fault: null,
  primaryAngle: null,
  depthPercent: 0,
  isVisible: false,
}

function configFor(exercise) {
  return EXERCISE_CONFIGS[exercise] || EXERCISE_CONFIGS.squat
}

/** Rep exercises go through the rep counter; hold exercises (plank) through the hold timer. */
export function isHoldExercise(exercise) {
  return configFor(exercise).mode === 'hold'
}

function analyze(landmarks, exercise) {
  return isHoldExercise(exercise)
    ? analyzePlankPose(landmarks, configFor(exercise))
    : analyzeExercisePose(landmarks, exercise)
}

/** Pose numbers shown in every state: angle, depth or body-line bar, tracking. */
function poseView(data) {
  return {
    primaryAngle: data?.primaryAngle ?? data?.bodyAngle ?? null,
    depthPercent: data?.depthPercent ?? 0,
    isVisible: data?.isVisible ?? false,
  }
}

/**
 * Runs one coaching session on top of the Vision Engine.
 *
 * status: 'idle' -> 'countdown' -> 'active' -> 'summary' -> 'idle'
 * Rep exercises count reps; hold exercises (config.mode === 'hold') time the hold.
 * engine: 'loading' | 'ready' | 'error' (camera + MediaPipe)
 *
 * @param {{exercise: string, onSessionEnd?: (record: import('./session.js').SessionRecord) => void}} params
 */
export function useCoachSession({ exercise, onSessionEnd }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)

  const [engine, setEngine] = useState('loading')
  const [engineError, setEngineError] = useState(null)
  const [status, setStatus] = useState('idle')
  const [countdown, setCountdown] = useState(0)
  const [live, setLive] = useState(INITIAL_LIVE)
  const [lastCue, setLastCue] = useState(null)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [summary, setSummary] = useState(null)

  const statusRef = useRef('idle')
  const exerciseRef = useRef(exercise)
  const onSessionEndRef = useRef(onSessionEnd)
  const counterRef = useRef(createRepCounter())
  const detectorRef = useRef(createMistakeDetector())
  const holdTimerRef = useRef(createHoldTimer())
  const holdDetectorRef = useRef(createHoldDetector())
  const voiceRef = useRef(null)
  const mistakesRef = useRef([])
  const startedAtRef = useRef({ iso: null, perf: 0 })
  const countdownTimerRef = useRef(null)

  useEffect(() => {
    exerciseRef.current = exercise
  }, [exercise])

  useEffect(() => {
    onSessionEndRef.current = onSessionEnd
  }, [onSessionEnd])

  const goTo = useCallback((next) => {
    statusRef.current = next
    setStatus(next)
  }, [])

  // Camera, MediaPipe and the per-frame loop. Detection always runs so the
  // skeleton is visible while the user lines up; counting only runs when active.
  useEffect(() => {
    let cancelled = false
    let stream = null
    let landmarker = null
    let stopDetection = null
    let frame = 0

    function onFrame(landmarks) {
      const exercise = exerciseRef.current
      const data = analyze(landmarks, exercise)
      drawPoseOverlay(canvasRef.current, videoRef.current, landmarks, data)
      frame += 1

      if (statusRef.current !== 'active') {
        if (frame % UI_UPDATE_EVERY_N_FRAMES === 0) {
          setLive((prev) => ({ ...prev, ...poseView(data) }))
        }
        return
      }

      const now = performance.now()
      let event
      let progress
      let changed = false

      if (isHoldExercise(exercise)) {
        const { holdMs, holding } = holdTimerRef.current.update(data, now)
        event = holdDetectorRef.current.update(data, now)
        progress = { reps: 0, phase: holding ? 'holding' : 'standing', holdSec: Math.floor(holdMs / 1000), holding, fault: data?.fault ?? null }
      } else {
        const repState = counterRef.current.update(data)
        event = detectorRef.current.update(data, repState, now)
        progress = { reps: repState.reps, phase: repState.phase, holdSec: 0, holding: false, fault: null }
        changed = repState.justCompletedRep
      }

      if (event) {
        const t = Math.round((now - startedAtRef.current.perf) / 100) / 10
        if (event.scored) {
          mistakesRef.current.push({ type: event.type, t, rep: progress.reps })
        }
        setLastCue({ ...event, id: now })
        voiceRef.current?.say(event.cue)
      }

      if (event || changed || frame % UI_UPDATE_EVERY_N_FRAMES === 0) {
        setLive({ ...progress, ...poseView(data) })
      }
    }

    async function init() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        if (cancelled) return
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})

        landmarker = await initializePoseLandmarker()
        if (cancelled) {
          landmarker.close()
          return
        }
        stopDetection = startPoseDetection(landmarker, videoRef.current, onFrame)
        setEngine('ready')
      } catch (err) {
        if (cancelled) return
        console.error(err)
        setEngineError(
          err?.name === 'NotAllowedError'
            ? 'Camera access was blocked. Allow the camera in your browser and reload.'
            : 'The camera or pose model could not start. Use Chrome and reload the page.'
        )
        setEngine('error')
      }
    }

    init()

    return () => {
      cancelled = true
      if (stopDetection) stopDetection()
      if (landmarker) landmarker.close()
      if (stream) stream.getTracks().forEach((track) => track.stop())
    }
  }, [])

  // Session clock.
  useEffect(() => {
    if (status !== 'active') return undefined
    const timer = setInterval(() => {
      setElapsedSec(Math.floor((performance.now() - startedAtRef.current.perf) / 1000))
    }, 250)
    return () => clearInterval(timer)
  }, [status])

  useEffect(() => () => clearInterval(countdownTimerRef.current), [])

  const beginActive = useCallback(() => {
    startedAtRef.current = { iso: new Date().toISOString(), perf: performance.now() }
    goTo('active')
    voiceRef.current?.say('Go!')
  }, [goTo])

  /** Must be called from a click: browsers only allow speech after a user gesture. */
  const start = useCallback(() => {
    if (engine !== 'ready' || statusRef.current !== 'idle') return

    const config = configFor(exerciseRef.current)
    counterRef.current = createRepCounter({
      startAngle: config.startAngle,
      bottomAngle: config.bottomAngle,
    })
    detectorRef.current = createMistakeDetector({
      exercise: exerciseRef.current,
      startAngle: config.startAngle,
    })
    holdTimerRef.current = createHoldTimer()
    holdDetectorRef.current = createHoldDetector()
    voiceRef.current = voiceRef.current || createVoiceCoach()
    mistakesRef.current = []

    setLive(INITIAL_LIVE)
    setLastCue(null)
    setElapsedSec(0)
    setSummary(null)
    setCountdown(COUNTDOWN_SECONDS)
    goTo('countdown')

    let remaining = COUNTDOWN_SECONDS
    clearInterval(countdownTimerRef.current)
    countdownTimerRef.current = setInterval(() => {
      remaining -= 1
      setCountdown(remaining)
      if (remaining <= 0) {
        clearInterval(countdownTimerRef.current)
        beginActive()
      }
    }, 1000)
  }, [engine, goTo, beginActive])

  const stop = useCallback(() => {
    clearInterval(countdownTimerRef.current)
    voiceRef.current?.cancel()

    if (statusRef.current === 'countdown') {
      goTo('idle')
      return
    }
    if (statusRef.current !== 'active') return

    const hold = isHoldExercise(exerciseRef.current)
    // Passing no pose data reads the totals without counting anything new.
    const reps = hold ? 0 : counterRef.current.update(null).reps
    const holdSec = hold ? Math.floor(holdTimerRef.current.update(null, performance.now()).holdMs / 1000) : 0
    const mistakes = [...mistakesRef.current]
    const record = buildSessionRecord({
      exercise: exerciseRef.current,
      reps,
      holdSec,
      mistakes,
      score: computeFormScore(mistakes),
      startedAt: startedAtRef.current.iso,
      durationSec: Math.round((performance.now() - startedAtRef.current.perf) / 1000),
    })

    setSummary(record)
    goTo('summary')
    onSessionEndRef.current?.(record)
  }, [goTo])

  const backToStart = useCallback(() => {
    setSummary(null)
    setLastCue(null)
    setLive(INITIAL_LIVE)
    goTo('idle')
  }, [goTo])

  return {
    videoRef,
    canvasRef,
    engine,
    engineError,
    status,
    countdown,
    live,
    lastCue,
    elapsedSec,
    summary,
    start,
    stop,
    backToStart,
  }
}
