import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatLocalLabels, localDateTimeToUtc } from '../../../tools/lib/time-zone.mjs';

const CONVERSIONS = [
  ['winter time', '2024-03-14T21:30', 'Europe/Ljubljana', '2024-03-14T20:30:00Z'],
  ['summer time', '2024-09-21T21:40', 'Europe/Ljubljana', '2024-09-21T19:40:00Z'],
  ['the minute before spring forward', '2024-03-31T01:59', 'Europe/Ljubljana', '2024-03-31T00:59:00Z'],
  ['the minute after spring forward', '2024-03-31T03:00', 'Europe/Ljubljana', '2024-03-31T01:00:00Z'],
  ['the day clocks go back, after the change', '2024-10-27T03:00', 'Europe/Ljubljana', '2024-10-27T02:00:00Z'],
  ['a zone behind UTC, crossing midnight', '2024-12-31T20:15', 'America/New_York', '2025-01-01T01:15:00Z'],
  ['a zone with a 45 minute offset', '2024-06-01T12:00', 'Asia/Kathmandu', '2024-06-01T06:15:00Z'],
  ['a space instead of T', '2024-03-14 21:30', 'Europe/Ljubljana', '2024-03-14T20:30:00Z'],
];

for (const [title, local, timeZone, expected] of CONVERSIONS) {
  test(`localDateTimeToUtc converts ${title}`, () => {
    assert.equal(localDateTimeToUtc(local, timeZone), expected);
  });
}

test('localDateTimeToUtc takes the first occurrence of an hour that happens twice', () => {
  assert.equal(localDateTimeToUtc('2024-10-27T02:30', 'Europe/Ljubljana'), '2024-10-27T00:30:00Z');
});

const REJECTIONS = [
  ['a time skipped by daylight saving', '2024-03-31T02:30', 'Europe/Ljubljana', /does not exist/],
  ['an impossible date', '2024-02-30T10:00', 'Europe/Ljubljana', /real date/],
  ['an impossible hour', '2024-02-20T24:10', 'Europe/Ljubljana', /real date/],
  ['another date format', '14/03/2024 21:30', 'Europe/Ljubljana', /YYYY-MM-DDTHH:MM/],
  ['a value that is not text', 20240314, 'Europe/Ljubljana', /YYYY-MM-DDTHH:MM/],
  ['an unknown time zone', '2024-03-14T21:30', 'Europe/Nowhere', /time zone/],
];

for (const [title, local, timeZone, expectedMessage] of REJECTIONS) {
  test(`localDateTimeToUtc rejects ${title}`, () => {
    assert.throws(() => localDateTimeToUtc(local, timeZone), expectedMessage);
  });
}

test('formatLocalLabels keeps the local date and time as written', () => {
  assert.deepEqual(formatLocalLabels('2024-03-04T21:30'), {
    localDateLabel: '4 March 2024',
    localTimeLabel: '21:30',
  });
});
