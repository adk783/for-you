/**
 * Validation of the hand-edited `content.json` (format documented in README.md).
 */
import {
  CLOSING_CAMERA_FIELDS,
  OPENING_TEXT_FIELDS,
  STILL_FRAMING_FIELDS,
  check,
  checkMeetingPlaceIsLast,
  readAltitude,
  readBoolean,
  readClosingCamera,
  readIsoDate,
  readLatitude,
  readList,
  readLongitude,
  readNonEmptyList,
  readNumber,
  readObject,
  readOpeningTexts,
  readStillFraming,
  readText,
  readViewRange,
} from '../../docs/js/core/content-schema.js';
import { isSoundFile } from './sound-files.mjs';

/** Starts every text the draft tool leaves for the owner to write. */
export const EDIT_MARKER = 'EDIT ME';

/** Used when a place gives no altitude. */
export const DEFAULT_ALTITUDE_METERS = 320;

const FORBIDDEN_FILE_NAME_CHARACTERS = /[\\/:]/;
const MONTAGE_FILE_PATTERN = /\.mp4$/i;
/** No song is longer than this: a larger start is a typing mistake. */
const LATEST_SOUNDTRACK_START_SECONDS = 3600;

function readEditedText(value, path) {
  const text = readText(value, path);
  check(!text.includes(EDIT_MARKER), path, `still has to be edited ("${EDIT_MARKER}")`);
  return text;
}

function readSourceFileName(value, path) {
  const fileName = readEditedText(value, path);
  const isPlainName = !FORBIDDEN_FILE_NAME_CHARACTERS.test(fileName) && !fileName.startsWith('.');
  check(isPlainName, path, 'must be the file name of a photo, without any folder');
  return fileName;
}

function readCaption(value, path) {
  const isAbsent = value === null || (typeof value === 'string' && value.trim() === '');
  return isAbsent ? null : readEditedText(value, path);
}

function readPhoto(value, path) {
  const photo = readObject(value, path, { required: ['file'], optional: ['takenOn', 'caption'] });
  const { takenOn = null, caption = null } = photo;
  return {
    file: readSourceFileName(photo.file, `${path}.file`),
    takenOn: takenOn === null ? null : readIsoDate(takenOn, `${path}.takenOn`),
    caption: readCaption(caption, `${path}.caption`),
  };
}

function readMontage(value, path) {
  const fileName = readSourceFileName(value, path);
  check(MONTAGE_FILE_PATTERN.test(fileName), path, 'must be an MP4 file of the montages folder');
  return fileName;
}

/** A place shows its photos, or plays one montage made from them: never both. */
function readPlaceMedia(place, path) {
  if (place.montage === undefined) {
    return { montage: null, photos: readNonEmptyList(place.photos, `${path}.photos`, readPhoto) };
  }
  check(place.photos === undefined, `${path}.photos`, 'must be left out when the place has a montage');
  return { montage: readMontage(place.montage, `${path}.montage`), photos: [] };
}

const STILL_CREDIT_FIELD = 'credit';

function readStill(value, path) {
  const still = readObject(value, path, {
    required: ['file', ...STILL_FRAMING_FIELDS.filter((field) => field !== STILL_CREDIT_FIELD)],
    optional: [STILL_CREDIT_FIELD],
  });
  return {
    file: readSourceFileName(still.file, `${path}.file`),
    ...readStillFraming({ [STILL_CREDIT_FIELD]: null, ...still }, path),
  };
}

/** The view a visit ends on, which may give way to a still photograph of the place. */
function readClosingView(value, path) {
  const view = readObject(value, path, { required: CLOSING_CAMERA_FIELDS, optional: ['still'] });
  const { still = null } = view;
  return {
    ...readClosingCamera(view, path),
    still: still === null ? null : readStill(still, `${path}.still`),
  };
}

