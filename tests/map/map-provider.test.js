import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMapProvider } from '../../docs/js/map/map-provider.js';


/** A provider over recorded maps, and the callbacks the maps received. */
function createRecordedProvider() {
  const maps = [];
  const layer = {
    isOnPage: true,
    remove() {
      this.isOnPage = false;
    },
  };
  const provider = createMapProvider({
    layer,
    createMap: ({ initialCamera, onFallback }) => {
      const calls = [];
      const record = (name) => async (...args) => {
        calls.push([name, ...args]);
      };
      const map = { initialCamera, onFallback, calls };
      for (const name of ['mount', 'flyTo', 'pause', 'resume', 'destroy']) {
        map[name] = record(name);
      }
      maps.push(map);
      return map;
    },
  });
  return { provider, maps, layer };
}

test('creates no map before the first visit asks for one', () => {
  assert.equal(createRecordedProvider().maps.length, 0);
});

test('the first visit gets a map mounted on its starting camera', async () => {
  const { provider, maps, layer } = createRecordedProvider();
  const map = await provider.borrow('space');
  assert.equal(map, maps[0]);
  assert.equal(map.initialCamera, 'space');
  assert.deepEqual(map.calls, [['mount', layer]]);
});

test('a map given back leaves the page, and is not destroyed', async () => {
  const { provider, maps, layer } = createRecordedProvider();
  await provider.borrow('space');
  provider.giveBack();
  assert.deepEqual(maps[0].calls.slice(1), [['pause']]);
  assert.equal(layer.isOnPage, false);
});

test('replays get the same map, back on the starting camera', async () => {
  const { provider, maps } = createRecordedProvider();
  const first = await provider.borrow('space');
  provider.giveBack();
  assert.equal(await provider.borrow('space, phone turned'), first);
  assert.deepEqual(first.calls.slice(2), [
    ['flyTo', 'space, phone turned', { durationMs: 0 }],
    ['resume'],
  ]);
  provider.giveBack();
  await provider.borrow('space');
  assert.equal(maps.length, 1);
});

test('a map that has fallen back is replaced at the next visit', async () => {
  const { provider, maps } = createRecordedProvider();
  await provider.borrow('space');
  maps[0].onFallback();
  assert.equal(maps.length, 1);
  provider.giveBack();
  assert.equal(await provider.borrow('space'), maps[1]);
  assert.deepEqual(maps[0].calls.at(-1), ['destroy']);
  provider.giveBack();
  assert.equal(await provider.borrow('space'), maps[1]);
  assert.equal(maps.length, 2);
});

test('a map can be given back early, then again when its stage ends', async () => {
  const { provider, maps } = createRecordedProvider();
  await provider.borrow('space');
  provider.giveBack();
  provider.giveBack();
  assert.deepEqual(maps[0].calls.slice(1), [['pause']]);
});
