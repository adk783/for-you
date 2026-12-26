import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutEnvelope } from '../../docs/js/stages/envelope-geometry.js';

const VIEWPORTS = {
  phone: { viewportWidth: 390, viewportHeight: 844, preferredTop: 281 },
  'small phone': { viewportWidth: 360, viewportHeight: 640, preferredTop: 213 },
  desktop: { viewportWidth: 1440, viewportHeight: 900, preferredTop: 300 },
  landscape: { viewportWidth: 844, viewportHeight: 390, preferredTop: 130 },
  'line pushed down in landscape': { viewportWidth: 844, viewportHeight: 390, preferredTop: 200 },
};

function bottomOf(box) {
  return box.top + box.height;
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`the envelope is wider than high, like a real one (${name})`, () => {
    const { width, height } = layoutEnvelope(viewport);
    assert.ok(Math.abs(width / height - 1.4) < 0.03, `${width} x ${height}`);
  });

  test(`the envelope and its open flap stay on screen, centred (${name})`, () => {
    const box = layoutEnvelope(viewport);
    assert.equal(box.left * 2 + box.width, viewport.viewportWidth);
    assert.ok(Number.isInteger(box.left));
    assert.ok(box.top - box.flapDepth > 0);
    assert.ok(bottomOf(box) < viewport.viewportHeight);
  });

  test(`the closed flap covers the mouth of the pocket (${name})`, () => {
    const box = layoutEnvelope(viewport);
    assert.ok(box.mouthDepth < box.flapDepth);
    assert.ok(box.flapDepth < box.height);
  });
}

test('the fold of the envelope stays on the line of the lock', () => {
  for (const name of ['phone', 'small phone', 'desktop']) {
    assert.equal(layoutEnvelope(VIEWPORTS[name]).top, VIEWPORTS[name].preferredTop);
  }
});

test('the envelope fills the width of a phone', () => {
  assert.equal(layoutEnvelope(VIEWPORTS.phone).width, 350);
});

test('the envelope leaves the line rather than becoming tiny in landscape', () => {
  const box = layoutEnvelope(VIEWPORTS['line pushed down in landscape']);
  assert.ok(box.top < 200);
  assert.ok(box.width >= 240);
});
