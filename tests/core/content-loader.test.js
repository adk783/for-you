import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { before, test } from 'node:test';
import { setImmediate as nextTurn } from 'node:timers/promises';

import { createContentSession } from '../../docs/js/core/content-loader.js';
import { BUNDLE_FILE_NAME, createManifest } from '../../docs/js/core/content-schema.js';
import { deriveKey, encryptBytes, generateSalt } from '../../docs/js/core/crypto.js';
import { fixtureContent } from '../fixtures/content.js';

const DATA_BASE_URL = new URL('https://example.test/sub-path/data/');
const PASSPHRASE = 'Rain on the old square';
const FIRST_PHOTO = fixtureContent.places[0].photos[0].file;
const SECOND_PHOTO = fixtureContent.places[0].photos[1].file;
const PHOTO_BYTES = Uint8Array.of(1, 2, 3, 4);

const encoder = new TextEncoder();
const publishedFiles = new Map();
let key;

before(async () => {
  const salt = generateSalt();
  key = await deriveKey(PASSPHRASE, salt);
  publishedFiles.set('manifest.json', encoder.encode(JSON.stringify(createManifest(salt))));
  publishedFiles.set(BUNDLE_FILE_NAME, await encryptJson(fixtureContent));
  publishedFiles.set(FIRST_PHOTO, await encryptBytes(key, PHOTO_BYTES));
  publishedFiles.set(SECOND_PHOTO, await encryptBytes(key, PHOTO_BYTES));
});

function encryptJson(value) {
  return encryptBytes(key, encoder.encode(JSON.stringify(value)));
}

/** A fetch stand-in serving `files`, recording every requested URL. */
function createFakeFetch(files = publishedFiles) {
  const requestedNames = [];
  const fetchImpl = async (url) => {
    const name = String(url).replace(DATA_BASE_URL.href, '');
    requestedNames.push(name);
    return files.has(name)
      ? new Response(files.get(name))
      : new Response('Not found', { status: 404 });
  };
  return { fetchImpl, requestedNames };
}

function createSession({
  fetchImpl = createFakeFetch().fetchImpl,
  decodeImage = async () => {},
  pause = async () => {},
} = {}) {
  return createContentSession({ dataBaseUrl: DATA_BASE_URL, fetchImpl, decodeImage, pause });
}

async function createUnlockedSession(options) {
  const session = createSession(options);
  await session.unlock(PASSPHRASE);
  return session;
}

function filesWith(name, bytes) {
  return new Map(publishedFiles).set(name, bytes);
}

test('unlocks the content and reports increasing progress up to 1', async () => {
  const progress = [];
  const content = await createSession().unlock(PASSPHRASE, {
    onProgress: (value) => progress.push(value),
  });

  assert.deepEqual(content, structuredClone(fixtureContent));
  assert.equal(progress.length, 4);
  assert.equal(progress.at(-1), 1);
  assert.ok(progress.every((value, index) => value > (progress[index - 1] ?? 0)));
});

test('rejects a wrong passphrase, then accepts the right one', async () => {
  const session = createSession();
  await assert.rejects(session.unlock('Rain on the new square'), { name: 'WrongPassphraseError' });
  assert.equal((await session.unlock(PASSPHRASE)).version, 1);
});

test('rejects an empty passphrase without any request', async () => {
  const { fetchImpl, requestedNames } = createFakeFetch();
  await assert.rejects(createSession({ fetchImpl }).unlock(' ... '), { name: 'WrongPassphraseError' });
  assert.deepEqual(requestedNames, []);
});

test('downloads the bundle once for several attempts', async () => {
  const { fetchImpl, requestedNames } = createFakeFetch();
  const session = createSession({ fetchImpl });
  await assert.rejects(session.unlock('Rain on the new square'));
  await session.unlock(PASSPHRASE);
  assert.deepEqual(requestedNames, ['manifest.json', BUNDLE_FILE_NAME]);
});

