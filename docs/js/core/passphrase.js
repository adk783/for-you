/**
 * Passphrase handling shared by the build tool and the browser. Pure logic, no DOM.
 */

/** Fewest words a passphrase may have once normalized. */
export const MIN_PASSPHRASE_WORDS = 4;

/** Fewest characters a passphrase may have once normalized. */
export const MIN_PASSPHRASE_CHARACTERS = 20;

const COMBINING_MARKS = /\p{M}+/gu;
const NON_ALPHANUMERIC_RUNS = /[^\p{L}\p{N}]+/gu;

/** Thrown when a passphrase is too short to protect published files. */
export class PassphraseTooWeakError extends Error {
  name = 'PassphraseTooWeakError';
}

/**
 * Reduces a passphrase to what matters when typing it on a phone:
 * case, accents, punctuation and spacing differences disappear.
 * @param {string} text Passphrase as typed.
 * @returns {string} Lowercase words separated by single spaces, possibly empty.
 */
export function normalizePassphrase(text) {
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .replace(NON_ALPHANUMERIC_RUNS, ' ')
    .trim();
}

/**
 * Checks that a passphrase is long enough to resist offline guessing.
 * @param {string} text Passphrase as typed.
 * @throws {PassphraseTooWeakError} When it has too few words or characters after normalization.
 */
export function assertPassphraseIsStrong(text) {
  const normalized = normalizePassphrase(text);
  const wordCount = normalized.split(' ').filter(Boolean).length;
  if (wordCount < MIN_PASSPHRASE_WORDS || normalized.length < MIN_PASSPHRASE_CHARACTERS) {
    throw new PassphraseTooWeakError(
      `The passphrase needs at least ${MIN_PASSPHRASE_WORDS} words and ` +
        `${MIN_PASSPHRASE_CHARACTERS} characters (punctuation does not count).`,
    );
  }
}
