import assert from 'node:assert/strict';
import { test } from 'node:test';

import { planKeystrokes } from '../../docs/js/stages/typing-rhythm.js';

const LINES = ['Not really.', '412 days, no wind.'];
const MAX_TOTAL_MS = 6000;

function delayBefore(strokes, lineIndex, text) {
  return strokes.find((stroke) => stroke.lineIndex === lineIndex && stroke.text === text).delayMs;
}

function median(values) {
  return values.toSorted((left, right) => left - right)[Math.floor(values.length / 2)];
}

test('types every line one character at a time, in order', () => {
  const strokes = planKeystrokes(['Hi.', 'Yes']);
  assert.deepEqual(
    strokes.map(({ lineIndex, text }) => [lineIndex, text]),
    [
      [0, 'H'],
      [0, 'Hi'],
      [0, 'Hi.'],
      [1, 'Y'],
      [1, 'Ye'],
      [1, 'Yes'],
    ],
  );
});

test('is deterministic', () => {
  assert.deepEqual(planKeystrokes(LINES), planKeystrokes(LINES));
});

test('the rhythm is irregular, never two equal delays in a row inside a word', () => {
  const delays = planKeystrokes(['longer']).map(({ delayMs }) => delayMs);
  assert.ok(new Set(delays).size > 3);
  assert.ok(delays.every((delay, index) => index === 0 || delay !== delays[index - 1]));
});

test('rests longer after a comma, and longer still between two lines', () => {
  const strokes = planKeystrokes(LINES);
  const usual = median(strokes.map(({ delayMs }) => delayMs));
  const afterComma = delayBefore(strokes, 1, '412 days, ');
  const betweenLines = delayBefore(strokes, 1, '4');
  assert.ok(afterComma > usual * 2);
  assert.ok(betweenLines > afterComma * 1.5);
});

test('keeps a character made of several code units whole', () => {
  assert.deepEqual(
    planKeystrokes(['a\u{1D11E}']).map(({ text }) => text),
    ['a', 'a\u{1D11E}'],
  );
});

test('a two-line answer takes a few seconds, not more', () => {
  const total = planKeystrokes(LINES).reduce((sum, { delayMs }) => sum + delayMs, 0);
  assert.ok(total > 3000 && total < MAX_TOTAL_MS, `${total} ms`);
});