test('reports a network failure as unavailable content and can retry', async () => {
  const { fetchImpl } = createFakeFetch();
  let isOffline = true;
  const session = createSession({
    fetchImpl: async (url) => {
      if (isOffline) {
        throw new TypeError('Failed to fetch');
      }
      return fetchImpl(url);
    },
  });

  await assert.rejects(session.unlock(PASSPHRASE), { name: 'ContentUnavailableError' });
  isOffline = false;
  assert.equal((await session.unlock(PASSPHRASE)).version, 1);
});

for (const missingFile of ['manifest.json', BUNDLE_FILE_NAME]) {
  test(`reports a missing ${missingFile} as unavailable content`, async () => {
    const files = new Map(publishedFiles);
    files.delete(missingFile);
    const session = createSession(createFakeFetch(files));
    await assert.rejects(session.unlock(PASSPHRASE), { name: 'ContentUnavailableError' });
  });
}

test('reports a malformed manifest as unavailable content', async () => {
  const session = createSession(createFakeFetch(filesWith('manifest.json', encoder.encode('<html>'))));
  await assert.rejects(session.unlock(PASSPHRASE), { name: 'ContentUnavailableError' });
});

test('reports a truncated bundle as unavailable content, not as a wrong passphrase', async () => {
  const session = createSession(createFakeFetch(filesWith(BUNDLE_FILE_NAME, new Uint8Array(5))));
  await assert.rejects(session.unlock(PASSPHRASE), { name: 'ContentUnavailableError' });
});

test('reports an invalid decrypted bundle as unavailable content', async () => {
  const files = filesWith(BUNDLE_FILE_NAME, await encryptJson({ version: 1 }));
  await assert.rejects(createSession(createFakeFetch(files)).unlock(PASSPHRASE), {
    name: 'ContentUnavailableError',
  });
});

test('refuses to load a photo before unlocking', async () => {
  await assert.rejects(createSession().loadPhoto(FIRST_PHOTO), /unlock/);
});

test('loads a photo as a decrypted WebP object URL, after decoding it', async () => {
  const decodedUrls = [];
  const session = await createUnlockedSession({
    decodeImage: async (objectUrl) => decodedUrls.push(objectUrl),
  });

  const objectUrl = await session.loadPhoto(FIRST_PHOTO);

  assert.deepEqual(decodedUrls, [objectUrl]);
  const blob = resolveObjectURL(objectUrl);
  assert.equal(blob.type, 'image/webp');
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), PHOTO_BYTES);
});

test('loads a montage as a decrypted MP4 object URL', async () => {
  const contentWithMontage = structuredClone(fixtureContent);
  contentWithMontage.places[0].photos[0].kind = 'montage';
  const { fetchImpl } = createFakeFetch(
    filesWith(BUNDLE_FILE_NAME, await encryptJson(contentWithMontage)),
  );
  const session = await createUnlockedSession({ fetchImpl, decodeImage: async () => {} });

  const objectUrl = await session.loadPhoto(FIRST_PHOTO);

  assert.equal(resolveObjectURL(objectUrl).type, 'video/mp4');
});

test('loads the soundtrack as a decrypted sound object URL, without decoding it as an image', async () => {
  const contentWithSoundtrack = structuredClone(fixtureContent);
  contentWithSoundtrack.soundtrack = { file: FIRST_PHOTO };
  const { fetchImpl } = createFakeFetch(
    filesWith(BUNDLE_FILE_NAME, await encryptJson(contentWithSoundtrack)),
  );
  const decodedUrls = [];
  const session = await createUnlockedSession({
    fetchImpl,
    decodeImage: async (objectUrl) => decodedUrls.push(objectUrl),
  });

  const objectUrl = await session.loadPhoto(FIRST_PHOTO);

  assert.deepEqual(decodedUrls, []);
  assert.equal(resolveObjectURL(objectUrl).type, 'audio/mp4');
});

