import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createResilientMap } from '../../docs/js/map/resilient-map.js';

function createFakeAdapter({ mountError = null, flight = Promise.resolve() } = {}) {
  const calls = [];
  const record = (name) => (...args) => {
    calls.push([name, ...args]);
  };
  return {
    calls,
    names: () => calls.map(([name]) => name),
    async mount(element) {
      record('mount')(element);
      if (mountError) {
        throw mountError;
      }
    },
    flyTo(...args) {
      record('flyTo')(...args);
      return flight;
    },
    whenSteady: () => Promise.resolve(),
    pause: record('pause'),
    resume: record('resume'),
    destroy: record('destroy'),
  };
}

test('uses the primary map when it mounts', async () => {
  const primary = createFakeAdapter();
  const map = createResilientMap({
    createPrimary: () => primary,
    createFallback: () => assert.fail('fallback must not be created'),
  });
  await map.mount('element');
  map.pause();
  assert.deepEqual(primary.names(), ['mount', 'pause']);
});

test('falls back when the primary map cannot mount', async () => {
  const primary = createFakeAdapter({ mountError: new Error('no network') });
  const fallback = createFakeAdapter();
  const map = createResilientMap({ createPrimary: () => primary, createFallback: () => fallback });
  await map.mount('element');
  assert.ok(primary.names().includes('destroy'));
  assert.deepEqual(fallback.names(), ['mount']);
});

test('a late failure moves the visit to the fallback, with its state', async () => {
  let failPrimary;
  const primary = createFakeAdapter({ flight: new Promise(() => {}) });
  const fallback = createFakeAdapter();
  const map = createResilientMap({
    createPrimary: (onFailure) => {
      failPrimary = onFailure;
      return primary;
    },
    createFallback: () => fallback,
  });
  await map.mount('element');
  map.pause();
  const flight = map.flyTo('camera', { durationMs: 2800 });
  failPrimary(new Error('key rejected'));
  failPrimary(new Error('reported twice'));
  await flight;
  assert.equal(primary.names().filter((name) => name === 'destroy').length, 1);
  assert.deepEqual(fallback.calls, [
    ['mount', 'element'],
    ['flyTo', 'camera', { durationMs: 0 }],
    ['pause'],
  ]);
});

test('a failure during mount falls back only once', async () => {
  const fallback = createFakeAdapter();
  let fallbackCount = 0;
  let announcedCount = 0;
  const map = createResilientMap({
    onFallback: () => {
      announcedCount += 1;
    },
    createPrimary: (onFailure) => {
      const adapter = createFakeAdapter({ mountError: new Error('late') });
      onFailure(new Error('early'));
      return adapter;
    },
    createFallback: () => {
      fallbackCount += 1;
      return fallback;
    },
  });
  await map.mount('element');
  assert.equal(fallbackCount, 1);
  assert.equal(announcedCount, 1);
});
