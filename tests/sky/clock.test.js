import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createClock } from '../../docs/js/sky/clock.js';

const FRAME_MS = 16;

function createHarness() {
  let callback = null;
  let time = 1000;
  const frames = [];
  const clock = createClock({ requestFrame: (next) => (callback = next) });
  clock.start((frame) => frames.push({ ...frame }));
  return {
    clock,
    frames,
    async run(durationMs, stepMs = FRAME_MS) {
      for (let elapsed = 0; elapsed < durationMs; elapsed += stepMs) {
        callback(time);
        time += stepMs;
        await null;
      }
    },
    skip: (durationMs) => (time += durationMs),
  };
}

test('plays a duration from 0 to exactly 1, then resolves', async () => {
  const { clock, run } = createHarness();
  const seen = [];
  let isDone = false;
  clock.play(200, (progress) => seen.push(progress)).then(() => (isDone = true));
  await run(400);
  assert.ok(isDone);
  assert.equal(seen.at(-1), 1);
  assert.ok(seen.every((value, index) => index === 0 || value >= seen[index - 1]));
});

test('a hidden page pauses the show instead of skipping it', async () => {
  const { clock, run, skip } = createHarness();
  let last = 0;
  clock.play(1000, (progress) => (last = progress));
  await run(320);
  const before = last;
  skip(60_000);
  await run(FRAME_MS);
  assert.ok(last - before < 0.15);
});

test('waits, and keeps drawing frames forever', async () => {
  const { clock, frames, run } = createHarness();
  let isDone = false;
  clock.wait(300).then(() => (isDone = true));
  await run(200);
  assert.equal(isDone, false);
  await run(200);
  assert.ok(isDone);
  assert.ok(frames.length >= 24);
  assert.equal(frames.at(-1).deltaMs, FRAME_MS);
});

test('once stopped, it draws nothing more and asks for no other frame', async () => {
  let callback = null;
  let requestCount = 0;
  let drawnCount = 0;
  const clock = createClock({
    requestFrame: (next) => {
      requestCount += 1;
      callback = next;
    },
  });
  clock.start(() => (drawnCount += 1));
  callback(0);
  callback(FRAME_MS);
  const requestCountBefore = requestCount;

  clock.stop();
  callback(2 * FRAME_MS);

  assert.equal(drawnCount, 2);
  assert.equal(requestCount, requestCountBefore);
});
