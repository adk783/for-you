/**
 * Strict validation of the decrypted bundle (SPEC.md section 4.3) and of the public manifest.
 * Pure logic, no DOM. Error messages give the path of the problem and never quote the value,
 * because values are personal.
 */
import {
  PBKDF2_HASH,
  PBKDF2_ITERATIONS,
  SALT_LENGTH_BYTES,
  decodeBase64,
  encodeBase64,
} from './crypto.js';

export const CONTENT_VERSION = 1;
export const MANIFEST_VERSION = 1;
export const MANIFEST_FILE_NAME = 'manifest.json';
export const BUNDLE_FILE_NAME = 'bundle.enc';

/** What a slide of a place shows. */
export const MEDIA_KIND = Object.freeze({ PHOTO: 'photo', VIDEO: 'video', MONTAGE: 'montage' });

/** Camera fields of a closing view, the same in the source and in the bundle. */
export const CLOSING_CAMERA_FIELDS = Object.freeze(['rangeMeters', 'tiltDegrees', 'headingDegrees']);

/** Framing fields of a still photograph, the same in the source and in the bundle. */
export const STILL_FRAMING_FIELDS = Object.freeze([
  'credit',
  'feet',
  'figureHeightShare',
  'tiltDegrees',
  'fieldOfViewDegrees',
]);

/** Fields of the opening that the source and the bundle share. Read by readOpeningTexts(). */
export const OPENING_TEXT_FIELDS = Object.freeze(['alt', 'heading', 'focus', 'answerLines']);

const KDF_NAME = 'PBKDF2';
const MAX_LATITUDE_DEG = 90;
const MAX_LONGITUDE_DEG = 180;
const MAX_ALTITUDE_METERS = 9000;
/** Closer, the camera is inside the buildings. Further, the planet is a small ball. */
const MIN_VIEW_RANGE_METERS = 200;
const MAX_VIEW_RANGE_METERS = 3_000_000;
/** Closer, the 3D imagery of a town falls apart. */
const MIN_CLOSING_RANGE_METERS = 50;
/** Level with the horizon: above it, a camera looks at the sky. */
const MAX_TILT_DEG = 90;
const FULL_TURN_DEG = 360;
/** From a long lens to a very wide one. */
const MIN_FIELD_OF_VIEW_DEG = 10;
const MAX_FIELD_OF_VIEW_DEG = 120;
/** Smaller, two people in a photograph are specks. */
const MIN_FIGURE_HEIGHT_SHARE = 0.05;
const HOURS_PER_TURN = 24;
/** Fractions such as 0.28 + 0.72 may add up to a hair over 1. */
const ROUNDING_TOLERANCE = 1e-9;
const ISO_DATE_LENGTH = 10;
const PHOTO_FILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*\.enc$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATE_TIME_UTC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const LOCAL_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Thrown when a value does not match the expected shape. The message starts with its path. */
export class ContentValidationError extends Error {
  name = 'ContentValidationError';

  /**
   * @param {string} path Where the problem is, such as `places[0].latitude`.
   * @param {string} problem What is expected there.
   * @param {ErrorOptions} [options]
   */
  constructor(path, problem, options) {
    super(`${path}: ${problem}`, options);
  }
}

/**
 * Throws a ContentValidationError unless a condition holds.
 * @param {boolean} condition
 * @param {string} path
 * @param {string} problem
 */
export function check(condition, path, problem) {
  if (!condition) {
    throw new ContentValidationError(path, problem);
  }
}

/**
 * Checks that a value is a plain object with the required fields and no unknown one.
 * @param {unknown} value
 * @param {string} path
 * @param {{ required: string[], optional?: string[] }} fields
 * @returns {Record<string, unknown>} The same object.
 */
export function readObject(value, path, { required, optional = [] }) {
  const isPlainObject = typeof value === 'object' && value !== null && !Array.isArray(value);
  check(isPlainObject, path, 'must be an object');
  for (const field of required) {
    check(Object.hasOwn(value, field), `${path}.${field}`, 'is missing');
  }
  for (const field of Object.keys(value)) {
    const isKnown = required.includes(field) || optional.includes(field);
    check(isKnown, path, `has an unknown field "${field}"`);
  }
  return value;
}

/**
 * Reads a list, applying a reader to each item.
 * @template T
 * @param {unknown} value
 * @param {string} path
 * @param {(item: unknown, itemPath: string) => T} readItem
 * @returns {T[]}
 */
