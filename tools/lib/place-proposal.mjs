/**
 * Drafts a source `content.json` from the position and date stored in photos.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

import { clusterByDistance } from './geo-clustering.mjs';
import { HEIC_ADVICE, isHeic, readPhotoFacts } from './photo-files.mjs';
import { DEFAULT_ALTITUDE_METERS, EDIT_MARKER } from './source-content.mjs';

const PHOTO_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const HEIC_EXTENSIONS = new Set(['.heic', '.heif']);
const COORDINATE_DECIMALS = 6;
const JSON_INDENT = 2;
const WHOLE_IMAGE = Object.freeze({ left: 0, top: 0, width: 1, height: 1 });

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();
}

function hasExtension(fileName, extensions) {
  return extensions.has(extname(fileName).toLowerCase());
}

/** Dated photos first, oldest to newest, then undated ones by name. */
function compareByDate(left, right) {
  if (left.takenAt === right.takenAt) {
    return left.file.localeCompare(right.file);
  }
  if (left.takenAt === null || right.takenAt === null) {
    return left.takenAt === null ? 1 : -1;
  }
  return left.takenAt < right.takenAt ? -1 : 1;
}

function assertNoHeic(heicFiles) {
  if (heicFiles.length > 0) {
    throw new Error(`${HEIC_ADVICE}: ${heicFiles.join(', ')}`);
  }
}

async function readPhotos(photosDir, files) {
  const heicFiles = files.filter((file) => hasExtension(file, HEIC_EXTENSIONS));
  const photos = [];
  for (const file of files.filter((name) => hasExtension(name, PHOTO_EXTENSIONS))) {
    const bytes = await readFile(join(photosDir, file));
    if (isHeic(bytes)) {
      heicFiles.push(file);
    } else {
      photos.push({ file, ...(await readPhotoFacts(bytes)) });
    }
  }
  assertNoHeic(heicFiles);
  return photos.sort(compareByDate);
}

function toEdit(hint) {
  return `${EDIT_MARKER}: ${hint}`;
}

function draftPhoto({ file, takenOn }) {
  return { file, takenOn, caption: null };
}

function draftPlace(cluster, index, places) {
  const isMeetingPlace = index === places.length - 1;
  return {
    name: toEdit(isMeetingPlace ? 'name of the place where you met' : `name of place ${index + 1}`),
    latitude: Number(cluster.latitude.toFixed(COORDINATE_DECIMALS)),
    longitude: Number(cluster.longitude.toFixed(COORDINATE_DECIMALS)),
    altitudeMeters: DEFAULT_ALTITUDE_METERS,
    isMeetingPlace,
    photos: cluster.items.map(draftPhoto),
  };
}

/** Clusters start from the oldest photo, and the story ends where it began. */
function draftPlaces(photos) {
  const positionedPhotos = photos
    .filter((photo) => photo.position !== null)
    .map((photo) => ({ ...photo, ...photo.position }));
  const [earliestPlace, ...laterPlaces] = clusterByDistance(positionedPhotos);
  return earliestPlace === undefined ? [] : [...laterPlaces, earliestPlace].map(draftPlace);
}

function draftContent(photos) {
  return {
    recipientName: toEdit('her first name'),
    opening: {
      file: toEdit('file name of the screenshot of your first messages'),
      alt: toEdit('what the screenshot says, for a screen reader'),
      heading: { title: toEdit('title above the screenshot'), dateline: toEdit('its date') },
      focus: WHOLE_IMAGE,
      answerLines: [toEdit('your answer to the part zoomed on')],
    },
    places: draftPlaces(photos),
    photosToPlace: photos.filter((photo) => photo.position === null).map(draftPhoto),
    meeting: {
      localDateTime: toEdit('YYYY-MM-DDTHH:MM, time on the clock there'),
      timeZone: toEdit('for example Europe/Ljubljana'),
      placeName: toEdit('city'),
    },
    finalMessage: {
      lines: [toEdit('first line'), toEdit('second line')],
      signature: toEdit('final signature'),
    },
  };
}

async function writeDraft(outFile, draft, canOverwrite) {
  try {
    const flag = canOverwrite ? 'w' : 'wx';
    await writeFile(outFile, `${JSON.stringify(draft, null, JSON_INDENT)}\n`, { flag });
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error(`${outFile} already exists. Use --force to replace it.`, { cause: error });
    }
    throw error;
  }
}

function warnAboutFiles(logger, msg, files) {
  if (files.length > 0) {
    logger.warning(msg, { files });
  }
}

/**
 * Writes a draft `content.json` that groups photos into places, for the owner to edit.
 *
 * @param {Object} options
 * @param {string} options.photosDir Flat folder of photos.
 * @param {string} options.outFile Draft to write.
 * @param {boolean} [options.canOverwrite] Replace an existing file.
 * @param {object} options.logger Logger from createLogger.
 * @returns {Promise<{ photoCount: number, placeCount: number,
 *   withoutPosition: string[], withoutDate: string[], ignored: string[] }>}
 * @throws {Error} When the folder has HEIC photos or no photo, or when the output exists.
 */
export async function proposePlaces({ photosDir, outFile, canOverwrite = false, logger }) {
  const files = await listFiles(photosDir);
  const photos = await readPhotos(photosDir, files);
  if (photos.length === 0) {
    throw new Error(`No photo found in ${photosDir}`);
  }
  const draft = draftContent(photos);
  await writeDraft(outFile, draft, canOverwrite);

  const withoutPosition = draft.photosToPlace.map((photo) => photo.file);
  const withoutDate = photos.filter((photo) => photo.takenOn === null).map((photo) => photo.file);
  const ignored = files.filter((file) => !hasExtension(file, PHOTO_EXTENSIONS));
  warnAboutFiles(logger, 'photos without GPS, listed in photosToPlace', withoutPosition);
  warnAboutFiles(logger, 'photos without a date', withoutDate);
  warnAboutFiles(logger, 'files ignored because they are not photos', ignored);
  return {
    photoCount: photos.length,
    placeCount: draft.places.length,
    withoutPosition,
    withoutDate,
    ignored,
  };
}
