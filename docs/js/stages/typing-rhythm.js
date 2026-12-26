/**
 * Rhythm of a person typing on a keyboard. Pure and deterministic: the irregularity comes from
 * a fixed table, so the same text is always typed the same way.
 */

/** Time before each character. The length shares no factor with common words, so no beat repeats. */
const KEYSTROKE_DELAYS_MS = Object.freeze([96, 132, 74, 158, 88, 116, 64, 176, 102, 82, 144]);
/** Extra rest once a punctuation mark is typed, before the next character. */
const PUNCTUATION_REST_MS = 420;
/** The hand stops between two lines, as if looking for the next words. */
const NEXT_LINE_REST_MS = 1100;
const PUNCTUATION_BEFORE_CURSOR = /[.,;:!?]$/;

function restBefore(typedText, lineIndex) {
  if (typedText === '') {
    return lineIndex === 0 ? 0 : NEXT_LINE_REST_MS;
  }
  return PUNCTUATION_BEFORE_CURSOR.test(typedText) ? PUNCTUATION_REST_MS : 0;
}

/**
 * Plans every keystroke of a text.
 * @param {string[]} lines
 * @returns {Array<{ lineIndex: number, text: string, delayMs: number }>} In typing order: how long
 *   to wait, then what the line shows from its start.
 */
export function planKeystrokes(lines) {
  const strokes = [];
  for (const [lineIndex, line] of lines.entries()) {
    let typedText = '';
    for (const character of line) {
      const delayMs =
        KEYSTROKE_DELAYS_MS[strokes.length % KEYSTROKE_DELAYS_MS.length] +
        restBefore(typedText, lineIndex);
      typedText += character;
      strokes.push({ lineIndex, text: typedText, delayMs });
    }
  }
  return strokes;
}
