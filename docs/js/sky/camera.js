/**
 * The camera of the sky stage: a true perspective, always at the same spot above
 * the square. Only its pitch, its yaw and its focal length change. Lengths on screen
 * are CSS pixels, lengths of the scene are metres.
 */
import { createHorizontalView } from '../core/astronomy.js';

const DEG_PER_RAD = 180 / Math.PI;

const LEVEL_TILT_DEG = 90;

/** Height of the person `figureHeightShare` speaks about. */
const PERSON_HEIGHT_METERS = 1.7;

/**
 * How the still picture behind the stage, a photograph or the map, sees the ground.
 * @typedef {Object} GroundView
 * @property {number} tiltDegrees Tilt of its camera: 0 straight down, 90 level.
 * @property {number} fieldOfViewDegrees Vertical field of view.
 * @property {{ x: number, y: number }} feet Where the couple stands, as fractions of the
 *   screen from its top left corner. Must be ground, so under the horizon.
 * @property {number} figureHeightShare Height of a person of 1.70 m on that spot, as a
 *   share of the screen height.
 */

/** Used when nothing describes the picture: the view the last camera of the map is planned for. */
export const DEFAULT_GROUND_VIEW = Object.freeze({
  tiltDegrees: 70,
  fieldOfViewDegrees: 35,
  feet: Object.freeze({ x: 0.5, y: 0.5 }),
  figureHeightShare: 0.4,
});

const SKY_VERTICAL_FIELD_DEG = 84;
/** On a wide screen the horizontal field rules instead, to keep the edges natural. */
const SKY_MAX_HORIZONTAL_FIELD_DEG = 96;

function focalFor(size, fieldDeg) {
  return size / 2 / Math.tan(fieldDeg / 2 / DEG_PER_RAD);
}

/**
 * Camera of the dance, matched to the picture behind: same pitch, same field, and
 * the couple on the given spot at the given size.
 * @param {{ width: number, height: number }} screen
 * @param {GroundView} groundView
 * @returns {{ focal: number, pitchDeg: number, feet: { right: number, forward: number, up: number } }}
 *   `feet` is where the couple stands from the camera, in metres along the ground axes.
 */
export function createCoupleShot({ width, height }, groundView) {
  const { tiltDegrees, fieldOfViewDegrees, feet, figureHeightShare } = groundView;
  const focal = focalFor(height, fieldOfViewDegrees);
  const pitchDeg = tiltDegrees - LEVEL_TILT_DEG;
  const pitch = pitchDeg / DEG_PER_RAD;
  const sine = Math.sin(pitch);
  const cosine = Math.cos(pitch);

  // Line of sight to the feet, for a depth of one metre.
  const sightRight = ((feet.x - 0.5) * width) / focal;
  const sightUp = ((0.5 - feet.y) * height) / focal;
  const sightForward = cosine - sightUp * sine;

  // Depth at which a standing person, seen from that angle, covers the wanted share.
  const depth =
    PERSON_HEIGHT_METERS * ((focal * sightForward) / (height * figureHeightShare) - sine);
  return {
    focal,
    pitchDeg,
    feet: {
      right: depth * sightRight,
      forward: depth * sightForward,
      up: depth * (sine + sightUp * cosine),
    },
  };
}

/**
 * Focal length of the planetarium.
 * @param {{ width: number, height: number }} screen
 * @returns {number} CSS pixels.
 */
export function skyFocal({ width, height }) {
  return Math.max(
    focalFor(height, SKY_VERTICAL_FIELD_DEG),
    focalFor(width, SKY_MAX_HORIZONTAL_FIELD_DEG),
  );
}

/**
 * Pitch that puts the horizon at a given height of the screen.
 * @param {{ y: number, height: number, focal: number }} options
 * @returns {number} Degrees.
 */
export function pitchForHorizonAt({ y, height, focal }) {
  return Math.atan((y - height / 2) / focal) * DEG_PER_RAD;
}

/**
 * Creates a camera, reused from frame to frame.
 * @returns {{ width: number, height: number, focal: number, view: Float32Array }}
 *   The rows of `view` are the right, up and forward axes.
 */
export function createCamera() {
  return { width: 0, height: 0, focal: 1, view: new Float32Array(9) };
}

/**
 * Aims a camera.
 * @param {object} camera Changed in place.
 * @param {{ width: number, height: number, focal: number, pitchDeg: number, azimuthDeg: number }} aim
 */
export function aimCamera(camera, { width, height, focal, pitchDeg, azimuthDeg }) {
  camera.width = width;
  camera.height = height;
  camera.focal = focal;
  createHorizontalView({ aimAltitudeDeg: pitchDeg, aimAzimuthDeg: azimuthDeg }, camera.view);
}

/**
 * Projects a direction of the sky on the screen.
 * @param {object} camera
 * @param {ArrayLike<number>} vector East, north, up.
 * @param {Float32Array|number[]} output x and y in pixels, then the depth: negative behind the camera.
 */
export function projectDirection({ width, height, focal, view }, vector, output) {
  const right = view[0] * vector[0] + view[1] * vector[1] + view[2] * vector[2];
  const up = view[3] * vector[0] + view[4] * vector[1] + view[5] * vector[2];
  const depth = view[6] * vector[0] + view[7] * vector[1] + view[8] * vector[2];
  output[0] = width / 2 + (focal * right) / depth;
  output[1] = height / 2 - (focal * up) / depth;
  output[2] = depth;
}
