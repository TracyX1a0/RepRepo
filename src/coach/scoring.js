/**
 * Form Score: computes session quality based on detected mistakes.
 *
 * Implements R4 (Form Score — Session-Based Quality Metric) from the coach-interface spec.
 *
 * @param {Array<{type: string}>} mistakes - Array of mistakes detected during session
 * @returns {number} Form score, integer from 0 to 100
 *
 * Algorithm:
 *   - Start with 100 points
 *   - Subtract 5 points for each 'shallow' mistake (rep didn't reach full depth)
 *   - Subtract 5 points for each 'tooFast' mistake (rep completed too quickly)
 *   - Subtract 5 points for each 'sag' mistake (hips sagging during plank)
 *   - Subtract 5 points for each 'pike' mistake (hips too high during plank)
 *   - Clamp result to [0, 100]
 *   - 'outOfFrame' mistakes are never included in the mistakes list and cost nothing
 *
 * Properties:
 *   - Deterministic: same mistakes always produce same score
 *   - All scored mistakes cost 5 points each: shallow, tooFast, sag, pike
 *   - Result is always an integer in [0, 100]
 */
export function computeFormScore(mistakes) {
  let score = 100

  // Deduct 5 points for each scored mistake
  for (const mistake of mistakes) {
    if (['shallow', 'tooFast', 'sag', 'pike'].includes(mistake.type)) {
      score -= 5
    }
  }

  // Clamp to [0, 100]
  return Math.max(0, Math.min(100, score))
}
