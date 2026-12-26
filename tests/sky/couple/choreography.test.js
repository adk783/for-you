import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCoupleChoreography } from '../../../docs/js/sky/couple/choreography.js';

const HIM = 0;
const HER = 1;
const FRAME_MS = 16;
const FASTEST_POINT_METERS_PER_SECOND = 4.5;

const couple = createCoupleChoreography();
const read = (timeMs, source = couple) => {
  const out = new Float32Array(source.pointCount * 3);
  source.writePositions(timeMs, out);
  return out;
};

function highestOf(positions, figure) {
  let highest = -Infinity;
  for (let index = 0; index < couple.pointCount; index += 1) {
    if (couple.figureOf[index] === figure) {
      highest = Math.max(highest, positions[index * 3 + 1]);
    }
  }
  return highest;
}

test('gives one brightness and one figure per point', () => {
  const { pointCount, brightness, figureOf, durationMs } = couple;
  assert.ok(pointCount >= 6000 && pointCount <= 8000);
  assert.ok(brightness instanceof Float32Array && brightness.length === pointCount);
  assert.ok(brightness.every((value) => value > 0 && value <= 1));
  assert.ok(figureOf instanceof Uint8Array && figureOf.length === pointCount);
  assert.deepEqual([...new Set(figureOf)], [HIM, HER]);
  assert.ok(durationMs >= 13000 && durationMs <= 16500);
});

test('respects the number of points asked for, even an awkward one', () => {
  const small = createCoupleChoreography({ pointCount: 1237 });
  assert.equal(small.pointCount, 1237);
  assert.equal(small.brightness.length, 1237);
  assert.ok(read(5000, small).every(Number.isFinite));
});

test('gives the same points for the same time, in any order of reading', () => {
  const first = read(4700);
  read(13000);
  read(200);
  assert.deepEqual(read(4700), first);
  assert.deepEqual(read(4700, createCoupleChoreography()), first);
});

test('clamps the time to the choreography', () => {
  assert.deepEqual(read(-500), read(0));
  assert.deepEqual(read(couple.durationMs + 5000), read(couple.durationMs));
});

test('stands on the ground, never under it', () => {
  for (let timeMs = 0; timeMs <= couple.durationMs; timeMs += 50) {
    const positions = read(timeMs);
    let lowest = Infinity;
    for (let index = 1; index < positions.length; index += 3) {
      lowest = Math.min(lowest, positions[index]);
    }
    assert.ok(lowest > -0.002 && lowest < 0.01, `${lowest} at ${timeMs}`);
  }
});

test('he is taller than her, by about half a head', () => {
  const positions = read(0);
  const gap = highestOf(positions, HIM) - highestOf(positions, HER);
  assert.ok(gap > 0.09 && gap < 0.17, `${gap}`);
});

test('moves without a jump from one frame to the next', () => {
  const longestMove = (FASTEST_POINT_METERS_PER_SECOND * FRAME_MS) / 1000;
  let previous = read(0);
  for (let timeMs = FRAME_MS; timeMs <= couple.durationMs; timeMs += FRAME_MS) {
    const positions = read(timeMs);
    for (let at = 0; at < positions.length; at += 3) {
      const move = Math.hypot(
        positions[at] - previous[at],
        positions[at + 1] - previous[at + 1],
        positions[at + 2] - previous[at + 2],
      );
      assert.ok(move < longestMove, `point ${at / 3} moves ${move} m at ${timeMs}`);
    }
    previous = positions;
  }
});

test('the couple stays centred', () => {
  for (const timeMs of [0, couple.durationMs]) {
    const positions = read(timeMs);
    for (const axis of [0, 2]) {
      let sum = 0;
      for (let at = axis; at < positions.length; at += 3) {
        sum += positions[at];
      }
      assert.ok(Math.abs(sum / couple.pointCount) < 0.07, `axis ${axis} at ${timeMs}`);
    }
  }
});
