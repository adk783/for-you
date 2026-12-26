import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

import { createSoundtrack } from '../../docs/js/ui/soundtrack.js';

const SONG_URL = 'blob:song';

/** Stands for an audio element: records what the soundtrack asks of it. */
function createFakeAudio({ refusesToPlay = false } = {}) {
  const listeners = new Map();
  return {
    src: '',
    paused: true,
    muted: false,
    volume: 1,
    currentTime: 0,
    loadCount: 0,
    refusesToPlay,
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    load() {
      this.loadCount += 1;
    },
    play() {
      if (this.refusesToPlay) {
        return Promise.reject(new DOMException('needs a tap', 'NotAllowedError'));
      }
      this.paused = false;
      listeners.get('play')?.();
      return Promise.resolve();
    },
    pause() {
      this.paused = true;
    },
  };
}

/** Stands for the document: lets a test tap, hide and show the page. */
function createFakePage() {
  const listeners = new Map();
  return {
    hidden: false,
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    tap() {
      listeners.get('click')?.();
    },
    setHidden(isHidden) {
      this.hidden = isHidden;
      listeners.get('visibilitychange')();
    },
  };
}

function createLoadedSoundtrack(audioOptions) {
  const audio = createFakeAudio(audioOptions);
  const page = createFakePage();
  const soundtrack = createSoundtrack({ audio, page });
  soundtrack.load(SONG_URL);
  return { audio, page, soundtrack };
}

test('is silent until it starts', () => {
  const { audio, soundtrack } = createLoadedSoundtrack();

  assert.equal(audio.src, SONG_URL);
  assert.equal(soundtrack.isSilent(), true);
});

test('plays from the beginning once started', () => {
  const { audio, soundtrack } = createLoadedSoundtrack();
  audio.currentTime = 12;

  soundtrack.start();

  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 0);
  assert.equal(soundtrack.isSilent(), false);
});

test('starts muted when she had turned the sound off', () => {
  const { audio, soundtrack } = createLoadedSoundtrack();

  soundtrack.start({ isMuted: true });

  assert.equal(audio.paused, false);
  assert.equal(soundtrack.isSilent(), true);
});

test('her sound button turns the song off and on again', () => {
  const { audio, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();

  soundtrack.toggleSound();
  assert.equal(audio.muted, true);
  assert.equal(audio.paused, false);

  soundtrack.toggleSound();
  assert.equal(soundtrack.isSilent(), false);
});

test('a start the browser refused stays silent, and her sound button starts it', async () => {
  const { audio, soundtrack } = createLoadedSoundtrack({ refusesToPlay: true });
  const changes = mock.fn();
  soundtrack.onSoundChange(changes);

  soundtrack.start();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(soundtrack.isSilent(), true);
  assert.equal(changes.mock.callCount(), 1);

  audio.refusesToPlay = false;
  soundtrack.toggleSound();

  assert.equal(soundtrack.isSilent(), false);
  assert.equal(audio.muted, false);
});

test('the first tap on the page lets the phone play the song later', () => {
  const audio = createFakeAudio();
  const page = createFakePage();
  createSoundtrack({ audio, page });

  page.tap();

  assert.equal(audio.loadCount, 1);
});

test('a tap while the song plays does not reload it', () => {
  const { audio, page, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();

  page.tap();

  assert.equal(audio.loadCount, 0);
});

test('pauses while the page is hidden and goes on when she comes back', () => {
  const { audio, page, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();

  page.setHidden(true);
  assert.equal(audio.paused, true);

  page.setHidden(false);
  assert.equal(audio.paused, false);
});

test('coming back to the page does not start a song that was not asked for', () => {
  const { audio, page } = createLoadedSoundtrack();

  page.setHidden(true);
  page.setHidden(false);

  assert.equal(audio.paused, true);
});

test('loading the same song again keeps it playing', () => {
  const { audio, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();
  audio.currentTime = 30;

  soundtrack.load(SONG_URL);

  assert.equal(audio.currentTime, 30);
  assert.equal(audio.paused, false);
});

test('stopping fades the song out, then rewinds it', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { audio, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();
  audio.currentTime = 40;

  soundtrack.stop();
  t.mock.timers.tick(300);
  assert.ok(audio.volume < 1 && audio.volume > 0);
  assert.equal(audio.paused, false);

  t.mock.timers.tick(2000);
  assert.equal(audio.paused, true);
  assert.equal(audio.currentTime, 0);
  assert.equal(audio.volume, 1);
});

test('starting again during the fade plays at full volume from the beginning', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { audio, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();
  soundtrack.stop();
  t.mock.timers.tick(300);

  soundtrack.start();
  t.mock.timers.tick(2000);

  assert.equal(audio.paused, false);
  assert.equal(audio.volume, 1);
});

test('stopping a song that never started changes nothing', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { audio, soundtrack } = createLoadedSoundtrack();

  soundtrack.stop();
  t.mock.timers.tick(2000);

  assert.equal(audio.paused, true);
  assert.equal(audio.volume, 1);
});

test('a hidden page does not resume a song that was stopped', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { audio, page, soundtrack } = createLoadedSoundtrack();
  soundtrack.start();
  soundtrack.stop();
  t.mock.timers.tick(2000);

  page.setHidden(true);
  page.setHidden(false);

  assert.equal(audio.paused, true);
});

test('a phone that ignores the volume still stops and rewinds the song after the fade', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { audio, soundtrack } = createLoadedSoundtrack();
  Object.defineProperty(audio, 'volume', { get: () => 1, set: () => {} });
  soundtrack.start();
  audio.currentTime = 40;

  soundtrack.stop();
  t.mock.timers.tick(1000);

  assert.equal(audio.paused, true);
  assert.equal(audio.currentTime, 0);
});

test('a song asked for while the page is hidden starts from its beginning when she comes back', () => {
  const { audio, page, soundtrack } = createLoadedSoundtrack();
  const changes = mock.fn();
  soundtrack.onSoundChange(changes);
  audio.currentTime = 12;
  page.setHidden(true);

  soundtrack.start();
  assert.equal(audio.paused, true);
  assert.equal(changes.mock.callCount(), 0);

  page.setHidden(false);
  assert.equal(audio.paused, false);
  assert.equal(audio.currentTime, 0);
  assert.equal(soundtrack.isSilent(), false);
  assert.equal(changes.mock.callCount(), 1);
});

test('a song asked for and stopped while the page is hidden never starts', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { audio, page, soundtrack } = createLoadedSoundtrack();
  page.setHidden(true);

  soundtrack.start();
  soundtrack.stop();
  t.mock.timers.tick(1000);
  page.setHidden(false);

  assert.equal(audio.paused, true);
});
