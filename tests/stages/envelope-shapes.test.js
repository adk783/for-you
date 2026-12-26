import assert from 'node:assert/strict';
import { test } from 'node:test';
import { outlineEnvelope, roundedOutline } from '../../docs/js/stages/envelope-shapes.js';

const BOX = { width: 350, height: 250, flapDepth: 154, mouthDepth: 130 };

/** Every point of an outline, control points included. */
function pointsOf(outline) {
  return [...outline.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => ({
    x: Number(x),
    y: Number(y),
  }));
}

function round(value) {
  return Number(value.toFixed(2));
}

function highest(outline) {
  return Math.min(...pointsOf(outline).map(({ y }) => y));
}

function lowest(outline) {
  return Math.max(...pointsOf(outline).map(({ y }) => y));
}

test('a sharp corner is kept as it is', () => {
  const outline = roundedOutline([
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
  ]);
  assert.equal(outline, 'M0 0L10 0L10 10Z');
});

test('a rounded corner starts and ends at the given distance from its point', () => {
  const outline = roundedOutline([
    { x: 0, y: 0 },
    { x: 10, y: 0, rounding: 2 },
    { x: 10, y: 10 },
  ]);
  assert.equal(outline, 'M0 0L8 0Q10 0 10 2L10 10Z');
});

test('the flap hangs from the fold down to its tip, and stands above it once open', () => {
  const { flap, openFlap } = outlineEnvelope(BOX);
  assert.equal(highest(flap), 0);
  assert.equal(lowest(flap), BOX.flapDepth);
  const mirrored = pointsOf(flap).map(({ x, y }) => ({ x, y: round(BOX.flapDepth - y) }));
  assert.deepEqual(pointsOf(openFlap), mirrored);
});

test('the lining leaves a rim of paper along the flap but reaches the fold', () => {
  const { openFlap, flapLining } = outlineEnvelope(BOX);
  assert.ok(highest(flapLining) > highest(openFlap));
  assert.equal(lowest(flapLining), BOX.flapDepth);
  const [left] = pointsOf(flapLining).sort((a, b) => a.x - b.x);
  assert.ok(left.x > 0);
});

test('the printed rule follows the free edges of the flap, inside it', () => {
  const { flap, flapRule, flapField } = outlineEnvelope(BOX);
  assert.equal(highest(flapRule), 0);
  assert.ok(lowest(flapRule) < lowest(flap));
  assert.ok(lowest(flapField) < lowest(flapRule));
});

test('the panels of the pocket meet at the mouth, over the bottom of the envelope', () => {
  const { leftPanel, rightPanel, bottomPanel } = outlineEnvelope(BOX);
  assert.ok(highest(bottomPanel) < BOX.mouthDepth);
  assert.equal(lowest(bottomPanel), BOX.height);
  const mirrored = pointsOf(leftPanel).map(({ x, y }) => ({ x: round(BOX.width - x), y }));
  assert.deepEqual(pointsOf(rightPanel), mirrored);
  const reach = Math.max(...pointsOf(leftPanel).map(({ x }) => x));
  assert.ok(reach > BOX.width / 2);
});
