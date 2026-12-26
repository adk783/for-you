/**
 * How long the final message stays, whole, before the night ends.
 */

/** Time to take in the signature and look up at the star that warms. */
const SIGNATURE_MS = 2600;
/** Each line was already read once as it appeared: this is the time to read it again. */
const LINE_MS = 1400;

/**
 * @param {number} lineCount Lines of the message, without the signature.
 * @returns {number} Milliseconds.
 */
export function readingTimeMs(lineCount) {
  return SIGNATURE_MS + lineCount * LINE_MS;
}
