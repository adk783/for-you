import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatDateLabel } from '../../docs/js/map/date-label.js';

test('formats an ISO date without any time zone shift', () => {
  assert.equal(formatDateLabel('2025-03-01'), '1 March 2025');
  assert.equal(formatDateLabel('2024-12-31'), '31 December 2024');
});

test('returns null for a missing or malformed date', () => {
  assert.equal(formatDateLabel(null), null);
  assert.equal(formatDateLabel('March 2025'), null);
  assert.equal(formatDateLabel('2025-13-01'), null);
});
