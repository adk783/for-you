import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readingTimeMs } from '../../docs/js/sky/reading-time.js';

test('a longer message is held longer, by the same time for each line', () => {
  const perLine = readingTimeMs(4) - readingTimeMs(3);
  assert.ok(perLine > 0);
  assert.equal(readingTimeMs(5) - readingTimeMs(4), perLine);
});

test('three lines stay long enough to be read twice, five lines do not keep her waiting', () => {
  assert.ok(readingTimeMs(3) >= 6000);
  assert.ok(readingTimeMs(5) <= 12_000);
});
