import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createHorizontalView, horizontalToVector } from '../../docs/js/core/astronomy.js';
import { createRandom } from '../../docs/js/sky/noise.js';
import { assignStars } from '../../docs/js/sky/star-assignment.js';

const BODY_COUNT = 900;
const TARGET_COUNT = 4000;
const STAR_COUNT = 600;
const view = createHorizontalView({ aimAltitudeDeg: 45, aimAzimuthDeg: 130 });
const forward = view.subarray(6, 9);

function createScene() {
  const random = createRandom(11);
  const bodyPositions = Float32Array.from({ length: BODY_COUNT * 3 }, () => random() * 2 - 1);
  const directions = new Float32Array(TARGET_COUNT * 3);
  for (let index = 0; index < TARGET_COUNT; index += 1) {
    directions.set(
      horizontalToVector({
        altitudeDeg: (Math.asin(random() * 2 - 1) * 180) / Math.PI,
        azimuthDeg: random() * 360,
      }),
      index * 3,
    );
  }
  return { bodyPositions, directions, starCount: STAR_COUNT, view };
}

const aimCosine = (directions, index) =>
  directions[index * 3] * forward[0] +
  directions[index * 3 + 1] * forward[1] +
  directions[index * 3 + 2] * forward[2];

test('every point gets its own star, above the horizon', () => {
  const scene = createScene();
  const targets = assignStars(scene);
  assert.equal(targets.length, BODY_COUNT);
  assert.equal(new Set(targets).size, BODY_COUNT);
  for (const target of targets) {
    assert.ok(scene.directions[target * 3 + 2] > 0);
  }
});

test('no star in front of the camera is left without a point', () => {
  const scene = createScene();
  const targets = new Set(assignStars(scene));
  for (let index = 0; index < STAR_COUNT; index += 1) {
    const isInFront = aimCosine(scene.directions, index) > 0.8;
    if (isInFront && scene.directions[index * 3 + 2] > 0.1) {
      assert.ok(targets.has(index));
    }
  }
});

test('the crowd keeps its order: left goes left, high goes high', () => {
  const scene = createScene();
  const targets = assignStars(scene);
  let sameSide = 0;
  let sideCount = 0;
  let sameHeight = 0;
  let heightCount = 0;
  targets.forEach((target, index) => {
    const x = scene.bodyPositions[index * 3];
    const y = scene.bodyPositions[index * 3 + 1];
    const targetX =
      view[0] * scene.directions[target * 3] + view[1] * scene.directions[target * 3 + 1];
    if (Math.abs(x) > 0.5) {
      sideCount += 1;
      sameSide += Number(Math.sign(x) === Math.sign(targetX));
    }
    if (Math.abs(y) > 0.8) {
      heightCount += 1;
      const altitude = scene.directions[target * 3 + 2];
      sameHeight += Number(y > 0 === altitude > Math.SQRT1_2);
    }
  });
  assert.ok(sameSide / sideCount > 0.95);
  assert.ok(sameHeight / heightCount > 0.85);
});

test('with fewer stars than points, the points in excess get none', () => {
  const scene = createScene();
  const directions = Float32Array.from([0, 0, 1, 0, 0.6, 0.8, 0, 0, -1]);
  const targets = assignStars({ ...scene, directions, starCount: 3 });
  assert.equal(targets.filter((target) => target !== -1).length, 2);
});
