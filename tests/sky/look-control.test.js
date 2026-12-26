import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createLookControl } from '../../docs/js/sky/look-control.js';

const FRAME_MS = 16;
const LIMITS = { yaw: 90, pitchMin: -30, pitchMax: 40 };

function createLook() {
  const look = createLookControl();
  look.setLimits(LIMITS);
  return look;
}

function advance(look, durationMs) {
  for (let elapsed = 0; elapsed < durationMs; elapsed += FRAME_MS) {
    look.advance(FRAME_MS);
  }
}

function swipe(look, yawPerFrame, frames = 10) {
  look.grab();
  for (let frame = 0; frame < frames; frame += 1) {
    look.drag(yawPerFrame, 0);
    look.advance(FRAME_MS);
  }
  look.release();
}

test('follows the finger exactly inside the limits', () => {
  const look = createLook();
  look.grab();
  look.drag(12, -5);
  look.drag(3, 0);
  assert.equal(look.yawDeg, 15);
  assert.equal(look.pitchDeg, -5);
});

test('glides after a swipe, slows down and stops', () => {
  const look = createLook();
  swipe(look, 1);
  const released = look.yawDeg;
  advance(look, 200);
  assert.ok(look.yawDeg > released + 1);
  advance(look, 5000);
  const rested = look.yawDeg;
  advance(look, 500);
  assert.ok(Math.abs(look.yawDeg - rested) < 1e-3);
});

test('a finger that rests before lifting leaves no glide', () => {
  const look = createLook();
  look.grab();
  look.drag(20, 0);
  look.advance(FRAME_MS);
  advance(look, 600);
  look.release();
  advance(look, 1000);
  assert.ok(Math.abs(look.yawDeg - 20) < 0.2);
});

test('resists past the limits, then comes back without overshoot', () => {
  const look = createLook();
  look.grab();
  for (let step = 0; step < 100; step += 1) {
    look.drag(0, 2);
    look.advance(FRAME_MS);
  }
  assert.ok(look.pitchDeg > LIMITS.pitchMax && look.pitchDeg < LIMITS.pitchMax + 20);
  look.release();
  let lowest = Infinity;
  for (let elapsed = 0; elapsed < 4000; elapsed += FRAME_MS) {
    look.advance(FRAME_MS);
    lowest = Math.min(lowest, look.pitchDeg);
  }
  assert.ok(Math.abs(look.pitchDeg - LIMITS.pitchMax) < 0.05);
  assert.ok(lowest > LIMITS.pitchMax - 0.05);
});

test('a strong swipe cannot leave the limits for long', () => {
  const look = createLook();
  swipe(look, 8, 12);
  advance(look, 6000);
  assert.ok(Math.abs(look.yawDeg - LIMITS.yaw) < 0.05);
});

test('can be led back home, unless a finger holds it', () => {
  const look = createLook();
  look.grab();
  look.drag(40, 10);
  look.leadHome(0.5);
  assert.equal(look.yawDeg, 40);
  look.release();
  look.leadHome(0);
  look.leadHome(0.5);
  assert.equal(look.yawDeg, 20);
  look.leadHome(1);
  assert.equal(look.yawDeg, 0);
  assert.equal(look.pitchDeg, 0);
});
