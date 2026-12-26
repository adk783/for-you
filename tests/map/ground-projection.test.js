import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createGroundProjection } from '../../docs/js/map/ground-projection.js';

const VIEWPORT = { width: 390, height: 844 };
const CAMERA = { east: 0, north: 0, up: 0, range: 1000, tilt: 0, heading: 0 };
const TOLERANCE = 1e-6;

function projectionFor(camera, viewport = VIEWPORT) {
  const projection = createGroundProjection();
  projection.update({ ...CAMERA, ...camera }, viewport);
  return projection;
}

function projectPoint(projection, east, north, up = 0) {
  const point = { x: 0, y: 0 };
  const isInFront = projection.projectPoint(east, north, up, point);
  return { ...point, isInFront };
}

test('the camera centre lands in the middle of the screen, whatever the angle', () => {
  for (const camera of [{}, { tilt: 60 }, { tilt: 45, heading: 130 }]) {
    const point = projectPoint(projectionFor(camera), 0, 0);
    assert.ok(Math.abs(point.x - 195) < TOLERANCE);
    assert.ok(Math.abs(point.y - 422) < TOLERANCE);
  }
});

test('seen from above, north is up and east is right', () => {
  const projection = projectionFor({});
  assert.ok(projectPoint(projection, 0, 100).y < 422);
  assert.ok(projectPoint(projection, 100, 0).x > 195);
});

test('heading 90 puts east at the top', () => {
  const point = projectPoint(projectionFor({ heading: 90 }), 100, 0);
  assert.ok(point.y < 422);
  assert.ok(Math.abs(point.x - 195) < TOLERANCE);
});

test('height goes up on a tilted view', () => {
  assert.ok(projectPoint(projectionFor({ tilt: 60 }), 0, 0, 50).y < 422);
});

test('points behind the camera are reported as not visible', () => {
  assert.equal(projectPoint(projectionFor({ tilt: 80 }), 0, -5000).isInFront, false);
});

test('a segment crossing behind the camera is clipped to its visible part', () => {
  const projection = projectionFor({ tilt: 80 });
  const segment = { x1: 0, y1: 0, x2: 0, y2: 0 };
  assert.equal(projection.projectSegment(0, -5000, 0, 5000, segment), true);
  assert.ok(Object.values(segment).every(Number.isFinite));
  assert.equal(projection.projectSegment(0, -5000, 0, -4000, segment), false);
});

test('the horizon sinks as the camera tilts up', () => {
  const level = projectionFor({ tilt: 90 }).horizonY();
  const lookingUp = projectionFor({ tilt: 100 }).horizonY();
  assert.ok(Math.abs(level - 422) < TOLERANCE);
  assert.ok(lookingUp > level);
  assert.equal(projectionFor({ tilt: 0 }).horizonY(), Number.NEGATIVE_INFINITY);
});

test('rowScale matches the projected size of a real length', () => {
  const projection = projectionFor({ tilt: 50 });
  const left = projectPoint(projection, -50, -120);
  const right = projectPoint(projection, 50, -120);
  assert.ok(Math.abs(projection.pixelsPerMeterAtRow(left.y) * 100 - (right.x - left.x)) < 0.001);
});
