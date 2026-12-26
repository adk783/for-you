import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutEnvelope } from '../../docs/js/stages/envelope-geometry.js';
import { layoutColumn, layoutPrint } from '../../docs/js/stages/print-geometry.js';

const FOCUS = { left: 0.28, top: 0.78, width: 0.72, height: 0.05 };
const IMAGE = { width: 1080, height: 2340 };
const VIEWPORTS = {
  phone: { viewportWidth: 390, viewportHeight: 844 },
  'short phone': { viewportWidth: 360, viewportHeight: 620 },
  laptop: { viewportWidth: 1280, viewportHeight: 800 },
  landscape: { viewportWidth: 844, viewportHeight: 390 },
};
const HEADING_BOTTOM = 130;

function layout(viewport) {
  const envelope = layoutEnvelope({ ...viewport, preferredTop: viewport.viewportHeight / 3 });
  const print = layoutPrint({
    ...viewport,
    envelope,
    headingBottom: HEADING_BOTTOM,
    image: IMAGE,
    focus: FOCUS,
  });
  return { envelope, print, column: layoutColumn(viewport) };
}

function boxOf(print, { left, top, scale }) {
  return {
    left,
    top,
    right: left + print.width * scale,
    bottom: top + print.height * scale,
  };
}

/** What shows of the print once the pocket has cut its lower part. */
function visibleBoxOf(print, poseName) {
  const pose = print.poses[poseName];
  const box = boxOf(print, pose);
  return { ...box, bottom: box.bottom - print.pocketCut[poseName] * pose.scale };
}

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.01, `${actual} is not ${expected}`);
}

for (const [name, viewport] of Object.entries(VIEWPORTS)) {
  test(`the print keeps the proportions of its image (${name})`, () => {
    const { print } = layout(viewport);
    assertClose(print.width / print.height, IMAGE.width / IMAGE.height);
  });

  test(`the print waits below the mouth of the envelope, cut inside the pocket (${name})`, () => {
    const { envelope, print } = layout(viewport);
    const box = visibleBoxOf(print, 'inEnvelope');
    assert.ok(box.left > envelope.left && box.right < envelope.left + envelope.width);
    assert.ok(box.top > envelope.top + envelope.mouthDepth);
    assert.ok(box.bottom < envelope.top + envelope.height);
  });

  test(`the print rises straight out, still held by the pocket (${name})`, () => {
    const { envelope, print } = layout(viewport);
    const { inEnvelope, raised } = print.poses;
    const box = visibleBoxOf(print, 'raised');
    assert.equal(raised.left, inEnvelope.left);
    assert.equal(raised.scale, inEnvelope.scale);
    assert.ok(box.top < envelope.top);
    assert.ok(box.top > 0);
    assert.ok(box.bottom > envelope.top + envelope.mouthDepth);
    assert.ok(box.bottom < envelope.top + envelope.height);
  });

  test(`the part out of the envelope is no longer than the envelope (${name})`, () => {
    const { envelope, print } = layout(viewport);
    const mouth = envelope.top + envelope.mouthDepth;
    assert.ok(mouth - print.poses.raised.top <= envelope.height);
  });

  test(`nothing of the print is cut any more once the envelope is gone (${name})`, () => {
    const { print } = layout(viewport);
    assert.ok(print.pocketCut.whole < 0);
  });

  test(`the whole print fits under the heading (${name})`, () => {
    const { print, column } = layout(viewport);
    const box = boxOf(print, print.poses.whole);
    assert.ok(box.top > HEADING_BOTTOM);
    assert.ok(box.bottom < viewport.viewportHeight);
    assertClose(box.left, column.left);
    assert.ok(box.right <= column.left + column.width + 0.01);
  });

  test(`zoomed in, the question fills the column and the rest is trimmed (${name})`, () => {
    const { print, column } = layout(viewport);
    const { focused } = print.poses;
    assertClose(focused.left + print.trim.left, column.left);
    assertClose(
      print.width - print.trim.left - print.trim.right,
      column.width,
    );
    assertClose(
      focused.top + print.height - print.trim.bottom,
      print.questionBottom,
    );
    assert.equal(focused.scale, 1);
    assert.ok(focused.scale > print.poses.whole.scale);
    assert.ok(focused.top + print.trim.top > HEADING_BOTTOM);
    assert.ok(print.questionBottom < viewport.viewportHeight * 0.55);
  });
}

test('the column keeps the page margin on a phone and stays centred on a wide screen', () => {
  assert.deepEqual(layoutColumn(VIEWPORTS.phone), { left: 28, width: 334 });
  const wide = layoutColumn(VIEWPORTS.laptop);
  assert.equal(wide.left * 2 + wide.width, 1280);
  assert.ok(wide.width < 600);
});
