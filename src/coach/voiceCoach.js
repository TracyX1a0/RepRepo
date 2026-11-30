/**
 * Voice coach: PLACEHOLDER, to be implemented with Kiro from the
 * coach-interface spec (task: "Implement the voice coach").
 *
 * Contract used by useCoachSession:
 *   createVoiceCoach() -> { say(text: string): boolean, cancel(): void }
 *   say() returns true if the line was spoken, false if it was skipped.
 *
 * This placeholder only logs, so the rest of the app runs without sound.
 */
export function createVoiceCoach() {
  return {
    say(text) {
      console.info('[voice placeholder]', text)
      return false
    },
    cancel() {},
  }
}
