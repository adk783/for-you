/**
 * Smooth curves through hand-placed values: the motion of a joint over time, or the outline of a limb
 * along its length.
 */

function computeMonotoneSlopes(positions, values) {
  const last = positions.length - 1;
  const slopes = new Float64Array(positions.length);
  for (let index = 1; index < last; index += 1) {
    const before = (values[index] - values[index - 1]) / (positions[index] - positions[index - 1]);
    const after = (values[index + 1] - values[index]) / (positions[index + 1] - positions[index]);
    slopes[index] = before * after > 0 ? (2 * before * after) / (before + after) : 0;
  }
  return slopes;
}

/**
 * Builds a curve that passes through every key, starts and ends at rest, eases in and out of each
 * extreme, and never overshoots a key (monotone cubic Hermite interpolation).
 * @param {[number, number][]} keys Pairs of position (strictly increasing: a time, a height...) and value.
 * @returns {(position: number) => number} Holds the first and last values outside the keys.
 * @throws {RangeError} When the positions are not strictly increasing, or when there is no key.
 */
export function createSmoothCurve(keys) {
  const positions = Float64Array.from(keys, ([position]) => position);
  const values = Float64Array.from(keys, ([, value]) => value);
  if (keys.length === 0 || positions.some((time, index) => index > 0 && time <= positions[index - 1])) {
    throw new RangeError('A curve needs keys with strictly increasing positions');
  }
  const slopes = computeMonotoneSlopes(positions, values);
  const last = positions.length - 1;

  return (position) => {
    if (position <= positions[0]) {
      return values[0];
    }
    if (position >= positions[last]) {
      return values[last];
    }
    let next = 1;
    while (positions[next] < position) {
      next += 1;
    }
    const previous = next - 1;
    const span = positions[next] - positions[previous];
    const t = (position - positions[previous]) / span;
    const remaining = 1 - t;
    return (
      (1 + 2 * t) * remaining * remaining * values[previous] +
      t * remaining * remaining * span * slopes[previous] +
      t * t * (3 - 2 * t) * values[next] -
      t * t * remaining * span * slopes[next]
    );
  };
}

const FLUID_WEIGHTS = [1, 4, 6, 4, 1];
const FLUID_WEIGHT_SUM = 16;
const FLUID_SPACING_MS = 50;

/**
 * Builds the motion of a joint over time. It rounds a smooth curve, so that nothing starts, stops or
 * turns back at once: each value is a weighted mean of the curve over a fifth of a second.
 * @param {[number, number][]} keys Pairs of time in milliseconds and value.
 * @returns {(timeMs: number) => number}
 */
export function createFluidCurve(keys) {
  const curve = createSmoothCurve(keys);
  const middle = (FLUID_WEIGHTS.length - 1) / 2;
  return (timeMs) => {
    let sum = 0;
    for (let index = 0; index < FLUID_WEIGHTS.length; index += 1) {
      sum += FLUID_WEIGHTS[index] * curve(timeMs + (index - middle) * FLUID_SPACING_MS);
    }
    return sum / FLUID_WEIGHT_SUM;
  };
}
