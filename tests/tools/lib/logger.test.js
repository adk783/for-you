import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createLogger } from '../../../tools/lib/logger.mjs';

test('writes one JSON object per line with the agreed fields', () => {
  const lines = [];
  const logger = createLogger('build-content', (line) => lines.push(line));
  logger.info('start', { photoCount: 3 });
  logger.warning('careful');
  logger.error('failed');

  assert.ok(lines.every((line) => line.endsWith('\n') && line.trim().split('\n').length === 1));
  const entries = lines.map((line) => JSON.parse(line));
  assert.deepEqual(
    entries.map((entry) => entry.level),
    ['INFO', 'WARNING', 'ERROR'],
  );
  assert.equal(new Date(entries[0].ts).toISOString(), entries[0].ts);
  assert.equal(entries[0].module, 'build-content');
  assert.equal(entries[0].msg, 'start');
  assert.deepEqual(entries[0].ctx, { photoCount: 3 });
  assert.deepEqual(entries[1].ctx, {});
});
