/**
 * Reading a montage edit file: the ordered list of pictures and clips of one montage,
 * and the passage of music that plays under it. Every value is checked, unknown fields are refused.
 */
import { isVideoFile } from './video-files.mjs';

export const MEDIA_KIND = Object.freeze({ PHOTO: 'photo', VIDEO: 'video' });

/** How a picture fills the frame: cropped to fill it, or whole over a blurred copy of itself. */
export const FIT = Object.freeze({ COVER: 'cover', CONTAIN: 'contain' });

export const DEFAULT_MUSIC_FADE_OUT_SECONDS = 2;

const SEGMENT_SECONDS = Object.freeze({ min: 1, max: 6 });
const MUSIC_FADE_OUT_SECONDS = Object.freeze({ min: 0, max: 10 });
const QUARTER_TURNS_DEGREES = [0, 90, 180, 270];
const CENTRE = Object.freeze({ x: 0.5, y: 0.5 });
const FOLDER_SEPARATOR_PATTERN = /[\\/]/;

const ROOT_FIELDS = ['music', 'segments'];
const MUSIC_FIELDS = ['file', 'startSeconds', 'fadeOutSeconds'];
const SEGMENT_FIELDS = ['file', 'seconds', 'startSeconds', 'rotateDegrees', 'fit', 'focus'];
const FOCUS_FIELDS = ['x', 'y'];

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readObject(value, path, knownFields) {
  if (!isPlainObject(value)) {
    throw new Error(`${path} must be an object`);
  }
  const unknownField = Object.keys(value).find((field) => !knownFields.includes(field));
  if (unknownField !== undefined) {
    throw new Error(`${path}.${unknownField} is not a known field`);
  }
  return value;
}

function readFileName(value, path) {
  const isPlainName = typeof value === 'string' && value.trim() !== '' && !FOLDER_SEPARATOR_PATTERN.test(value);
  if (!isPlainName) {
    throw new Error(`${path} must be a plain file name`);
  }
  return value;
}

function readNumberBetween(value, path, { min, max }) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${path} must be between ${min} and ${max}`);
  }
  return value;
}

function readStartSeconds(value, path) {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be 0 or more`);
  }
  return value;
}

function readFocus(value, path) {
  if (value === undefined) {
    return { ...CENTRE };
  }
  const focus = readObject(value, path, FOCUS_FIELDS);
  const unit = { min: 0, max: 1 };
  return {
    x: readNumberBetween(focus.x, `${path}.x`, unit),
    y: readNumberBetween(focus.y, `${path}.y`, unit),
  };
}

function readRotation(value, path) {
  if (!QUARTER_TURNS_DEGREES.includes(value)) {
    throw new Error(`${path} must be ${QUARTER_TURNS_DEGREES.slice(0, -1).join(', ')} or ${QUARTER_TURNS_DEGREES.at(-1)}`);
  }
  return value;
}

function readFit(value, path) {
  if (!Object.values(FIT).includes(value)) {
    throw new Error(`${path} must be ${FIT.COVER} or ${FIT.CONTAIN}`);
  }
  return value;
}

function readClipStart(segment, kind, path) {
  if (segment.startSeconds === undefined) {
    return 0;
  }
  if (kind !== MEDIA_KIND.VIDEO) {
    throw new Error(`${path} only applies to a video`);
  }
  return readStartSeconds(segment.startSeconds, path);
}

function readSegment(value, index) {
  const path = `segments[${index}]`;
  const segment = readObject(value, path, SEGMENT_FIELDS);
  const file = readFileName(segment.file, `${path}.file`);
  const kind = isVideoFile(file) ? MEDIA_KIND.VIDEO : MEDIA_KIND.PHOTO;
  return {
    file,
    kind,
    seconds: readNumberBetween(segment.seconds, `${path}.seconds`, SEGMENT_SECONDS),
    startSeconds: readClipStart(segment, kind, `${path}.startSeconds`),
    rotateDegrees: readRotation(segment.rotateDegrees ?? 0, `${path}.rotateDegrees`),
    fit: readFit(segment.fit ?? FIT.COVER, `${path}.fit`),
    focus: readFocus(segment.focus, `${path}.focus`),
  };
}

function readMusic(value) {
  const music = readObject(value, 'music', MUSIC_FIELDS);
  return {
    file: readFileName(music.file, 'music.file'),
    startSeconds: readStartSeconds(music.startSeconds, 'music.startSeconds'),
    fadeOutSeconds: readNumberBetween(
      music.fadeOutSeconds ?? DEFAULT_MUSIC_FADE_OUT_SECONDS,
      'music.fadeOutSeconds',
      MUSIC_FADE_OUT_SECONDS,
    ),
  };
}

/**
 * Checks a parsed edit file and fills its defaults.
 * @param {unknown} value Parsed JSON.
 * @returns {{
 *   music: { file: string, startSeconds: number, fadeOutSeconds: number },
 *   segments: Array<{ file: string, kind: string, seconds: number, startSeconds: number,
 *     rotateDegrees: number, fit: string, focus: { x: number, y: number } }>,
 * }}
 * @throws {Error} Naming the first field that is wrong.
 */
export function readMontageEdit(value) {
  const edit = readObject(value, 'edit', ROOT_FIELDS);
  const music = readMusic(edit.music);
  if (!Array.isArray(edit.segments) || edit.segments.length === 0) {
    throw new Error('segments must list at least one segment');
  }
  return { music, segments: edit.segments.map(readSegment) };
}