test('loads a video as a decrypted MP4 object URL, without decoding it as an image', async () => {
  const contentWithVideo = structuredClone(fixtureContent);
  contentWithVideo.places[0].photos[0].kind = 'video';
  const { fetchImpl } = createFakeFetch(
    filesWith(BUNDLE_FILE_NAME, await encryptJson(contentWithVideo)),
  );
  const decodedUrls = [];
  const session = await createUnlockedSession({
    fetchImpl,
    decodeImage: async (objectUrl) => decodedUrls.push(objectUrl),
  });

  const objectUrl = await session.loadPhoto(FIRST_PHOTO);

  assert.deepEqual(decodedUrls, []);
  assert.equal(resolveObjectURL(objectUrl).type, 'video/mp4');
});

/** A response whose body breaks off, as when the network drops in the middle of a download. */
function createCutResponse() {
  const body = new ReadableStream({
    pull(controller) {
      controller.error(new TypeError('network error'));
    },
  });
  return new Response(body);
}

/** A fetch stand-in whose first answers for one file come from `failures`, one after the other. */
function createFlakyFetch(flakyFile, failures) {
  const { fetchImpl, requestedNames } = createFakeFetch();
  const remainingFailures = [...failures];
  return {
    requestedNames,
    fetchImpl: async (url) => {
      const response = await fetchImpl(url);
      const isFailing = String(url).endsWith(flakyFile) && remainingFailures.length > 0;
      return isFailing ? remainingFailures.shift()() : response;
    },
  };
}

function failToFetch() {
  throw new TypeError('Failed to fetch');
}

test('downloads a media again after a network failure, with a growing pause', async () => {
  const { fetchImpl, requestedNames } = createFlakyFetch(FIRST_PHOTO, [
    failToFetch,
    createCutResponse,
  ]);
  const pauses = [];
  const session = await createUnlockedSession({
    fetchImpl,
    pause: async (durationMs) => pauses.push(durationMs),
  });

  const objectUrl = await session.loadPhoto(FIRST_PHOTO);

  const blob = resolveObjectURL(objectUrl);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), PHOTO_BYTES);
  assert.equal(requestedNames.filter((name) => name === FIRST_PHOTO).length, 3);
  assert.equal(pauses.length, 2);
  assert.ok(pauses[0] > 0 && pauses[1] > pauses[0]);
});

test('gives a media up after five failed downloads, and can be asked again later', async () => {
  const { fetchImpl, requestedNames } = createFlakyFetch(FIRST_PHOTO, Array(5).fill(failToFetch));
  const session = await createUnlockedSession({ fetchImpl });

  await assert.rejects(session.loadPhoto(FIRST_PHOTO), { name: 'ContentUnavailableError' });

  assert.equal(requestedNames.filter((name) => name === FIRST_PHOTO).length, 5);
  assert.ok(await session.loadPhoto(FIRST_PHOTO));
});

test('absorbs a network outage of 20 seconds on a media', async () => {
  const OUTAGE_MS = 20_000;
  const { fetchImpl } = createFakeFetch();
  let elapsedMs = 0;
  const session = await createUnlockedSession({
    fetchImpl: async (url) =>
      String(url).endsWith(FIRST_PHOTO) && elapsedMs < OUTAGE_MS ? failToFetch() : fetchImpl(url),
    pause: async (durationMs) => {
      elapsedMs += durationMs;
    },
  });

  assert.ok(await session.loadPhoto(FIRST_PHOTO));
});

/** Longest silence of the network a download survives, in milliseconds. */
const STALL_LIMIT_MS = 15_000;
const ALMOST_STALLED_MS = STALL_LIMIT_MS - 1000;
const TURNS_TO_SETTLE = 20;

/** Lets the pending promises and streams move on. The mocked clock does not. */
async function letPromisesSettle() {
  for (let turn = 0; turn < TURNS_TO_SETTLE; turn += 1) {
    await nextTurn();
  }
}

