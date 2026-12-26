/**
 * Rendering a montage from its edit file: every picture and clip becomes a short intermediate
 * video of the same shape, then all of them are crossfaded in order over the chosen music.
 * Needs the `ffmpeg` and `ffprobe` commands on the PATH. Nothing leaves the machine.
 */
import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join } from 'node:path';
import { promisify } from 'node:util';

import sharp from 'sharp';

import { FIT, MEDIA_KIND, readMontageEdit } from './montage-edit.mjs';
import { FRAMES_PER_SECOND, coverCrop, crossfadeGraph, planTimeline } from './montage-plan.mjs';
import { SOURCE_LAYOUT } from './source-layout.mjs';

/** Picture size, speed and weight of a render. The preview is for checking an edit quickly. */
export const RENDER_PROFILE = Object.freeze({
  FINAL: Object.freeze({
    frame: Object.freeze({ width: 720, height: 1280 }),
    clipPreset: 'veryfast',
    clipCrf: '14',
    preset: 'slow',
    crf: '22',
    maxRate: '2200k',
    bufferSize: '4400k',
    fileSuffix: '.mp4',
  }),
  PREVIEW: Object.freeze({
    frame: Object.freeze({ width: 360, height: 640 }),
    clipPreset: 'ultrafast',
    clipCrf: '22',
    preset: 'veryfast',
    crf: '28',
    maxRate: '900k',
    bufferSize: '1800k',
    fileSuffix: '.preview.mp4',
  }),
});

/** Stills are prepared larger than the frame so that the slow zoom stays smooth and sharp. */
const STILL_SUPERSAMPLING = 2;
const STILL_JPEG_QUALITY = 95;
/** A photo grows by this factor over its time on screen. */
const PHOTO_ZOOM_END = 1.06;
const BACKDROP_BLUR_SIGMA = 28;
const BACKDROP_BRIGHTNESS = 0.45;
const VIDEO_BACKDROP_FILTER = 'boxblur=20:2,eq=brightness=-0.25';
/** Spare frames repeated at the end of a clip, in case the source is a few frames short. */
const CLIP_PADDING_SECONDS = 1;
const PICTURE_FADE_IN_SECONDS = 0.4;
const PICTURE_FADE_OUT_SECONDS = 0.8;
const MUSIC_FADE_IN_SECONDS = 0.05;
/** Commercial masters peak above full scale once re-encoded: this headroom avoids clipping. */
const MUSIC_GAIN_DECIBELS = -3;
/** Every clip ends in the same colour space and range, so that phones show the same colours. */
const UNIFORM_COLOUR_FILTER = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1';
const COLOUR_TAGS = Object.freeze([
  '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
]);
const AUDIO_BITRATE = '160k';
const SOURCE_END_TOLERANCE_SECONDS = 0.05;
const CLIP_RENDER_CONCURRENCY = 4;
const TEMPORARY_FOLDER_PREFIX = 'montage-';
const CLIP_NAME_DIGITS = 3;
const ERROR_TAIL_CHARACTERS = 600;
const ROTATION_FILTER = Object.freeze({ 0: '', 90: 'transpose=1,', 180: 'hflip,vflip,', 270: 'transpose=2,' });
const CENTRE = Object.freeze({ x: 0.5, y: 0.5 });

const run = promisify(execFile);

async function runFfmpeg(args, workDir, what) {
  try {
    await run('ffmpeg', ['-v', 'error', '-y', ...args], { cwd: workDir, maxBuffer: 16 * 1024 * 1024 });
  } catch (error) {
    const reason = error.code === 'ENOENT'
      ? 'ffmpeg is not installed'
      : String(error.stderr).trim().slice(-ERROR_TAIL_CHARACTERS);
    throw new Error(`${what} could not be rendered (${reason})`, { cause: error });
  }
}

async function readDurationSeconds(path) {
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path,
  ]);
  return Number(stdout.trim());
}

async function assertFileExists(path, what) {
  try {
    await access(path);
  } catch {
    throw new Error(`${what} does not exist: ${basename(path)}`);
  }
}

function clipName(index) {
  return `c${String(index).padStart(CLIP_NAME_DIGITS, '0')}.mp4`;
}

function clipEncoding(profile, frameCount) {
  return [
    '-frames:v', String(frameCount), '-an',
    '-c:v', 'libx264', '-preset', profile.clipPreset, '-crf', profile.clipCrf, '-pix_fmt', 'yuv420p',
    ...COLOUR_TAGS,
  ];
}

function scaled(frame, factor) {
  return { width: frame.width * factor, height: frame.height * factor };
}

async function readUprightSize(path, rotateDegrees) {
  const { autoOrient } = await sharp(path).metadata();
  const isTurnedOnItsSide = rotateDegrees === 90 || rotateDegrees === 270;
  return isTurnedOnItsSide
    ? { width: autoOrient.height, height: autoOrient.width }
    : { width: autoOrient.width, height: autoOrient.height };
}

