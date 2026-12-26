/**
 * Every point of light of the stage, in one packed set drawn by one call:
 * first the points of the couple, each carrying the star it will become, then
 * the stars and the grains of the Milky Way that no point of the couple reaches.
 */
import { createMilkyWayGrains } from './milky-way.js';
import { createRandom } from './noise.js';
import { assignStars } from './star-assignment.js';
import { starColor, starLight } from './star-style.js';

const DETAIL_SEED = 77;

/** Grains stand for the countless stars under the limit of the catalog. */
const GRAIN_MAGNITUDE_FROM = 6.1;
const GRAIN_MAGNITUDE_RANGE = 2.4;
const GRAIN_COLOR_INDEX_FROM = -0.1;
const GRAIN_COLOR_INDEX_RANGE = 0.9;

/** Share of the departure order that depends on height, the rest is chance. */
const HEIGHT_ORDER_SHARE = 0.62;

function toHorizontal(galacticAxes, galacticVectors) {
  const vectors = new Float32Array(galacticVectors.length);
  for (let index = 0; index < vectors.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      vectors[index + axis] =
        galacticAxes[axis] * galacticVectors[index] +
        galacticAxes[axis + 3] * galacticVectors[index + 1] +
        galacticAxes[axis + 6] * galacticVectors[index + 2];
    }
  }
  return vectors;
}

function listSources(model, grainCount, random) {
  const grains = toHorizontal(model.galacticAxes, createMilkyWayGrains(grainCount));
  const directions = new Float32Array(model.vectors.length + grains.length);
  directions.set(model.vectors);
  directions.set(grains, model.vectors.length);
  const magnitudes = new Float32Array(model.count + grainCount);
  magnitudes.set(model.magnitudes);
  const colorIndices = new Float32Array(model.count + grainCount);
  colorIndices.set(model.colorIndices);
  for (let index = model.count; index < magnitudes.length; index += 1) {
    // The square root makes the faintest grains the most numerous, as in a real sky.
    magnitudes[index] = GRAIN_MAGNITUDE_FROM + GRAIN_MAGNITUDE_RANGE * Math.sqrt(random());
    colorIndices[index] = GRAIN_COLOR_INDEX_FROM + GRAIN_COLOR_INDEX_RANGE * random();
  }
  return { directions, magnitudes, colorIndices };
}

/** Puts the stars of the couple first, in the order of its points, then all the others. */
function orderSources(assignment, sourceCount) {
  const isTaken = new Uint8Array(sourceCount);
  const order = assignment.filter((source) => source !== -1);
  order.forEach((source) => (isTaken[source] = 1));
  const others = Array.from(isTaken.keys()).filter((source) => isTaken[source] === 0);
  return Int32Array.from([...order, ...others]);
}

function findLastPose(choreography) {
  const positions = new Float32Array(choreography.pointCount * 3);
  choreography.writePositions(choreography.durationMs, positions);
  return positions;
}

function writeBodies({ bodies, bodyCount, pose, choreography, random }) {
  let tallest = 0;
  for (let index = 0; index < bodyCount; index += 1) {
    tallest = Math.max(tallest, pose[index * 3 + 1]);
  }
  for (let index = 0; index < bodyCount; index += 1) {
    const depth = 1 - pose[index * 3 + 1] / tallest;
    bodies[index * 4] = choreography.brightness[index];
    bodies[index * 4 + 1] = choreography.figureOf[index];
    bodies[index * 4 + 2] =
      HEIGHT_ORDER_SHARE * Math.max(0, depth) + (1 - HEIGHT_ORDER_SHARE) * random();
  }
}

/**
 * Builds the point set.
 * @param {Object} options
 * @param {import('./sky-model.js').SkyModel} options.model
 * @param {object} options.choreography Choreography of the couple.
 * @param {Float64Array} options.view View matrix of the camera at the end of the rise.
 * @param {number} options.grainCount
 * @returns {{ count: number, bodyCount: number, directions: Float32Array, lights: Float32Array,
 *   shapes: Float32Array, bodies: Float32Array, indexOfStar: (starIndex: number) => number }}
 *   `lights` holds red, green, blue; `shapes` core radius, halo radius, magnitude;
 *   `bodies` brightness (0 for a point that never belonged to the couple), figure,
 *   order of departure from 0 to 1, and a random number.
 */
export function createPointField({ model, choreography, view, grainCount }) {
  const random = createRandom(DETAIL_SEED);
  const sources = listSources(model, grainCount, random);
  const count = sources.magnitudes.length;
  const pose = findLastPose(choreography);
  const assignment = assignStars({
    bodyPositions: pose,
    directions: sources.directions,
    starCount: model.count,
    view,
  });
  const order = orderSources(assignment, count);
  const bodyCount = Math.min(choreography.pointCount, count);

  const directions = new Float32Array(count * 3);
  const lights = new Float32Array(count * 3);
  const shapes = new Float32Array(count * 3);
  const bodies = new Float32Array(count * 4);
  order.forEach((source, index) => {
    const magnitude = sources.magnitudes[source];
    const { coreRadius, haloRadius, intensity } = starLight(magnitude);
    directions.set(sources.directions.subarray(source * 3, source * 3 + 3), index * 3);
    lights.set(
      starColor(sources.colorIndices[source]).map((channel) => channel * intensity),
      index * 3,
    );
    shapes.set([coreRadius, haloRadius, magnitude], index * 3);
    bodies[index * 4 + 3] = random();
  });
  writeBodies({ bodies, bodyCount, pose, choreography, random });

  return {
    count,
    bodyCount,
    directions,
    lights,
    shapes,
    bodies,
    indexOfStar: (starIndex) => order.indexOf(starIndex),
  };
}
