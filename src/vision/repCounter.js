/**
 * Creates a squat rep counter that tracks phase transitions from knee angle.
 *
 * @returns {{
 *   update: (squatData: object|null) => {reps: number, phase: string, reachedBottom: boolean, justCompletedRep: boolean},
 *   reset: () => {reps: number, phase: string, reachedBottom: boolean, justCompletedRep: boolean}
 * }}
 */
export function createRepCounter() {
  let reps = 0;
  let phase = "standing"; // "standing" | "descending" | "bottom" | "ascending"
  let reachedBottom = false;
  let minKneeAngle = 180;

  function update(squatData) {
    let justCompletedRep = false;

    if (!squatData || !squatData.isVisible || squatData.kneeAngle === null) {
      return { reps, phase, reachedBottom, justCompletedRep };
    }

    const { kneeAngle } = squatData;

    if (phase === "standing") {
      if (kneeAngle < 160) {
        minKneeAngle = kneeAngle;
        if (kneeAngle <= 110) {
          phase = "bottom";
          reachedBottom = true;
        } else {
          phase = "descending";
        }
      }
    } else if (phase === "descending") {
      minKneeAngle = Math.min(minKneeAngle, kneeAngle);
      if (kneeAngle <= 110) {
        phase = "bottom";
        reachedBottom = true;
      } else if (kneeAngle >= 160) {
        // Incomplete squat: do not count a rep.
        phase = "standing";
        reachedBottom = false;
        minKneeAngle = 180;
      }
    } else if (phase === "bottom") {
      minKneeAngle = Math.min(minKneeAngle, kneeAngle);
      if (kneeAngle > 115) {
        phase = "ascending";
      }
    } else if (phase === "ascending") {
      if (kneeAngle <= 110) {
        phase = "bottom";
      } else if (kneeAngle >= 160) {
        if (reachedBottom) reps += 1;
        justCompletedRep = reachedBottom;
        phase = "standing";
        reachedBottom = false;
        minKneeAngle = 180;
      }
    }

    return { reps, phase, reachedBottom, justCompletedRep };
  }

  function reset() {
    reps = 0;
    phase = "standing";
    reachedBottom = false;
    minKneeAngle = 180;

    return { reps, phase, reachedBottom, justCompletedRep: false };
  }

  return { update, reset };
}
