/** Path of the camera between two views, for the drawn map. Pure logic. */

const BEZIER_ITERATIONS = 24;
const FULL_TURN_DEG = 360;
const HALF_TURN_DEG = 180;
const SIMILAR_RANGE_RATIO = 0.1;
const FLIGHT_RISE_PER_RANGE = 0.35;
const MAX_FLIGHT_RISE = 1.2;

function bezierCoordinate(first, second, parameter) {
  const rest = 1 - parameter;
  return (
    3 * rest * rest * parameter * first +
    3 * rest * parameter * parameter * second +
    parameter * parameter * parameter
  );
}

/**
 * Creates the same easing as the CSS cubic-bezier() function.
 * @returns {(time: number) => number} Maps time 0..1 to progress 0..1.
 */
export function createCubicBezier(x1, y1, x2, y2) {
  return (time) => {
    if (time <= 0 || time >= 1) {
      return time <= 0 ? 0 : 1;
    }
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < BEZIER_ITERATIONS; iteration += 1) {
      const parameter = (low + high) / 2;
      if (bezierCoordinate(x1, x2, parameter) < time) {
        low = parameter;
      } else {
        high = parameter;
      }
    }
    return bezierCoordinate(y1, y2, (low + high) / 2);
  };
}

function lerp(from, to, progress) {
  return from + (to - from) * progress;
}

function shortestTurn(from, to) {
  const turn = (((to - from) % FULL_TURN_DEG) + FULL_TURN_DEG) % FULL_TURN_DEG;
  return turn > HALF_TURN_DEG ? turn - FULL_TURN_DEG : turn;
}

/** Zooms geometrically, so the speed feels constant from high above to street level. */
function interpolateRange(from, to, progress) {
  const distance = Math.hypot(to.east - from.east, to.north - from.north);
  const rise = Math.min(
    (distance / Math.max(from.range, to.range)) * FLIGHT_RISE_PER_RANGE,
    MAX_FLIGHT_RISE,
  );
  const direct = from.range * (to.range / from.range) ** progress;
  return direct * (1 + rise * Math.sin(Math.PI * progress));
}

/**
 * Ties the sideways movement to the zoom, so the destination slides in a straight line
 * to the middle of the screen instead of swinging out of it first.
 */
function groundProgress(from, to, progress) {
  const rangeChange = to.range - from.range;
  if (Math.abs(rangeChange) < Math.max(from.range, to.range) * SIMILAR_RANGE_RATIO) {
    return progress;
  }
  const directRange = from.range * (to.range / from.range) ** progress;
  return (directRange - from.range) / rangeChange;
}

/**
 * Camera at a point of a flight.
 * @param {import('./ground-projection.js').GroundCamera} from
 * @param {import('./ground-projection.js').GroundCamera} to
 * @param {number} progress Eased progress, 0 to 1.
 * @param {Object} out Camera written in place, so a flight allocates nothing.
 * @returns {Object} The same `out`.
 */
export function interpolateCamera(from, to, progress, out) {
  out.tilt = lerp(from.tilt, to.tilt, progress);
  out.heading = from.heading + shortestTurn(from.heading, to.heading) * progress;
  const travelled = groundProgress(from, to, progress);
  out.range = interpolateRange(from, to, progress);
  out.east = lerp(from.east, to.east, travelled);
  out.north = lerp(from.north, to.north, travelled);
  out.up = lerp(from.up, to.up, travelled);
  return out;
}
