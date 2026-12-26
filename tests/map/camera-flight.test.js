import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCubicBezier, interpolateCamera } from '../../docs/js/map/camera-flight.js';

const FAR = { east: 0, north: 0, up: 0, range: 4000, tilt: 40, heading: 0 };
const NEAR = { east: 400, north: 100, up: 0, range: 400, tilt: 60, heading: 20 };

function at(progress, from = FAR, to = NEAR) {
  return interpolateCamera(from, to, progress, {});
}

test('cubic bezier keeps its end points and never goes back', () => {
  const ease = createCubicBezier(0.45, 0, 0.15, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  let previous = 0;
  for (let time = 0.05; time < 1; time += 0.05) {
    assert.ok(ease(time) >= previous);
    previous = ease(time);
  }
});

test('a linear bezier is the identity', () => {
  const ease = createCubicBezier(0.3, 0.3, 0.7, 0.7);
  assert.ok(Math.abs(ease(0.42) - 0.42) < 1e-4);
});

test('a flight starts and ends exactly on its cameras', () => {
  for (const [progress, expected] of [[0, FAR], [1, NEAR]]) {
    const camera = at(progress, FAR, NEAR);
    for (const key of Object.keys(expected)) {
      assert.ok(Math.abs(camera[key] - expected[key]) < 1e-6, `${key} at ${progress}`);
    }
  }
});

test('heading takes the short way round', () => {
  const camera = at(0.5, { ...FAR, heading: 350 }, { ...NEAR, heading: 10 });
  assert.ok(Math.abs(camera.heading - 360) < 1e-6);
});

test('a flight between two distant places at the same height rises on the way', () => {
  const from = { ...NEAR, east: 0 };
  const to = { ...NEAR, east: 2000 };
  assert.ok(at(0.5, from, to).range > NEAR.range);
});
