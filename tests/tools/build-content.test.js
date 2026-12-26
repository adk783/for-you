import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import exifr from 'exifr';
import sharp from 'sharp';

import { validateContent, validateManifest } from '../../docs/js/core/content-schema.js';
import { decryptBytes, deriveKey } from '../../docs/js/core/crypto.js';
import { buildContent } from '../../tools/lib/content-build.mjs';
import { DEMO_PASSPHRASE, writeDemoContent } from '../../tools/lib/demo-content.mjs';
import { createLogger } from '../../tools/lib/logger.mjs';

const BUILD_CLI = fileURLToPath(new URL('../../tools/build-content.mjs', import.meta.url));
const MAPS_KEY = 'not-a-real-key_123';
const FOREIGN_FILES = ['stars.json', 'constellations.json', 'notes.enc'];

let rootDir;
let sourceDir;
let outDir;
let logLines;
let firstBuildFiles;

const missingSkyModuleUrl = new URL('./does-not-exist.mjs', import.meta.url);

function build(options = {}) {
  logLines = [];
  const logger = createLogger('test', (line) => logLines.push(line));
  return buildContent({ sourceDir, outDir, logger, ...options });
}

async function decryptPublishedContent() {
  const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'));
  const { salt, bundleFile } = validateManifest(manifest);
  const key = await deriveKey(DEMO_PASSPHRASE, salt);
  const bundle = await decryptBytes(key, await readFile(join(outDir, bundleFile)));
  return { key, content: validateContent(JSON.parse(new TextDecoder().decode(bundle))) };
}

function runBuildCli(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BUILD_CLI, ...args]);
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (exitCode) => resolve({ exitCode, stderr }));
  });
}

before(async () => {
  rootDir = await mkdtemp(join(tmpdir(), 'build-content-'));
  sourceDir = join(rootDir, 'source');
  outDir = join(rootDir, 'data');
  await writeDemoContent({ outDir: sourceDir });
  await writeFile(join(sourceDir, 'maps-key.txt'), `${MAPS_KEY}\r\n`);
  await build();
  firstBuildFiles = await readdir(outDir);
});
after(() => rm(rootDir, { recursive: true }));

test('publishes only a manifest, a bundle and randomly named photos', async () => {
  const photoFiles = firstBuildFiles.filter((name) => /^[0-9a-f]{32}\.enc$/.test(name));
  assert.deepEqual(
    firstBuildFiles.filter((name) => !photoFiles.includes(name)).sort(),
    ['bundle.enc', 'manifest.json'],
  );
  const { content } = await decryptPublishedContent();
  const referencedFiles = [
    content.opening.file,
    ...content.places.flatMap((place) => place.photos.map((photo) => photo.file)),
  ];
  assert.deepEqual(referencedFiles.sort(), photoFiles.sort());
});

test('the bundle carries the source texts, the Maps key and the computed meeting time', async () => {
  const source = JSON.parse(await readFile(join(sourceDir, 'content.json'), 'utf8'));
  const { content } = await decryptPublishedContent();
  const meetingPlace = content.places.at(-1);

  assert.deepEqual(content.opening.heading, source.opening.heading);
  assert.deepEqual(content.opening.focus, source.opening.focus);
  assert.deepEqual(content.opening.answerLines, source.opening.answerLines);
  assert.equal(content.mapsApiKey, MAPS_KEY);
  assert.equal(content.meeting.isoDateTimeUtc, '2023-11-25T20:50:00Z');
  assert.equal(content.meeting.localDateLabel, '25 November 2023');
  assert.equal(content.meeting.localTimeLabel, '21:50');
  assert.equal(content.meeting.latitude, meetingPlace.latitude);
  assert.equal(content.meeting.longitude, meetingPlace.longitude);
});

test('published photos are oriented WebP images without GPS, date or any other metadata', async () => {
  const source = JSON.parse(await readFile(join(sourceDir, 'content.json'), 'utf8'));
  const { key, content } = await decryptPublishedContent();
  let sourcesWithGps = 0;

  for (const [placeIndex, place] of content.places.entries()) {
    for (const [photoIndex, photo] of place.photos.entries()) {
      const sourceFile = source.places[placeIndex].photos[photoIndex].file;
      const sourceBytes = await readFile(join(sourceDir, 'photos', sourceFile));
      sourcesWithGps += (await exifr.gps(sourceBytes)) === undefined ? 0 : 1;

      const webpBytes = await decryptBytes(key, await readFile(join(outDir, photo.file)));
      const metadata = await sharp(webpBytes).metadata();
      assert.equal(metadata.format, 'webp');
      assert.deepEqual([metadata.width, metadata.height], [photo.width, photo.height]);
      assert.equal(metadata.orientation, undefined);

      // exifr cannot open WebP: any metadata left is carried over to a JPEG it can read.
      const jpegBytes = await sharp(webpBytes).keepMetadata().jpeg().toBuffer();
      assert.equal(await exifr.gps(jpegBytes), undefined);
      assert.equal(await exifr.parse(jpegBytes, ['DateTimeOriginal', 'CreateDate']), undefined);
    }
  }
  assert.ok(sourcesWithGps > 0, 'the demo photos must carry GPS for this test to mean anything');
});