export function readList(value, path, readItem) {
  check(Array.isArray(value), path, 'must be a list');
  return value.map((item, index) => readItem(item, `${path}[${index}]`));
}

/**
 * Reads a list that must hold at least one item.
 * @template T
 * @param {unknown} value
 * @param {string} path
 * @param {(item: unknown, itemPath: string) => T} readItem
 * @returns {T[]}
 */
export function readNonEmptyList(value, path, readItem) {
  const items = readList(value, path, readItem);
  check(items.length > 0, path, 'must contain at least one item');
  return items;
}

/**
 * Reads a text that is not blank.
 * @param {unknown} value
 * @param {string} path
 * @returns {string}
 */
export function readText(value, path) {
  check(typeof value === 'string' && value.trim() !== '', path, 'must be a non-empty text');
  return value;
}

/**
 * Reads a finite number within inclusive bounds.
 * @param {unknown} value
 * @param {string} path
 * @param {number} minimum
 * @param {number} maximum
 * @returns {number}
 */
export function readNumber(value, path, minimum, maximum) {
  const isInRange = Number.isFinite(value) && value >= minimum && value <= maximum;
  check(isInRange, path, `must be a number between ${minimum} and ${maximum}`);
  return value;
}

/** Reads a latitude in degrees. */
export function readLatitude(value, path) {
  return readNumber(value, path, -MAX_LATITUDE_DEG, MAX_LATITUDE_DEG);
}

/** Reads a longitude in degrees. */
export function readLongitude(value, path) {
  return readNumber(value, path, -MAX_LONGITUDE_DEG, MAX_LONGITUDE_DEG);
}

/** Reads an altitude above sea level in meters. */
export function readAltitude(value, path) {
  return readNumber(value, path, -MAX_ALTITUDE_METERS, MAX_ALTITUDE_METERS);
}

/** Reads the distance a place is seen from, in meters. Null leaves the choice to the map. */
export function readViewRange(value, path) {
  return readNullable(value, path, (range, rangePath) =>
    readNumber(range, rangePath, MIN_VIEW_RANGE_METERS, MAX_VIEW_RANGE_METERS),
  );
}

/**
 * Reads the camera a visit ends on: how far from the place, how tilted (0 looks straight down,
 * 90 is level) and facing where (0 is north, clockwise).
 * @param {Record<string, unknown>} view
 * @param {string} path
 * @returns {{ rangeMeters: number, tiltDegrees: number, headingDegrees: number }}
 */
export function readClosingCamera(view, path) {
  return {
    rangeMeters: readNumber(
      view.rangeMeters,
      `${path}.rangeMeters`,
      MIN_CLOSING_RANGE_METERS,
      MAX_VIEW_RANGE_METERS,
    ),
    tiltDegrees: readNumber(view.tiltDegrees, `${path}.tiltDegrees`, 0, MAX_TILT_DEG),
    headingDegrees: readNumber(view.headingDegrees, `${path}.headingDegrees`, 0, FULL_TURN_DEG),
  };
}

/**
 * Reads how a still photograph of a place is framed: where two people would stand in it, as
 * fractions of the image, how tall they would be as a share of its height, and the camera that
 * took it (tilt as for a map, vertical field of view of the whole image).
 * @param {Record<string, unknown>} still
 * @param {string} path
 * @returns {{ credit: string | null, feet: { x: number, y: number }, figureHeightShare: number,
 *   tiltDegrees: number, fieldOfViewDegrees: number }}
 */
export function readStillFraming(still, path) {
  const feet = readObject(still.feet, `${path}.feet`, { required: ['x', 'y'] });
  return {
    credit: readNullable(still.credit, `${path}.credit`, readText),
    feet: {
      x: readNumber(feet.x, `${path}.feet.x`, 0, 1),
      y: readNumber(feet.y, `${path}.feet.y`, 0, 1),
    },
    figureHeightShare: readNumber(
      still.figureHeightShare,
      `${path}.figureHeightShare`,
      MIN_FIGURE_HEIGHT_SHARE,
      1,
    ),
    tiltDegrees: readNumber(still.tiltDegrees, `${path}.tiltDegrees`, 0, MAX_TILT_DEG),
    fieldOfViewDegrees: readNumber(
      still.fieldOfViewDegrees,
      `${path}.fieldOfViewDegrees`,
      MIN_FIELD_OF_VIEW_DEG,
      MAX_FIELD_OF_VIEW_DEG,
    ),
  };
}

