import assert from 'node:assert/strict';
import { test } from 'node:test';

import { solveLimb } from '../../../docs/js/sky/couple/skeleton.js';

const UPPER = 0.3;
const LOWER = 0.25;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function solve(target, pole = [0, 0, 1]) {
  const middle = new Float64Array(3);
  const end = new Float64Array(3);
  solveLimb([0, 1, 0], target, UPPER, LOWER, pole, middle, end);
  return { middle, end };
}

test('a limb reaches its target without stretching, bent toward the pole', () => {
  const target = [0.2, 0.7, 0.1];
  const { middle, end } = solve(target);
  assert.ok(distance(end, target) < 1e-9);
  assert.ok(Math.abs(distance([0, 1, 0], middle) - UPPER) < 1e-9);
  assert.ok(Math.abs(distance(middle, end) - LOWER) < 1e-9);
  assert.ok(middle[2] > end[2] / 2);
});

test('a limb stops short of a target that is too far, in the same direction', () => {
  const { middle, end } = solve([2, 1, 0]);
  assert.ok(end[0] > 0.54 && end[0] < UPPER + LOWER);
  assert.ok(Math.abs(end[1] - 1) < 1e-9);
  assert.ok(Math.abs(distance(middle, end) - LOWER) < 1e-9);
});
