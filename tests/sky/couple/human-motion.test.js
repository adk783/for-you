import assert from 'node:assert/strict';
import { test } from 'node:test';

import { pointToWorld } from '../../../docs/js/sky/couple/frames.js';
import { createPerformance } from '../../../docs/js/sky/couple/performance.js';
import { DURATION_MS, MOMENTS_MS } from '../../../docs/js/sky/couple/score.js';
import { BONE, LEFT, RIGHT } from '../../../docs/js/sky/couple/skeleton.js';

const STEP_MS = 10;
const STEP_SECONDS = STEP_MS / 1000;
const JOINTS = {
  pelvis: BONE.pelvis,
  chest: BONE.chest,
  head: BONE.head,
  leftHand: BONE.hand + LEFT,
  rightHand: BONE.hand + RIGHT,
};
const TRUNK_JOINTS = ['pelvis', 'chest', 'head'];
const NAMES = ['him', 'her'];

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Every joint of both dancers, one place every 10 ms over the whole dance. */
function recordDance() {
  const performance = createPerformance();
  const paths = Object.fromEntries(
    NAMES.map((name) => [
      name,
      Object.fromEntries(Object.keys(JOINTS).map((joint) => [joint, []])),
    ]),
  );
  for (let timeMs = 0; timeMs <= DURATION_MS; timeMs += STEP_MS) {
    performance.perform(timeMs);
    for (const name of NAMES) {
      for (const [joint, bone] of Object.entries(JOINTS)) {
        const place = [0, 0, 0];
        pointToWorld(performance[name].skeleton.frames, bone, [0, 0, 0], place);
        paths[name][joint].push(place);
      }
    }
  }
  return paths;
}

const paths = recordDance();
const indexAt = (timeMs) => Math.round(timeMs / STEP_MS);

function pathLength(path, fromMs, toMs) {
  let length = 0;
  for (let index = indexAt(fromMs) + 1; index <= indexAt(toMs); index += 1) {
    length += distance(path[index], path[index - 1]);
  }
  return length;
}

function eachJoint(check) {
  for (const name of NAMES) {
    for (const joint of Object.keys(JOINTS)) {
      check(paths[name][joint], `${name} ${joint}`, joint);
    }
  }
}

test('nobody ever freezes: every joint keeps moving until the last half second', () => {
  const windowMs = 500;
  const leastMoveMeters = 0.0012;
  const finalRestMs = 500;
  eachJoint((path, label) => {
    for (let from = 0; from + windowMs <= DURATION_MS - finalRestMs; from += 50) {
      const moved = pathLength(path, from, from + windowMs);
      assert.ok(moved > leastMoveMeters, `${label} moves ${moved} m from ${from} ms`);
    }
  });
});

test('speeds and accelerations stay those of a slow dance: no snap', () => {
  const limits = {
    trunk: { speed: 0.5, acceleration: 5 },
    hand: { speed: 2, acceleration: 12 },
  };
  eachJoint((path, label, joint) => {
    const { speed, acceleration } = TRUNK_JOINTS.includes(joint) ? limits.trunk : limits.hand;
    for (let index = 1; index < path.length - 1; index += 1) {
      const [before, now, after] = [path[index - 1], path[index], path[index + 1]];
      const currentSpeed = distance(before, now) / STEP_SECONDS;
      const change = now.map((value, axis) => after[axis] - 2 * value + before[axis]);
      const currentAcceleration = Math.hypot(...change) / STEP_SECONDS ** 2;
      const timeMs = index * STEP_MS;
      assert.ok(currentSpeed < speed, `${label}: ${currentSpeed} m/s at ${timeMs}`);
      assert.ok(
        currentAcceleration < acceleration,
        `${label}: ${currentAcceleration} m/s2 at ${timeMs}`,
      );
    }
  });
});

test('he dances the turn with her: he travels, and goes around her', () => {
  const { turnStart, turnEnd } = MOMENTS_MS;
  const travelled = pathLength(paths.him.pelvis, turnStart, turnEnd);
  assert.ok(travelled > 0.35, `${travelled} m`);
  const depths = paths.him.pelvis
    .slice(indexAt(turnStart), indexAt(turnEnd))
    .map(([, , depth]) => depth);
  const depthRange = Math.max(...depths) - Math.min(...depths);
  assert.ok(depthRange > 0.08, `${depthRange} m`);
});

test('hips and shoulders tilt opposite ways when the weight is on one leg', () => {
  const { perform, him, her } = createPerformance();
  const tiltOf = ({ skeleton }, bone) => {
    const [left, right] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    pointToWorld(skeleton.frames, bone, [1, 0, 0], left);
    pointToWorld(skeleton.frames, bone, [-1, 0, 0], right);
    return left[1] - right[1];
  };
  const leastTilt = 0.03;
  for (const dancer of [him, her]) {
    let tiltedInstants = 0;
    for (let timeMs = MOMENTS_MS.closeHold; timeMs < MOMENTS_MS.foreheads; timeMs += STEP_MS) {
      perform(timeMs);
      const hips = tiltOf(dancer, BONE.pelvis);
      if (Math.abs(hips) > leastTilt && Math.sign(tiltOf(dancer, BONE.chest)) === -Math.sign(hips)) {
        tiltedInstants += 1;
      }
    }
    const share = (tiltedInstants * STEP_MS) / (MOMENTS_MS.foreheads - MOMENTS_MS.closeHold);
    assert.ok(share > 0.4, `${share}`);
  }
});

test('in the hold they sway together, on the same pulse', () => {
  const { closeHold, foreheads } = MOMENTS_MS;
  let together = 0;
  let total = 0;
  for (let index = indexAt(closeHold) + 1; index < indexAt(foreheads); index += 1) {
    const [hisMove, herMove] = NAMES.map((name) => {
      const path = paths[name].chest;
      return path[index].map((value, axis) => value - path[index - 1][axis]);
    });
    const along = hisMove[0] * herMove[0] + hisMove[2] * herMove[2];
    total += Math.hypot(...hisMove) * Math.hypot(...herMove);
    together += along;
  }
  assert.ok(together / total > 0.3, `${together / total}`);
  const travelled = pathLength(paths.him.chest, closeHold, foreheads);
  assert.ok(travelled > 0.2, `${travelled} m`);
});

test('they hesitate before the kiss: closer, a little back, then the lips meet', () => {
  const { foreheads, lipsTouch } = MOMENTS_MS;
  const gaps = paths.him.head
    .map((place, index) => distance(place, paths.her.head[index]))
    .slice(indexAt(foreheads), indexAt(lipsTouch));
  const isTurningBack = gaps.some(
    (gap, index) => index > 0 && gap - Math.min(...gaps.slice(0, index)) > 0.004,
  );
  assert.ok(isTurningBack);
  assert.ok(gaps.at(-1) < gaps[0]);
});
