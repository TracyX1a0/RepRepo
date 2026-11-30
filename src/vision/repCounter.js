/**
 * Creates a rep counter that tracks phase transitions from a primary joint
 * angle (`primaryAngle`, falling back to `kneeAngle` for squats).
 *
 * @param {{startAngle?: number, bottomAngle?: number, hysteresis?: number}} [options]
 *   startAngle: angle at or above which the rep starts/ends (default 160).
 *   bottomAngle: angle at or below which the bottom is reached (default 110).
 *   hysteresis: degrees above bottomAngle required to leave the bottom (default 5).
 * @returns {{
 *   update: (exerciseData: object|null) => {reps: number, phase: string, reachedBottom: boolean, justCompletedRep: boolean},
 *   reset: () => {reps: number, phase: string, reachedBottom: boolean, justCompletedRep: boolean}
 * }}
 */
export function createRepCounter(options = {}) {
  const { startAngle = 160, bottomAngle = 110, hysteresis = 5 } = options;

  let reps = 0;
  let phase = "standing"; // "standing" | "descending" | "bottom" | "ascending"
  let reachedBottom = false;
  let minKneeAngle = 180;

  function update(exerciseData) {
    let justCompletedRep = false;
    const angle = exerciseData?.primaryAngle ?? exerciseData?.kneeAngle ?? null;

    if (!exerciseData || !exerciseData.isVisible || angle === null) {
      return { reps, phase, reachedBottom, justCompletedRep };
    }

    if (phase === "standing") {
      if (angle < startAngle) {
        minKneeAngle = angle;
        if (angle <= bottomAngle) {
          phase = "bottom";
          reachedBottom = true;
        } else {
          phase = "descending";
        }
      }
    } else if (phase === "descending") {
      minKneeAngle = Math.min(minKneeAngle, angle);
      if (angle <= bottomAngle) {
        phase = "bottom";
        reachedBottom = true;
      } else if (angle >= startAngle) {
        // Incomplete squat: do not count a rep.
        phase = "standing";
        reachedBottom = false;
        minKneeAngle = 180;
      }
    } else if (phase === "bottom") {
      minKneeAngle = Math.min(minKneeAngle, angle);
      if (angle > bottomAngle + hysteresis) {
        phase = "ascending";
      }
    } else if (phase === "ascending") {
      if (angle <= bottomAngle) {
        phase = "bottom";
      } else if (angle >= startAngle) {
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
