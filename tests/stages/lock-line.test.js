import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProgressFollower, placeLockLine } from '../../docs/js/stages/lock-line.js';

const FRAME_MS = 16;

function advanceFor(follower, durationMs) {
  let value = 0;
  for (let elapsedMs = 0; elapsedMs < durationMs; elapsedMs += FRAME_MS) {
    value = follower.advance(FRAME_MS);
  }
  return value;
}

test('the line sits on the upper third when nothing covers the screen', () => {
  assert.equal(placeLockLine({ layoutHeight: 844, visibleTop: 0, visibleHeight: 844 }), 281);
});

test('the line does not move when the keyboard leaves enough room', () => {
  assert.equal(placeLockLine({ layoutHeight: 844, visibleTop: 0, visibleHeight: 480 }), 281);
});

test('the line moves up when the keyboard would cover it', () => {
  const lineTop = placeLockLine({ layoutHeight: 660, visibleTop: 0, visibleHeight: 240 });
  assert.ok(lineTop < 220);
  assert.ok(lineTop > 0);
});

test('the line follows a visual viewport that has been panned below it', () => {
  const lineTop = placeLockLine({ layoutHeight: 844, visibleTop: 300, visibleHeight: 480 });
  assert.ok(lineTop > 300);
  assert.ok(lineTop < 780);
});

test('the line keeps room for the text above it on a very short screen', () => {
  const lineTop = placeLockLine({ layoutHeight: 390, visibleTop: 0, visibleHeight: 120 });
  assert.ok(lineTop >= 48);
});

test('progress keeps moving between two milestones without reaching the end', () => {
  const follower = createProgressFollower();
  follower.setMilestone(0.2);
  const early = advanceFor(follower, 400);
  const later = advanceFor(follower, 1200);
  assert.ok(early > 0.15);
  assert.ok(later > early);
  assert.ok(later < 1);
});

test('progress never goes backwards', () => {
  const follower = createProgressFollower();
  follower.setMilestone(0.5);
  let previous = advanceFor(follower, 2000);
  follower.setMilestone(0.55);
  follower.setMilestone(0.1);
  for (let frame = 0; frame < 60; frame += 1) {
    const value = follower.advance(FRAME_MS);
    assert.ok(value >= previous);
    previous = value;
  }
});

test('progress lands exactly on 1 once the last milestone is reached', () => {
  const follower = createProgressFollower();
  follower.setMilestone(1);
  assert.equal(follower.isComplete(), false);
  assert.equal(advanceFor(follower, 800), 1);
  assert.equal(follower.isComplete(), true);
});

test('milestones outside 0 to 1 are clamped', () => {
  const follower = createProgressFollower();
  follower.setMilestone(7);
  assert.equal(advanceFor(follower, 1000), 1);
});
