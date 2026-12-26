import assert from 'node:assert/strict';
import { test } from 'node:test';

import { horizontalToVector } from '../../docs/js/core/astronomy.js';
import {
  DEFAULT_GROUND_VIEW,
  aimCamera,
  createCamera,
  createCoupleShot,
  pitchForHorizonAt,
  projectDirection,
  skyFocal,
} from '../../docs/js/sky/camera.js';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const AZIMUTH_DEG = 130;
const DEG_PER_RAD = 180 / Math.PI;
const PERSON_HEIGHT = 1.7;
/** Their joined hands when she turns under his arm. */
const HIGHEST_HAND = 1.9;
const PHOTOGRAPH = {
  tiltDegrees: 86,
  fieldOfViewDegrees: 35,
  feet: { x: 0.5, y: 0.72 },
  figureHeightShare: 0.3,
};
const GROUND_VIEWS = [
  DEFAULT_GROUND_VIEW,
  PHOTOGRAPH,
  { tiltDegrees: 80, fieldOfViewDegrees: 50, feet: { x: 0.35, y: 0.8 }, figureHeightShare: 0.45 },
];

function project(camera, altitudeDeg, azimuthDeg) {
  const point = new Float32Array(3);
  projectDirection(camera, horizontalToVector({ altitudeDeg, azimuthDeg }), point);
  return { x: point[0], y: point[1], isInFront: point[2] > 0 };
}

function aim(size, focal, pitchDeg) {
  const camera = createCamera();
  aimCamera(camera, { ...size, focal, pitchDeg, azimuthDeg: AZIMUTH_DEG });
  return camera;
}

/** Screen position of a point above the feet of the couple, seen by the camera of the dance. */
function projectAboveFeet(size, heightMeters, groundView = DEFAULT_GROUND_VIEW) {
  const { focal, pitchDeg, feet } = createCoupleShot(size, groundView);
  const camera = aim(size, focal, pitchDeg);
  const azimuthDeg = AZIMUTH_DEG + Math.atan2(feet.right, feet.forward) * DEG_PER_RAD;
  const groundDistance = Math.hypot(feet.right, feet.forward);
  const altitudeDeg = Math.atan2(heightMeters + feet.up, groundDistance) * DEG_PER_RAD;
  return project(camera, altitudeDeg, azimuthDeg);
}

test('the aim is the centre of the screen, west is to the right of south', () => {
  const camera = aim(PHONE, 460, 30);
  const centre = project(camera, 30, AZIMUTH_DEG);
  assert.ok(Math.abs(centre.x - 195) < 1e-3 && Math.abs(centre.y - 422) < 1e-3);
  assert.ok(project(camera, 30, AZIMUTH_DEG + 10).x > 195);
  assert.ok(project(camera, 40, AZIMUTH_DEG).y < 422);
  assert.equal(project(camera, -30, AZIMUTH_DEG + 180).isInFront, false);
});

test('straight lines of the sky keep the perspective scale', () => {
  const camera = aim(PHONE, 460, 0);
  const offset = 422 - project(camera, 20, AZIMUTH_DEG).y;
  assert.ok(Math.abs(offset - 460 * Math.tan((20 * Math.PI) / 180)) < 0.01);
});

test('the couple stands on the given spot, at the given size, on any screen', () => {
  for (const groundView of GROUND_VIEWS) {
    for (const size of [PHONE, DESKTOP]) {
      const feet = projectAboveFeet(size, 0, groundView);
      const head = projectAboveFeet(size, PERSON_HEIGHT, groundView);
      assert.ok(Math.abs(feet.x - groundView.feet.x * size.width) < 0.1);
      assert.ok(Math.abs(feet.y - groundView.feet.y * size.height) < 0.1);
      const share = (feet.y - head.y) / size.height;
      assert.ok(Math.abs(share - groundView.figureHeightShare) < 0.001);
    }
  }
});

test('the camera of the dance looks down and sees as wide as the backdrop does', () => {
  const shot = createCoupleShot(PHONE, DEFAULT_GROUND_VIEW);
  assert.equal(shot.pitchDeg, -20);
  const halfField = Math.atan(PHONE.height / 2 / shot.focal) * DEG_PER_RAD;
  assert.ok(Math.abs(halfField - 17.5) < 1e-9);
});

test('a level photograph puts the camera about as high as the eyes of someone standing', () => {
  const { feet } = createCoupleShot(PHONE, PHOTOGRAPH);
  assert.ok(-feet.up > 1.2 && -feet.up < 2.2, `${-feet.up} m`);
});

test('without a ground view, both dancers and their raised hands are in the frame', () => {
  for (const size of [PHONE, DESKTOP]) {
    assert.ok(projectAboveFeet(size, HIGHEST_HAND).y > 0.04 * size.height);
  }
});

test('the sky opens wider than the first shot on a phone', () => {
  assert.ok(skyFocal(PHONE) < createCoupleShot(PHONE, DEFAULT_GROUND_VIEW).focal);
});

test('finds the pitch that puts the horizon at a height of the screen', () => {
  const focal = skyFocal(PHONE);
  const camera = aim(PHONE, focal, pitchForHorizonAt({ y: 520, height: PHONE.height, focal }));
  assert.ok(Math.abs(project(camera, 0, AZIMUTH_DEG).y - 520) < 0.01);
});
