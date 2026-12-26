import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HER_SHAPE, HIS_SHAPE } from '../../../docs/js/sky/couple/figure-shapes.js';
import { pointToLocal, pointToWorld } from '../../../docs/js/sky/couple/frames.js';
import { createPerformance } from '../../../docs/js/sky/couple/performance.js';
import { DURATION_MS, MOMENTS_MS } from '../../../docs/js/sky/couple/score.js';
import { BONE, LEFT, RIGHT } from '../../../docs/js/sky/couple/skeleton.js';
import { createSmoothCurve } from '../../../docs/js/sky/couple/smooth-curve.js';

const SIDES = [LEFT, RIGHT];
const SAMPLE_STEP_MS = 20;
const LIPS_HEIGHT = 0.235;
const LIPS_DEPTH = 0.405;

const { perform, him, her } = createPerformance();
const dancers = { him, her };
const shapes = { him: HIS_SHAPE, her: HER_SHAPE };
const partners = { him: 'her', her: 'him' };

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function spot({ skeleton }, bone, local = [0, 0, 0]) {
  const world = [0, 0, 0];
  pointToWorld(skeleton.frames, bone, local, world);
  return world;
}

function lips(dancer) {
  const { headHeight } = dancer.skeleton.proportions;
  return spot(dancer, BONE.head, [0, LIPS_HEIGHT * headHeight, LIPS_DEPTH * headHeight]);
}

function eachInstant(check, fromMs = 0, toMs = DURATION_MS) {
  for (let timeMs = fromMs; timeMs <= toMs; timeMs += SAMPLE_STEP_MS) {
    perform(timeMs);
    check(timeMs);
  }
}

/** Below 1, the point is inside the trunk; the value is a share of the distance to its surface. */
function createTrunkProbe(name) {
  const { skeleton } = dancers[name];
  const { proportions } = skeleton;
  const [halfWidth, front, back] = [1, 2, 3].map((column) =>
    createSmoothCurve(shapes[name].trunk.map((ring) => [ring[0], ring[column]])),
  );
  const sections = [
    { bone: BONE.pelvis, base: proportions.hipHeight, from: -0.07, to: 0.09 },
    { bone: BONE.waist, base: proportions.waistHeight, from: 0, to: 0.14 },
    { bone: BONE.chest, base: proportions.chestHeight, from: 0, to: 0.17 },
  ];
  return (point) =>
    Math.min(
      ...sections.map(({ bone, base, from, to }) => {
        const local = [0, 0, 0];
        pointToLocal(skeleton.frames, bone, point, local);
        if (local[1] < from || local[1] > to) {
          return Infinity;
        }
        const height = base + local[1];
        const depth = local[2] > 0 ? front(height) : back(height);
        return Math.hypot(local[0] / halfWidth(height), local[2] / depth);
      }),
    );
}

test('bones keep their length during the whole dance', () => {
  eachInstant((timeMs) => {
    for (const [name, dancer] of Object.entries(dancers)) {
      const { proportions } = dancer.skeleton;
      for (const side of SIDES) {
        const limbs = [
          [BONE.upperArm, BONE.forearm, proportions.upperArmLength],
          [BONE.forearm, BONE.hand, proportions.forearmLength],
          [BONE.thigh, BONE.shin, proportions.thighLength],
        ];
        for (const [from, to, expected] of limbs) {
          const length = distance(spot(dancer, from + side), spot(dancer, to + side));
          assert.ok(Math.abs(length - expected) < 1e-6, `${name} bone ${from} at ${timeMs}`);
        }
      }
    }
  });
});

test('the legs reach the feet: no ankle comes off its shin', () => {
  eachInstant((timeMs) => {
    for (const [name, dancer] of Object.entries(dancers)) {
      const { ankleHeight, ballForward, shinLength } = dancer.skeleton.proportions;
      for (const side of SIDES) {
        const ankle = spot(dancer, BONE.foot + side, [0, ankleHeight, -ballForward]);
        const shinEnd = spot(dancer, BONE.shin + side, [0, -shinLength, 0]);
        assert.ok(distance(ankle, shinEnd) < 0.004, `${name} side ${side} at ${timeMs}`);
      }
    }
  });
});

