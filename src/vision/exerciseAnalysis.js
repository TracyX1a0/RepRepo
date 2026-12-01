import { calculateAngle } from "./squatAnalysis.js";

export const EXERCISE_CONFIGS = {
  squat: {
    label: "Squats",
    leftJoints: [23, 25, 27],
    rightJoints: [24, 26, 28],
    startAngle: 160,
    bottomAngle: 110,
    baselineAngle: 170,
  },
  pushup: {
    label: "Pushups",
    leftJoints: [11, 13, 15],
    rightJoints: [12, 14, 16],
    startAngle: 155,
    bottomAngle: 90,
    baselineAngle: 165,
  },
  curl: {
    label: "Bicep Curls",
    leftJoints: [11, 13, 15],
    rightJoints: [12, 14, 16],
    startAngle: 155,
    bottomAngle: 50,
    baselineAngle: 165,
  },
  lunge: {
    label: "Lunges",
    leftJoints: [23, 25, 27],
    rightJoints: [24, 26, 28],
    startAngle: 160,
    bottomAngle: 100,
    baselineAngle: 170,
  },
  crunch: {
    label: "Crunches",
    leftJoints: [11, 23, 25],
    rightJoints: [12, 24, 26],
    startAngle: 120,
    bottomAngle: 100,
    baselineAngle: 130,
  },
  plank: {
    label: "Plank",
    mode: "hold",
    leftJoints: [11, 23, 27],
    rightJoints: [12, 24, 28],
    straightAngle: 160,
  },
};

/**
 * Analyzes a pose for the given exercise using the more visible side of the
 * body. The primary angle is measured at the middle joint of the side's three
 * configured landmarks.
 *
 * @param {Array<{x: number, y: number, visibility?: number}>|null} landmarks
 * @param {string} [exerciseKey="squat"] Key of EXERCISE_CONFIGS; unknown keys fall back to squat.
 * @returns {{isVisible: boolean, side: "left"|"right", primaryAngle: number|null, posture: "standing"|"partial"|"bottom"|"unknown", depthPercent: number}|null}
 *   null if there are not enough landmarks.
 */
export function analyzeExercisePose(landmarks, exerciseKey = "squat") {
  if (!landmarks || landmarks.length < 29) return null;

  const config = EXERCISE_CONFIGS[exerciseKey] || EXERCISE_CONFIGS.squat;

  const leftPoints = config.leftJoints.map((index) => landmarks[index]);
  const rightPoints = config.rightJoints.map((index) => landmarks[index]);

  const averageVisibility = (points) =>
    points.reduce((sum, pt) => sum + (pt?.visibility ?? 0), 0) / points.length;

  const side =
    averageVisibility(leftPoints) >= averageVisibility(rightPoints)
      ? "left"
      : "right";
  const [a, b, c] = side === "left" ? leftPoints : rightPoints;

  const allVisible = [a, b, c].every((pt) => (pt?.visibility ?? 0) >= 0.5);

  if (!allVisible) {
    return {
      isVisible: false,
      side,
      primaryAngle: null,
      posture: "unknown",
      depthPercent: 0,
    };
  }

  const primaryAngle = Math.round(calculateAngle(a, b, c));

  let posture = "partial";
  if (primaryAngle >= config.startAngle) posture = "standing";
  else if (primaryAngle <= config.bottomAngle) posture = "bottom";

  const depthPercent = Math.round(
    Math.min(
      100,
      Math.max(
        0,
        ((config.baselineAngle - primaryAngle) /
          (config.baselineAngle - config.bottomAngle)) *
          100
      )
    )
  );

  return { isVisible: true, side, primaryAngle, posture, depthPercent };
}
