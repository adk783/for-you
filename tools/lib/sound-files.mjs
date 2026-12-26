/**
 * Preparing the soundtrack for publication: cut to the moment it starts from, re-encoded,
 * without any metadata. Needs the `ffmpeg` and `ffprobe` commands on the PATH.
 */
import { extname } from 'node:path';

import { WITHOUT_ENCODER_TAG, WITHOUT_METADATA, convertForPublication } from './media-conversion.mjs';

const SOUND_EXTENSIONS = new Set(['.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg']);
/** AAC in MP4 plays on every phone, like the sound of the montages. */
const PUBLISHED_FILE_NAME = 'soundtrack.m4a';
const SOUNDTRACK_BITRATE = '128k';
/** The song comes in gently: it starts in the middle of a phrase. */
const FADE_IN_SECONDS = 1.5;

/**
 * Tells whether a source file is a sound file, from its extension.
 * @param {string} fileName
 * @returns {boolean}
 */
export function isSoundFile(fileName) {
  return SOUND_EXTENSIONS.has(extname(fileName).toLowerCase());
}

function soundtrackArguments(startSeconds) {
  return (sourcePath, publishedPath) => [
    '-v', 'error', '-y', '-ss', String(startSeconds), '-i', sourcePath,
    // A sound file may carry its cover as a picture stream.
    '-vn', ...WITHOUT_METADATA,
    '-af', `afade=t=in:d=${FADE_IN_SECONDS}`,
    '-c:a', 'aac', '-b:a', SOUNDTRACK_BITRATE,
    // The index goes first so that playback can start at once.
    '-movflags', '+faststart', ...WITHOUT_ENCODER_TAG,
    publishedPath,
  ];
}

/**
 * Re-encodes the soundtrack from the chosen moment to its end.
 * @param {string} sourcePath Original sound file.
 * @param {number} startSeconds Moment of the source the published sound starts from.
 * @returns {Promise<{ data: Buffer }>}
 * @throws {Error} When the file cannot be read, or keeps personal metadata after conversion.
 */
export function encodeSoundtrack(sourcePath, startSeconds) {
  return convertForPublication(sourcePath, {
    noun: 'soundtrack',
    publishedFileName: PUBLISHED_FILE_NAME,
    createArguments: soundtrackArguments(startSeconds),
  });
}
