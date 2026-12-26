/**
 * Astronomy for a fixed observer: sidereal time, sky coordinates and the
 * stereographic projection of the visible hemisphere. Pure math, no DOM.
 *
 * Horizontal vectors use the axes [east, north, up]. Matrices are flat,
 * row-major, nine numbers, so they can multiply packed star arrays quickly.
 *
 * Precession is deliberately left out. J2000 catalog coordinates used between
 * 2024 and 2026 are off by at most 0.38 degree, which is about one pixel and a
 * half on a phone. Precession is a rigid rotation, so the error moves the whole
 * sky together: every angle between stars, planets and the Moon stays exact as
 * long as all of them use J2000 coordinates.
 */

const RAD_PER_DEG = Math.PI / 180;
const DEG_PER_TURN = 360;
const MS_PER_DAY = 86_400_000;
const UNIX_EPOCH_JULIAN_DATE = 2_440_587.5;
const J2000_JULIAN_DATE = 2_451_545;
const DAYS_PER_JULIAN_CENTURY = 36_525;
const COMPONENTS_PER_VECTOR = 3;
const COMPONENTS_PER_POINT = 2;
/** Points closer than this to the antipode of the aim have no usable projection. */
const MIN_PROJECTION_DENOMINATOR = 1e-3;

/** Coefficients of Greenwich mean sidereal time in degrees (Meeus, Astronomical Algorithms, 12.4). */
const SIDEREAL_TIME = Object.freeze({
  atEpoch: 280.46061837,
  perDay: 360.98564736629,
  perCenturySquared: 0.000387933,
});

/** Low-precision solar coordinates in degrees (Astronomical Almanac, 0.01 degree until 2050). */
const SUN = Object.freeze({
  meanLongitudeAtEpoch: 280.46,
  meanLongitudePerDay: 0.9856474,
  meanAnomalyAtEpoch: 357.528,
  meanAnomalyPerDay: 0.9856003,
  equationOfCenter: 1.915,
  equationOfCenterSecondTerm: 0.02,
  obliquityAtEpoch: 23.439,
  obliquityPerDay: -0.0000004,
});

function normalizeDegrees(angleDeg) {
  return ((angleDeg % DEG_PER_TURN) + DEG_PER_TURN) % DEG_PER_TURN;
}

/**
 * Converts an instant to a Julian date.
 * @param {Date} date
 * @returns {number} Days, UTC.
 */
export function julianDate(date) {
  return date.getTime() / MS_PER_DAY + UNIX_EPOCH_JULIAN_DATE;
}

/**
 * Greenwich mean sidereal time.
 * @param {number} julianDay Julian date, UTC (UT1 differs by less than a second).
 * @returns {number} Degrees in [0, 360).
 */
export function greenwichSiderealTimeDeg(julianDay) {
  const days = julianDay - J2000_JULIAN_DATE;
  const centuries = days / DAYS_PER_JULIAN_CENTURY;
  return normalizeDegrees(
    SIDEREAL_TIME.atEpoch +
      SIDEREAL_TIME.perDay * days +
      SIDEREAL_TIME.perCenturySquared * centuries * centuries,
  );
}

/**
 * Local mean sidereal time.
 * @param {number} julianDay Julian date, UTC.
 * @param {number} longitudeDeg East positive.
 * @returns {number} Degrees in [0, 360).
 */
export function localSiderealTimeDeg(julianDay, longitudeDeg) {
  return normalizeDegrees(greenwichSiderealTimeDeg(julianDay) + longitudeDeg);
}

/**
 * Converts equatorial coordinates to altitude and azimuth. Refraction is ignored.
 * @param {Object} options
 * @param {number} options.rightAscensionDeg
 * @param {number} options.declinationDeg
 * @param {number} options.siderealTimeDeg Local sidereal time.
 * @param {number} options.latitudeDeg
 * @returns {{ altitudeDeg: number, azimuthDeg: number }} Azimuth from north, eastward.
 */
export function equatorialToHorizontal({
  rightAscensionDeg,
  declinationDeg,
  siderealTimeDeg,
  latitudeDeg,
}) {
  const hourAngle = (siderealTimeDeg - rightAscensionDeg) * RAD_PER_DEG;
  const declination = declinationDeg * RAD_PER_DEG;
  const latitude = latitudeDeg * RAD_PER_DEG;

  const east = -Math.cos(declination) * Math.sin(hourAngle);
  const north =
    Math.sin(declination) * Math.cos(latitude) -
    Math.cos(declination) * Math.cos(hourAngle) * Math.sin(latitude);
  const up =
    Math.sin(declination) * Math.sin(latitude) +
    Math.cos(declination) * Math.cos(hourAngle) * Math.cos(latitude);

  return {
    altitudeDeg: Math.atan2(up, Math.hypot(east, north)) / RAD_PER_DEG,
    azimuthDeg: normalizeDegrees(Math.atan2(east, north) / RAD_PER_DEG),
  };
}

/**
 * Unit vector of a direction in the sky.
 * @param {{ altitudeDeg: number, azimuthDeg: number }} direction
 * @returns {[number, number, number]} East, north, up.
 */
export function horizontalToVector({ altitudeDeg, azimuthDeg }) {
  const altitude = altitudeDeg * RAD_PER_DEG;
  const azimuth = azimuthDeg * RAD_PER_DEG;
  return [
    Math.cos(altitude) * Math.sin(azimuth),
    Math.cos(altitude) * Math.cos(azimuth),
    Math.sin(altitude),
  ];
}

