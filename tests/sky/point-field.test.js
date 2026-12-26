import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createHorizontalView } from '../../docs/js/core/astronomy.js';
import { createPointField } from '../../docs/js/sky/point-field.js';

const BODY_COUNT = 40;
const model = {
  count: 3,
  vectors: Float32Array.from([0, 0, 1, 0, 0.6, 0.8, 0, 0, -1]),
  magnitudes: Float32Array.from([0, 3, 5]),
  colorIndices: Float32Array.from([0, 0.3, 1]),
  fixedStarFlags: Uint8Array.from([1, 1, 1]),
  galacticAxes: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]),
};
const choreography = {
  pointCount: BODY_COUNT,
  durationMs: 1000,
  brightness: new Float32Array(BODY_COUNT).fill(0.7),
  figureOf: Uint8Array.from({ length: BODY_COUNT }, (_, index) => index % 2),
  writePositions(timeMs, out) {
    for (let index = 0; index < BODY_COUNT; index += 1) {
      out.set([(index % 7) / 7 - 0.5, index / BODY_COUNT, 0], index * 3);
    }
  },
};
const view = createHorizontalView({ aimAltitudeDeg: 45, aimAzimuthDeg: 0 });

function createField() {
  return createPointField({ model, choreography, view, grainCount: 200 });
}

test('the points of the couple come first, then the stars nobody reached', () => {
  const field = createField();
  assert.equal(field.count, 203);
  assert.equal(field.bodyCount, BODY_COUNT);
  for (let index = 0; index < field.count; index += 1) {
    const isBody = field.bodies[index * 4] > 0;
    assert.equal(isBody, index < BODY_COUNT);
  }
});

test('no star is lost or doubled, and each keeps its light', () => {
  const field = createField();
  const zenith = field.indexOfStar(0);
  assert.deepEqual([...field.directions.subarray(zenith * 3, zenith * 3 + 3)], [0, 0, 1]);
  const indices = [0, 1, 2].map((star) => field.indexOfStar(star));
  assert.equal(new Set(indices).size, 3);
  assert.equal(field.indexOfStar(-1), -1);
  const strength = (index) => Math.max(...field.lights.subarray(index * 3, index * 3 + 3));
  assert.ok(strength(indices[0]) > strength(indices[1]));
  assert.ok(strength(indices[1]) > strength(indices[2]));
});

test('higher points leave first', () => {
  const field = createField();
  const delayOf = (index) => field.bodies[index * 4 + 2];
  const mean = (from, to) => {
    let sum = 0;
    for (let index = from; index < to; index += 1) {
      sum += delayOf(index);
    }
    return sum / (to - from);
  };
  assert.ok(mean(30, 40) < mean(0, 10));
  for (let index = 0; index < BODY_COUNT; index += 1) {
    assert.ok(delayOf(index) >= 0 && delayOf(index) <= 1);
  }
});