function coverStill(path, clip, upright, canvas, focus) {
  const crop = coverCrop(upright, canvas, focus);
  const picture = sharp(path).autoOrient().rotate(clip.rotateDegrees)
    .resize(crop.resized.width, crop.resized.height, { fit: 'fill' })
    .extract({ ...crop.offset, width: canvas.width, height: canvas.height });
  return { picture, zoomFocus: crop.focusInFrame };
}

async function containStill(path, clip, upright, canvas) {
  const backdrop = await coverStill(path, clip, upright, canvas, CENTRE).picture
    .blur(BACKDROP_BLUR_SIGMA).modulate({ brightness: BACKDROP_BRIGHTNESS }).toBuffer();
  const whole = await sharp(path).autoOrient().rotate(clip.rotateDegrees)
    .resize(canvas.width, canvas.height, { fit: 'inside' }).toBuffer();
  return { picture: sharp(backdrop).composite([{ input: whole, gravity: 'centre' }]), zoomFocus: CENTRE };
}

async function writeStill(path, clip, profile, stillPath) {
  const canvas = scaled(profile.frame, STILL_SUPERSAMPLING);
  const upright = await readUprightSize(path, clip.rotateDegrees);
  const { picture, zoomFocus } = clip.fit === FIT.CONTAIN
    ? await containStill(path, clip, upright, canvas)
    : coverStill(path, clip, upright, canvas, clip.focus);
  await writeFile(stillPath, await picture.jpeg({ quality: STILL_JPEG_QUALITY }).toBuffer());
  return zoomFocus;
}

function zoomFilter(clip, frame, zoomFocus) {
  const growth = PHOTO_ZOOM_END - 1;
  return `zoompan=z='1+${growth}*on/${clip.frameCount}'`
    + `:x='(iw-iw/zoom)*${zoomFocus.x}':y='(ih-ih/zoom)*${zoomFocus.y}'`
    + `:d=${clip.frameCount}:s=${frame.width}x${frame.height}:fps=${FRAMES_PER_SECOND}`
    + `,${UNIFORM_COLOUR_FILTER}`;
}

async function renderPhotoClip(clip, index, context) {
  const { profile, photosDir, workDir } = context;
  const stillName = `${clipName(index)}.jpg`;
  const zoomFocus = await writeStill(join(photosDir, clip.file), clip, profile, join(workDir, stillName));
  await runFfmpeg([
    '-i', stillName, '-vf', zoomFilter(clip, profile.frame, zoomFocus),
    ...clipEncoding(profile, clip.frameCount), clipName(index),
  ], workDir, `segment ${index} (${clip.file})`);
}

function videoFitFilter(clip, { width, height }) {
  if (clip.fit === FIT.CONTAIN) {
    return `split[a][b];[a]scale=${width}:${height}:force_original_aspect_ratio=increase,`
      + `crop=${width}:${height},${VIDEO_BACKDROP_FILTER}[bg];`
      + `[b]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg];`
      + '[bg][fg]overlay=(W-w)/2:(H-h)/2';
  }
  const left = `'min(max(${clip.focus.x}*iw-ow/2,0),iw-ow)'`;
  const top = `'min(max(${clip.focus.y}*ih-oh/2,0),ih-oh)'`;
  return `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}:${left}:${top}`;
}

async function renderVideoClip(clip, index, context) {
  const { profile, photosDir, workDir } = context;
  const filter = `${ROTATION_FILTER[clip.rotateDegrees]}${videoFitFilter(clip, profile.frame)}`
    + `,fps=${FRAMES_PER_SECOND},tpad=stop_mode=clone:stop_duration=${CLIP_PADDING_SECONDS}`
    + `,${UNIFORM_COLOUR_FILTER}`;
  await runFfmpeg([
    '-ss', String(clip.startSeconds), '-i', join(photosDir, clip.file), '-vf', filter,
    ...clipEncoding(profile, clip.frameCount), clipName(index),
  ], workDir, `segment ${index} (${clip.file})`);
}

async function renderClips(clips, context) {
  let nextIndex = 0;
  const renderNext = async () => {
    while (nextIndex < clips.length) {
      const index = nextIndex;
      nextIndex += 1;
      const render = clips[index].kind === MEDIA_KIND.VIDEO ? renderVideoClip : renderPhotoClip;
      await render(clips[index], index, context);
    }
  };
  await Promise.all(Array.from({ length: CLIP_RENDER_CONCURRENCY }, renderNext));
}

function pictureChain(clips, totalSeconds) {
  const { filter, outputLabel } = crossfadeGraph(clips);
  const fadeOutStart = Math.max(0, totalSeconds - PICTURE_FADE_OUT_SECONDS);
  const fades = `fade=t=in:st=0:d=${PICTURE_FADE_IN_SECONDS}`
    + `,fade=t=out:st=${fadeOutStart}:d=${PICTURE_FADE_OUT_SECONDS}[v]`;
  return `${filter === '' ? '' : `${filter};`}${outputLabel}${fades}`;
}

