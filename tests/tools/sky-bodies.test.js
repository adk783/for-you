import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  equatorialToHorizontal,
  julianDate,
  localSiderealTimeDeg,
} from '../../docs/js/core/astronomy.js';
import { computeSkyBodies } from '../../tools/lib/sky-bodies.mjs';

const LJUBLJANA = { latitude: 46.0499, longitude: 14.5086 };
const EVENING = { isoDateTimeUtc: '2023-11-25T20:50:00Z', ...LJUBLJANA };
const DEG_PER_HOUR = 15;

test('lists the Moon, Jupiter and Saturn on the evening of 25 November 2023 in Ljubljana', () => {
  const names = computeSkyBodies(EVENING).map((body) => body.name);
  assert.deepEqual(names, ['Moon', 'Jupiter', 'Saturn']);
});

/** Expected values derived from the JPL approximate Keplerian elements, not from astronomy-engine. */
test('returns the SkyBody schema with J2000 coordinates', () => {
  const saturn = computeSkyBodies(EVENING).find((body) => body.name === 'Saturn');
  assert.deepEqual(Object.keys(saturn).sort(), [
    'declinationDeg',
    'magnitude',
    'name',
    'rightAscensionHours',
  ]);
  assert.ok(Math.abs(saturn.rightAscensionHours - 22.22) < 0.05);
  assert.ok(Math.abs(saturn.declinationDeg + 12.8) < 0.3);
  assert.ok(Math.abs(saturn.magnitude - 0.85) < 0.3);
});

test('only returns bodies above the horizon', () => {
  const siderealTimeDeg = localSiderealTimeDeg(
    julianDate(new Date(EVENING.isoDateTimeUtc)),
    LJUBLJANA.longitude,
  );
  for (const body of computeSkyBodies(EVENING)) {
    const { altitudeDeg } = equatorialToHorizontal({
      rightAscensionDeg: body.rightAscensionHours * DEG_PER_HOUR,
      declinationDeg: body.declinationDeg,
      siderealTimeDeg,
      latitudeDeg: LJUBLJANA.latitude,
    });
    assert.ok(altitudeDeg > -0.5, body.name);
  }
});

test('rejects an invalid date and invalid coordinates', () => {
  assert.throws(() => computeSkyBodies({ ...EVENING, isoDateTimeUtc: 'yesterday' }), RangeError);
  assert.throws(() => computeSkyBodies({ ...EVENING, latitude: 120 }), RangeError);
  assert.throws(() => computeSkyBodies({ ...EVENING, longitude: Number.NaN }), RangeError);
});
