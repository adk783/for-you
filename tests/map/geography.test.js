import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createLocalFrame } from '../../docs/js/map/geography.js';

const ORIGIN = { latitude: 46.0514, longitude: 14.506 };
const CLOSE = 1e-9;

test('one arc minute of latitude is about 1855 m, and longitude shrinks with latitude', () => {
  const frame = createLocalFrame(ORIGIN);
  const north = frame.toGround(ORIGIN.latitude + 1 / 60, ORIGIN.longitude);
  const east = frame.toGround(ORIGIN.latitude, ORIGIN.longitude + 1 / 60);
  assert.ok(Math.abs(north.north - 1855) < 5);
  assert.ok(Math.abs(north.east) < CLOSE);
  assert.ok(Math.abs(east.east - 1855 * Math.cos((ORIGIN.latitude * Math.PI) / 180)) < 5);
});

test('ground and geographic coordinates round-trip', () => {
  const frame = createLocalFrame(ORIGIN);
  const ground = frame.toGround(46.05, 14.52);
  const geographic = frame.toGeographic(ground.east, ground.north);
  assert.ok(Math.abs(geographic.latitude - 46.05) < CLOSE);
  assert.ok(Math.abs(geographic.longitude - 14.52) < CLOSE);
});
