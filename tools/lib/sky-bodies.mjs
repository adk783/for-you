/**
 * Moon and naked-eye planets above the horizon at a given place and instant.
 */
import { Body, Equator, Horizon, Illumination, Observer } from 'astronomy-engine';

const NAKED_EYE_BODIES = [
  Body.Moon,
  Body.Mercury,
  Body.Venus,
  Body.Mars,
  Body.Jupiter,
  Body.Saturn,
];
const SEA_LEVEL_METERS = 0;
const MAX_LATITUDE_DEG = 90;
const MAX_LONGITUDE_DEG = 180;
const COORDINATE_DECIMALS = 4;
const MAGNITUDE_DECIMALS = 1;

function roundTo(value, decimals) {
  return Number(value.toFixed(decimals));
}

function assertInRange(value, limit, label) {
  if (!Number.isFinite(value) || Math.abs(value) > limit) {
    throw new RangeError(`Invalid ${label}: ${value}`);
  }
}

function parseInstant(isoDateTimeUtc) {
  const date = new Date(isoDateTimeUtc);
  if (Number.isNaN(date.getTime())) {
    throw new RangeError(`Invalid date and time: ${isoDateTimeUtc}`);
  }
  return date;
}

function isAboveHorizon(body, date, observer) {
  const ofDate = Equator(body, date, observer, true, true);
  return Horizon(date, observer, ofDate.ra, ofDate.dec).altitude > 0;
}

function describeBody(body, date, observer) {
  // J2000, like the star catalog, so the body sits exactly right among the stars.
  const position = Equator(body, date, observer, false, true);
  return {
    name: body,
    rightAscensionHours: roundTo(position.ra, COORDINATE_DECIMALS),
    declinationDeg: roundTo(position.dec, COORDINATE_DECIMALS),
    magnitude: roundTo(Illumination(body, date).mag, MAGNITUDE_DECIMALS),
  };
}

/**
 * Computes the Moon and the naked-eye planets visible above the horizon.
 * @param {{ isoDateTimeUtc: string, latitude: number, longitude: number }} observation
 * @returns {Array<{ name: string, rightAscensionHours: number, declinationDeg: number, magnitude: number }>}
 *   SkyBody[] of SPEC.md section 4.3, topocentric J2000 coordinates.
 * @throws {RangeError} When the date or the coordinates are invalid.
 */
export function computeSkyBodies({ isoDateTimeUtc, latitude, longitude }) {
  const date = parseInstant(isoDateTimeUtc);
  assertInRange(latitude, MAX_LATITUDE_DEG, 'latitude');
  assertInRange(longitude, MAX_LONGITUDE_DEG, 'longitude');

  const observer = new Observer(latitude, longitude, SEA_LEVEL_METERS);
  return NAKED_EYE_BODIES.filter((body) => isAboveHorizon(body, date, observer)).map((body) =>
    describeBody(body, date, observer),
  );
}
