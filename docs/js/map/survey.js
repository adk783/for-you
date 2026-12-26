/**
 * Content of the drawn map: a survey sheet built only from true data, a coordinate grid and
 * its scale. No invented street. Pure logic.
 */

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_DEGREE = 3600;
const METERS_PER_KILOMETER = 1000;
/** Longer distances are written in whole kilometres. */
const DECIMAL_MAX_METERS = 10_000;
const DISTANCE_ROUNDING_METERS = 10;
const GRID_HIDDEN_SPACING_PX = 22;
const GRID_FULL_SPACING_PX = 90;

/** Spacing of the coordinate grid at each level of detail, in arc seconds. */
export const GRID_STEPS_ARCSECONDS = Object.freeze([36_000, 3600, 600, 60, 10, 2]);

/**
 * Rank of the first grid line to draw so that the grid surrounds a position.
 * @param {number} position Distance from line 0, in any unit.
 * @param {number} spacing Distance between two lines, in the same unit.
 * @param {number} linesEachSide Lines drawn before the position.
 * @returns {number}
 */
export function firstGridLine(position, spacing, linesEachSide) {
  return Math.round(position / spacing) - linesEachSide;
}

/**
 * Writes a distance, such as '360 m' or '1.1 km'.
 * @param {number} meters
 * @returns {string}
 */
export function formatDistance(meters) {
  const rounded = Math.round(meters / DISTANCE_ROUNDING_METERS) * DISTANCE_ROUNDING_METERS;
  if (rounded < METERS_PER_KILOMETER) {
    return `${rounded} m`;
  }
  const decimalCount = rounded < DECIMAL_MAX_METERS ? 1 : 0;
  return `${(rounded / METERS_PER_KILOMETER).toFixed(decimalCount)} km`;
}

/**
 * Writes an angle as degrees, minutes and seconds, such as 49°44′50″.
 * @param {number} totalSeconds Angle in arc seconds.
 * @returns {string}
 */
export function formatArcseconds(totalSeconds) {
  const seconds = Math.abs(Math.round(totalSeconds));
  const twoDigits = (value) => String(value).padStart(2, '0');
  const degrees = Math.floor(seconds / SECONDS_PER_DEGREE);
  const minutes = Math.floor((seconds % SECONDS_PER_DEGREE) / SECONDS_PER_MINUTE);
  return `${degrees}°${twoDigits(minutes)}′${twoDigits(seconds % SECONDS_PER_MINUTE)}″`;
}

/**
 * Opacity of a grid level from the distance between its lines on screen.
 * Finer levels appear on their own as the camera comes closer.
 * @param {number} spacingPx
 * @returns {number} 0 to 1.
 */
export function gridLineOpacity(spacingPx) {
  const progress =
    (spacingPx - GRID_HIDDEN_SPACING_PX) / (GRID_FULL_SPACING_PX - GRID_HIDDEN_SPACING_PX);
  return Math.min(Math.max(progress, 0), 1);
}
