import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createPhotoWindow } from '../../docs/js/map/photo-window.js';

function createFakeLoader() {
  const pending = new Map();
  const loaded = [];
  const released = [];
  return {
    loaded,
    released,
    settle: (file) => pending.get(file).resolve(`blob:${file}`),
    fail: (file) => pending.get(file).reject(new Error('unavailable')),
    loadPhoto(file) {
      loaded.push(file);
      return new Promise((resolve, reject) => pending.set(file, { resolve, reject }));
    },
    releasePhoto: (file) => released.push(file),
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('loads each kept photo once', async () => {
  const loader = createFakeLoader();
  const photoWindow = createPhotoWindow(loader);
  photoWindow.keep(['a', 'b']);
  photoWindow.keep(['a', 'b']);
  loader.settle('a');
  assert.equal(await photoWindow.get('a'), 'blob:a');
  assert.deepEqual(loader.loaded, ['a', 'b']);
});

test('releases photos that leave the window', async () => {
  const loader = createFakeLoader();
  const photoWindow = createPhotoWindow(loader);
  photoWindow.keep(['a', 'b']);
  loader.settle('a');
  loader.settle('b');
  await flush();
  photoWindow.keep(['b', 'c']);
  await flush();
  assert.deepEqual(loader.released, ['a']);
});

test('a photo dropped while loading is released when it finally arrives', async () => {
  const loader = createFakeLoader();
  const photoWindow = createPhotoWindow(loader);
  photoWindow.keep(['a']);
  photoWindow.keep([]);
  assert.deepEqual(loader.released, []);
  loader.settle('a');
  await flush();
  assert.deepEqual(loader.released, ['a']);
});

test('a photo dropped then wanted again while loading is kept and not loaded twice', async () => {
  const loader = createFakeLoader();
  const photoWindow = createPhotoWindow(loader);
  photoWindow.keep(['a']);
  photoWindow.keep([]);
  photoWindow.keep(['a']);
  loader.settle('a');
  await flush();
  assert.deepEqual(loader.loaded, ['a']);
  assert.deepEqual(loader.released, []);
});

test('a failed photo rejects for its reader and can be tried again', async () => {
  const loader = createFakeLoader();
  const photoWindow = createPhotoWindow(loader);
  photoWindow.keep(['a']);
  loader.fail('a');
  await assert.rejects(photoWindow.get('a'));
  photoWindow.keep(['a']);
  assert.deepEqual(loader.loaded, ['a', 'a']);
});
