/**
 * Re-encoding the owner's videos for publication, without any metadata.
 * Needs the `ffmpeg` and `ffprobe` commands on the PATH.
 */
import { extname } from 'node:path';

import {
  WITHOUT_ENCODER_TAG,
  WITHOUT_METADATA,
  convertForPublication,
  probe,
} from './media-conversion.mjs';

/** Longest side of a published video. */
export const MAX_VIDEO_SIDE_PIXELS = 960;

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v']);
const VIDEO_QUALITY_CRF = '26';
const AUDIO_BITRATE = '96k';
/**
 * A montage is downloaded whole before it plays, so its size decides whether it is ready in time.
 * Measured with this recipe on the longest one: 25 gives an SSIM of 0.986 against the render,
 * 27 gives 0.982 for 15 percent less. The picture comes first: 25.
 */
const MONTAGE_QUALITY_CRF = '25';
const MONTAGE_ENCODER_PRESET = 'slow';
/**
 * The profile of the render, so a phone that plays one plays the other. On the longest montage,
 * for the same size, the worst hundredth of the pictures has an SSIM of 0.955, against 0.926
 * with the main profile.
 */
const MONTAGE_H264_PROFILE = 'high';
/** Cap of the busiest passages, over a buffer of two seconds. */
const MONTAGE_MAX_BITRATE = '2000k';
const MONTAGE_RATE_BUFFER = '4000k';
/** The music carries a montage: it gets more than the sound of a clip. */
const MONTAGE_AUDIO_BITRATE = '128k';
const PUBLISHED_FILE_NAME = 'video.mp4';
const WITHOUT_PICTURE_ENCODER_TAG = Object.freeze(['-flags:v', '+bitexact']);

/**
 * Tells whether a source file is a video, from its extension.
 * @param {string} fileName
 * @returns {boolean}
 */
export function isVideoFile(fileName) {
  return VIDEO_EXTENSIONS.has(extname(fileName).toLowerCase());
}

/** Fits the picture inside the size limit, never enlarging it, with the even sides H.264 needs. */
function scaleFilter() {
  const limit = MAX_VIDEO_SIDE_PIXELS;
  return `scale='min(${limit},iw)':'min(${limit},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}

function conversionArguments(sourcePath, publishedPath) {
  return [
    '-v', 'error', '-y', '-i', sourcePath,
    ...WITHOUT_METADATA,
    '-vf', scaleFilter(),
    '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-crf', VIDEO_QUALITY_CRF,
    '-c:a', 'aac', '-b:a', AUDIO_BITRATE,
    // The index goes first so that playback can start at once.
    '-movflags', '+faststart', ...WITHOUT_ENCODER_TAG, ...WITHOUT_PICTURE_ENCODER_TAG,
    publishedPath,
  ];
}

async function readPictureSize(path) {
  const { streams } = await probe(path, ['-select_streams', 'v:0', '-show_entries', 'stream=width,height']);
  const [{ width, height }] = streams;
  return { width, height };
}

/** Keeps the size and the frame rate of the render: a montage is already framed for a phone. */
function montageArguments(sourcePath, publishedPath) {
  return [
    '-v', 'error', '-y', '-i', sourcePath,
    ...WITHOUT_METADATA,
    '-c:v', 'libx264', '-profile:v', MONTAGE_H264_PROFILE, '-pix_fmt', 'yuv420p',
    '-preset', MONTAGE_ENCODER_PRESET, '-crf', MONTAGE_QUALITY_CRF,
    '-maxrate', MONTAGE_MAX_BITRATE, '-bufsize', MONTAGE_RATE_BUFFER,
    '-c:a', 'aac', '-b:a', MONTAGE_AUDIO_BITRATE,
    '-movflags', '+faststart', ...WITHOUT_ENCODER_TAG, ...WITHOUT_PICTURE_ENCODER_TAG,
    publishedPath,
  ];
}

function publish(sourcePath, createArguments) {
  return convertForPublication(sourcePath, {
    noun: 'video',
    publishedFileName: PUBLISHED_FILE_NAME,
    createArguments,
    describe: readPictureSize,
  });
}

/**
 * Re-encodes a video for publication: upright, 960 px at most, H.264 and AAC in MP4, no metadata.
 * @param {string} sourcePath Original file.
 * @returns {Promise<{ data: Buffer, width: number, height: number }>}
 * @throws {Error} When the file cannot be read, or keeps personal metadata after conversion.
 */
export function encodeVideo(sourcePath) {
  return publish(sourcePath, conversionArguments);
}

/**
 * Prepares a rendered montage for publication: same size and frame rate, lighter, no metadata.
 * @param {string} sourcePath Montage made by `build-montage`.
 * @returns {Promise<{ data: Buffer, width: number, height: number }>}
 * @throws {Error} When the file cannot be read, or keeps personal metadata.
 */
export function publishMontage(sourcePath) {
  return publish(sourcePath, montageArguments);
}
