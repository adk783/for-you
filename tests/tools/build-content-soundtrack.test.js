import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';

import { validateContent, validateManifest } from '../../docs/js/core/content-schema.js';
import { decryptBytes, deriveKey } from '../../docs/js/core/crypto.js';
import { buildContent } from '../../tools/lib/content-build.mjs';
import { DEMO_PASSPHRASE, writeDemoContent } from '../../tools/lib/demo-content.mjs';
import { createLogger } from '../../tools/lib/logger.mjs';

const run = promisify(execFile);
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
const skip = hasFfmpeg ? false : 'ffmpeg is not installed';
const SONG_FILE = 'our song.mp3';
const SONG_SECONDS = 3;
const START_SECONDS = 1;
const DURATION_TOLERANCE_SECONDS = 0.2;

let rootDir;
let sourceDir;
let outDir;

async function decryptPublished() {
  const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'));
  const { salt, bundleFile } = validateManifest(manifest);
  const key = await deriveKey(DEMO_PASSPHRASE, salt);
  const bundle = await decryptBytes(key, await readFile(join(outDir, bundleFile)));
  return { key, content: validateContent(JSON.parse(new TextDecoder().decode(bundle))) };
}

async function decryptSoundtrack() {
  const { key, content } = await decryptPublished();
  const published = await readFile(join(outDir, content.soundtrack.file));
  return { published, decrypted: Buffer.from(await decryptBytes(key, published)) };
}

async function probeDecryptedSoundtrack() {
  const { decrypted } = await decryptSoundtrack();
  const path = join(rootDir, 'decrypted.m4a');
  await writeFile(path, decrypted);
  const { stdout } = await run('ffprobe', [
    '-v', 'error', '-show_entries', 'format=duration:format_tags:stream=codec_type', '-of', 'json', path,
  ]);
  return JSON.parse(stdout);
}

async function addSoundtrack() {
  const contentPath = join(sourceDir, 'content.json');
  const source = JSON.parse(await readFile(contentPath, 'utf8'));
  source.soundtrack = { file: SONG_FILE, startSeconds: START_SECONDS };
  await writeFile(contentPath, JSON.stringify(source));
  await mkdir(join(sourceDir, 'music'));
  await run('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${SONG_SECONDS}`,
    '-metadata', 'title=Our song', '-metadata', 'artist=Someone',
    join(sourceDir, 'music', SONG_FILE),
  ]);
}

before(async () => {
  if (!hasFfmpeg) {
    return;
  }
  rootDir = await mkdtemp(join(tmpdir(), 'build-soundtrack-'));
  sourceDir = join(rootDir, 'source');
  outDir = join(rootDir, 'data');
  await writeDemoContent({ outDir: sourceDir });
  await addSoundtrack();
  await buildContent({
    sourceDir,
    outDir,
    logger: createLogger('test', () => {}),
    isDemoPassphraseAllowed: true,
  });
});

after(async () => {
  if (rootDir !== undefined) {
    await rm(rootDir, { recursive: true });
  }
});

test('the published soundtrack is an encrypted MP4 sound file', { skip }, async () => {
  const { published, decrypted } = await decryptSoundtrack();

  assert.equal(decrypted.subarray(4, 8).toString('latin1'), 'ftyp');
  assert.ok(!published.includes('ftyp'));
});

test('the published soundtrack starts at the chosen moment and holds sound only', { skip }, async () => {
  const { format, streams } = await probeDecryptedSoundtrack();

  const expectedSeconds = SONG_SECONDS - START_SECONDS;
  assert.ok(Math.abs(Number(format.duration) - expectedSeconds) < DURATION_TOLERANCE_SECONDS);
  assert.deepEqual(streams.map((stream) => stream.codec_type), ['audio']);
});

test('the published soundtrack no longer names the song', { skip }, async () => {
  const { format } = await probeDecryptedSoundtrack();

  const tagNames = Object.keys(format.tags ?? {}).map((name) => name.toLowerCase());
  assert.ok(!tagNames.includes('title'));
  assert.ok(!tagNames.includes('artist'));
});

test('a build without soundtrack publishes none', { skip }, async () => {
  const plainSource = join(rootDir, 'plain-source');
  const plainOut = join(rootDir, 'plain-data');
  await writeDemoContent({ outDir: plainSource });
  await buildContent({ sourceDir: plainSource, outDir: plainOut, logger: createLogger('test', () => {}) });

  const manifest = JSON.parse(await readFile(join(plainOut, 'manifest.json'), 'utf8'));
  const { salt, bundleFile } = validateManifest(manifest);
  const key = await deriveKey(DEMO_PASSPHRASE, salt);
  const bundle = await decryptBytes(key, await readFile(join(plainOut, bundleFile)));

  assert.equal(JSON.parse(new TextDecoder().decode(bundle)).soundtrack, null);
});