/** Never answers. Fails only when its request is aborted, like the fetch of a browser. */
function hangUntilAborted(url, options) {
  return new Promise((resolve, reject) => {
    options?.signal?.addEventListener('abort', () => reject(options.signal.reason));
  });
}

/** A download whose bytes are sent by the test, one piece at a time. */
function createPacedDownload() {
  let controller;
  const body = new ReadableStream({
    start(streamController) {
      controller = streamController;
    },
  });
  return {
    fetchImpl: async (url, options) => {
      const signal = options?.signal;
      signal?.addEventListener('abort', () => controller.error(signal.reason));
      return new Response(body);
    },
    send: (bytes) => controller.enqueue(bytes),
    finish: () => controller.close(),
  };
}

for (const hangingFile of ['manifest.json', BUNDLE_FILE_NAME]) {
  test(`gives up on a ${hangingFile} that never answers, then can retry`, async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { fetchImpl } = createFakeFetch();
    let isHanging = true;
    const session = createSession({
      fetchImpl: (url, options) =>
        isHanging && String(url).endsWith(hangingFile)
          ? hangUntilAborted(url, options)
          : fetchImpl(url),
    });

    const rejection = assert.rejects(session.unlock(PASSPHRASE), { name: 'ContentUnavailableError' });
    await letPromisesSettle();
    t.mock.timers.tick(STALL_LIMIT_MS);
    await rejection;

    isHanging = false;
    assert.equal((await session.unlock(PASSPHRASE)).version, 1);
  });
}

test('tries again a media whose request never answers', async (t) => {
  const { fetchImpl } = createFakeFetch();
  let hangingRequests = 1;
  const session = await createUnlockedSession({
    fetchImpl: (url, options) => {
      if (String(url).endsWith(FIRST_PHOTO) && hangingRequests > 0) {
        hangingRequests -= 1;
        return hangUntilAborted(url, options);
      }
      return fetchImpl(url);
    },
  });

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const loading = session.loadPhoto(FIRST_PHOTO);
  await letPromisesSettle();
  t.mock.timers.tick(STALL_LIMIT_MS);

  assert.ok(await loading);
});

test('never cuts a slow download that keeps receiving bytes', async (t) => {
  const { fetchImpl } = createFakeFetch();
  const slow = createPacedDownload();
  let slowRequestCount = 0;
  const session = await createUnlockedSession({
    fetchImpl: (url, options) => {
      if (String(url).endsWith(FIRST_PHOTO)) {
        slowRequestCount += 1;
        return slow.fetchImpl(url, options);
      }
      return fetchImpl(url);
    },
  });

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const loading = session.loadPhoto(FIRST_PHOTO);
  for (const byte of publishedFiles.get(FIRST_PHOTO)) {
    await letPromisesSettle();
    t.mock.timers.tick(ALMOST_STALLED_MS);
    slow.send(Uint8Array.of(byte));
  }
  slow.finish();

  const blob = resolveObjectURL(await loading);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), PHOTO_BYTES);
  assert.equal(slowRequestCount, 1);
});

test('a download queued behind another one is not stalled while bytes arrive', async (t) => {
  const { fetchImpl } = createFakeFetch();
  const busy = createPacedDownload();
  const queued = createPacedDownload();
  let queuedRequestCount = 0;
  const session = await createUnlockedSession({
    fetchImpl: (url, options) => {
      if (String(url).endsWith(FIRST_PHOTO)) {
        return busy.fetchImpl(url, options);
      }
      if (String(url).endsWith(SECOND_PHOTO)) {
        queuedRequestCount += 1;
        return queued.fetchImpl(url, options);
      }
      return fetchImpl(url);
    },
  });

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const busyLoading = session.loadPhoto(FIRST_PHOTO);
  const queuedLoading = session.loadPhoto(SECOND_PHOTO);
  for (const byte of publishedFiles.get(FIRST_PHOTO)) {
    await letPromisesSettle();
    t.mock.timers.tick(ALMOST_STALLED_MS);
    busy.send(Uint8Array.of(byte));
  }
  busy.finish();
  queued.send(publishedFiles.get(SECOND_PHOTO));
  queued.finish();

  assert.ok(await busyLoading);
  assert.ok(await queuedLoading);
  assert.equal(queuedRequestCount, 1);
});

