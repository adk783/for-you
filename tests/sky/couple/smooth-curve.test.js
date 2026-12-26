import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createSmoothCurve } from '../../../docs/js/sky/couple/smooth-curve.js';

test('passes through every key and holds the ends', () => {
  const curve = createSmoothCurve([[0, 1], [100, 3], [250, -2]]);
  assert.deepEqual([-50, 0, 100, 250, 900].map(curve), [1, 1, 3, -2, -2]);
});

test('never leaves the range of the two keys around it', () => {
  const curve = createSmoothCurve([[0, 0], [100, 10], [110, 10.5], [400, 10.5], [500, 0]]);
  for (let position = 0; position <= 500; position += 1) {
    const value = curve(position);
    assert.ok(value >= -1e-9 && value <= 10.5 + 1e-9, `${value} at ${position}`);
  }
  assert.equal(curve(250), 10.5);
});

test('has no kink: the speed changes gradually', () => {
  const curve = createSmoothCurve([[0, 0], [100, 10], [200, 12], [300, 30]]);
  const speedAt = (position) => (curve(position + 0.01) - curve(position - 0.01)) / 0.02;
  for (let position = 1; position < 300; position += 1) {
    assert.ok(Math.abs(speedAt(position) - speedAt(position - 1)) < 0.02);
  }
});

test('rejects keys that are missing or out of order', () => {
  assert.throws(() => createSmoothCurve([]), RangeError);
  assert.throws(() => createSmoothCurve([[10, 0], [10, 1]]), RangeError);
});
