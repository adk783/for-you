import assert from 'node:assert/strict';
import { test } from 'node:test';

import * as Engine from 'astronomy-engine';

import {
  createHorizontalView,
  createSkyRotation,
  equatorialToHorizontal,
  greenwichSiderealTimeDeg,
  horizontalToVector,
  julianDate,
  localSiderealTimeDeg,
  projectVectors,
  rotateVectors,
  sunEquatorialPosition,
} from '../../docs/js/core/astronomy.js';

/** Our sidereal time is mean, the reference is apparent: nutation accounts for up to 0.005 degree. */
const SAME_EPOCH_TOLERANCE_DEG = 0.02;
/** J2000 coordinates used without precession: at most 0.38 degree by the end of 2026. */
const CATALOG_EPOCH_TOLERANCE_DEG = 0.4;
const SUN_TOLERANCE_DEG = 0.02;
const VECTOR_TOLERANCE = 1e-9;
const FAR_AWAY_LIGHT_YEARS = 1000;
const DEG_PER_HOUR = 15;

const INSTANTS = [
  '2024-03-14T20:30:00Z',
  '2023-11-25T20:50:00Z',
  '2025-12-31T23:59:59Z',
  '2026-07-02T02:15:00Z',
];
const PLACES = [
  { name: 'Ljubljana', latitude: 46.0499, longitude: 14.5086 },
  { name: 'Lisbon', latitude: 38.7223, longitude: -9.1393 },
  { name: 'Quito', latitude: -0.1807, longitude: -78.4678 },
  { name: 'Hobart', latitude: -42.8821, longitude: 147.3272 },
];
const STARS = [
  { name: 'Polaris', rightAscensionDeg: 37.9546, declinationDeg: 89.2641 },
  { name: 'Vega', rightAscensionDeg: 279.2347, declinationDeg: 38.7837 },
  { name: 'Deneb', rightAscensionDeg: 310.358, declinationDeg: 45.2803 },
  { name: 'Sirius', rightAscensionDeg: 101.2872, declinationDeg: -16.7161 },
  { name: 'Canopus', rightAscensionDeg: 95.988, declinationDeg: -52.6957 },
];

function angularDistanceDeg(first, second) {
  const a = horizontalToVector(first);
  const b = horizontalToVector(second);
  const chord = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return (2 * Math.asin(chord / 2) * 180) / Math.PI;
}

function forEachObservation(check) {
  for (const instant of INSTANTS) {
    for (const place of PLACES) {
      check(new Date(instant), place, `${instant} at ${place.name}`);
    }
  }
}

function computeHorizontal(star, date, place) {
  return equatorialToHorizontal({
    ...star,
    siderealTimeDeg: localSiderealTimeDeg(julianDate(date), place.longitude),
    latitudeDeg: place.latitude,
  });
}

function referenceStar(star, date, place) {
  const observer = new Engine.Observer(place.latitude, place.longitude, 0);
  Engine.DefineStar(
    Engine.Body.Star1,
    star.rightAscensionDeg / DEG_PER_HOUR,
    star.declinationDeg,
    FAR_AWAY_LIGHT_YEARS,
  );
  const ofDate = Engine.Equator(Engine.Body.Star1, date, observer, true, true);
  const horizontal = Engine.Horizon(date, observer, ofDate.ra, ofDate.dec);
  return {
    ofDate: { rightAscensionDeg: ofDate.ra * DEG_PER_HOUR, declinationDeg: ofDate.dec },
    horizontal: { altitudeDeg: horizontal.altitude, azimuthDeg: horizontal.azimuth },
  };
}

test('julianDate matches the J2000 epoch', () => {
  assert.equal(julianDate(new Date('2000-01-01T12:00:00Z')), 2451545);
});

test('Greenwich sidereal time matches astronomy-engine', () => {
  for (const instant of INSTANTS) {
    const date = new Date(instant);
    const expected = Engine.SiderealTime(date) * DEG_PER_HOUR;
    const difference = Math.abs(greenwichSiderealTimeDeg(julianDate(date)) - expected);
    assert.ok(Math.min(difference, 360 - difference) < SAME_EPOCH_TOLERANCE_DEG, instant);
  }
});

