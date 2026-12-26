import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createEasing, smoothstep } from '../../docs/js/sky/easing.js';

test('a cubic Bezier easing keeps its end points and is monotonic', () => {
  const ease = createEasing('cubic-bezier(0.45, 0, 0.15, 1)');
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  let previous = 0;
  for (let step = 1; step <= 100; step += 1) {
    const value = ease(step / 100);
    assert.ok(value >= previous);
    previous = value;
  }
});

test('matches a known value: CSS ease at half time', () => {
  const ease = createEasing('cubic-bezier(0.25, 0.1, 0.25, 1)');
  assert.ok(Math.abs(ease(0.5) - 0.8024) < 0.001);
});

test('rejects anything but a cubic Bezier', () => {
  assert.throws(() => createEasing('linear'), TypeError);
});

test('smoothstep clamps outside its edges', () => {
  assert.equal(smoothstep(2, 4, 1), 0);
  assert.equal(smoothstep(2, 4, 3), 0.5);
  assert.equal(smoothstep(2, 4, 9), 1);
});
