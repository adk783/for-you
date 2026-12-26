import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseConstellations, parseStars } from '../../docs/js/sky/catalog.js';

const VALID_STARS = { positions: [10, 20, 30, 40], magnitudes: [1, 5], colorIndices: [0.2] };
const VALID_CONSTELLATION = { name: 'Lyra', rank: 2, label: [1, 2], lines: [[1, 2, 3, 4]] };

test('accepts a valid catalog', () => {
  assert.equal(parseStars(VALID_STARS), VALID_STARS);
  assert.deepEqual(parseConstellations([VALID_CONSTELLATION]), [VALID_CONSTELLATION]);
});

test('rejects malformed star data', () => {
  assert.throws(() => parseStars(null), TypeError);
  assert.throws(() => parseStars({ ...VALID_STARS, positions: [10, 20] }), TypeError);
  assert.throws(() => parseStars({ ...VALID_STARS, magnitudes: [1, 'x'] }), TypeError);
});

test('rejects malformed constellations', () => {
  assert.throws(() => parseConstellations({}), TypeError);
  assert.throws(() => parseConstellations([{ ...VALID_CONSTELLATION, lines: [[1]] }]), TypeError);
  assert.throws(() => parseConstellations([{ ...VALID_CONSTELLATION, name: 4 }]), TypeError);
});