test('a head never turns further than a neck allows', () => {
  const limit = (75 * Math.PI) / 180;
  eachInstant((timeMs) => {
    for (const [name, { pose }] of Object.entries(dancers)) {
      assert.ok(Math.abs(pose.head.yaw - pose.chest.yaw) < limit, `${name} at ${timeMs}`);
    }
  });
});

test('she turns once around under the raised hands', () => {
  perform(MOMENTS_MS.turnStart);
  const before = her.pose.pelvis.yaw;
  perform(MOMENTS_MS.turnEnd);
  assert.ok(Math.abs(Math.abs(her.pose.pelvis.yaw - before) - 2 * Math.PI) < 0.4);
  perform(MOMENTS_MS.midTurn);
  const top = her.skeleton.proportions.headHeight;
  assert.ok(spot(him, BONE.hand + LEFT)[1] > spot(her, BONE.head, [0, top, 0])[1]);
});

test('their joined hands stay together from the first touch to the embrace', () => {
  const palm = [0, -0.09, 0];
  eachInstant(
    (timeMs) => {
      const gap = distance(
        spot(him, BONE.hand + LEFT, palm),
        spot(her, BONE.hand + RIGHT, palm),
      );
      assert.ok(gap < 0.06, `${gap} at ${timeMs}`);
    },
    2100,
    9300,
  );
});

test('no arm and no trunk goes through the trunk of the partner', () => {
  const deepest = { him: Infinity, her: Infinity };
  const probes = { him: createTrunkProbe('him'), her: createTrunkProbe('her') };
  eachInstant((timeMs) => {
    for (const [name, dancer] of Object.entries(dancers)) {
      const probe = probes[partners[name]];
      const points = [BONE.pelvis, BONE.waist, BONE.chest].map((bone) => spot(dancer, bone));
      for (const side of SIDES) {
        for (const bone of [BONE.upperArm, BONE.forearm]) {
          const from = spot(dancer, bone + side);
          const to = spot(dancer, bone + 2 + side);
          for (let share = 0; share <= 1; share += 0.125) {
            points.push(from.map((value, axis) => value + (to[axis] - value) * share));
          }
        }
        points.push(spot(dancer, BONE.hand + side, [0, -0.08, 0]));
        points.push(spot(dancer, BONE.hand + side, [0, -0.15, 0]));
      }
      for (const point of points) {
        const depth = probe(point);
        deepest[name] = Math.min(deepest[name], depth);
        assert.ok(depth >= 1, `${name} is inside the partner (${depth.toFixed(2)}) at ${timeMs}`);
      }
    }
  });
});

test('the fronts of the two trunks do not cross', () => {
  const probe = createTrunkProbe('him');
  eachInstant((timeMs) => {
    for (const ring of HER_SHAPE.trunk.filter(([height]) => height > 0.9 && height < 1.3)) {
      const local = [0, ring[0] - her.skeleton.proportions.chestHeight, ring[2]];
      const bone = ring[0] < her.skeleton.proportions.waistHeight ? BONE.pelvis : BONE.chest;
      if (bone === BONE.pelvis) {
        local[1] = ring[0] - her.skeleton.proportions.hipHeight;
      }
      const depth = probe(spot(her, bone, local));
      assert.ok(depth > 0.97, `${depth.toFixed(2)} at ${timeMs}, height ${ring[0]}`);
    }
  });
});

test('they kiss: the lips meet and stay together until the last frame', () => {
  eachInstant(
    (timeMs) => {
      const gap = distance(lips(him), lips(her));
      assert.ok(gap < 0.03, `${gap} at ${timeMs}`);
    },
    MOMENTS_MS.lipsTouch,
    DURATION_MS,
  );
  assert.ok(DURATION_MS - MOMENTS_MS.lipsTouch >= 1500);
  perform(MOMENTS_MS.closeHold);
  assert.ok(distance(lips(him), lips(her)) > 0.05);
});

test('a foot on the ground never slides', () => {
  const previous = new Map();
  eachInstant((timeMs) => {
    for (const [name, { pose }] of Object.entries(dancers)) {
      for (const side of SIDES) {
        const { ball } = pose.feet[side];
        const key = `${name} ${side}`;
        const before = previous.get(key);
        if (before !== undefined && before[1] === 0 && ball[1] === 0) {
          assert.ok(distance(before, ball) < 1e-9, `${key} slides at ${timeMs}`);
        }
        previous.set(key, [...ball]);
      }
    }
  });
});
