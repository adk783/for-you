import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  PassphraseTooWeakError,
  assertPassphraseIsStrong,
  normalizePassphrase,
} from '../../docs/js/core/passphrase.js';

const NORMALIZATION_CASES = [
  ['lowercases', 'The Blue Door', 'the blue door'],
  ['strips accents', 'O chão da estação só em Škofja', 'o chao da estacao so em skofja'],
  ['treats composed and decomposed accents alike', 'cafe\u0301', 'cafe'],
  ['turns punctuation into single spaces', 'wait... what?!  yes', 'wait what yes'],
  ['treats straight and curly apostrophes alike', 'don\u2019t', 'don t'],
  ['collapses spaces, tabs and line breaks', 'one \t two\r\n three', 'one two three'],
  ['trims both ends', '  hello there. ', 'hello there'],
  ['ignores a byte order mark', '\uFEFFhello', 'hello'],
  ['keeps digits', 'Room 12, floor 3', 'room 12 floor 3'],
  ['keeps non-Latin letters', 'Привет, мир', 'привет мир'],
  ['returns an empty string when nothing is left', ' ...!? ', ''],
];

for (const [title, input, expected] of NORMALIZATION_CASES) {
  test(`normalizePassphrase ${title}`, () => {
    assert.equal(normalizePassphrase(input), expected);
  });
}

test('normalizePassphrase is idempotent', () => {
  const once = normalizePassphrase('¡Onde  está, então, o Elétrico!');
  assert.equal(normalizePassphrase(once), once);
});

test('assertPassphraseIsStrong accepts four words and twenty characters', () => {
  assert.doesNotThrow(() => assertPassphraseIsStrong('Rain on the old square'));
});

test('assertPassphraseIsStrong rejects fewer than four words', () => {
  assert.throws(
    () => assertPassphraseIsStrong('extraordinarily complicated sentence'),
    PassphraseTooWeakError,
  );
});

test('assertPassphraseIsStrong counts characters after normalization', () => {
  assert.throws(() => assertPassphraseIsStrong('a, b, c, d!!!!!!!!!!!!!!!!!!!'), PassphraseTooWeakError);
});

test('the weakness error never repeats the passphrase', () => {
  assert.throws(
    () => assertPassphraseIsStrong('hunter two'),
    (error) => !error.message.includes('hunter'),
  );
});
