/**
 * The Milky Way, generated: a density in galactic coordinates, from which come
 * both the haze (a small brightness map) and the grains (very faint points).
 * Its shape is a model, not a photograph. Its place in the sky is the real one.
 */
import { mix, smoothstep } from './easing.js';
import { createFractalNoise, createRandom } from './noise.js';

const RAD_PER_DEG = Math.PI / 180;
const GRAIN_SEED = 20;
const BYTE_MAX = 255;

/** The band is wide and bright toward the centre of the galaxy, thin and pale away from it. */
const BAND = Object.freeze({ thinWidthDeg: 6.5, wideWidthDeg: 11, paleBrightness: 0.62 });
/** Star clouds that stand out along the band, by galactic longitude. */
const STAR_CLOUDS = [
  { longitudeDeg: 75, widthDeg: 20, brightness: 0.25 },
  { longitudeDeg: 125, widthDeg: 18, brightness: 0.12 },
];
const CLOUD_SCALE = 8;
const CLOUD_CONTRAST = 1.15;
/** Clouds and dust are stretched along the band: their noise is squeezed across it. */
const ACROSS_SQUEEZE = 1.6;
/** Dark dust that splits the band lengthwise. */
const DUST = Object.freeze({
  scale: 6,
  latitudeDeg: 0.8,
  widthDeg: 3.4,
  thinStrength: 0.62,
  wideStrength: 0.9,
  from: 0.42,
  to: 0.66,
});

/** Under this strength the band is invisible: no need to compute its clouds. */
const FAINTEST_BAND = 0.006;
/** Share of the grains spread over the whole sky, for the faint stars away from the band. */
const SCATTERED_GRAIN_SHARE = 0.32;

/** Size of the brightness map: the full circle of longitudes, a band of latitudes. */
export const HAZE_MAP = Object.freeze({ width: 1024, height: 180, latitudeLimitDeg: 32 });

const BAND_LIMIT_SINE = Math.sin(HAZE_MAP.latitudeLimitDeg * RAD_PER_DEG);

const cloudNoise = createFractalNoise({ seed: 41, octaves: 5 });
const dustNoise = createFractalNoise({ seed: 97, octaves: 5 });

function angularDistanceDeg(first, second) {
  return Math.abs(((first - second + 540) % 360) - 180);
}

function gaussian(distance, width) {
  return Math.exp(-0.5 * (distance / width) ** 2);
}

function sumStarClouds(longitudeDeg) {
  return STAR_CLOUDS.reduce(
    (sum, cloud) =>
      sum +
      cloud.brightness *
        gaussian(angularDistanceDeg(longitudeDeg, cloud.longitudeDeg), cloud.widthDeg),
    0,
  );
}

/**
 * Brightness of the Milky Way in one direction.
 * @param {number} longitudeDeg Galactic longitude.
 * @param {number} latitudeDeg Galactic latitude.
 * @returns {number} 0 to 1.
 */
export function milkyWayDensity(longitudeDeg, latitudeDeg) {
  const longitude = longitudeDeg * RAD_PER_DEG;
  const centrality = ((1 + Math.cos(longitude)) / 2) ** 2;
  const bandWidth = mix(BAND.thinWidthDeg, BAND.wideWidthDeg, centrality);
  const band = gaussian(latitudeDeg, bandWidth);
  if (band < FAINTEST_BAND) {
    return 0;
  }
  const latitude = latitudeDeg * RAD_PER_DEG;
  const x = Math.cos(latitude) * Math.cos(longitude);
  const y = Math.cos(latitude) * Math.sin(longitude);
  const z = Math.sin(latitude) * ACROSS_SQUEEZE;
  const brightness = mix(BAND.paleBrightness, 1, centrality) + sumStarClouds(longitudeDeg);

  const cloud = cloudNoise(x * CLOUD_SCALE, y * CLOUD_SCALE, z * CLOUD_SCALE);
  const patchiness = Math.max(0, 1 + CLOUD_CONTRAST * 2 * (cloud - 0.5));

  const dustiness = smoothstep(
    DUST.from,
    DUST.to,
    dustNoise(x * DUST.scale, y * DUST.scale, z * DUST.scale),
  );
  const dust =
    dustiness *
    gaussian(latitudeDeg - DUST.latitudeDeg, DUST.widthDeg) *
    mix(DUST.thinStrength, DUST.wideStrength, centrality);

  return Math.min(1, band * brightness * patchiness * (1 - dust));
}

/**
 * Scatters the grains: most follow the density, the others fill the whole sky.
 * @param {number} count
 * @returns {Float32Array} Packed unit vectors in galactic axes: centre, longitude 90, north pole.
 */
export function createMilkyWayGrains(count) {
  const random = createRandom(GRAIN_SEED);
  const directions = new Float32Array(count * 3);
  const scatteredCount = Math.round(count * SCATTERED_GRAIN_SHARE);
  for (let accepted = 0; accepted < count; ) {
    const isScattered = accepted < scatteredCount;
    const longitudeDeg = random() * 360;
    const z = (random() * 2 - 1) * (isScattered ? 1 : BAND_LIMIT_SINE);
    if (!isScattered && random() > milkyWayDensity(longitudeDeg, Math.asin(z) / RAD_PER_DEG)) {
      continue;
    }
    const ring = Math.sqrt(1 - z * z);
    directions[accepted * 3] = ring * Math.cos(longitudeDeg * RAD_PER_DEG);
    directions[accepted * 3 + 1] = ring * Math.sin(longitudeDeg * RAD_PER_DEG);
    directions[accepted * 3 + 2] = z;
    accepted += 1;
  }
  return directions;
}

/**
 * Fills a range of rows of the brightness map, one byte per texel, south first.
 * @param {Uint8Array} pixels
 * @param {number} fromRow
 * @param {number} toRow Excluded.
 */
export function writeHazeRows(pixels, fromRow, toRow) {
  const { width, height, latitudeLimitDeg } = HAZE_MAP;
  for (let row = fromRow; row < toRow; row += 1) {
    const latitudeDeg = ((row + 0.5) / height) * 2 * latitudeLimitDeg - latitudeLimitDeg;
    for (let column = 0; column < width; column += 1) {
      const density = milkyWayDensity(((column + 0.5) / width) * 360, latitudeDeg);
      pixels[row * width + column] = Math.round(density * BYTE_MAX);
    }
  }
}
