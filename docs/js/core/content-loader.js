/**
 * Content session: downloads the encrypted files and decrypts them in memory.
 * The key lives in a closure for the lifetime of the page and is never stored or logged.
 */
import {
  MANIFEST_FILE_NAME,
  MEDIA_KIND,
  validateContent,
  validateManifest,
} from './content-schema.js';
import { DecryptionError, decryptBytes, deriveKey } from './crypto.js';
import { createDownloader } from './downloader.js';
import { normalizePassphrase } from './passphrase.js';

const IMAGE_MIME_TYPE = 'image/webp';
const SOUNDTRACK_MIME_TYPE = 'audio/mp4';
const MIME_TYPE_BY_KIND = Object.freeze({
  [MEDIA_KIND.PHOTO]: IMAGE_MIME_TYPE,
  [MEDIA_KIND.VIDEO]: 'video/mp4',
  [MEDIA_KIND.MONTAGE]: 'video/mp4',
});

/** Type of each file that is not a plain image: the files say nothing of what they hold. */
function listMimeTypes(content) {
  const photos = content.places.flatMap((place) => place.photos);
  const mimeTypes = new Map(photos.map(({ file, kind }) => [file, MIME_TYPE_BY_KIND[kind]]));
  if (content.soundtrack !== null) {
    mimeTypes.set(content.soundtrack.file, SOUNDTRACK_MIME_TYPE);
  }
  return mimeTypes;
}

/** Share of the unlocking work done at each milestone. Key derivation dominates on a phone. */
const UNLOCK_PROGRESS = Object.freeze({
  FILES_FETCHED: 0.15,
  KEY_DERIVED: 0.75,
  BUNDLE_DECRYPTED: 0.9,
  CONTENT_VALIDATED: 1,
});

/** The passphrase does not open the bundle. Trying another one makes sense. */
export class WrongPassphraseError extends Error {
  name = 'WrongPassphraseError';
}

/** The content cannot be fetched or used, whatever the passphrase. `cause` holds the reason. */
export class ContentUnavailableError extends Error {
  name = 'ContentUnavailableError';
}

function fetchFromBrowser(url, options) {
  return globalThis.fetch(url, options);
}

function pauseInBrowser(durationMs) {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}

async function decodeImageInBrowser(objectUrl) {
  const image = new Image();
  image.src = objectUrl;
  await image.decode();
  return image;
}

