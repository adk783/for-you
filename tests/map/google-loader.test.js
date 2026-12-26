import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

const LIBRARY = { Map3DElement: class {} };
const LONG_TIMEOUT_MS = 10_000;
const SHORT_TIMEOUT_MS = 5;

let pageCount = 0;
let scripts;
let loadMaps3dLibrary;

/** The few browser objects the loader touches, and a loader that remembers nothing. */
beforeEach(async () => {
  scripts = [];
  globalThis.window = globalThis;
  globalThis.document = {
    createElement: () => {
      const listeners = {};
      return {
        addEventListener: (name, listener) => (listeners[name] = listener),
        fail: () => listeners.error(),
        remove() {
          this.isRemoved = true;
        },
      };
    },
    head: { append: (script) => scripts.push(script) },
  };
  pageCount += 1;
  const module = await import(`../../docs/js/map/google-loader.js?page=${pageCount}`);
  loadMaps3dLibrary = module.loadMaps3dLibrary;
});

afterEach(() => {
  for (const name of ['window', 'document', 'google', 'gm_authFailure', 'onGoogleMapsReady']) {
    delete globalThis[name];
  }
});

function load({ timeoutMs = LONG_TIMEOUT_MS, onKeyRejected = () => {} } = {}) {
  return loadMaps3dLibrary({ apiKey: 'test-key', timeoutMs, onKeyRejected });
}

function finishDownload() {
  globalThis.google = { maps: { importLibrary: async () => LIBRARY } };
  globalThis.onGoogleMapsReady();
}

test('asked twice, adds the script to the page once', async () => {
  const first = load();
  finishDownload();
  assert.equal(await first, LIBRARY);
  assert.equal(await load(), LIBRARY);
  assert.equal(scripts.length, 1);
});

test('a failed download is forgotten: the next request tries again', async () => {
  const first = load();
  scripts[0].fail();
  await assert.rejects(first, /could not be downloaded/);
  assert.ok(scripts[0].isRemoved);

  const second = load();
  finishDownload();
  assert.equal(await second, LIBRARY);
  assert.equal(scripts.length, 2);
});

test('a download that takes too long is still used by the next request', async () => {
  await assert.rejects(load({ timeoutMs: SHORT_TIMEOUT_MS }), /too long/);
  const second = load();
  finishDownload();
  assert.equal(await second, LIBRARY);
  assert.equal(scripts.length, 1);
});

test('a refused key is reported to the latest map, and refuses every later request', async () => {
  const told = [];
  const first = load({ onKeyRejected: () => told.push('first') });
  finishDownload();
  await first;
  await load({ onKeyRejected: () => told.push('second') });
  globalThis.gm_authFailure();
  assert.deepEqual(told, ['second']);
  await assert.rejects(load(), /refused the key/);
  assert.equal(scripts.length, 1);
});

test('a key refused during the download rejects the request', async () => {
  const loading = load();
  globalThis.gm_authFailure();
  await assert.rejects(loading, /refused the key/);
});
