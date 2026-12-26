/**
 * Easing math for canvas animations, where CSS timing functions cannot be used directly.
 */

const CUBIC_BEZIER_PATTERN = /^cubic-bezier\(([^,]+),([^,]+),([^,]+),([^,]+)\)$/;
const BISECTION_STEPS = 24;

function bezierCoordinate(firstControl, secondControl, t) {
  const inverse = 1 - t;
  return 3 * inverse * inverse * t * firstControl + 3 * inverse * t * t * secondControl + t * t * t;
}

/**
 * Turns a CSS cubic-bezier() string into an easing function.
 * @param {string} cssEasing One of the EASING values of the motion language.
 * @returns {(progress: number) => number} Maps linear progress in [0, 1] to eased progress.
 * @throws {TypeError} When the string is not a cubic-bezier().
 */
export function createEasing(cssEasing) {
  const match = CUBIC_BEZIER_PATTERN.exec(cssEasing);
  if (match === null) {
    throw new TypeError(`Not a cubic-bezier easing: ${cssEasing}`);
  }
  const [x1, y1, x2, y2] = match.slice(1).map(Number);

  return (progress) => {
    if (progress <= 0) {
      return 0;
    }
    if (progress >= 1) {
      return 1;
    }
    let low = 0;
    let high = 1;
    for (let step = 0; step < BISECTION_STEPS; step += 1) {
      const middle = (low + high) / 2;
      if (bezierCoordinate(x1, x2, middle) < progress) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return bezierCoordinate(y1, y2, (low + high) / 2);
  };
}

/**
 * Smooth step from 0 to 1 between two edges.
 * @param {number} from
 * @param {number} to
 * @param {number} value
 * @returns {number}
 */
export function smoothstep(from, to, value) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/**
 * Linear interpolation.
 * @param {number} from
 * @param {number} to
 * @param {number} t
 * @returns {number}
 */
export function mix(from, to, t) {
  return from + (to - from) * t;
}