test('never downloads again a media that cannot be decrypted', async () => {
  const { fetchImpl, requestedNames } = createFakeFetch(filesWith(FIRST_PHOTO, new Uint8Array(64)));
  const pauses = [];
  const session = await createUnlockedSession({
    fetchImpl,
    pause: async (durationMs) => pauses.push(durationMs),
  });

  await assert.rejects(session.loadPhoto(FIRST_PHOTO), { name: 'ContentUnavailableError' });

  assert.equal(requestedNames.filter((name) => name === FIRST_PHOTO).length, 1);
  assert.deepEqual(pauses, []);
});

test('caches photos and de-duplicates concurrent loads', async () => {
  const { fetchImpl, requestedNames } = createFakeFetch();
  const session = await createUnlockedSession({ fetchImpl });

  const [first, second] = await Promise.all([
    session.loadPhoto(FIRST_PHOTO),
    session.loadPhoto(FIRST_PHOTO),
  ]);
  const third = await session.loadPhoto(FIRST_PHOTO);
  await session.loadPhoto(SECOND_PHOTO);

  assert.equal(first, second);
  assert.equal(first, third);
  assert.equal(requestedNames.filter((name) => name === FIRST_PHOTO).length, 1);
  assert.equal(requestedNames.filter((name) => name === SECOND_PHOTO).length, 1);
});

test('revokes a released photo and loads it again on demand', async () => {
  const session = await createUnlockedSession();
  const firstUrl = await session.loadPhoto(FIRST_PHOTO);
  session.releasePhoto(FIRST_PHOTO);
  assert.equal(resolveObjectURL(firstUrl), undefined);

  const secondUrl = await session.loadPhoto(FIRST_PHOTO);
  assert.notEqual(secondUrl, firstUrl);
  assert.ok(resolveObjectURL(secondUrl));
});

test('ignores the release of a photo that was never loaded', async () => {
  const session = await createUnlockedSession();
  assert.doesNotThrow(() => session.releasePhoto(FIRST_PHOTO));
});

test('revokes a photo released while it was still loading', async () => {
  const decodedUrls = [];
  const session = await createUnlockedSession({
    decodeImage: async (objectUrl) => decodedUrls.push(objectUrl),
  });

  const pendingLoad = session.loadPhoto(FIRST_PHOTO);
  session.releasePhoto(FIRST_PHOTO);
  await assert.rejects(pendingLoad, { name: 'AbortError' });
  assert.ok(decodedUrls.every((objectUrl) => resolveObjectURL(objectUrl) === undefined));
});

test('keeps a photo requested again after being released mid-load', async () => {
  const session = await createUnlockedSession();
  const firstLoad = session.loadPhoto(FIRST_PHOTO);
  session.releasePhoto(FIRST_PHOTO);
  const secondLoad = session.loadPhoto(FIRST_PHOTO);

  assert.equal(await firstLoad, await secondLoad);
  assert.ok(resolveObjectURL(await secondLoad));
});

test('revokes the URL of a photo that cannot be decoded, and lets the caller retry', async () => {
  let attemptedUrl = null;
  let isBroken = true;
  const session = await createUnlockedSession({
    decodeImage: async (objectUrl) => {
      if (isBroken) {
        attemptedUrl = objectUrl;
        throw new Error('cannot decode');
      }
    },
  });

  await assert.rejects(session.loadPhoto(FIRST_PHOTO), { name: 'ContentUnavailableError' });
  assert.equal(resolveObjectURL(attemptedUrl), undefined);
  isBroken = false;
  assert.ok(resolveObjectURL(await session.loadPhoto(FIRST_PHOTO)));
});