function readPlace(value, path) {
  const place = readObject(value, path, {
    required: ['name', 'latitude', 'longitude'],
    optional: [
      'altitudeMeters',
      'viewRangeMeters',
      'closingView',
      'isMeetingPlace',
      'photos',
      'montage',
    ],
  });
  const { altitudeMeters = DEFAULT_ALTITUDE_METERS, isMeetingPlace = false } = place;
  const { viewRangeMeters = null, closingView = null } = place;
  return {
    name: readEditedText(place.name, `${path}.name`),
    latitude: readLatitude(place.latitude, `${path}.latitude`),
    longitude: readLongitude(place.longitude, `${path}.longitude`),
    altitudeMeters: readAltitude(altitudeMeters, `${path}.altitudeMeters`),
    viewRangeMeters: readViewRange(viewRangeMeters, `${path}.viewRangeMeters`),
    closingView:
      closingView === null ? null : readClosingView(closingView, `${path}.closingView`),
    isMeetingPlace: readBoolean(isMeetingPlace, `${path}.isMeetingPlace`),
    ...readPlaceMedia(place, path),
  };
}

function readPlaces(value, path) {
  const places = readNonEmptyList(value, path, readPlace);
  checkMeetingPlaceIsLast(places, path);
  return places;
}

function readOpening(value, path) {
  const opening = readObject(value, path, { required: ['file', ...OPENING_TEXT_FIELDS] });
  return {
    file: readSourceFileName(opening.file, `${path}.file`),
    ...readOpeningTexts(opening, path, readEditedText),
  };
}

function readMeeting(value, path) {
  const meeting = readObject(value, path, { required: ['localDateTime', 'timeZone', 'placeName'] });
  return {
    localDateTime: readEditedText(meeting.localDateTime, `${path}.localDateTime`),
    timeZone: readEditedText(meeting.timeZone, `${path}.timeZone`),
    placeName: readEditedText(meeting.placeName, `${path}.placeName`),
  };
}

function readFinalMessage(value, path) {
  const message = readObject(value, path, { required: ['lines', 'signature'] });
  return {
    lines: readNonEmptyList(message.lines, `${path}.lines`, readEditedText),
    signature: readEditedText(message.signature, `${path}.signature`),
  };
}

/** The song of the ending: a file of the music folder, and the moment it is played from. */
function readSoundtrack(value, path) {
  const soundtrack = readObject(value, path, { required: ['file'], optional: ['startSeconds'] });
  const fileName = readSourceFileName(soundtrack.file, `${path}.file`);
  check(isSoundFile(fileName), `${path}.file`, 'must be a sound file of the music folder');
  const { startSeconds = 0 } = soundtrack;
  return {
    file: fileName,
    startSeconds: readNumber(
      startSeconds,
      `${path}.startSeconds`,
      0,
      LATEST_SOUNDTRACK_START_SECONDS,
    ),
  };
}

function checkNoPhotoLeftToPlace(value, path) {
  const leftovers = readList(value, path, (photo) => photo);
  check(leftovers.length === 0, path, 'must be empty: move each photo into a place, or delete it');
}

/**
 * Validates the source content and fills in its optional fields.
 * @param {unknown} value Parsed `content.json`.
 * @returns {object} recipientName, opening, places, meeting, skyLine, finalMessage and
 *   soundtrack, all complete. The sky line and the soundtrack are null when the content has none.
 * @throws {import('../../docs/js/core/content-schema.js').ContentValidationError}
 *   On the first problem, with its path.
 */
export function validateSourceContent(value) {
  const source = readObject(value, 'content.json', {
    required: ['recipientName', 'opening', 'places', 'meeting', 'finalMessage'],
    optional: ['photosToPlace', 'skyLine', 'soundtrack'],
  });
  const { skyLine = null, soundtrack = null } = source;
  checkNoPhotoLeftToPlace(source.photosToPlace ?? [], 'photosToPlace');
  return {
    recipientName: readEditedText(source.recipientName, 'recipientName'),
    opening: readOpening(source.opening, 'opening'),
    places: readPlaces(source.places, 'places'),
    meeting: readMeeting(source.meeting, 'meeting'),
    skyLine: skyLine === null ? null : readEditedText(skyLine, 'skyLine'),
    finalMessage: readFinalMessage(source.finalMessage, 'finalMessage'),
    soundtrack: soundtrack === null ? null : readSoundtrack(soundtrack, 'soundtrack'),
  };
}
