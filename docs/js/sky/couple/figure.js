/**
 * Turns the surfaces of a figure into points, and gives each point its brightness.
 */
import { createBodySurfaces, createRestOrigins } from './body-surfaces.js';
import { createSkin } from './skin.js';
import { createSurfaceSampler } from './surface-sampler.js';

const BRIGHTNESS_SPREAD = 0.3;

/** Splits a number of points between weights, so that the parts add up to the exact total. */
export function shareOut(total, weights) {
  const sum = weights.reduce((partial, weight) => partial + weight, 0);
  let cumulated = 0;
  let given = 0;
  return weights.map((weight) => {
    cumulated += weight;
    const share = Math.round((cumulated / sum) * total) - given;
    given += share;
    return share;
  });
}

/** Moves a point away from or toward the middle of its part, to break a surface that is too smooth. */
function scatter(position, spread, random) {
  if (spread === undefined) {
    return position;
  }
  const amount = (random() - 0.5) * spread.ratio;
  return position.map((value, axis) => value + (value - spread.center[axis]) * amount);
}

/**
 * @param {object} shape One of the figures of `figure-shapes.js`.
 * @param {import('./proportions.js').Proportions} proportions
 * @param {number} pointCount
 * @param {() => number} random
 */
export function createBody(shape, proportions, pointCount, random) {
  const surfaces = createBodySurfaces(shape, proportions);
  const samplers = surfaces.map(createSurfaceSampler);
  const shares = shareOut(
    pointCount,
    samplers.map(({ weight }) => weight),
  );
  const points = [];
  const brightness = [];

  surfaces.forEach((surface, part) => {
    const shift = random();
    for (let index = 0; index < shares[part]; index += 1) {
      const { at, angle } = samplers[part].sample(index, shift);
      const position = [0, 0, 0];
      surface.place(at, angle, position);
      points.push({ position: scatter(position, surface.scatter, random), ...surface.bind(position) });
      brightness.push(surface.brightness + (random() - 0.5) * BRIGHTNESS_SPREAD);
    }
  });

  return { skin: createSkin(createRestOrigins(proportions), points), brightness };
}
