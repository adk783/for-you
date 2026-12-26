import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEEP_NIGHT, createShotTimeline } from '../../docs/js/sky/shot-timeline.js';

const DANCE_MS = 14000;
const STEP_MS = 20;
/** Largest change allowed in one 20 ms step: anything above would read as a cut. */
const MAX_STEP = 0.04;

function sampleAll(timeline) {
  const samples = [];
  for (let time = 0; time <= timeline.durationMs; time += STEP_MS) {
    samples.push({ time, ...timeline.sample(time) });
  }
  return samples;
}

test('starts fully transparent and ends as the open sky', () => {
  const timeline = createShotTimeline(DANCE_MS);
  const first = { ...timeline.sample(0) };
  assert.equal(first.night, 0);
  assert.equal(first.gathering, 0);
  assert.equal(first.rise, 0);
  const last = timeline.sample(timeline.durationMs);
  assert.equal(last.night, 1);
  assert.equal(last.rise, 1);
  assert.equal(last.tilt, 1);
  assert.equal(last.opening, 1);
  assert.equal(last.haze, 1);
  assert.ok(last.limitingMagnitude >= 9);
});

test('every quantity moves without a jump', () => {
  const samples = sampleAll(createShotTimeline(DANCE_MS));
  for (let index = 1; index < samples.length; index += 1) {
    for (const key of ['night', 'gathering', 'rise', 'tilt', 'haze', 'opening']) {
      const step = samples[index][key] - samples[index - 1][key];
      assert.ok(step >= 0 && step < MAX_STEP, `${key} at ${samples[index].time}`);
    }
  }
});

test('the square stays readable during the whole dance', () => {
  const samples = sampleAll(createShotTimeline(DANCE_MS));
  const dancing = samples.filter(({ danceMs }) => danceMs > 0 && danceMs < DANCE_MS);
  assert.ok(dancing.every(({ night }) => night === DEEP_NIGHT));
});

test('the dance plays whole, whatever its length, before the points leave', () => {
  for (const danceMs of [9000, 14000, 17500]) {
    const samples = sampleAll(createShotTimeline(danceMs));
    const firstRise = samples.find(({ rise }) => rise > 0);
    assert.equal(firstRise.danceMs, danceMs);
  }
});

test('the horizon stays away as long as the map shows through the night', () => {
  const samples = sampleAll(createShotTimeline(DANCE_MS));
  assert.ok(samples.every(({ night, opening }) => night === 1 || opening === 0));
});

test('the night closes while the points rise, and the time is announced', () => {
  const timeline = createShotTimeline(DANCE_MS);
  assert.equal(timeline.sample(timeline.nightFallenMs).night, 1);
  assert.ok(timeline.sample(timeline.nightFallenMs - STEP_MS).night < 1);
  assert.ok(timeline.sample(timeline.nightFallenMs).rise > 0);
  assert.ok(timeline.sample(timeline.nightFallenMs).rise < 0.5);
});
