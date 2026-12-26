import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createFootwork, createWeightCurve } from '../../../docs/js/sky/couple/footwork.js';
import { LEFT, RIGHT } from '../../../docs/js/sky/couple/skeleton.js';

const BALL_FORWARD = 0.12;
const createFoot = () => ({ ball: new Float64Array(3), yaw: 0, heelPitch: 0, toePitch: 0 });
const constant = (value) => () => value;

function createWalk() {
  return createFootwork(
    {
      steps: [
        { side: LEFT, startMs: 1000, endMs: 1500 },
        { side: RIGHT, startMs: 1500, endMs: 2000 },
      ],
      x: (timeMs) => timeMs / 5000,
      z: constant(0),
      yaw: constant(Math.PI / 2),
      halfStance: constant(0.09),
      rise: constant(0),
    },
    BALL_FORWARD,
  );
}

function footAt(footwork, side, timeMs) {
  const foot = createFoot();
  footwork.writeFoot(side, timeMs, foot);
  return foot;
}

test('a planted foot does not move while the body travels above it', () => {
  const footwork = createWalk();
  const planted = footAt(footwork, RIGHT, 0).ball;
  for (let timeMs = 0; timeMs <= 1500; timeMs += 50) {
    assert.deepEqual(footAt(footwork, RIGHT, timeMs).ball, planted);
  }
});

test('a step leaves the ground, moves forward and lands flat', () => {
  const footwork = createWalk();
  const [before, during, after] = [900, 1250, 1500].map((timeMs) => footAt(footwork, LEFT, timeMs));
  assert.ok(during.ball[1] > 0.03);
  assert.ok(before.ball[0] < during.ball[0] && during.ball[0] < after.ball[0]);
  assert.ok(Math.abs(after.ball[1]) < 1e-9);
  assert.ok(Math.abs(footAt(footwork, LEFT, 1600).heelPitch) < 1e-9);
});

test('the weight goes to the leg that stays on the ground, and travels between the steps', () => {
  const weight = createWeightCurve(
    [
      { side: LEFT, startMs: 1000, endMs: 1500 },
      { side: RIGHT, startMs: 1900, endMs: 2400 },
    ],
    [[0, 0]],
  );
  assert.ok(weight(1250) < -0.9);
  assert.ok(weight(2150) > 0.9);
  assert.ok(Math.abs(weight(1700)) < 0.1);
});
