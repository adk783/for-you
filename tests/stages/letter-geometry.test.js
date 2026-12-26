import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutEnvelope } from '../../docs/js/stages/envelope-geometry.js';
import { layoutLetter, layoutSheet } from '../../docs/js/stages/letter-geometry.js';

const SCREENS = {
  phone: {
    viewport: { viewportWidth: 390, viewportHeight: 844, preferredTop: 281 },
    message: { left: 28, top: 622, right: 370, bottom: 800 },
  },
  'small phone, five wrapped lines': {
    viewport: { viewportWidth: 320, viewportHeight: 568, preferredTop: 189 },
    message: { left: 28, top: 200, right: 300, bottom: 524 },
  },
  desktop: {
    viewport: { viewportWidth: 1440, viewportHeight: 900, preferredTop: 300 },
    message: { left: 100, top: 650, right: 660, bottom: 856 },
  },
};

function layOut({ viewport, message }) {
  const envelope = layoutEnvelope(viewport);
  const sheet = layoutSheet({ ...viewport, message });
  return { envelope, sheet, ...layoutLetter({ sheet, envelope }) };
}

for (const [name, screen] of Object.entries(SCREENS)) {
  test(`the sheet holds the whole message and stays on screen (${name})`, () => {
    const { sheet } = layOut(screen);
    const { message, viewport } = screen;
    assert.ok(sheet.left >= 0 && sheet.left < message.left);
    assert.ok(sheet.top < message.top);
    assert.ok(sheet.left + sheet.width > message.right);
    assert.ok(sheet.left + sheet.width <= viewport.viewportWidth);
    assert.equal(sheet.top + sheet.height, viewport.viewportHeight);
  });

  test(`the letter fits inside the closed envelope (${name})`, () => {
    const { envelope, sheet, inEnvelope } = layOut(screen);
    const right = inEnvelope.left + sheet.width * inEnvelope.scale;
    const bottom = inEnvelope.top + sheet.height * inEnvelope.scale;
    assert.ok(inEnvelope.left > envelope.left);
    assert.ok(right < envelope.left + envelope.width);
    assert.ok(inEnvelope.top > envelope.top);
    assert.ok(bottom < envelope.top + envelope.height);
  });

  test(`the letter goes straight down into the pocket (${name})`, () => {
    const { envelope, sheet, inEnvelope, raised } = layOut(screen);
    assert.equal(raised.left, inEnvelope.left);
    assert.equal(raised.scale, inEnvelope.scale);
    assert.ok(raised.top > 0);
    assert.ok(raised.top < inEnvelope.top);
    assert.ok(raised.top + sheet.height * raised.scale > envelope.top, 'its foot is in the pocket');
  });
}

test('on a phone the sheet covers the whole width, whatever the length of the lines', () => {
  const { viewport, message } = SCREENS.phone;
  const sheet = layoutSheet({ ...viewport, message: { ...message, right: 120 } });
  assert.equal(sheet.left, 0);
  assert.equal(sheet.width, viewport.viewportWidth);
});

test('the letter leaves from the place of the sheet, at its real size', () => {
  const { sheet, onGround } = layOut(SCREENS.phone);
  assert.deepEqual(onGround, { left: sheet.left, top: sheet.top, scale: 1 });
});

test('a letter is never enlarged', () => {
  const envelope = layoutEnvelope(SCREENS.desktop.viewport);
  const { inEnvelope } = layoutLetter({
    sheet: { left: 0, top: 0, width: 200, height: 100 },
    envelope,
  });
  assert.equal(inEnvelope.scale, 1);
});