test('coordinates of date convert to the same altitude and azimuth as astronomy-engine', () => {
  forEachObservation((date, place, label) => {
    for (const star of STARS) {
      const reference = referenceStar(star, date, place);
      const actual = computeHorizontal(reference.ofDate, date, place);
      const error = angularDistanceDeg(actual, reference.horizontal);
      assert.ok(error < SAME_EPOCH_TOLERANCE_DEG, `${star.name}, ${label}: ${error}`);
    }
  });
});

test('catalog coordinates without precession stay within the stated error', () => {
  forEachObservation((date, place, label) => {
    for (const star of STARS) {
      const reference = referenceStar(star, date, place);
      const error = angularDistanceDeg(computeHorizontal(star, date, place), reference.horizontal);
      assert.ok(error < CATALOG_EPOCH_TOLERANCE_DEG, `${star.name}, ${label}: ${error}`);
    }
  });
});

test('the position of the Sun matches astronomy-engine', () => {
  forEachObservation((date, place, label) => {
    const observer = new Engine.Observer(place.latitude, place.longitude, 0);
    const expected = Engine.Equator(Engine.Body.Sun, date, observer, true, true);
    const actual = sunEquatorialPosition(julianDate(date));
    const error = angularDistanceDeg(
      { altitudeDeg: actual.declinationDeg, azimuthDeg: actual.rightAscensionDeg },
      { altitudeDeg: expected.dec, azimuthDeg: expected.ra * DEG_PER_HOUR },
    );
    assert.ok(error < SUN_TOLERANCE_DEG, `${label}: ${error}`);
  });
});

function projectOne(view, horizontal) {
  const output = new Float64Array(2);
  projectVectors(view, Float64Array.from(horizontalToVector(horizontal)), output);
  return { x: output[0], y: output[1] };
}

test('the aim point projects to the origin and distances follow 2 tan(angle / 2)', () => {
  const view = createHorizontalView({ aimAltitudeDeg: 35, aimAzimuthDeg: 180 });
  const center = projectOne(view, { altitudeDeg: 35, azimuthDeg: 180 });
  assert.ok(Math.hypot(center.x, center.y) < VECTOR_TOLERANCE);

  const horizon = projectOne(view, { altitudeDeg: 0, azimuthDeg: 180 });
  assert.ok(Math.abs(horizon.x) < VECTOR_TOLERANCE);
  assert.ok(Math.abs(horizon.y + 2 * Math.tan((35 * Math.PI) / 360)) < VECTOR_TOLERANCE);
});

test('looking up while facing south puts north at the top and east on the left', () => {
  const view = createHorizontalView({ aimAltitudeDeg: 90, aimAzimuthDeg: 180 });
  assert.ok(projectOne(view, { altitudeDeg: 0, azimuthDeg: 0 }).y > 1.99);
  assert.ok(projectOne(view, { altitudeDeg: 0, azimuthDeg: 90 }).x < -1.99);
  assert.ok(projectOne(view, { altitudeDeg: 0, azimuthDeg: 270 }).x > 1.99);
});

test('a point opposite to the aim has no projection', () => {
  const view = createHorizontalView({ aimAltitudeDeg: 90, aimAzimuthDeg: 180 });
  assert.ok(Number.isNaN(projectOne(view, { altitudeDeg: -90, azimuthDeg: 0 }).x));
});

test('rotating the sky equals waiting: same result as a later sidereal time', () => {
  const turnDeg = 72;
  for (const place of PLACES) {
    for (const star of STARS) {
      const now = equatorialToHorizontal({
        ...star,
        siderealTimeDeg: 308,
        latitudeDeg: place.latitude,
      });
      const later = equatorialToHorizontal({
        ...star,
        siderealTimeDeg: 308 + turnDeg,
        latitudeDeg: place.latitude,
      });
      const rotated = new Float64Array(3);
      rotateVectors(
        createSkyRotation({ latitudeDeg: place.latitude, angleDeg: turnDeg }),
        Float64Array.from(horizontalToVector(now)),
        rotated,
      );
      horizontalToVector(later).forEach((component, axis) => {
        assert.ok(Math.abs(component - rotated[axis]) < VECTOR_TOLERANCE, star.name);
      });
    }
  }
});
