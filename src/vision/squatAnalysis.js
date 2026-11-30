export const LANDMARKS = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
};

/**
 * Calculates the 2D angle in degrees (0 to 180) at vertex pointB, formed by
 * the segments B->A and B->C.
 *
 * @param {{x: number, y: number}} pointA
 * @param {{x: number, y: number}} pointB Vertex of the angle.
 * @param {{x: number, y: number}} pointC
 * @returns {number|null} Angle in degrees, or null if any point is missing.
 */
export function calculateAngle(pointA, pointB, pointC) {
  if (!pointA || !pointB || !pointC) return null;

  const radians =
    Math.atan2(pointC.y - pointB.y, pointC.x - pointB.x) -
    Math.atan2(pointA.y - pointB.y, pointA.x - pointB.x);

  let degrees = Math.abs((radians * 180) / Math.PI);
  if (degrees > 180) degrees = 360 - degrees;

  return degrees;
}

/**
 * Analyzes a pose for squat form using the more visible side of the body.
 *
 * @param {Array<{x: number, y: number, visibility?: number}>|null} landmarks
 * @returns {{isVisible: boolean, side: "left"|"right", kneeAngle: number|null, hipAngle: number|null, posture: "standing"|"partial"|"bottom"|"unknown", depthPercent: number}|null}
 *   null if there are not enough landmarks.
 */
export function analyzeSquatPose(landmarks) {
  if (!landmarks || landmarks.length < 29) return null;

  const left = {
    shoulder: landmarks[LANDMARKS.LEFT_SHOULDER],
    hip: landmarks[LANDMARKS.LEFT_HIP],
    knee: landmarks[LANDMARKS.LEFT_KNEE],
    ankle: landmarks[LANDMARKS.LEFT_ANKLE],
  };
  const right = {
    shoulder: landmarks[LANDMARKS.RIGHT_SHOULDER],
    hip: landmarks[LANDMARKS.RIGHT_HIP],
    knee: landmarks[LANDMARKS.RIGHT_KNEE],
    ankle: landmarks[LANDMARKS.RIGHT_ANKLE],
  };

  const averageVisibility = (points) =>
    points.reduce((sum, point) => sum + (point?.visibility ?? 0), 0) /
    points.length;

  const leftAverage = averageVisibility(Object.values(left));
  const rightAverage = averageVisibility(Object.values(right));

  const side = leftAverage >= rightAverage ? "left" : "right";
  const { shoulder, hip, knee, ankle } = side === "left" ? left : right;

  const allVisible = [shoulder, hip, knee, ankle].every(
    (point) => (point?.visibility ?? 0) >= 0.5
  );

  if (!allVisible) {
    return {
      isVisible: false,
      side,
      kneeAngle: null,
      hipAngle: null,
      posture: "unknown",
      depthPercent: 0,
    };
  }

  const kneeAngle = Math.round(calculateAngle(hip, knee, ankle));
  const hipAngle = Math.round(calculateAngle(shoulder, hip, knee));

  let posture = "partial";
  if (kneeAngle >= 160) posture = "standing";
  else if (kneeAngle <= 110) posture = "bottom";

  const depthPercent = Math.round(
    Math.min(100, Math.max(0, ((170 - kneeAngle) / 70) * 100))
  );

  return { isVisible: true, side, kneeAngle, hipAngle, posture, depthPercent };
}
