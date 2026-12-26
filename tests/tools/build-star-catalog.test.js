import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compactConstellations, compactStars } from '../../tools/build-star-catalog.mjs';

function starFeature(mag, bv, coordinates) {
  return { properties: { mag, bv }, geometry: { coordinates } };
}

test('sorts stars brightest first and keeps colour only for the tinted ones', () => {
  const catalog = compactStars([
    starFeature(4.5, '0.9', [-10.1234, 5.5555]),
    starFeature(0.03, '0.001', [-80.7653, 38.7837]),
  ]);
  assert.deepEqual(catalog, {
    positions: [279.23, 38.78, 349.88, 5.56],
    magnitudes: [0.03, 4.5],
    colorIndices: [0],
  });
});

test('a missing colour index counts as white', () => {
  assert.deepEqual(compactStars([starFeature(1, '', [0, 0])]).colorIndices, [0]);
});

test('pairs lines with names, in order when an identifier appears twice', () => {
  const line = (id, x) => ({
    id,
    geometry: {
      coordinates: [
        [
          [x, 1],
          [x + 1, 2],
        ],
      ],
    },
  });
  const label = (id, name) => ({
    id,
    properties: { name, rank: '3' },
    geometry: { coordinates: [15, 20] },
  });
  const constellations = compactConstellations(
    [line('Ser', 10), line('Ser', 30)],
    [label('Ser', 'Serpens Caput'), label('Ser', 'Serpens Cauda')],
  );
  assert.deepEqual(constellations[1], {
    name: 'Serpens Cauda',
    rank: 3,
    label: [15, 20],
    lines: [[30, 1, 31, 2]],
  });
  assert.equal(constellations[0].name, 'Serpens Caput');
});
