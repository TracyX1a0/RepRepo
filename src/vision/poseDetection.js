import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

/**
 * Initializes a MediaPipe PoseLandmarker configured for per-frame VIDEO
 * detection. Attempts GPU acceleration first; falls back to CPU if the GPU
 * delegate fails to initialize.
 *
 * @returns {Promise<PoseLandmarker>} The ready-to-use PoseLandmarker instance.
 */
export async function initializePoseLandmarker() {
  let vision;

  try {
    vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  } catch (err) {
    throw new Error(`Failed to load MediaPipe WASM files: ${err.message}`, {
      cause: err,
    });
  }

  // Try GPU first, then fall back to CPU.
  const delegates = ["GPU", "CPU"];

  for (const delegate of delegates) {
    try {
      const poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: MODEL_URL,
          delegate,
        },
        runningMode: "VIDEO",
        numPoses: 1,
      });

      if (delegate === "CPU") {
        console.warn("PoseLandmarker: GPU delegate failed, running on CPU.");
      }

      return poseLandmarker;
    } catch (err) {
      if (delegate === "GPU") {
        console.warn(
          `PoseLandmarker: GPU initialization failed (${err.message}). Trying CPU…`
        );
        continue;
      }

      // CPU also failed — nothing left to try.
      throw new Error(`Failed to initialize PoseLandmarker: ${err.message}`, {
        cause: err,
      });
    }
  }
}
/**
 * Runs pose detection on the current frame of a video element.
 *
 * @param {PoseLandmarker} poseLandmarker
 * @param {HTMLVideoElement} videoElement
 * @returns {Array|null} Landmarks of the first detected pose, or null.
 */
export function detectPoseFromVideo(poseLandmarker, videoElement) {
  if (!poseLandmarker || !videoElement || videoElement.readyState < 2) {
    return null;
  }

  const result = poseLandmarker.detectForVideo(videoElement, performance.now());

  return result?.landmarks?.[0] ?? null;
}

/**
 * Starts a requestAnimationFrame loop that runs pose detection on each new
 * video frame and passes the resulting landmarks to a callback.
 *
 * @param {PoseLandmarker} poseLandmarker
 * @param {HTMLVideoElement} videoElement
 * @param {(landmarks: Array|null) => void} onResults
 * @returns {() => void} Cleanup function that stops the loop.
 */
export function startPoseDetection(poseLandmarker, videoElement, onResults) {
  let isRunning = true;
  let animationFrameId = null;
  let lastVideoTime = -1;

  function loop() {
    if (!isRunning) return;

    if (
      videoElement &&
      videoElement.readyState >= 2 &&
      videoElement.currentTime !== lastVideoTime
    ) {
      lastVideoTime = videoElement.currentTime;
      const landmarks = detectPoseFromVideo(poseLandmarker, videoElement);
      onResults(landmarks);
    }

    animationFrameId = requestAnimationFrame(loop);
  }

  loop();

  return () => {
    isRunning = false;
    if (animationFrameId) cancelAnimationFrame(animationFrameId);
  };
}
