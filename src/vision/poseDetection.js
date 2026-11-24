import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";

const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm";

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
    throw new Error(`Failed to load MediaPipe WASM files: ${err.message}`);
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
      throw new Error(`Failed to initialize PoseLandmarker: ${err.message}`);
    }
  }
}
