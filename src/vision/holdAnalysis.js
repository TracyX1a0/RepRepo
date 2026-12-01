import { calculateAngle } from "./squatAnalysis.js";

const VISIBILITY_THRESHOLD = 0.5;
const HORIZONTAL_RATIO = 0.6;

/**
 * Analyzes a plank pose by picking the more visible side and computing body-line angle.
 *
 * @param {Array<{x: number, y: number, visibility?: number}>|null} landmarks
 * @param {{leftJoints: number[], rightJoints: number[], straightAngle: number}} config
 * @returns {{
 *   isVisible: boolean,
 *   side: "left"|"right",
 *   bodyAngle: number|null,
 *   inPosition: boolean,
 *   fault: null|"sag"|"pike",
 *   holding: boolean,
 *   posture: "bottom"|"partial"|"unknown",
 *   depthPercent: number
 * }|null}
 *   null if landmarks has fewer than 29 points.
 */
export function analyzePlankPose(landmarks, config) {
  if (!landmarks || landmarks.length < 29) return null;

  const leftPoints = config.leftJoints.map((index) => landmarks[index]);
  const rightPoints = config.rightJoints.map((index) => landmarks[index]);

  const averageVisibility = (points) =>
    points.reduce((sum, pt) => sum + (pt?.visibility ?? 0), 0) / points.length;

  const side =
    averageVisibility(leftPoints) >= averageVisibility(rightPoints)
      ? "left"
      : "right";
  const [shoulder, hip, ankle] =
    side === "left" ? leftPoints : rightPoints;

  // Check if any of the three points has visibility < 0.5
  const allVisible = [shoulder, hip, ankle].every(
    (pt) => (pt?.visibility ?? 0) >= VISIBILITY_THRESHOLD
  );

  if (!allVisible) {
    return {
      isVisible: false,
      side,
      bodyAngle: null,
      inPosition: false,
      fault: null,
      holding: false,
      posture: "unknown",
      depthPercent: 0,
    };
  }

  // Compute body angle at hip joint
  const bodyAngle = Math.round(calculateAngle(shoulder, hip, ankle));

  // Compute horizontal alignment: abs(dy)/abs(dx) <= 0.6
  const dx = ankle.x - shoulder.x;
  const dy = ankle.y - shoulder.y;
  const alignment = Math.abs(dy) / Math.abs(dx);
  const inPosition = alignment <= HORIZONTAL_RATIO;

  // Determine fault: null if angle >= straightAngle, else "sag" or "pike"
  let fault = null;
  if (bodyAngle < config.straightAngle) {
    // Determine if hip is above or below the shoulder-ankle line
    let hipBelowLine;
    if (Math.abs(ankle.x - shoulder.x) < 1e-6) {
      // Vertical line: check if hip.y is below midpoint
      hipBelowLine = hip.y > (shoulder.y + ankle.y) / 2;
    } else {
      // Compute lineY at hip's x-coordinate
      const lineY = shoulder.y + (ankle.y - shoulder.y) * (hip.x - shoulder.x) / (ankle.x - shoulder.x);
      hipBelowLine = hip.y > lineY;
    }
    fault = hipBelowLine ? "sag" : "pike";
  }

  // Set holding = inPosition and fault is null
  const holding = inPosition && fault === null;

  // Determine posture
  let posture = "unknown";
  if (holding) {
    posture = "bottom";
  } else if (inPosition && fault !== null) {
    posture = "partial";
  }

  // Compute depthPercent: 0% at 140°, 100% at 180°, clamped 0–100
  const depthPercent = Math.round(
    Math.min(
      100,
      Math.max(0, ((bodyAngle - 140) / (180 - 140)) * 100)
    )
  );

  return {
    isVisible: true,
    side,
    bodyAngle,
    inPosition,
    fault,
    holding,
    posture,
    depthPercent,
  };
}

/**
 * Creates a hold timer that accumulates time only while holding is true.
 *
 * @returns {{
 *   update: (data: {holding: boolean}, now: number) => {holdMs: number, holding: boolean},
 *   reset: () => void
 * }}
 */
export function createHoldTimer() {
  let holdMs = 0;
  let lastNow = null;
  let lastHolding = false;

  /**
   * @param {{holding: boolean}|null|undefined} data
   * @param {number} now milliseconds (performance.now())
   * @returns {{holdMs: number, holding: boolean}}
   */
  function update(data, now) {
    // Treat null or undefined data as not holding
    const isHolding = data?.holding === true;

    if (lastNow !== null && lastHolding && isHolding) {
      holdMs += now - lastNow;
    }

    lastNow = now;
    lastHolding = isHolding;

    return { holdMs, holding: isHolding };
  }

  /**
   * Resets the timer and clears internal state.
   */
  function reset() {
    holdMs = 0;
    lastNow = null;
    lastHolding = false;
  }

  return { update, reset };
}
