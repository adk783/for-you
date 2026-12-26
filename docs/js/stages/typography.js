/**
 * Pure text preparation for the opening page: quotes and apostrophes.
 * Text that is already typeset goes through unchanged.
 */

const OPENING_CONTEXT = '(^|[\\s([{\\u2014\\u2013\\u201c\\u2018])';
const OPENING_DOUBLE_QUOTE = new RegExp(`${OPENING_CONTEXT}"`, 'gu');
const OPENING_SINGLE_QUOTE = new RegExp(`${OPENING_CONTEXT}'`, 'gu');

/**
 * Replaces straight quotes and apostrophes with typographic ones.
 * @param {string} text
 * @returns {string}
 */
export function setQuotes(text) {
  return text
    .replace(OPENING_DOUBLE_QUOTE, '$1\u201c')
    .replaceAll('"', '\u201d')
    .replace(OPENING_SINGLE_QUOTE, '$1\u2018')
    .replaceAll("'", '\u2019');
}
