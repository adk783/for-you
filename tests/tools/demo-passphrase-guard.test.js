import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildContent } from '../../tools/lib/content-build.mjs';
import { DEMO_PASSPHRASE, writeDemoContent } from '../../tools/lib/demo-content.mjs';
import { createLogger } from '../../tools/lib/logger.mjs';

const BUILD_CLI = fileURLToPath(new URL('../../tools/build-content.mjs', import.meta.url));
const CHECK_CLI = fileURLToPath(new URL('../../tools/check-publication.mjs', import.meta.url));
const OTHER_PASSPHRASE = 'Seven lanterns above the harbour';

let rootDir;
let demoSourceDir;
let editedSourceDir;

const folder = (name) => join(rootDir, name);

function build(sourceDir, outDir, options = {}) {
  const logLines = [];
  const logger = createLogger('test', (line) => logLines.push(line));
  return buildContent({ sourceDir, outDir, logger, ...options }).then(() => logLines.map(JSON.parse));
}

function runCli(script, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [script, ...args]);
    let stderr = '';
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (exitCode) => {
      const entries = stderr.trim().split('\n').map(JSON.parse);
      resolve({ exitCode, entries, lastEntry: entries.at(-1) });
    });
  });
}

/** Changes one text only: what someone who starts from the demo folder would do first. */
async function writeEditedDemo(sourceDir, passphrase) {
  await writeDemoContent({ outDir: sourceDir });
  const contentPath = join(sourceDir, 'content.json');
  const source = JSON.parse(await readFile(contentPath, 'utf8'));
  source.places[0].photos[0].caption = 'A caption of our own.';
  await writeFile(contentPath, JSON.stringify(source));
  await writeFile(join(sourceDir, 'passphrase.txt'), passphrase);
}

before(async () => {
  rootDir = await mkdtemp(join(tmpdir(), 'demo-guard-'));
  demoSourceDir = folder('demo-source');
  editedSourceDir = folder('edited-source');
  await writeDemoContent({ outDir: demoSourceDir });
  await writeEditedDemo(editedSourceDir, DEMO_PASSPHRASE);
});
after(() => rm(rootDir, { recursive: true }));

test('the demo content can be built with the demo passphrase', async () => {
  await assert.doesNotReject(build(demoSourceDir, folder('demo-data')));
});

test('any other content is refused with the demo passphrase, and nothing is written', async () => {
  const outDir = folder('refused-data');
  await assert.rejects(build(editedSourceDir, outDir), /demo passphrase/);
  await assert.rejects(readdir(outDir), { code: 'ENOENT' });
});

test('case and punctuation do not hide the demo passphrase', async () => {
  const sourceDir = folder('disguised-source');
  await writeEditedDemo(sourceDir, `${DEMO_PASSPHRASE.toUpperCase()} !`);
  await assert.rejects(build(sourceDir, folder('disguised-data')), /demo passphrase/);
});

test('any other content is accepted with a passphrase of its own', async () => {
  const sourceDir = folder('own-passphrase-source');
  await writeEditedDemo(sourceDir, OTHER_PASSPHRASE);
  await assert.doesNotReject(build(sourceDir, folder('own-passphrase-data')));
});

test('the escape for local tests builds, with a warning that forbids publishing', async () => {
  const entries = await build(editedSourceDir, folder('local-data'), {
    isDemoPassphraseAllowed: true,
  });
  assert.ok(entries.some(({ level, msg }) => level === 'WARNING' && /never publish/i.test(msg)));
});

test('the build command refuses by default and obeys --allow-demo-passphrase', async () => {
  const args = ['--source', editedSourceDir, '--out', folder('cli-data')];
  const refused = await runCli(BUILD_CLI, args);
  assert.notEqual(refused.exitCode, 0);
  assert.equal(refused.lastEntry.level, 'ERROR');
  assert.match(refused.lastEntry.msg, /demo passphrase/);

  const allowed = await runCli(BUILD_CLI, [...args, '--allow-demo-passphrase']);
  assert.equal(allowed.exitCode, 0);
});

test('the publication check refuses data that opens with the demo passphrase', async () => {
  const outDir = folder('checked-local-data');
  await build(editedSourceDir, outDir, { isDemoPassphraseAllowed: true });
  const { exitCode, lastEntry } = await runCli(CHECK_CLI, ['--data', outDir]);
  assert.notEqual(exitCode, 0);
  assert.equal(lastEntry.level, 'ERROR');
  assert.match(lastEntry.msg, /demo passphrase.*do not publish/i);
});

test('the publication check accepts data protected by another passphrase', async () => {
  const sourceDir = folder('publishable-source');
  const outDir = folder('publishable-data');
  await writeEditedDemo(sourceDir, OTHER_PASSPHRASE);
  await build(sourceDir, outDir);
  const { exitCode, lastEntry } = await runCli(CHECK_CLI, ['--data', outDir]);
  assert.equal(exitCode, 0);
  assert.equal(lastEntry.msg, 'done');
});

test('the publication check fails when there is no build to check', async () => {
  const { exitCode, lastEntry } = await runCli(CHECK_CLI, ['--data', folder('absent-data')]);
  assert.notEqual(exitCode, 0);
  assert.match(lastEntry.msg, /manifest\.json was not found/);
});