function parseJsonBytes(bytes) {
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Runs a step and reports any failure as unavailable content. */
async function orUnavailable(description, step) {
  try {
    return await step();
  } catch (error) {
    throw new ContentUnavailableError(description, { cause: error });
  }
}

/**
 * Creates the session that unlocks the content and serves decrypted photos.
 *
 * @param {Object} options
 * @param {URL|string} options.dataBaseUrl Folder of the encrypted files, with a trailing slash.
 * @param {typeof fetch} [options.fetchImpl] Replaceable for tests.
 * @param {(objectUrl: string) => Promise<unknown>} [options.decodeImage]
 *   Resolves once the image is ready to paint. Its result is kept alive with the photo.
 * @param {(durationMs: number) => Promise<unknown>} [options.pause]
 *   Waits before a download is tried again. Replaceable for tests.
 * @returns {{
 *   unlock: (passphrase: string, options?: { onProgress?: (ratio: number) => void }) => Promise<object>,
 *   loadPhoto: (file: string) => Promise<string>,
 *   releasePhoto: (file: string) => void,
 * }}
 */
export function createContentSession({
  dataBaseUrl,
  fetchImpl = fetchFromBrowser,
  decodeImage = decodeImageInBrowser,
  pause = pauseInBrowser,
}) {
  let siteKey = null;
  let lockedFiles = null;
  let mimeTypes = new Map();
  const photoEntries = new Map();

  const downloader = createDownloader({ fetchImpl, pause });
  const urlOf = (file) => new URL(file, dataBaseUrl);

  /**
   * Fetches the manifest and the bundle once, whatever the number of attempts.
   * Both are revalidated: a cached manifest from an older build has another salt,
   * which would make the right passphrase look wrong.
   */
  async function fetchLockedFiles() {
    if (lockedFiles === null) {
      const options = { cache: 'no-cache' };
      const { salt, bundleFile } = validateManifest(
        parseJsonBytes(await downloader.download(urlOf(MANIFEST_FILE_NAME), options)),
      );
      lockedFiles = { salt, bundleBytes: await downloader.download(urlOf(bundleFile), options) };
    }
    return lockedFiles;
  }

  async function decryptBundle(key, bundleBytes) {
    try {
      return await decryptBytes(key, bundleBytes);
    } catch (error) {
      if (error instanceof DecryptionError) {
        throw new WrongPassphraseError('The passphrase does not open the content');
      }
      throw new ContentUnavailableError('The content is damaged', { cause: error });
    }
  }

  /**
   * Opens the content with a passphrase.
   * @throws {WrongPassphraseError} When the passphrase is not the right one.
   * @throws {ContentUnavailableError} When the content cannot be fetched, decrypted or validated.
   */
  async function unlock(passphrase, { onProgress = () => {} } = {}) {
    if (normalizePassphrase(passphrase) === '') {
      throw new WrongPassphraseError('The passphrase is empty');
    }

    const { salt, bundleBytes } = await orUnavailable(
      'The content cannot be downloaded',
      fetchLockedFiles,
    );
    onProgress(UNLOCK_PROGRESS.FILES_FETCHED);

    const key = await orUnavailable('This browser cannot derive the key', () =>
      deriveKey(passphrase, salt),
    );
    onProgress(UNLOCK_PROGRESS.KEY_DERIVED);

    const contentBytes = await decryptBundle(key, bundleBytes);
    onProgress(UNLOCK_PROGRESS.BUNDLE_DECRYPTED);

    const content = await orUnavailable('The content is not valid', () =>
      validateContent(parseJsonBytes(contentBytes)),
    );
    siteKey = key;
    mimeTypes = listMimeTypes(content);
    onProgress(UNLOCK_PROGRESS.CONTENT_VALIDATED);
    return content;
  }

  function discardPhoto(file, entry) {
    if (photoEntries.get(file) === entry) {
      photoEntries.delete(file);
    }
    if (entry.objectUrl !== null) {
      URL.revokeObjectURL(entry.objectUrl);
    }
  }

  async function decryptPhotoInto(entry, file) {
    try {
      const photoBytes = await decryptBytes(siteKey, await downloader.downloadInsisting(urlOf(file)));
      const mimeType = mimeTypes.get(file) ?? IMAGE_MIME_TYPE;
      const blob = new Blob([photoBytes], { type: mimeType });
      entry.objectUrl = URL.createObjectURL(blob);
      // A video or a sound is decoded by the element that plays it.
      entry.decodedImage =
        mimeType === IMAGE_MIME_TYPE ? await decodeImage(entry.objectUrl) : null;
    } catch (error) {
      discardPhoto(file, entry);
      throw new ContentUnavailableError(`Photo ${file} cannot be loaded`, { cause: error });
    }
    if (entry.isReleased) {
      discardPhoto(file, entry);
      throw new DOMException(`Photo ${file} was released while loading`, 'AbortError');
    }
    entry.isReady = true;
    return entry.objectUrl;
  }

  /**
   * Gives the object URL of a decrypted photo, already decoded, or of a decrypted video.
   * Repeated calls share one download, which is tried again when the network fails.
   * @throws {ContentUnavailableError} When the photo cannot be fetched, decrypted or decoded.
   * @throws {DOMException} AbortError when the photo is released before it is ready.
   */
  async function loadPhoto(file) {
    if (siteKey === null) {
      throw new Error('Photos are available only after unlock()');
    }
    const cachedEntry = photoEntries.get(file);
    if (cachedEntry !== undefined) {
      cachedEntry.isReleased = false;
      return cachedEntry.loading;
    }
    const entry = {
      objectUrl: null,
      decodedImage: null,
      isReady: false,
      isReleased: false,
      loading: null,
    };
    photoEntries.set(file, entry);
    entry.loading = decryptPhotoInto(entry, file);
    return entry.loading;
  }

  /** Frees a photo. One still loading is freed as soon as it settles, unless requested again. */
  function releasePhoto(file) {
    const entry = photoEntries.get(file);
    if (entry === undefined) {
      return;
    }
    if (entry.isReady) {
      discardPhoto(file, entry);
    } else {
      entry.isReleased = true;
    }
  }

  return { unlock, loadPhoto, releasePhoto };
}
