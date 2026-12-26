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
const MONTAGE_FILE = 'first place.mp4';

let rootDir;
let sourceDir;
let outDir;
let logLines;

async function decryptPublished() {
  const manifest = JSON.parse(await readFile(join(outDir, 'manifest.json'), 'utf8'));
  const { salt, bundleFile } = validateManifest(manifest);
  const key = await deriveKey(DEMO_PASSPHRASE, salt);
  const bundle = await decryptBytes(key, await readFile(join(outDir, bundleFile)));
  return { key, content: validateContent(JSON.parse(new TextDecoder().decode(bundle))) };
}

async function turnFirstPlaceIntoMontage() {
  const contentPath = join(sourceDir, 'content.json');
  const source = JSON.parse(await readFile(contentPath, 'utf8'));
  delete source.places[0].photos;
  source.places[0].montage = MONTAGE_FILE;
  await writeFile(contentPath, JSON.stringify(source));
  await mkdir(join(sourceDir, 'montages'));
  await run('ffmpeg', [
    '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=duration=1:size=720x1280:rate=10',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(sourceDir, 'montages', MONTAGE_FILE),
  ]);
}

before(async () => {
  if (!hasFfmpeg) {
    return;
  }
  rootDir = await mkdtemp(join(tmpdir(), 'build-montage-'));
  sourceDir = join(rootDir, 'source');
  outDir = join(rootDir, 'data');
  await writeDemoContent({ outDir: sourceDir });
  await turnFirstPlaceIntoMontage();
  logLines = [];
  const logger = createLogger('test', (line) => logLines.push(line));
  await buildContent({ sourceDir, outDir, logger, isDemoPassphraseAllowed: true });
});

after(async () => {
  if (rootDir !== undefined) {
    await rm(rootDir, { recursive: true });
  }
});

test('a place with a montage publishes that one video, at its own size', { skip }, async () => {
  const { content } = await decryptPublished();

  const [media, ...others] = content.places[0].photos;

  assert.deepEqual(others, []);
  assert.deepEqual(
    { kind: media.kind, width: media.width, height: media.height },
    { kind: 'montage', width: 720, height: 1280 },
  );
});

test('the published montage is an encrypted MP4', { skip }, async () => {
  const { key, content } = await decryptPublished();
  const { file } = content.places[0].photos[0];

  const published = await readFile(join(outDir, file));
  const decrypted = Buffer.from(await decryptBytes(key, published));

  assert.equal(decrypted.subarray(4, 8).toString('latin1'), 'ftyp');
  assert.ok(!published.includes('ftyp'));
});

test('the other places keep their photos', { skip }, async () => {
  const { content } = await decryptPublished();

  assert.ok(content.places[1].photos.every((photo) => photo.kind === 'photo'));
});
