/**
 * Builds everything the show needs, in short slices: this runs while another
 * stage is on screen, and must not freeze it.
 */
import { createHorizontalView } from '../core/astronomy.js';
import { createCoupleChoreography } from './couple/choreography.js';
import { HAZE_MAP, writeHazeRows } from './milky-way.js';
import { createPointField } from './point-field.js';
import { chooseConstellations, chooseRestAzimuthDeg } from './rest-view.js';
import { createSkyModel } from './sky-model.js';
import { SKY_PITCH_DEG } from './sky-scene.js';
import { readSkyPalette } from './star-style.js';

const GRAIN_COUNT = 26_000;
const HAZE_ROWS_PER_SLICE = 8;

/** Gives the browser the time to draw and to answer a touch. */
function breathe() {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

async function paintHazeMap() {
  const pixels = new Uint8Array(HAZE_MAP.width * HAZE_MAP.height);
  for (let row = 0; row < HAZE_MAP.height; row += HAZE_ROWS_PER_SLICE) {
    writeHazeRows(pixels, row, Math.min(HAZE_MAP.height, row + HAZE_ROWS_PER_SLICE));
    await breathe();
  }
  return pixels;
}

/**
 * Builds the data of the show.
 * @param {{ catalog: object, content: object }} options
 * @returns {Promise<{ model: object, choreography: object, azimuthDeg: number, assets: object }>}
 */
export async function createSkyAssets({ catalog, content }) {
  const { meeting, skyBodies } = content;
  const model = createSkyModel({ catalog, meeting, skyBodies });
  const azimuthDeg = chooseRestAzimuthDeg(model);
  await breathe();
  const choreography = createCoupleChoreography();
  await breathe();
  const hazePixels = await paintHazeMap();
  const field = createPointField({
    model,
    choreography,
    view: createHorizontalView({ aimAltitudeDeg: SKY_PITCH_DEG, aimAzimuthDeg: azimuthDeg }),
    grainCount: GRAIN_COUNT,
  });
  await breathe();
  return {
    model,
    choreography,
    azimuthDeg,
    assets: {
      field,
      hazePixels,
      constellations: chooseConstellations(model, azimuthDeg),
      palette: readSkyPalette(document.documentElement),
    },
  };
}
