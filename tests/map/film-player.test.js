import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { createFilmPlayer } from '../../docs/js/map/film-player.js';
import { MEDIA_OUTCOME } from '../../docs/js/map/slideshow-logic.js';

const LONGER_THAN_A_CHECK_MS = 2000;

/** Stands for the video element: plays when asked, and never moves by itself. */
class FakeVideo extends EventTarget {
  paused = true;
  ended = false;
  muted = false;
  error = null;
  currentTime = 0;
  attributes = new Set();

  set src(url) {
    this.attributes.add('src');
    this.ended = false;
    queueMicrotask(() => this.dispatchEvent(new Event('loadeddata')));
  }

  setAttribute(name) {
    this.attributes.add(name);
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
  }

  load() {}

  async play() {
    this.paused = false;
  }

  pause() {
    this.paused = true;
  }

  reachEnd() {
    this.paused = true;
    this.ended = true;
    this.dispatchEvent(new Event('ended'));
  }
}

/** Stands for the document: gives the one video, and is always visible. */
function createFakePage() {
  const video = new FakeVideo();
  return Object.assign(new EventTarget(), { video, hidden: false, createElement: () => video });
}

function createPlayer() {
  const page = createFakePage();
  return { video: page.video, player: createFilmPlayer({ onSoundChange: () => {}, page }) };
}

async function loadAndPlay(player) {
  await player.load('blob:film');
  const outcomes = [];
  const over = player.play().then((outcome) => outcomes.push(outcome));
  return { outcomes, over };
}

/** Lets the pending promises settle. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

test('a skipped film ends as if it had reached its last frame, and falls silent', async () => {
  const { video, player } = createPlayer();
  const { outcomes, over } = await loadAndPlay(player);
  assert.equal(video.paused, false);

  player.skip();
  await over;

  assert.deepEqual(outcomes, [MEDIA_OUTCOME.ENDED]);
  assert.equal(video.paused, true);
});

test('a skip before the film plays is ignored', async () => {
  const { player } = createPlayer();
  player.skip();
  await player.load('blob:film');
  player.skip();

  const outcomes = [];
  const over = player.play().then((outcome) => outcomes.push(outcome));
  await settle();
  assert.deepEqual(outcomes, []);

  player.skip();
  await over;
});

test('one press skips one film: the presses after it do not reach the next film', async () => {
  const { player } = createPlayer();
  const first = await loadAndPlay(player);
  player.skip();
  player.skip();
  await first.over;
  player.skip();

  const second = await loadAndPlay(player);
  await settle();
  assert.deepEqual(second.outcomes, []);

  player.skip();
  await second.over;
  assert.deepEqual(second.outcomes, [MEDIA_OUTCOME.ENDED]);
});

test('a skip after the natural end changes nothing', async () => {
  const { video, player } = createPlayer();
  const { outcomes, over } = await loadAndPlay(player);

  video.reachEnd();
  player.skip();
  await over;

  assert.deepEqual(outcomes, [MEDIA_OUTCOME.ENDED]);
});

test('nothing starts a skipped film again: neither the progress check nor the sound button', async (t) => {
  t.after(() => mock.timers.reset());
  const { video, player } = createPlayer();
  await player.load('blob:film');
  mock.timers.enable({ apis: ['setInterval'] });
  const over = player.play();

  player.skip();
  await over;
  mock.timers.tick(LONGER_THAN_A_CHECK_MS);
  assert.equal(video.paused, true);

  player.toggleSound();
  assert.equal(video.paused, true);
});
