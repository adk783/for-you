import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';

import {
  MAX_VIDEO_SIDE_PIXELS,
  encodeVideo,
  isVideoFile,
  publishMontage,
} from '../../../tools/lib/video-files.mjs';

const run = promisify(execFile);
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const skip = hasFfmpeg ? false : 'ffmpeg is not installed';

let workDir;
let sourceFile;
let montageFile;

before(async () => {
  if (!hasFfmpeg) {
    return;
  }
  workDir = await mkdtemp(join(tmpdir(), 'video-files-'));
  sourceFile = join(workDir, 'clip.MP4');
  await run('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=1280x720:rate=10',
    '-metadata', 'creation_time=2020-01-01T10:00:00Z',
    '-metadata', 'location=+46.0514+014.5060/',
    '-pix_fmt', 'yuv420p', sourceFile,
  ]);
  montageFile = join(workDir, 'montage.mp4');
  await run('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=720x1280:rate=10,noise=alls=20',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
    '-metadata', 'creation_time=2020-01-01T10:00:00Z',
    // As detailed as a rendered montage: more than a phone needs.
    '-pix_fmt', 'yuv420p', '-crf', '18', '-c:a', 'aac', montageFile,
  ]);
});

after(async () => {
  if (workDir !== undefined) {
    await rm(workDir, { recursive: true, force: true });
  }
});

test('recognises video files by their extension, whatever the case', () => {
  assert.equal(isVideoFile('clip.MP4'), true);
  assert.equal(isVideoFile('clip.mov'), true);
  assert.equal(isVideoFile('IMG_0001.JPEG'), false);
  assert.equal(isVideoFile('mp4'), false);
});

test('re-encodes a video as MP4 within the size limit', { skip }, async () => {
  const { data, width, height } = await encodeVideo(sourceFile);

  assert.equal(data.subarray(4, 8).toString('latin1'), 'ftyp');
  assert.equal(Math.max(width, height), MAX_VIDEO_SIDE_PIXELS);
  assert.equal(width / height, 1280 / 720);
});

test('strips the date and the location from a video', { skip }, async () => {
  const { data } = await encodeVideo(sourceFile);
  const publishedFile = join(workDir, 'published.mp4');
  await writeFile(publishedFile, data);

  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', publishedFile,
  ]);

  assert.doesNotMatch(stdout, /creation_time|location|2020-01-01|46\.0514/);
});

test('reports an unreadable video with a clear message', { skip }, async () => {
  const brokenFile = join(workDir, 'broken.mp4');
  await writeFile(brokenFile, 'not a video');
  await assert.rejects(encodeVideo(brokenFile), /the video cannot be read/);
});

test('publishes a montage at its own size, with its music', { skip }, async () => {
  const { data, width, height } = await publishMontage(montageFile);
  const publishedFile = join(workDir, 'published-montage.mp4');
  await writeFile(publishedFile, data);

  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', publishedFile,
  ]);

  assert.deepEqual({ width, height }, { width: 720, height: 1280 });
  assert.deepEqual(stdout.trim().split(/\s+/).sort(), ['audio', 'video']);
});

test('makes a montage lighter, and keeps its frame rate and its duration', { skip }, async () => {
  const { data } = await publishMontage(montageFile);
  const publishedFile = join(workDir, 'published-montage-light.mp4');
  await writeFile(publishedFile, data);

  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,profile,pix_fmt,r_frame_rate,nb_frames:format=duration',
    '-of', 'json', publishedFile,
  ]);
  const { streams, format } = JSON.parse(stdout);

  assert.ok(data.length < (await stat(montageFile)).size);
  assert.deepEqual(streams, [
    { codec_name: 'h264', profile: 'High', pix_fmt: 'yuv420p', r_frame_rate: '10/1', nb_frames: '10' },
  ]);
  assert.ok(Math.abs(Number(format.duration) - 1) < 0.05);
});

test('strips the date from a montage', { skip }, async () => {
  const { data } = await publishMontage(montageFile);
  const publishedFile = join(workDir, 'published-montage-tags.mp4');
  await writeFile(publishedFile, data);

  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format_tags:stream_tags', '-of', 'json', publishedFile,
  ]);

  assert.doesNotMatch(stdout, /creation_time|2020-01-01/);
});
