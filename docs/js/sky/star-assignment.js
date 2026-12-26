/**
 * Decides which star each point of the couple becomes.
 *
 * The stars in front of the camera are served first. Then both crowds are sorted
 * the same way, in columns from left to right and by height inside each column,
 * and paired in that order: neighbours stay neighbours, so the rise reads as one
 * body that opens and not as a scramble.
 */
import { projectVectors } from '../core/astronomy.js';

/** Sine of the altitude under which a star is too deep in the haze to aim at. */
const LOWEST_ALTITUDE_SINE = 0.03;
/** Real stars go before the grains of the Milky Way, up to this far around the aim. */
const STAR_PRIORITY = 0.6;

function listTargets({ directions, starCount, view }) {
  const targets = [];
  for (let index = 0; index < directions.length / 3; index += 1) {
    const east = directions[index * 3];
    const north = directions[index * 3 + 1];
    const up = directions[index * 3 + 2];
    if (up > LOWEST_ALTITUDE_SINE) {
      const closeness = view[6] * east + view[7] * north + view[8] * up;
      targets.push({ index, rank: closeness + (index < starCount ? STAR_PRIORITY : 0) });
    }
  }
  return targets.sort((a, b) => b.rank - a.rank);
}

/** Orders points in columns: left to right, then bottom to top inside each column. */
function sortInColumns(points) {
  const columnCount = Math.ceil(Math.sqrt(points.length));
  const columnLength = Math.ceil(points.length / columnCount);
  const byWidth = points.toSorted((a, b) => a.x - b.x);
  const ordered = [];
  for (let start = 0; start < points.length; start += columnLength) {
    ordered.push(...byWidth.slice(start, start + columnLength).sort((a, b) => a.y - b.y));
  }
  return ordered;
}

/**
 * Pairs points and stars.
 * @param {Object} options
 * @param {Float32Array} options.bodyPositions Last pose of the couple, packed x, y, z.
 * @param {Float32Array} options.directions Packed directions: the stars first, then the grains.
 * @param {number} options.starCount
 * @param {Float64Array} options.view View matrix of the camera at the end of the rise.
 * @returns {Int32Array} Index of a direction for each point, or -1 when there are too few stars.
 */
export function assignStars({ bodyPositions, directions, starCount, view }) {
  const bodyCount = bodyPositions.length / 3;
  const targets = listTargets({ directions, starCount, view }).slice(0, bodyCount);
  const projected = new Float32Array((directions.length / 3) * 2);
  projectVectors(view, directions, projected);

  const stars = sortInColumns(
    targets.map(({ index }) => ({ index, x: projected[index * 2], y: projected[index * 2 + 1] })),
  );
  const bodies = Array.from({ length: bodyCount }, (_, index) => ({
    index,
    x: bodyPositions[index * 3],
    y: bodyPositions[index * 3 + 1],
  }));

  const assignment = new Int32Array(bodyCount).fill(-1);
  sortInColumns(bodies.slice(0, stars.length)).forEach((body, order) => {
    assignment[body.index] = stars[order].index;
  });
  return assignment;
}
