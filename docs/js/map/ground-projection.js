/**
 * Pinhole camera over a ground plane, with the same camera model as the 3D map
 * (centre, range, tilt, heading), so both maps share their presets and their pacing.
 * Reuses its own state: nothing is allocated while projecting.
 */
import { RADIANS_PER_DEGREE } from './geography.js';

/** Vertical field of view in degrees. Same as the default of the Google 3D map. */
export const FIELD_OF_VIEW_DEG = 35;

const NEAR_PLANE_METERS = 1;
const STRAIGHT_DOWN_EPSILON = 1e-6;

/**
 * @typedef {Object} GroundCamera
 * @property {number} east     Point the camera looks at, metres.
 * @property {number} north
 * @property {number} up
 * @property {number} range    Distance from that point to the eye, metres.
 * @property {number} tilt     0 looks straight down, 90 at the horizon, more looks at the sky.
 * @property {number} heading  Degrees clockwise from north.
 */

/** Creates a projection. Call update() before projecting. */
export function createGroundProjection() {
  let sinHeading = 0;
  let cosHeading = 1;
  let sinTilt = 0;
  let cosTilt = 1;
  let eyeEast = 0;
  let eyeNorth = 0;
  let eyeUp = 0;
  let focalLength = 1;
  let centerX = 0;
  let centerY = 0;

  function depthOf(east, north, up) {
    const forward = east * sinHeading + north * cosHeading;
    return forward * sinTilt - up * cosTilt;
  }

  function rightOf(east, north) {
    return east * cosHeading - north * sinHeading;
  }

  function upwardOf(east, north, up) {
    return (east * sinHeading + north * cosHeading) * cosTilt + up * sinTilt;
  }

  return {
    /**
     * Places the camera.
     * @param {GroundCamera} camera
     * @param {{ width: number, height: number }} viewport
     */
    update(camera, viewport) {
      sinHeading = Math.sin(camera.heading * RADIANS_PER_DEGREE);
      cosHeading = Math.cos(camera.heading * RADIANS_PER_DEGREE);
      sinTilt = Math.sin(camera.tilt * RADIANS_PER_DEGREE);
      cosTilt = Math.cos(camera.tilt * RADIANS_PER_DEGREE);
      eyeEast = camera.east - camera.range * sinTilt * sinHeading;
      eyeNorth = camera.north - camera.range * sinTilt * cosHeading;
      eyeUp = camera.up + camera.range * cosTilt;
      focalLength = viewport.height / 2 / Math.tan((FIELD_OF_VIEW_DEG / 2) * RADIANS_PER_DEGREE);
      centerX = viewport.width / 2;
      centerY = viewport.height / 2;
    },

    /**
     * Projects a point to the screen.
     * @returns {boolean} False when the point is behind the camera; `out` is then left untouched.
     */
    projectPoint(east, north, up, out) {
      const dEast = east - eyeEast;
      const dNorth = north - eyeNorth;
      const dUp = up - eyeUp;
      const depth = depthOf(dEast, dNorth, dUp);
      if (depth < NEAR_PLANE_METERS) {
        return false;
      }
      out.x = centerX + (rightOf(dEast, dNorth) * focalLength) / depth;
      out.y = centerY - (upwardOf(dEast, dNorth, dUp) * focalLength) / depth;
      return true;
    },

    /**
     * Projects a segment of the ground, clipped to the part in front of the camera.
     * @returns {boolean} False when nothing of it is in front of the camera.
     */
    projectSegment(eastA, northA, eastB, northB, out) {
      const depthA = depthOf(eastA - eyeEast, northA - eyeNorth, -eyeUp);
      const depthB = depthOf(eastB - eyeEast, northB - eyeNorth, -eyeUp);
      if (depthA < NEAR_PLANE_METERS && depthB < NEAR_PLANE_METERS) {
        return false;
      }
      const crossing = (NEAR_PLANE_METERS - depthA) / (depthB - depthA);
      const start = depthA < NEAR_PLANE_METERS ? crossing : 0;
      const end = depthB < NEAR_PLANE_METERS ? crossing : 1;
      const startEast = eastA + (eastB - eastA) * start - eyeEast;
      const startNorth = northA + (northB - northA) * start - eyeNorth;
      const endEast = eastA + (eastB - eastA) * end - eyeEast;
      const endNorth = northA + (northB - northA) * end - eyeNorth;
      const startDepth = Math.max(depthA, NEAR_PLANE_METERS);
      const endDepth = Math.max(depthB, NEAR_PLANE_METERS);
      out.x1 = centerX + (rightOf(startEast, startNorth) * focalLength) / startDepth;
      out.y1 = centerY - (upwardOf(startEast, startNorth, -eyeUp) * focalLength) / startDepth;
      out.x2 = centerX + (rightOf(endEast, endNorth) * focalLength) / endDepth;
      out.y2 = centerY - (upwardOf(endEast, endNorth, -eyeUp) * focalLength) / endDepth;
      return true;
    },

    /** Screen height of the horizon in pixels, or -Infinity when looking straight down. */
    horizonY() {
      return sinTilt < STRAIGHT_DOWN_EPSILON
        ? Number.NEGATIVE_INFINITY
        : centerY - (focalLength * cosTilt) / sinTilt;
    },

    /** Pixels per metre along a horizontal screen row, for a point lying on the ground. */
    pixelsPerMeterAtRow(y) {
      const descentPerDepth = cosTilt + ((y - centerY) / focalLength) * sinTilt;
      return (focalLength * descentPerDepth) / eyeUp;
    },

    /** Pixels per metre at the point the camera looks at. */
    pixelsPerMeterAtCenter: (camera) => focalLength / camera.range,
  };
}
