import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitStill } from '../../docs/js/map/still-fit.js';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const TOLERANCE = 1e-9;

const STILL = Object.freeze({
  width: 2400,
  height: 2540,
  feet: { x: 0.46, y: 0.87 },
  figureHeightShare: 0.32,
  tiltDegrees: 81.5,
  fieldOfViewDegrees: 68,
});

function assertClose(actual, expected, tolerance = TOLERANCE) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);
}

for (const [name, viewport] of [
  ['a phone', PHONE],
  ['a desktop', DESKTOP],
]) {
  test(`the photograph covers ${name} without any gap and keeps its proportions`, () => {
    const { box } = fitStill(STILL, viewport);
    assert.ok(box.left <= 0 && box.top <= 0);
    assert.ok(box.left + box.width >= viewport.width - TOLERANCE);
    assert.ok(box.top + box.height >= viewport.height - TOLERANCE);
    assertClose(box.width / box.height, STILL.width / STILL.height);
  });

  test(`the feet keep on ${name} the place they have in the photograph`, () => {
    const { box, groundView } = fitStill(STILL, viewport);
    assert.deepEqual(groundView.feet, STILL.feet);
    assertClose((box.left + STILL.feet.x * box.width) / viewport.width, STILL.feet.x);
    assertClose((box.top + STILL.feet.y * box.height) / viewport.height, STILL.feet.y);
  });
}

test('a photograph seen at full height keeps its camera and the size of the figures', () => {
  const { box, groundView } = fitStill(STILL, PHONE);
  assertClose(box.height, PHONE.height);
  assertClose(groundView.figureHeightShare, STILL.figureHeightShare);
  assertClose(groundView.fieldOfViewDegrees, STILL.fieldOfViewDegrees);
  assertClose(groundView.tiltDegrees, STILL.tiltDegrees);
});

test('a photograph cropped in height shows taller figures through a narrower, lower view', () => {
  const { box, groundView } = fitStill(STILL, DESKTOP);
  assertClose(box.width, DESKTOP.width);
  assertClose(groundView.figureHeightShare, (STILL.figureHeightShare * box.height) / DESKTOP.height);
  assert.ok(groundView.fieldOfViewDegrees < STILL.fieldOfViewDegrees);
  // The feet are low in the photograph, so the band kept is its lower part: the view looks down.
  assert.ok(groundView.tiltDegrees < STILL.tiltDegrees);
});

test('a band cut around the middle of a photograph keeps the tilt of its camera', () => {
  const centred = { ...STILL, feet: { x: 0.5, y: 0.5 } };
  assertClose(fitStill(centred, DESKTOP).groundView.tiltDegrees, STILL.tiltDegrees);
});
