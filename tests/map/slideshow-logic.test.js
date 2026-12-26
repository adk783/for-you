import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MEDIA_OUTCOME,
  createPlaybackWatch,
  filesToKeep,
  holdAfterMs,
  isAutoplayRefusal,
  soundLabel,
} from '../../docs/js/map/slideshow-logic.js';

const PLACES = [
  { photos: [{ file: 'a' }, { file: 'b' }] },
  { photos: [{ file: 'c' }] },
  { photos: [{ file: 'd' }] },
];

test('the media on screen and the one after it are kept', () => {
  assert.deepEqual(filesToKeep(PLACES, 0, 0), ['a', 'b']);
});

test('the last media of a place warms the first one of the next place', () => {
  assert.deepEqual(filesToKeep(PLACES, 0, 1), ['b', 'c']);
  assert.deepEqual(filesToKeep(PLACES, 1, 0), ['c', 'd']);
});

test('nothing follows the last media of the visit', () => {
  assert.deepEqual(filesToKeep(PLACES, 2, 0), ['d']);
});

test('a photo is held a few seconds', () => {
  const holdMs = holdAfterMs(MEDIA_OUTCOME.SHOWN);
  assert.ok(holdMs >= 3000 && holdMs <= 6000, `hold ${holdMs}`);
});

test('the visit goes on at once after a film, and after one that waited too long', () => {
  assert.equal(holdAfterMs(MEDIA_OUTCOME.ENDED), 0);
  assert.equal(holdAfterMs(MEDIA_OUTCOME.STALLED), 0);
});

test('a media that fails holds the view for a short moment only', () => {
  const holdMs = holdAfterMs(MEDIA_OUTCOME.FAILED);
  assert.ok(holdMs > 0 && holdMs < holdAfterMs(MEDIA_OUTCOME.SHOWN), `hold ${holdMs}`);
});

test('the sound button offers the opposite of what is heard', () => {
  assert.equal(soundLabel({ isSilent: true }), 'Sound on');
  assert.equal(soundLabel({ isSilent: false }), 'Sound off');
});

test('only a refusal of the browser counts as one, not an interrupted start', () => {
  assert.equal(isAutoplayRefusal(new DOMException('', 'NotAllowedError')), true);
  assert.equal(isAutoplayRefusal(new DOMException('', 'AbortError')), false);
});

test('a film that moves forward never stalls', () => {
  const watch = createPlaybackWatch(0);
  for (let now = 0; now <= 200_000; now += 1000) {
    const isStalled = watch.hasStalled({ now, position: now / 1000, isPageHidden: false });
    assert.equal(isStalled, false);
  }
});

test('a film that never starts stalls after a while, not at the first hiccup', () => {
  const watch = createPlaybackWatch(0);
  assert.equal(watch.hasStalled({ now: 3000, position: 0, isPageHidden: false }), false);
  assert.equal(watch.hasStalled({ now: 30_000, position: 0, isPageHidden: false }), true);
});

test('a film that freezes is given its full delay from the last progress', () => {
  const watch = createPlaybackWatch(0);
  watch.hasStalled({ now: 60_000, position: 60, isPageHidden: false });
  assert.equal(watch.hasStalled({ now: 63_000, position: 60, isPageHidden: false }), false);
  assert.equal(watch.hasStalled({ now: 90_000, position: 60, isPageHidden: false }), true);
});

test('time spent on another app does not count as a stall', () => {
  const watch = createPlaybackWatch(0);
  assert.equal(watch.hasStalled({ now: 90_000, position: 0, isPageHidden: true }), false);
  assert.equal(watch.hasStalled({ now: 91_000, position: 0, isPageHidden: false }), false);
});
