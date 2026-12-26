import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createAssetsStore } from '../../docs/js/sky/assets-store.js';

/** A store over a fake download and a fake computation, which count their calls. */
function createCountedStore({ failedDownloads = 0 } = {}) {
  const counts = { downloads: 0, computations: 0 };
  const store = createAssetsStore({
    loadCatalog: async () => {
      counts.downloads += 1;
      if (counts.downloads <= failedDownloads) {
        throw new Error('no network');
      }
      return 'catalog';
    },
    createAssets: async ({ catalog, content }) => {
      counts.computations += 1;
      return { catalog, content };
    },
  });
  return { store, counts };
}

test('a replay gets the assets of the first pass, computed once', async () => {
  const { store, counts } = createCountedStore();
  const content = {};
  const first = await store.get(content);
  assert.deepEqual(first, { catalog: 'catalog', content });
  assert.equal(await store.get(content), first);
  assert.deepEqual(counts, { downloads: 1, computations: 1 });
});

test('asked again while computing, shares the same computation', async () => {
  const { store, counts } = createCountedStore();
  const content = {};
  const [first, second] = await Promise.all([store.get(content), store.get(content)]);
  assert.equal(first, second);
  assert.equal(counts.computations, 1);
});

test('a failure is forgotten: the next request tries again', async () => {
  const { store, counts } = createCountedStore({ failedDownloads: 1 });
  const content = {};
  await assert.rejects(store.get(content), /no network/);
  assert.equal((await store.get(content)).catalog, 'catalog');
  assert.equal(counts.downloads, 2);
});

test('another content gets assets of its own', async () => {
  const { store } = createCountedStore();
  assert.notEqual(await store.get({}), await store.get({}));
});