function musicChain(inputIndex, music, totalSeconds) {
  const fadeIn = `volume=${MUSIC_GAIN_DECIBELS}dB,afade=t=in:st=0:d=${MUSIC_FADE_IN_SECONDS}`;
  const fadeOut = music.fadeOutSeconds > 0
    ? `,afade=t=out:st=${Math.max(0, totalSeconds - music.fadeOutSeconds)}:d=${music.fadeOutSeconds}`
    : '';
  return `[${inputIndex}:a]${fadeIn}${fadeOut}[a]`;
}

async function assemble({ clips, totalSeconds, music }, context, outputPath) {
  const { profile, musicDir, workDir } = context;
  const clipInputs = clips.flatMap((_, index) => ['-i', clipName(index)]);
  const filter = `${pictureChain(clips, totalSeconds)};${musicChain(clips.length, music, totalSeconds)}`;
  await runFfmpeg([
    ...clipInputs,
    '-ss', String(music.startSeconds), '-t', String(totalSeconds), '-i', join(musicDir, music.file),
    '-filter_complex', filter, '-map', '[v]', '-map', '[a]', '-t', String(totalSeconds),
    '-c:v', 'libx264', '-preset', profile.preset, '-crf', profile.crf,
    '-maxrate', profile.maxRate, '-bufsize', profile.bufferSize,
    '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FRAMES_PER_SECOND), ...COLOUR_TAGS,
    '-c:a', 'aac', '-b:a', AUDIO_BITRATE,
    '-map_metadata', '-1', '-map_chapters', '-1',
    // The index goes first so that playback can start at once; bitexact leaves no encoder tag.
    '-movflags', '+faststart', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact',
    outputPath,
  ], workDir, 'the montage');
}

async function assertSourcesFit({ clips, totalSeconds, music }, { photosDir, musicDir }) {
  for (const [index, clip] of clips.entries()) {
    const path = join(photosDir, clip.file);
    await assertFileExists(path, `segments[${index}].file`);
    if (clip.kind !== MEDIA_KIND.VIDEO) {
      continue;
    }
    const duration = await readDurationSeconds(path);
    if (clip.sourceEndSeconds > duration + SOURCE_END_TOLERANCE_SECONDS) {
      throw new Error(
        `segments[${index}] needs ${clip.file} up to ${clip.sourceEndSeconds.toFixed(2)} s`
        + ` but it lasts ${duration.toFixed(2)} s`,
      );
    }
  }
  const musicPath = join(musicDir, music.file);
  await assertFileExists(musicPath, 'music.file');
  const musicDuration = await readDurationSeconds(musicPath);
  if (music.startSeconds + totalSeconds > musicDuration + SOURCE_END_TOLERANCE_SECONDS) {
    throw new Error(
      `the music is needed up to ${(music.startSeconds + totalSeconds).toFixed(2)} s`
      + ` but it lasts ${musicDuration.toFixed(2)} s`,
    );
  }
}

async function readEdit(editPath) {
  let parsed;
  try {
    parsed = JSON.parse(await readFile(editPath, 'utf8'));
  } catch (error) {
    throw new Error(`the edit file cannot be read (${error.message})`, { cause: error });
  }
  return readMontageEdit(parsed);
}

function outputPathFor(editPath, profile) {
  return join(dirname(editPath), `${basename(editPath, extname(editPath))}${profile.fileSuffix}`);
}

/**
 * Renders the montage described by an edit file, next to that file.
 * @param {Object} options
 * @param {string} options.editPath Edit file, see `montage-edit.mjs`.
 * @param {string} options.sourceDir Folder holding `photos/` and `music/`.
 * @param {typeof RENDER_PROFILE.FINAL} options.profile
 * @param {{ info: (msg: string, ctx?: object) => void }} options.logger
 * @returns {Promise<{ output: string, segments: number, seconds: number, megabytes: number }>}
 * @throws {Error} When the edit is invalid, a source is missing or too short, or ffmpeg fails.
 */
export async function renderMontage({ editPath, sourceDir, profile, logger }) {
  const edit = await readEdit(editPath);
  const montage = { ...planTimeline(edit.segments), music: edit.music };
  const context = {
    profile,
    photosDir: join(sourceDir, SOURCE_LAYOUT.PHOTOS_DIRECTORY),
    musicDir: join(sourceDir, SOURCE_LAYOUT.MUSIC_DIRECTORY),
    workDir: await mkdtemp(join(tmpdir(), TEMPORARY_FOLDER_PREFIX)),
  };
  const outputPath = outputPathFor(editPath, profile);
  try {
    await assertSourcesFit(montage, context);
    logger.info('rendering clips', { segments: montage.clips.length, seconds: montage.totalSeconds });
    await renderClips(montage.clips, context);
    logger.info('assembling');
    await assemble(montage, context, outputPath);
  } finally {
    await rm(context.workDir, { recursive: true, force: true });
  }
  const { size } = await stat(outputPath);
  return {
    output: basename(outputPath),
    segments: montage.clips.length,
    seconds: montage.totalSeconds,
    megabytes: Number((size / (1024 * 1024)).toFixed(1)),
  };
}