/**
 * Apparent position of the Sun, good to about 0.01 degree.
 * @param {number} julianDay Julian date, UTC.
 * @returns {{ rightAscensionDeg: number, declinationDeg: number }}
 */
export function sunEquatorialPosition(julianDay) {
  const days = julianDay - J2000_JULIAN_DATE;
  const anomaly = (SUN.meanAnomalyAtEpoch + SUN.meanAnomalyPerDay * days) * RAD_PER_DEG;
  const longitude =
    (SUN.meanLongitudeAtEpoch +
      SUN.meanLongitudePerDay * days +
      SUN.equationOfCenter * Math.sin(anomaly) +
      SUN.equationOfCenterSecondTerm * Math.sin(2 * anomaly)) *
    RAD_PER_DEG;
  const obliquity = (SUN.obliquityAtEpoch + SUN.obliquityPerDay * days) * RAD_PER_DEG;

  return {
    rightAscensionDeg: normalizeDegrees(
      Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude)) / RAD_PER_DEG,
    ),
    declinationDeg: Math.asin(Math.sin(obliquity) * Math.sin(longitude)) / RAD_PER_DEG,
  };
}

/**
 * View matrix of an observer aiming at a point of the sky, head upright.
 * The rows are the right, up and forward directions of the view. It stays
 * defined at the zenith, so the aim can rise there without a flip.
 * @param {{ aimAltitudeDeg: number, aimAzimuthDeg: number }} aim
 * @param {Float64Array} [output] Nine numbers, reused when given.
 * @returns {Float64Array}
 */
export function createHorizontalView(
  { aimAltitudeDeg, aimAzimuthDeg },
  output = new Float64Array(9),
) {
  const altitude = aimAltitudeDeg * RAD_PER_DEG;
  const azimuth = aimAzimuthDeg * RAD_PER_DEG;
  const sinAzimuth = Math.sin(azimuth);
  const cosAzimuth = Math.cos(azimuth);
  const sinAltitude = Math.sin(altitude);
  const cosAltitude = Math.cos(altitude);

  output[0] = cosAzimuth;
  output[1] = -sinAzimuth;
  output[2] = 0;
  output[3] = -sinAltitude * sinAzimuth;
  output[4] = -sinAltitude * cosAzimuth;
  output[5] = cosAltitude;
  output[6] = cosAltitude * sinAzimuth;
  output[7] = cosAltitude * cosAzimuth;
  output[8] = sinAltitude;
  return output;
}

/**
 * Matrix of the apparent rotation of the sky around the celestial pole.
 * @param {{ latitudeDeg: number, angleDeg: number }} options A positive angle moves time forward.
 * @param {Float64Array} [output] Nine numbers, reused when given.
 * @returns {Float64Array}
 */
export function createSkyRotation({ latitudeDeg, angleDeg }, output = new Float64Array(9)) {
  const latitude = latitudeDeg * RAD_PER_DEG;
  const angle = angleDeg * RAD_PER_DEG;
  const sinAngle = Math.sin(angle);
  const cosAngle = Math.cos(angle);
  const poleNorth = Math.cos(latitude);
  const poleUp = Math.sin(latitude);
  const remainder = 1 - cosAngle;

  // Rodrigues rotation around the pole, clockwise as seen along the axis from outside the sky.
  output[0] = cosAngle;
  output[1] = poleUp * sinAngle;
  output[2] = -poleNorth * sinAngle;
  output[3] = -poleUp * sinAngle;
  output[4] = cosAngle + poleNorth * poleNorth * remainder;
  output[5] = poleNorth * poleUp * remainder;
  output[6] = poleNorth * sinAngle;
  output[7] = poleNorth * poleUp * remainder;
  output[8] = cosAngle + poleUp * poleUp * remainder;
  return output;
}

/**
 * Multiplies packed vectors by a matrix.
 * @param {Float64Array} matrix Nine numbers, row-major.
 * @param {Float32Array|Float64Array} vectors Packed x, y, z.
 * @param {Float32Array|Float64Array} output Same length as `vectors`.
 */
export function rotateVectors(matrix, vectors, output) {
  for (let index = 0; index < vectors.length; index += COMPONENTS_PER_VECTOR) {
    const x = vectors[index];
    const y = vectors[index + 1];
    const z = vectors[index + 2];
    output[index] = matrix[0] * x + matrix[1] * y + matrix[2] * z;
    output[index + 1] = matrix[3] * x + matrix[4] * y + matrix[5] * z;
    output[index + 2] = matrix[6] * x + matrix[7] * y + matrix[8] * z;
  }
}

/**
 * Stereographic projection of packed vectors. The aim is the origin, y points up,
 * and a point at angle a from the aim lands at distance 2 tan(a / 2).
 * Points opposite to the aim get NaN.
 * @param {Float64Array} view Matrix from `createHorizontalView`.
 * @param {Float32Array|Float64Array} vectors Packed east, north, up.
 * @param {Float32Array|Float64Array} output Packed x, y.
 */
export function projectVectors(view, vectors, output) {
  let point = 0;
  for (let index = 0; index < vectors.length; index += COMPONENTS_PER_VECTOR) {
    const east = vectors[index];
    const north = vectors[index + 1];
    const up = vectors[index + 2];
    const denominator = 1 + view[6] * east + view[7] * north + view[8] * up;
    const factor = denominator > MIN_PROJECTION_DENOMINATOR ? 2 / denominator : Number.NaN;
    output[point] = factor * (view[0] * east + view[1] * north + view[2] * up);
    output[point + 1] = factor * (view[3] * east + view[4] * north + view[5] * up);
    point += COMPONENTS_PER_POINT;
  }
}
