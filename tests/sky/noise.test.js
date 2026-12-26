import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createFractalNoise, createRandom } from '../../docs/js/sky/noise.js';

test('the same seed gives the same numbers, another seed gives others', () => {
  const draw = (seed) => Array.from({ length: 5 }, createRandom(seed));
  assert.deepEqual(draw(7), draw(7));
  assert.notDeepEqual(draw(7), draw(8));
});

test('random numbers fill the unit interval evenly', () => {
  const random = createRandom(3);
  const values = Array.from({ length: 4000 }, () => random());
  assert.ok(values.every((value) => value >= 0 && value < 1));
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(Math.abs(mean - 0.5) < 0.02);
});

test('fractal noise stays in the unit interval and is continuous', () => {
  const noise = createFractalNoise({ seed: 5, octaves: 4 });
  for (let step = 0; step < 500; step += 1) {
    const x = step * 0.173 - 40;
    const value = noise(x, x * 0.7, -x);
    assert.ok(value >= 0 && value <= 1);
    assert.ok(Math.abs(noise(x + 1e-4, x * 0.7, -x) - value) < 0.01);
  }
});
