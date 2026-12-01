/**
 * Vision Engine
 *
 * Browser-side pose tracking and squat analysis built on MediaPipe.
 *
 * Main functions:
 * - initializePoseLandmarker: loads MediaPipe and creates a video-mode PoseLandmarker (GPU, with CPU fallback).
 * - startPoseDetection: runs detection on each new video frame and passes landmarks to a callback.
 * - analyzeSquatPose: computes knee and hip angles, posture and depth from landmarks.
 * - createRepCounter: tracks squat phases and counts completed reps.
 * - drawPoseOverlay: draws the skeleton over the video on a canvas.
 */

export {
  initializePoseLandmarker,
  detectPoseFromVideo,
  startPoseDetection,
} from './poseDetection.js';

export { LANDMARKS, calculateAngle, analyzeSquatPose } from './squatAnalysis.js';

export { EXERCISE_CONFIGS, analyzeExercisePose } from './exerciseAnalysis.js';

export { createRepCounter } from './repCounter.js';

export { drawPoseOverlay } from './poseOverlay.js';

export { analyzePlankPose, createHoldTimer } from './holdAnalysis.js';
