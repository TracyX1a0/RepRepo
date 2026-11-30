/**
 * Voice Coach: speaks cues using the Web Speech API.
 *
 * Implements R3 (Voice Coach — Real-Time Speech Feedback) from the coach-interface spec.
 *
 * @param {{now?: () => number, speech?: SpeechSynthesis, makeUtterance?: (text: string) => SpeechSynthesisUtterance}} options - Optional dependencies for testing
 * @returns {{say: (text: string) => boolean, cancel: () => void}}
 *
 * Contract:
 *   - say(text): uses window.speechSynthesis.speak() to synthesize and play audio
 *     * Cancels any line still speaking before starting a new one
 *     * Enforces 5-second cooldown: won't speak any line until 5 seconds have passed since last speech started
 *     * Enforces 15-second repeat prevention: the same text may not be spoken again within 15 seconds
 *     * Always speaks the first line, even if it comes within 5 seconds of initialization
 *     * Different cues only need the 5-second cooldown
 *     * Returns true if speech started, false if skipped (cooldown or repeat)
 *     * If skipped, does NOT queue the speech
 *   - cancel(): calls window.speechSynthesis.cancel() to silence pending cues
 */
export function createVoiceCoach(options = {}) {
  const {
    now = () => performance.now(),
    speech = typeof window !== 'undefined' ? window.speechSynthesis : null,
    makeUtterance = (text) => new SpeechSynthesisUtterance(text),
  } = options

  if (!speech) {
    console.warn('[voice coach] Speech synthesis not available.')
    return {
      say() {
        return false
      },
      cancel() {},
    }
  }

  let lastSpeakTime = -Infinity // timestamp (in ms) when last speech started; -Infinity ensures first line is always spoken
  let lastText = '' // the last text that was spoken
  let lastTextTime = -Infinity // timestamp when lastText was last spoken

  return {
    /**
     * Speak text using Web Speech API.
     * @param {string} text - The text to speak
     * @returns {boolean} true if speech started, false if skipped
     */
    say(text) {
      const currentTime = now()
      const timeSinceLastSpeak = currentTime - lastSpeakTime
      const timeSinceLastText = currentTime - lastTextTime

      // Check 5-second cooldown: 5000ms must pass since last speech started (any line)
      if (timeSinceLastSpeak < 5000) {
        return false
      }

      // Check 15-second repeat prevention: same text can't be spoken within 15 seconds
      if (text === lastText && timeSinceLastText < 15000) {
        return false
      }

      // Cancel any line still speaking before starting a new one
      speech.cancel()

      // Create and speak the utterance
      const utterance = makeUtterance(text)
      speech.speak(utterance)

      // Record this speak event
      lastSpeakTime = currentTime
      lastText = text
      lastTextTime = currentTime

      return true
    },

    /**
     * Cancel any pending or playing speech.
     */
    cancel() {
      speech.cancel()
    },
  }
}
