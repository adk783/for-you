import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  HAZE_MAP,
  createMilkyWayGrains,
  milkyWayDensity,
  writeHazeRows,
} from '../../docs/js/sky/milky-way.js';

const GRAIN_COUNT = 6000;
const DEG_PER_RAD = 180 / Math.PI;

function meanDensity(latitudeDeg, longitudes = [0, 40, 80, 120, 160, 200, 240, 280, 320]) {
  const values = longitudes.map((longitude) => milkyWayDensity(longitude, latitudeDeg));
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

test('the haze follows the galactic plane and dies away from it', () => {
  assert.ok(meanDensity(-3) > 4 * meanDensity(20));
  assert.ok(meanDensity(60) < 0.01);
  assert.ok(meanDensity(-75) < 0.01);
});

test('it is brighter toward the centre of the galaxy than away from it', () => {
  assert.ok(meanDensity(-4, [350, 0, 10]) > meanDensity(-4, [170, 180, 190]));
});

test('it has no seam where the longitude wraps', () => {
  for (const latitude of [-6, 0, 5]) {
    const gap = milkyWayDensity(0.001, latitude) - milkyWayDensity(359.999, latitude);
    assert.ok(Math.abs(gap) < 1e-3);
  }
});

test('grains are deterministic unit vectors gathered along the galactic plane', () => {
  const grains = createMilkyWayGrains(GRAIN_COUNT);
  assert.deepEqual(grains, createMilkyWayGrains(GRAIN_COUNT));
  assert.equal(grains.length, GRAIN_COUNT * 3);
  let nearPlane = 0;
  for (let index = 0; index < grains.length; index += 3) {
    const length = Math.hypot(grains[index], grains[index + 1], grains[index + 2]);
    assert.ok(Math.abs(length - 1) < 1e-5);
    nearPlane += Number(Math.abs(Math.asin(grains[index + 2]) * DEG_PER_RAD) < 12);
  }
  // Evenly spread points would put 21 percent of them in this band.
  assert.ok(nearPlane / GRAIN_COUNT > 0.5);
  assert.ok(nearPlane / GRAIN_COUNT < 0.85);
});

test('the haze map is brightest on its middle row and dark on its edges', () => {
  const pixels = new Uint8Array(HAZE_MAP.width * HAZE_MAP.height);
  writeHazeRows(pixels, 0, HAZE_MAP.height);
  const rowMean = (row) => {
    const start = row * HAZE_MAP.width;
    const values = pixels.subarray(start, start + HAZE_MAP.width);
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  };
  assert.ok(rowMean(HAZE_MAP.height / 2 - 6) > 60);
  assert.ok(rowMean(0) < 3);
  assert.ok(rowMean(HAZE_MAP.height - 1) < 3);
});
