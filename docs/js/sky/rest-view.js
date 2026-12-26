/**
 * Composes the view of the planetarium: the side of the sky that holds the
 * brightest stars that night, and the few constellations drawn on it.
 */
import { horizontalToVector } from '../core/astronomy.js';

const RAD_PER_DEG = Math.PI / 180;
const AZIMUTH_STEP_DEG = 5;
const DEFAULT_AZIMUTH_DEG = 180;
/** The window that must be well filled: what a portrait screen shows. */
const WINDOW_HALF_WIDTH_DEG = 24;
const WINDOW_MIN_ALTITUDE_DEG = 14;
const WINDOW_MAX_ALTITUDE_DEG = 75;
const FAINTEST_LANDMARK_MAGNITUDE = 3;

const MAX_CONSTELLATIONS = 5;
/** Rank 1 constellations are the ones people know. */
const WELL_KNOWN_RANK = 1;
const CONSTELLATION_AIM_ALTITUDE_DEG = 38;
/** Sine of the lowest altitude at which a whole figure is still clear of the haze. */
const FIGURE_MIN_ALTITUDE_SINE = 0.1;

function listLandmarks(model) {
  const landmarks = [];
  for (let index = 0; index < model.count; index += 1) {
    const magnitude = model.magnitudes[index];
    const [east, north, up] = model.vectors.subarray(index * 3, index * 3 + 3);
    const altitudeDeg = Math.asin(up) / RAD_PER_DEG;
    const isUseful =
      magnitude < FAINTEST_LANDMARK_MAGNITUDE &&
      altitudeDeg > WINDOW_MIN_ALTITUDE_DEG &&
      altitudeDeg < WINDOW_MAX_ALTITUDE_DEG;
    if (isUseful) {
      landmarks.push({
        azimuthDeg: Math.atan2(east, north) / RAD_PER_DEG,
        weight: FAINTEST_LANDMARK_MAGNITUDE - Math.max(0, magnitude),
      });
    }
  }
  return landmarks;
}

function scoreAzimuth(landmarks, azimuthDeg) {
  return landmarks.reduce((score, landmark) => {
    const distance = Math.abs(((landmark.azimuthDeg - azimuthDeg + 540) % 360) - 180);
    return score + landmark.weight * Math.max(0, 1 - (distance / WINDOW_HALF_WIDTH_DEG) ** 2);
  }, 0);
}

/**
 * Picks the direction the camera faces during the whole stage.
 * @param {import('./sky-model.js').SkyModel} model
 * @returns {number} Azimuth in degrees.
 */
export function chooseRestAzimuthDeg(model) {
  const landmarks = listLandmarks(model);
  let best = DEFAULT_AZIMUTH_DEG;
  let bestScore = 0;
  for (let azimuthDeg = 0; azimuthDeg < 360; azimuthDeg += AZIMUTH_STEP_DEG) {
    const score = scoreAzimuth(landmarks, azimuthDeg);
    if (score > bestScore) {
      best = azimuthDeg;
      bestScore = score;
    }
  }
  return best;
}

function isWholeFigureUp({ segments }) {
  for (let index = 2; index < segments.length; index += 3) {
    if (segments[index] < FIGURE_MIN_ALTITUDE_SINE) {
      return false;
    }
  }
  return true;
}

/**
 * Picks the well-known constellations closest to the view.
 * @param {import('./sky-model.js').SkyModel} model
 * @param {number} azimuthDeg Direction of the camera.
 * @returns {Array<object>} At most five constellations of the model.
 */
export function chooseConstellations(model, azimuthDeg) {
  const aim = horizontalToVector({ altitudeDeg: CONSTELLATION_AIM_ALTITUDE_DEG, azimuthDeg });
  const closeness = ({ labelVector }) =>
    labelVector[0] * aim[0] + labelVector[1] * aim[1] + labelVector[2] * aim[2];
  return model.constellations
    .filter((constellation) => constellation.rank === WELL_KNOWN_RANK)
    .filter(isWholeFigureUp)
    .sort((a, b) => closeness(b) - closeness(a))
    .slice(0, MAX_CONSTELLATIONS);
}
