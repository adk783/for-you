import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { readJsonFile, readSingleLine } from '../../../tools/lib/text-file.mjs';

const UTF8_BYTE_ORDER_MARK = '\uFEFF';
let directory;

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'text-file-'));
});
after(() => rm(directory, { recursive: true }));

async function fileWith(content) {
  const path = join(directory, 'sample.txt');
  await writeFile(path, content);
  return path;
}

test('reads one line, without the byte order mark or the line ending Windows editors add', async () => {
  const path = await fileWith(`${UTF8_BYTE_ORDER_MARK}años de lluvia\r\n`);
  assert.equal(await readSingleLine(path), 'años de lluvia');
});

test('rejects several lines', async () => {
  await assert.rejects(readSingleLine(await fileWith('one\ntwo')), /one line/);
});

test('rejects an empty file', async () => {
  await assert.rejects(readSingleLine(await fileWith(' \n')), /empty/);
});

test('rejects UTF-16, with or without a byte order mark', async () => {
  await assert.rejects(readSingleLine(await fileWith(Buffer.from('rain', 'utf16le'))), /UTF-8/);
  const withMark = Buffer.from(`${UTF8_BYTE_ORDER_MARK}rain`, 'utf16le');
  await assert.rejects(readSingleLine(await fileWith(withMark)), /UTF-8/);
});

test('rejects accented text saved in a legacy encoding', async () => {
  await assert.rejects(readSingleLine(await fileWith(Buffer.from('años', 'latin1'))), /UTF-8/);
});

test('names a missing file', async () => {
  await assert.rejects(readSingleLine(join(directory, 'absent.txt')), /absent\.txt.*not found/);
});

test('parses JSON', async () => {
  assert.deepEqual(await readJsonFile(await fileWith(`${UTF8_BYTE_ORDER_MARK}{"a": 1}`)), { a: 1 });
});

test('locates a JSON mistake without quoting the text around it', async () => {
  const path = await fileWith('{\n  "caption": "private "words" here"\n}');
  await assert.rejects(readJsonFile(path), (error) => {
    assert.match(error.message, /line 2/);
    assert.doesNotMatch(error.message, /private|words/);
    return true;
  });
});

test('never quotes the content even when the mistake cannot be located', async () => {
  await assert.rejects(readJsonFile(await fileWith('["private words",]')), (error) => {
    assert.match(error.message, /not valid JSON/);
    assert.doesNotMatch(error.message, /private/);
    return true;
  });
});
