/**
 * Turns a source folder into the encrypted files the site publishes.
 */
import { randomBytes } from 'node:crypto';
import { access, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { createContentSession } from '../../docs/js/core/content-loader.js';
import {
  BUNDLE_FILE_NAME,
  CONTENT_VERSION,
  MANIFEST_FILE_NAME,
  MEDIA_KIND,
  createManifest,
  validateContent,
} from '../../docs/js/core/content-schema.js';
import { deriveKey, encryptBytes, generateSalt } from '../../docs/js/core/crypto.js';
import { assertPassphraseIsStrong } from '../../docs/js/core/passphrase.js';
import { isDemoContent, isDemoPassphrase } from './demo-content.mjs';
import { IMAGE_PRESET, encodePhoto } from './photo-files.mjs';
import { encodeSoundtrack } from './sound-files.mjs';
import { validateSourceContent } from './source-content.mjs';
import { SOURCE_LAYOUT } from './source-layout.mjs';
import { readJsonFile, readSingleLine } from './text-file.mjs';
import { formatLocalLabels, localDateTimeToUtc } from './time-zone.mjs';
import { encodeVideo, isVideoFile, publishMontage } from './video-files.mjs';

const DEFAULT_SKY_BODIES_MODULE_URL = new URL('./sky-bodies.mjs', import.meta.url);
const PHOTO_NAME_RANDOM_BYTES = 16;
/** Matches only the names this tool generates, so that cleaning up cannot touch other files. */
const GENERATED_PHOTO_PATTERN = /^[0-9a-f]{32}\.enc$/;
const MAPS_KEY_PATTERN = /^[A-Za-z0-9_-]+$/;
const JSON_INDENT = 2;

async function exists(pathOrUrl) {
  try {
    await access(pathOrUrl);
    return true;
  } catch {
    return false;
  }
}

async function readPassphrase(sourceDir) {
  const passphrase = await readSingleLine(join(sourceDir, SOURCE_LAYOUT.PASSPHRASE_FILE));
  assertPassphraseIsStrong(passphrase);
  return passphrase;
}

/** The demo passphrase is public: it may protect the demo content, or a build that stays local. */
function guardDemoPassphrase({ passphrase, sourceContent, isDemoPassphraseAllowed, logger }) {
  if (!isDemoPassphrase(passphrase)) {
    return;
  }
  if (!isDemoContent(sourceContent) && !isDemoPassphraseAllowed) {
    throw new Error(
      'This content is not the demo, but its passphrase is the public demo passphrase: ' +
        'anyone could open it. Write another one in passphrase.txt.',
    );
  }
  logger.warning('ANYONE CAN OPEN THIS BUILD with the public demo passphrase: never publish it');
}

async function readMapsKey(sourceDir, logger) {
  const path = join(sourceDir, SOURCE_LAYOUT.MAPS_KEY_FILE);
  if (!(await exists(path))) {
    logger.warning('no Maps key file: the site will use the drawn map');
    return '';
  }
  const mapsKey = await readSingleLine(path);
  if (!MAPS_KEY_PATTERN.test(mapsKey)) {
    throw new Error(`${path} must contain only the key: letters, digits, "-" and "_"`);
  }
  return mapsKey;
}

/** Every photos-folder file the content refers to: opening image, stills, photos and videos. */
function listFiles({ opening, places }) {
  const stillFiles = places.flatMap((place) => place.closingView?.still?.file ?? []);
  return [
    opening.file,
    ...stillFiles,
    ...places.flatMap((place) => place.photos.map((photo) => photo.file)),
  ];
}

async function warnAboutUnusedPhotos(photosDir, source, logger) {
  const usedFiles = new Set(listFiles(source));
  const unusedFiles = (await readdir(photosDir)).filter((file) => !usedFiles.has(file));
  if (unusedFiles.length > 0) {
    logger.warning('photos not used by the content', { files: unusedFiles });
  }
}

/** Validates the meeting time and computes everything shown or drawn from it. */
function resolveMeeting(meeting, places) {
  const { localDateTime, timeZone, placeName } = meeting;
  const { latitude, longitude } = places.at(-1);
  try {
    const isoDateTimeUtc = localDateTimeToUtc(localDateTime, timeZone);
    return { isoDateTimeUtc, ...formatLocalLabels(localDateTime), latitude, longitude, placeName };
  } catch (error) {
    throw new Error(`meeting: ${error.message}`, { cause: error });
  }
}

async function resolveSkyBodies(meeting, moduleUrl, logger) {
  if (!(await exists(moduleUrl))) {
    logger.warning('sky bodies module is missing: no Moon or planet in the sky');
    return [];
  }
  const { computeSkyBodies } = await import(moduleUrl.href);
  const { isoDateTimeUtc, latitude, longitude } = meeting;
  return computeSkyBodies({ isoDateTimeUtc, latitude, longitude });
}

/** Re-encodes a photo or a video for publication, without any metadata. */
async function encodeMedia(path) {
  return isVideoFile(path)
    ? { ...(await encodeVideo(path)), kind: MEDIA_KIND.VIDEO }
    : { ...(await encodePhoto(await readFile(path), IMAGE_PRESET.PHOTO)), kind: MEDIA_KIND.PHOTO };
}

function createPublishedName() {
  return `${randomBytes(PHOTO_NAME_RANDOM_BYTES).toString('hex')}.enc`;
}

/**
 * Runs the encoding of one source file, and names that file in any failure.
 * @param {string} sourceFile
 * @param {string} folderName Folder of the source the file is expected in.
 * @param {() => Promise<object>} encode
 */
async function orNameFile(sourceFile, folderName, encode) {
  try {
    return await encode();
  } catch (error) {
    const reason = error.code === 'ENOENT' ? `not found in the ${folderName} folder` : error.message;
    throw new Error(`File ${sourceFile}: ${reason}`, { cause: error });
  }
}

function encryptPhoto(photosDir, photo, key) {
  return orNameFile(photo.file, SOURCE_LAYOUT.PHOTOS_DIRECTORY, async () => {
    const { data, width, height, kind } = await encodeMedia(join(photosDir, photo.file));
    const { takenOn, caption } = photo;
    return {
      publishedPhoto: { file: createPublishedName(), kind, width, height, takenOn, caption },
      encryptedBytes: await encryptBytes(key, data),
    };
  });
}

/** Encrypts an image kept large, because the page zooms on it or fills the screen with it. */
function encryptLargeImage(photosDir, sourceFile, key) {
  return orNameFile(sourceFile, SOURCE_LAYOUT.PHOTOS_DIRECTORY, async () => {
    const bytes = await readFile(join(photosDir, sourceFile));
    const { data, width, height } = await encodePhoto(bytes, IMAGE_PRESET.SCREENSHOT);
    return {
      published: { file: createPublishedName(), width, height },
      encryptedBytes: await encryptBytes(key, data),
    };
  });
}

/** Encrypts the song of the ending, cut to the moment it starts from. */
async function publishSoundtrack(musicDir, soundtrack, key, encryptedFiles) {
  if (soundtrack === null) {
    return null;
  }
  const { file, startSeconds } = soundtrack;
  const publishedFile = createPublishedName();
  const { data } = await orNameFile(file, SOURCE_LAYOUT.MUSIC_DIRECTORY, () =>
    encodeSoundtrack(join(musicDir, file), startSeconds),
  );
  encryptedFiles.set(publishedFile, await encryptBytes(key, data));
  return { file: publishedFile };
}

async function encryptOpening(photosDir, opening, key) {
  const { published, encryptedBytes } = await encryptLargeImage(photosDir, opening.file, key);
  return { publishedOpening: { ...opening, ...published }, encryptedBytes };
}

/** Encrypts the still photograph of a closing view, when it has one. */
async function publishClosingView(photosDir, closingView, key, encryptedFiles) {
  const still = closingView?.still ?? null;
  if (still === null) {
    return closingView;
  }
  const { published, encryptedBytes } = await encryptLargeImage(photosDir, still.file, key);
  encryptedFiles.set(published.file, encryptedBytes);
  return { ...closingView, still: { ...still, ...published } };
}

/** Encrypts the montage of a place, which stands in for its photos. */
function encryptMontage(montagesDir, montageFile, key) {
  return orNameFile(montageFile, SOURCE_LAYOUT.MONTAGES_DIRECTORY, async () => {
    const { data, width, height } = await publishMontage(join(montagesDir, montageFile));
    const kind = MEDIA_KIND.MONTAGE;
    return {
      publishedPhoto: { file: createPublishedName(), kind, width, height, takenOn: null, caption: null },
      encryptedBytes: await encryptBytes(key, data),
    };
  });
}

function encryptPlaceMedia({ photosDir, montagesDir }, place, key) {
  return place.montage === null
    ? place.photos.map((photo) => encryptPhoto(photosDir, photo, key))
    : [encryptMontage(montagesDir, place.montage, key)];
}

/** Encrypts every photo, collecting the files to write and the places that reference them. */
async function encryptPlaces(sourceDirs, places, key, logger) {
  const encryptedFiles = new Map();
  const publishedPlaces = [];
  for (const [index, { montage, ...place }] of places.entries()) {
    const publishedPhotos = [];
    for (const encryption of encryptPlaceMedia(sourceDirs, { montage, ...place }, key)) {
      const { publishedPhoto, encryptedBytes } = await encryption;
      encryptedFiles.set(publishedPhoto.file, encryptedBytes);
      publishedPhotos.push(publishedPhoto);
    }
    const closingView = await publishClosingView(
      sourceDirs.photosDir,
      place.closingView,
      key,
      encryptedFiles,
    );
    publishedPlaces.push({
      id: `place-${index + 1}`,
      ...place,
      closingView,
      photos: publishedPhotos,
    });
    logger.info('photos encrypted', { place: index + 1, placeCount: places.length });
  }
  return { encryptedFiles, publishedPlaces };
}

async function removeStalePhotos(outDir, currentFiles) {
  const staleFiles = (await readdir(outDir)).filter(
    (name) => GENERATED_PHOTO_PATTERN.test(name) && !currentFiles.has(name),
  );
  await Promise.all(staleFiles.map((name) => rm(join(outDir, name))));
}

/** Writes the new build beside the previous one, then drops what the new manifest replaces. */
async function writeBuild(outDir, { encryptedFiles, bundleBytes, manifest }) {
  await mkdir(outDir, { recursive: true });
  for (const [name, bytes] of encryptedFiles) {
    await writeFile(join(outDir, name), bytes);
  }
  await writeFile(join(outDir, BUNDLE_FILE_NAME), bundleBytes);
  await writeFile(
    join(outDir, MANIFEST_FILE_NAME),
    `${JSON.stringify(manifest, null, JSON_INDENT)}\n`,
  );
  await removeStalePhotos(outDir, encryptedFiles);
}

async function fetchFromDisk(url) {
  return new Response(await readFile(url));
}

/** Reopens the written files through the very code the browser runs. */
async function verifyBuild(outDir, passphrase) {
  const session = createContentSession({
    dataBaseUrl: pathToFileURL(resolve(outDir) + sep),
    fetchImpl: fetchFromDisk,
    decodeImage: async () => {},
  });
  const content = await session.unlock(passphrase);
  const soundtrackFiles = content.soundtrack === null ? [] : [content.soundtrack.file];
  for (const file of [...listFiles(content), ...soundtrackFiles]) {
    await session.loadPhoto(file);
    session.releasePhoto(file);
  }
}

/**
 * Builds the encrypted site data from a source folder, then verifies it can be opened.
 * Nothing is written until the whole content has been validated and encrypted in memory.
 *
 * @param {Object} options
 * @param {string} options.sourceDir Folder with content.json, photos/, passphrase.txt, maps-key.txt.
 * @param {string} options.outDir Published data folder. Files of other origins are left alone.
 * @param {object} options.logger Logger from createLogger.
 * @param {boolean} [options.isDemoPassphraseAllowed] Lets content other than the demo use the public
 *   demo passphrase. For local tests only: the result must never be published.
 * @param {URL} [options.skyBodiesModuleUrl] Module exporting computeSkyBodies.
 * @returns {Promise<{ placeCount: number, photoCount: number, skyBodyCount: number }>}
 * @throws {Error} When the source is invalid, is not protected by a passphrase of its own, or the result cannot be verified.
 */
export async function buildContent({
  sourceDir,
  outDir,
  logger,
  isDemoPassphraseAllowed = false,
  skyBodiesModuleUrl = DEFAULT_SKY_BODIES_MODULE_URL,
}) {
  const photosDir = join(sourceDir, SOURCE_LAYOUT.PHOTOS_DIRECTORY);
  const sourceContent = await readJsonFile(join(sourceDir, SOURCE_LAYOUT.CONTENT_FILE));
  const source = validateSourceContent(sourceContent);
  const passphrase = await readPassphrase(sourceDir);
  guardDemoPassphrase({ passphrase, sourceContent, isDemoPassphraseAllowed, logger });
  const mapsApiKey = await readMapsKey(sourceDir, logger);
  const meeting = resolveMeeting(source.meeting, source.places);
  const skyBodies = await resolveSkyBodies(meeting, skyBodiesModuleUrl, logger);
  await warnAboutUnusedPhotos(photosDir, source, logger);

  const salt = generateSalt();
  const key = await deriveKey(passphrase, salt);
  const montagesDir = join(sourceDir, SOURCE_LAYOUT.MONTAGES_DIRECTORY);
  const { encryptedFiles, publishedPlaces } = await encryptPlaces(
    { photosDir, montagesDir },
    source.places,
    key,
    logger,
  );
  const { publishedOpening, encryptedBytes } = await encryptOpening(photosDir, source.opening, key);
  const photoCount = encryptedFiles.size;
  encryptedFiles.set(publishedOpening.file, encryptedBytes);
  const soundtrack = await publishSoundtrack(
    join(sourceDir, SOURCE_LAYOUT.MUSIC_DIRECTORY),
    source.soundtrack,
    key,
    encryptedFiles,
  );
  const content = validateContent({
    version: CONTENT_VERSION,
    recipientName: source.recipientName,
    opening: publishedOpening,
    places: publishedPlaces,
    meeting,
    skyBodies,
    skyLine: source.skyLine,
    finalMessage: source.finalMessage,
    soundtrack,
    mapsApiKey,
  });
  const bundleBytes = await encryptBytes(key, new TextEncoder().encode(JSON.stringify(content)));

  await writeBuild(outDir, { encryptedFiles, bundleBytes, manifest: createManifest(salt) });
  await verifyBuild(outDir, passphrase);
  return {
    placeCount: publishedPlaces.length,
    photoCount,
    skyBodyCount: skyBodies.length,
  };
}