test('the opening image is published at its own, larger size', async () => {
  const { key, content } = await decryptPublishedContent();
  const { file, width, height } = content.opening;
  const metadata = await sharp(await decryptBytes(key, await readFile(join(outDir, file)))).metadata();
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ['webp', width, height]);
  assert.deepEqual([width, height], [1080, 2340]);
  assert.equal(metadata.exif, undefined);
});

test('no published file contains a source text or the Maps key in clear', async () => {
  for (const name of firstBuildFiles) {
    const text = await readFile(join(outDir, name), 'latin1');
    assert.ok(!text.includes('Clara') && !text.includes(MAPS_KEY) && !text.includes('ftyp'));
  }
});

test('logs contain no passphrase, key, text or coordinates', async () => {
  await build();
  const source = JSON.parse(await readFile(join(sourceDir, 'content.json'), 'utf8'));
  const log = logLines.join('');
  const secrets = [
    DEMO_PASSPHRASE,
    MAPS_KEY,
    source.recipientName,
    source.opening.answerLines[0],
    ...source.places.flatMap((place) => [place.name, String(place.latitude)]),
  ];
  assert.ok(logLines.length >= 2);
  assert.ok(secrets.every((secret) => !log.includes(secret)));
});

test('does not report the opening image as an unused photo', async () => {
  await build();
  assert.ok(!logLines.join('').includes('not used'));
});

test('a rerun replaces its own files and leaves every other file alone', async () => {
  for (const name of FOREIGN_FILES) {
    await writeFile(join(outDir, name), 'not ours');
  }
  const before = await readdir(outDir);
  await build();
  const afterRerun = await readdir(outDir);

  assert.equal(afterRerun.length, before.length);
  const keptPhotos = afterRerun.filter((name) => /^[0-9a-f]{32}\.enc$/.test(name) && before.includes(name));
  assert.deepEqual(keptPhotos, []);
  for (const name of FOREIGN_FILES) {
    assert.equal(await readFile(join(outDir, name), 'utf8'), 'not ours');
  }
});

test('warns and uses no sky body when the sky module is missing', async () => {
  await build({ skyBodiesModuleUrl: missingSkyModuleUrl });
  const levels = logLines.map((line) => JSON.parse(line).level);
  assert.ok(levels.includes('WARNING'));
  assert.deepEqual((await decryptPublishedContent()).content.skyBodies, []);
});

test('a failed build keeps the previous one intact', async () => {
  const contentPath = join(sourceDir, 'content.json');
  const original = await readFile(contentPath, 'utf8');
  const broken = JSON.parse(original);
  broken.places[1].photos[0].file = 'absent.jpg';
  const filesBefore = await readdir(outDir);

  await writeFile(contentPath, JSON.stringify(broken));
  await assert.rejects(build({ isDemoPassphraseAllowed: true }), /absent\.jpg/);
  await writeFile(contentPath, original);

  assert.deepEqual(await readdir(outDir), filesBefore);
  await decryptPublishedContent();
});

test('the command line fails loudly, without echoing a weak passphrase', async () => {
  const passphrasePath = join(sourceDir, 'passphrase.txt');
  await writeFile(passphrasePath, 'hunter two');
  const { exitCode, stderr } = await runBuildCli(['--source', sourceDir, '--out', outDir]);
  await writeFile(passphrasePath, DEMO_PASSPHRASE);

  assert.notEqual(exitCode, 0);
  const lastEntry = JSON.parse(stderr.trim().split('\n').at(-1));
  assert.equal(lastEntry.level, 'ERROR');
  assert.match(lastEntry.msg, /4 words/);
  assert.doesNotMatch(stderr, /hunter/);
});

test('the command line explains a missing argument', async () => {
  const { exitCode, stderr } = await runBuildCli(['--source', sourceDir]);
  assert.notEqual(exitCode, 0);
  assert.match(stderr, /--out/);
});