/** Reads a boolean. */
export function readBoolean(value, path) {
  check(typeof value === 'boolean', path, 'must be true or false');
  return value;
}

/** Reads a real calendar date written `YYYY-MM-DD`. */
export function readIsoDate(value, path) {
  const isWellFormed = typeof value === 'string' && ISO_DATE_PATTERN.test(value);
  const isRealDate =
    isWellFormed && toIsoString(`${value}T00:00:00Z`)?.slice(0, ISO_DATE_LENGTH) === value;
  check(isRealDate, path, 'must be a real date written YYYY-MM-DD');
  return value;
}

/**
 * Checks that exactly one place is the meeting place, and that it comes last.
 * @param {Array<{ isMeetingPlace: boolean }>} places
 * @param {string} path
 */
export function checkMeetingPlaceIsLast(places, path) {
  const meetingPlaceCount = places.filter((place) => place.isMeetingPlace).length;
  check(meetingPlaceCount === 1, path, 'must have exactly one place with isMeetingPlace true');
  check(places.at(-1).isMeetingPlace, path, 'must have the meeting place last');
}

function toIsoString(text) {
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function readIsoDateTimeUtc(value, path) {
  const isWellFormed = typeof value === 'string' && ISO_DATE_TIME_UTC_PATTERN.test(value);
  const isRealInstant = isWellFormed && toIsoString(value)?.replace('.000Z', 'Z') === value;
  check(isRealInstant, path, 'must be a UTC instant written YYYY-MM-DDTHH:MM:SSZ');
  return value;
}

function readLocalTime(value, path) {
  const isLocalTime = typeof value === 'string' && LOCAL_TIME_PATTERN.test(value);
  check(isLocalTime, path, 'must be a 24-hour time written HH:MM');
  return value;
}

function readPixelCount(value, path) {
  check(Number.isInteger(value) && value > 0, path, 'must be a positive whole number');
  return value;
}

function readPhotoFile(value, path) {
  const isSafeName = typeof value === 'string' && PHOTO_FILE_PATTERN.test(value);
  check(isSafeName, path, 'must be a plain file name ending in .enc');
  return value;
}

function readMediaKind(value, path) {
  const kinds = Object.values(MEDIA_KIND);
  check(kinds.includes(value), path, `must be one of: ${kinds.join(', ')}`);
  return value;
}

function readNullable(value, path, readValue) {
  return value === null ? null : readValue(value, path);
}

function checkAllDistinct(values, path, problem) {
  check(new Set(values).size === values.length, path, problem);
}

function readHeading(value, path, readWrittenText) {
  const heading = readObject(value, path, { required: ['title', 'dateline'] });
  return {
    title: readWrittenText(heading.title, `${path}.title`),
    dateline: readWrittenText(heading.dateline, `${path}.dateline`),
  };
}

/** Reads a rectangle given as fractions of an image, entirely inside it. */
function readFocus(value, path) {
  const sides = ['left', 'top', 'width', 'height'];
  const focus = readObject(value, path, { required: sides });
  const [left, top, width, height] = sides.map((side) =>
    readNumber(focus[side], `${path}.${side}`, 0, 1),
  );
  check(width > 0, `${path}.width`, 'must be above 0');
  check(height > 0, `${path}.height`, 'must be above 0');
  const isInside = left + width <= 1 + ROUNDING_TOLERANCE && top + height <= 1 + ROUNDING_TOLERANCE;
  check(isInside, path, 'must stay inside the image');
  return { left, top, width, height };
}

/**
 * Reads what the source and the bundle say in the same way about the opening: every text around
 * the image, and the part of it to zoom on.
 * @param {Record<string, unknown>} opening
 * @param {string} path
 * @param {(text: unknown, textPath: string) => string} [readWrittenText] Reader of each text.
 * @returns {{ alt: string, heading: { title: string, dateline: string },
 *   focus: { left: number, top: number, width: number, height: number }, answerLines: string[] }}
 */
export function readOpeningTexts(opening, path, readWrittenText = readText) {
  return {
    alt: readWrittenText(opening.alt, `${path}.alt`),
    heading: readHeading(opening.heading, `${path}.heading`, readWrittenText),
    focus: readFocus(opening.focus, `${path}.focus`),
    answerLines: readNonEmptyList(opening.answerLines, `${path}.answerLines`, readWrittenText),
  };
}

function readOpening(value, path) {
  const opening = readObject(value, path, {
    required: ['file', 'width', 'height', ...OPENING_TEXT_FIELDS],
  });
  return {
    file: readPhotoFile(opening.file, `${path}.file`),
    width: readPixelCount(opening.width, `${path}.width`),
    height: readPixelCount(opening.height, `${path}.height`),
    ...readOpeningTexts(opening, path),
  };
}

function readPhoto(value, path) {
  const photo = readObject(value, path, {
    required: ['file', 'kind', 'width', 'height', 'takenOn', 'caption'],
  });
  return {
    file: readPhotoFile(photo.file, `${path}.file`),
    kind: readMediaKind(photo.kind, `${path}.kind`),
    width: readPixelCount(photo.width, `${path}.width`),
    height: readPixelCount(photo.height, `${path}.height`),
    takenOn: readNullable(photo.takenOn, `${path}.takenOn`, readIsoDate),
    caption: readNullable(photo.caption, `${path}.caption`, readText),
  };
}

function readStill(value, path) {
  const still = readObject(value, path, {
    required: ['file', 'width', 'height', ...STILL_FRAMING_FIELDS],
  });
  return {
    file: readPhotoFile(still.file, `${path}.file`),
    width: readPixelCount(still.width, `${path}.width`),
    height: readPixelCount(still.height, `${path}.height`),
    ...readStillFraming(still, path),
  };
}

function readClosingView(value, path) {
  const view = readObject(value, path, { required: [...CLOSING_CAMERA_FIELDS, 'still'] });
  return {
    ...readClosingCamera(view, path),
    still: readNullable(view.still, `${path}.still`, readStill),
  };
}

function readPlace(value, path) {
  const place = readObject(value, path, {
    required: [
      'id',
      'name',
      'latitude',
      'longitude',
      'altitudeMeters',
      'viewRangeMeters',
      'closingView',
      'isMeetingPlace',
      'photos',
    ],
  });
  return {
    id: readText(place.id, `${path}.id`),
    name: readText(place.name, `${path}.name`),
    latitude: readLatitude(place.latitude, `${path}.latitude`),
    longitude: readLongitude(place.longitude, `${path}.longitude`),
    altitudeMeters: readAltitude(place.altitudeMeters, `${path}.altitudeMeters`),
    viewRangeMeters: readViewRange(place.viewRangeMeters, `${path}.viewRangeMeters`),
    closingView: readNullable(place.closingView, `${path}.closingView`, readClosingView),
    isMeetingPlace: readBoolean(place.isMeetingPlace, `${path}.isMeetingPlace`),
    photos: readNonEmptyList(place.photos, `${path}.photos`, readPhoto),
  };
}

function readPlaces(value, path) {
  const places = readNonEmptyList(value, path, readPlace);
  checkMeetingPlaceIsLast(places, path);
  const placeIds = places.map((place) => place.id);
  checkAllDistinct(placeIds, path, 'must have a different id for every place');
  const photoFiles = places.flatMap((place) => place.photos.map((photo) => photo.file));
  checkAllDistinct(photoFiles, path, 'must use every photo file only once');
  return places;
}

function readMeeting(value, path) {
  const meeting = readObject(value, path, {
    required: [
      'isoDateTimeUtc',
      'localDateLabel',
      'localTimeLabel',
      'latitude',
      'longitude',
      'placeName',
    ],
  });
  return {
    isoDateTimeUtc: readIsoDateTimeUtc(meeting.isoDateTimeUtc, `${path}.isoDateTimeUtc`),
    localDateLabel: readText(meeting.localDateLabel, `${path}.localDateLabel`),
    localTimeLabel: readLocalTime(meeting.localTimeLabel, `${path}.localTimeLabel`),
    latitude: readLatitude(meeting.latitude, `${path}.latitude`),
    longitude: readLongitude(meeting.longitude, `${path}.longitude`),
    placeName: readText(meeting.placeName, `${path}.placeName`),
  };
}

function readSkyBody(value, path) {
  const body = readObject(value, path, {
    required: ['name', 'rightAscensionHours', 'declinationDeg', 'magnitude'],
  });
  const rightAscensionPath = `${path}.rightAscensionHours`;
  readNumber(body.rightAscensionHours, rightAscensionPath, 0, HOURS_PER_TURN);
  check(
    body.rightAscensionHours < HOURS_PER_TURN,
    rightAscensionPath,
    `must be below ${HOURS_PER_TURN}`,
  );
  check(Number.isFinite(body.magnitude), `${path}.magnitude`, 'must be a number');
  return {
    name: readText(body.name, `${path}.name`),
    rightAscensionHours: body.rightAscensionHours,
    declinationDeg: readLatitude(body.declinationDeg, `${path}.declinationDeg`),
    magnitude: body.magnitude,
  };
}

function readSoundtrack(value, path) {
  const soundtrack = readObject(value, path, { required: ['file'] });
  return { file: readPhotoFile(soundtrack.file, `${path}.file`) };
}

function readFinalMessage(value, path) {
  const message = readObject(value, path, { required: ['lines', 'signature'] });
  return {
    lines: readNonEmptyList(message.lines, `${path}.lines`, readText),
    signature: readText(message.signature, `${path}.signature`),
  };
}

/**
 * Validates a decrypted bundle.
 * @param {unknown} value Parsed JSON.
 * @returns {object} A fresh Content object (SPEC.md section 4.3).
 * @throws {ContentValidationError} On the first problem found.
 */
export function validateContent(value) {
  const content = readObject(value, 'content', {
    required: [
      'version',
      'recipientName',
      'opening',
      'places',
      'meeting',
      'skyBodies',
      'skyLine',
      'finalMessage',
      'soundtrack',
      'mapsApiKey',
    ],
  });
  check(content.version === CONTENT_VERSION, 'version', `must be ${CONTENT_VERSION}`);
  check(typeof content.mapsApiKey === 'string', 'mapsApiKey', 'must be a text, possibly empty');
  return {
    version: CONTENT_VERSION,
    recipientName: readText(content.recipientName, 'recipientName'),
    opening: readOpening(content.opening, 'opening'),
    places: readPlaces(content.places, 'places'),
    meeting: readMeeting(content.meeting, 'meeting'),
    skyBodies: readList(content.skyBodies, 'skyBodies', readSkyBody),
    skyLine: readNullable(content.skyLine, 'skyLine', readText),
    finalMessage: readFinalMessage(content.finalMessage, 'finalMessage'),
    soundtrack: readNullable(content.soundtrack, 'soundtrack', readSoundtrack),
    mapsApiKey: content.mapsApiKey,
  };
}

/**
 * Builds the public manifest (SPEC.md section 4.4).
 * @param {Uint8Array} salt Salt the site key was derived with.
 * @returns {object} JSON-serializable manifest.
 */
export function createManifest(salt) {
  return {
    version: MANIFEST_VERSION,
    kdf: {
      name: KDF_NAME,
      hash: PBKDF2_HASH,
      iterations: PBKDF2_ITERATIONS,
      saltBase64: encodeBase64(salt),
    },
    bundleFile: BUNDLE_FILE_NAME,
  };
}

function decodeSalt(value, path) {
  try {
    return decodeBase64(value);
  } catch (error) {
    throw new ContentValidationError(path, 'must be base64', { cause: error });
  }
}

function readSalt(value, path) {
  const salt = decodeSalt(value, path);
  check(salt.length === SALT_LENGTH_BYTES, path, `must hold ${SALT_LENGTH_BYTES} bytes`);
  return salt;
}

/**
 * Validates a downloaded manifest. Only the exact published parameters are accepted.
 * @param {unknown} value Parsed JSON.
 * @returns {{ salt: Uint8Array, bundleFile: string }}
 * @throws {ContentValidationError} When anything differs from the published format.
 */
export function validateManifest(value) {
  const manifest = readObject(value, 'manifest', { required: ['version', 'kdf', 'bundleFile'] });
  const kdf = readObject(manifest.kdf, 'manifest.kdf', {
    required: ['name', 'hash', 'iterations', 'saltBase64'],
  });
  check(manifest.version === MANIFEST_VERSION, 'manifest.version', 'is not supported');
  check(kdf.name === KDF_NAME, 'manifest.kdf.name', 'is not supported');
  check(kdf.hash === PBKDF2_HASH, 'manifest.kdf.hash', 'is not supported');
  check(kdf.iterations === PBKDF2_ITERATIONS, 'manifest.kdf.iterations', 'is not supported');
  check(manifest.bundleFile === BUNDLE_FILE_NAME, 'manifest.bundleFile', 'is not supported');
  return {
    salt: readSalt(kdf.saltBase64, 'manifest.kdf.saltBase64'),
    bundleFile: BUNDLE_FILE_NAME,
  };
}
