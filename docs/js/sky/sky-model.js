/**
 * The sky of one place and instant, as packed arrays ready for the renderer.
 * Pure data, no DOM. Vectors are [east, north, up] at the meeting time.
 */
import {
  equatorialToHorizontal,
  horizontalToVector,
  julianDate,
  localSiderealTimeDeg,
  sunEquatorialPosition,
} from '../core/astronomy.js';

const DEG_PER_HOUR = 15;
const MOON_NAME = 'Moon';
/** The catalog only holds the colour of its brightest stars. */
const NEUTRAL_COLOR_INDEX = 0.3;
const PLANET_COLOR_INDEX = Object.freeze({
  Mercury: 0.9,
  Venus: 0.6,
  Mars: 1.5,
  Jupiter: 0.75,
  Saturn: 0.95,
});
/** Only stars brighter than this can take the accent colour. */
const ACCENT_MAGNITUDE_LIMIT = 2.2;

/** Galactic axes in J2000 coordinates: the centre, longitude 90 degrees, the north pole. */
const GALACTIC_AXES = [
  { rightAscensionDeg: 266.405, declinationDeg: -28.936 },
  { rightAscensionDeg: 318.004, declinationDeg: 48.33 },
  { rightAscensionDeg: 192.859, declinationDeg: 27.128 },
];

function createObserver(meeting) {
  const julianDay = julianDate(new Date(meeting.isoDateTimeUtc));
  const siderealTimeDeg = localSiderealTimeDeg(julianDay, meeting.longitude);
  return {
    julianDay,
    toVector: (rightAscensionDeg, declinationDeg) =>
      horizontalToVector(
        equatorialToHorizontal({
          rightAscensionDeg,
          declinationDeg,
          siderealTimeDeg,
          latitudeDeg: meeting.latitude,
        }),
      ),
  };
}

function bodyVector(body, observer) {
  return observer.toVector(body.rightAscensionHours * DEG_PER_HOUR, body.declinationDeg);
}

function listStars(stars, observer) {
  return stars.magnitudes.map((magnitude, index) => ({
    vector: observer.toVector(stars.positions[index * 2], stars.positions[index * 2 + 1]),
    magnitude,
    colorIndex: stars.colorIndices[index] ?? NEUTRAL_COLOR_INDEX,
    isFixedStar: true,
  }));
}

function listPlanets(skyBodies, observer) {
  return skyBodies
    .filter((body) => body.name !== MOON_NAME)
    .map((body) => ({
      name: body.name,
      vector: bodyVector(body, observer),
      magnitude: body.magnitude,
      colorIndex: PLANET_COLOR_INDEX[body.name] ?? NEUTRAL_COLOR_INDEX,
      isFixedStar: false,
    }));
}

function findMoon(skyBodies, observer) {
  const moon = skyBodies.find((body) => body.name === MOON_NAME);
  if (moon === undefined) {
    return null;
  }
  const sun = sunEquatorialPosition(observer.julianDay);
  return {
    vector: bodyVector(moon, observer),
    sunVector: observer.toVector(sun.rightAscensionDeg, sun.declinationDeg),
  };
}

function listSegments(lines, observer) {
  const components = [];
  for (const line of lines) {
    for (let index = 2; index < line.length; index += 2) {
      components.push(
        ...observer.toVector(line[index - 2], line[index - 1]),
        ...observer.toVector(line[index], line[index + 1]),
      );
    }
  }
  return Float32Array.from(components);
}

/**
 * @typedef {Object} SkyModel
 * @property {number} latitudeDeg
 * @property {number} count Number of stars and planets of the whole sphere, brightest first.
 * @property {Float32Array} vectors Three components each.
 * @property {Float32Array} magnitudes
 * @property {Float32Array} colorIndices B-V index.
 * @property {Uint8Array} fixedStarFlags 1 for a real star, 0 for a planet.
 * @property {{ vector: number[], sunVector: number[] }|null} moon Null when the Moon is down.
 * @property {Array<{ name: string, vector: number[] }>} planets
 * @property {Array<{ name: string, rank: number, labelVector: number[], segments: Float32Array }>} constellations
 *   Six components per segment.
 * @property {Float32Array} galacticAxes Matrix, row-major: turns a vector into galactic axes.
 */

/**
 * Builds the sky model.
 * @param {Object} options
 * @param {{ stars: object, constellations: Array<object> }} options.catalog
 * @param {object} options.meeting Meeting of the content schema.
 * @param {Array<object>} options.skyBodies SkyBody[] of the content schema.
 * @returns {SkyModel}
 */
export function createSkyModel({ catalog, meeting, skyBodies }) {
  const observer = createObserver(meeting);
  const planets = listPlanets(skyBodies, observer);
  const points = [...listStars(catalog.stars, observer), ...planets].sort(
    (a, b) => a.magnitude - b.magnitude,
  );

  return {
    latitudeDeg: meeting.latitude,
    count: points.length,
    vectors: Float32Array.from(points.flatMap((point) => point.vector)),
    magnitudes: Float32Array.from(points, (point) => point.magnitude),
    colorIndices: Float32Array.from(points, (point) => point.colorIndex),
    fixedStarFlags: Uint8Array.from(points, (point) => Number(point.isFixedStar)),
    moon: findMoon(skyBodies, observer),
    planets: planets.map(({ name, vector }) => ({ name, vector })),
    constellations: catalog.constellations.map(({ name, rank, label, lines }) => ({
      name,
      rank,
      labelVector: observer.toVector(...label),
      segments: listSegments(lines, observer),
    })),
    galacticAxes: Float32Array.from(
      GALACTIC_AXES.flatMap((axis) =>
        observer.toVector(axis.rightAscensionDeg, axis.declinationDeg),
      ),
    ),
  };
}

/**
 * Picks the star that takes the accent colour: the brightest one that suits the
 * final view. Stars are sorted brightest first.
 * @param {SkyModel} model
 * @param {(index: number) => boolean} isWellPlaced Tells whether a star suits the final composition.
 * @returns {number} Index in the model, or -1 when no star qualifies.
 */
export function chooseAccentStar(model, isWellPlaced) {
  return model.fixedStarFlags.findIndex(
    (flag, index) =>
      flag === 1 && model.magnitudes[index] < ACCENT_MAGNITUDE_LIMIT && isWellPlaced(index),
  );
}
