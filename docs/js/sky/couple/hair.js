/**
 * Her long hair. A few guide locks are simulated once, from the first frame to the last, and stored;
 * every point then follows the two guides around it. Reading the stored motion gives the
 * same hair for the same instant, in any order of reading.
 */
import { mix, smoothstep } from '../easing.js';
import { createHeadOutline } from './body-surfaces.js';
import { pointToLocal, pointToWorld } from './frames.js';
import { SKULL_ADVANCE } from './proportions.js';
import { spreadOverSquare } from './even-spread.js';
import { BONE } from './skeleton.js';
import { createSmoothCurve } from './smooth-curve.js';

const DEGREES = Math.PI / 180;

const GUIDE_COUNT = 13;
const NODE_COUNT = 11;
/** Guides start all around the back of the head, from one temple to the other. */
const FIRST_GUIDE_ANGLE = 78 * DEGREES;
const LAST_GUIDE_ANGLE = 282 * DEGREES;
/** Height on the head from which the hair falls freely, as a share of the height of the head. */
const FREE_FALL_HEIGHT = 0.5;
const FREE_LENGTH_METERS = 0.43;
const SEGMENT_METERS = FREE_LENGTH_METERS / (NODE_COUNT - 1);
const ROOT_THICKNESS_METERS = 0.014;

const GUIDE_LENGTH = NODE_COUNT * 3;
const FRAME_LENGTH = GUIDE_COUNT * GUIDE_LENGTH;
const LAST_GUIDE_START = FRAME_LENGTH - GUIDE_LENGTH;

const STEP_MS = 1000 / 120;
const STEPS_PER_STORED_FRAME = 2;
const STORED_FRAME_MS = STEP_MS * STEPS_PER_STORED_FRAME;
/** Lighter than real gravity: the hair opens wide in the turn and takes its time to fall. */
const GRAVITY = 2.6;
const DRAG_PER_SECOND = 1.2;
/** Share of the pull of a node that reaches the node above it ("follow the leader" correction). */
const PULL_SHARE = 0.9;
const SETTLING_MS = 2500;

/** Half width, half height and half depth of the skull, as shares of the height of the head. */
const SKULL_RADII = [0.345, 0.5, 0.43];
const HAIR_MARGIN_METERS = 0.01;
const NECK_CLEARANCE_METERS = 0.06;
/** In one step of the simulation: hair slides off a shoulder, it does not jump off. */
const LONGEST_PUSH_METERS = 0.004;
/** Guides that start in front of this angle fall in front of the shoulders. */
const FRONT_GUIDE_ANGLE = 95 * DEGREES;

/** How far a point may sit inside the sheet of hair, as a share of the way to its middle. */
const LOCK_DEPTH = 0.3;
const SHORTEST_LOCK = 0.8;
const ROOT_BRIGHTNESS = 0.85;
const TIP_BRIGHTNESS = 0.5;

/** Reads where the head and the trunk are, to keep the hair outside of them. */
function createObstacles(skeleton, shape) {
  const { frames, proportions } = skeleton;
  const { headHeight, chestHeight } = proportions;
  const skullMiddle = headHeight / 2;
  const skullRadii = SKULL_RADII.map((ratio) => ratio * headHeight + HAIR_MARGIN_METERS);
  const readRing = (column) =>
    createSmoothCurve(shape.trunk.map((ring) => [ring[0] - chestHeight, ring[column]]));
  const [halfWidth, frontDepth, backDepth] = [1, 2, 3].map(readRing);
  const trunkTop = shape.trunk.at(-1)[0] - chestHeight;
  const local = new Float64Array(3);

  function leaveSkull(point) {
    pointToLocal(frames, BONE.head, point, local);
    local[1] -= skullMiddle;
    const depth = Math.hypot(
      local[0] / skullRadii[0],
      local[1] / skullRadii[1],
      local[2] / skullRadii[2],
    );
    if (depth < 1) {
      local[0] /= depth;
      local[1] = local[1] / depth + skullMiddle;
      local[2] /= depth;
      pointToWorld(frames, BONE.head, local, point);
    }
  }

  /** Hair that falls in front stays in front, and the rest behind: it never rests on a shoulder. */
  function leaveTrunk(point, isInFront) {
    pointToLocal(frames, BONE.chest, point, local);
    const height = Math.min(local[1], trunkTop);
    const aside = local[0] / (halfWidth(height) + HAIR_MARGIN_METERS);
    if (Math.abs(aside) >= 1) {
      return;
    }
    const depth = (isInFront ? frontDepth(height) : backDepth(height)) + HAIR_MARGIN_METERS;
    const presence = 1 - smoothstep(trunkTop, trunkTop + NECK_CLEARANCE_METERS, local[1]);
    const limit = depth * Math.sqrt(1 - aside * aside) * presence;
    const direction = isInFront ? 1 : -1;
    const missing = limit - local[2] * direction;
    if (missing > 0) {
      local[2] += Math.min(missing, LONGEST_PUSH_METERS) * direction;
      pointToWorld(frames, BONE.chest, local, point);
    }
  }

  return { leaveSkull, leaveTrunk };
}

/** Position of a guide around the head, from 0 (left temple) to 1 (right temple). */
const angleAround = (ratio) => {
  const angle = mix(FIRST_GUIDE_ANGLE, LAST_GUIDE_ANGLE, ratio);
  return angle > Math.PI ? angle - 2 * Math.PI : angle;
};

/** Places where the guides leave the skull, in the frame of the head. */
function findGuideRoots(shape, proportions) {
  const outline = createHeadOutline(shape.head, proportions);
  return Array.from({ length: GUIDE_COUNT }, (_, guide) => {
    const root = [0, 0, 0];
    const angle = angleAround(guide / (GUIDE_COUNT - 1));
    outline.place(FREE_FALL_HEIGHT, angle, ROOT_THICKNESS_METERS, root);
    return [root[0], root[1] - proportions.skullHeight, root[2] - SKULL_ADVANCE];
  });
}

/**
 * Simulates the guides over the whole dance.
 * @returns {Float32Array} For each stored frame, each guide and each node: x, y, z.
 */
function simulateGuides({ shape, skeleton, performAt, durationMs, roots }) {
  const storedFrames = Math.ceil(durationMs / STORED_FRAME_MS) + 2;
  const stored = new Float32Array(storedFrames * FRAME_LENGTH);
  const nodes = roots.map(() =>
    Array.from({ length: NODE_COUNT }, () => ({ now: [0, 0, 0], before: [0, 0, 0] })),
  );
  const isInFront = roots.map(
    (_, guide) => Math.abs(angleAround(guide / (GUIDE_COUNT - 1))) < FRONT_GUIDE_ANGLE,
  );
  const { leaveSkull, leaveTrunk } = createObstacles(skeleton, shape);
  const free = [0, 0, 0];
  const kept = Math.exp((-DRAG_PER_SECOND * STEP_MS) / 1000);
  const fall = GRAVITY * (STEP_MS / 1000) ** 2;

  function moveNode(node, previous, isInFront) {
    const { now, before } = node;
    for (let axis = 0; axis < 3; axis += 1) {
      const velocity = (now[axis] - before[axis]) * kept;
      before[axis] = now[axis];
      now[axis] += velocity;
      free[axis] = now[axis];
    }
    now[1] -= fall;
    free[1] = now[1];
    leaveSkull(now);
    leaveTrunk(now, isInFront);
    const anchor = previous.now;
    const length = Math.hypot(now[0] - anchor[0], now[1] - anchor[1], now[2] - anchor[2]);
    const stretch = SEGMENT_METERS / length;
    for (let axis = 0; axis < 3; axis += 1) {
      // Contacts do not bounce: the push out of the body gives no speed.
      before[axis] += now[axis] - free[axis];
      const attached = anchor[axis] + (now[axis] - anchor[axis]) * stretch;
      // The pull on this node slows the one above, as the weight of real hair does.
      previous.before[axis] += PULL_SHARE * (attached - now[axis]);
      now[axis] = attached;
    }
  }

  function step(timeMs) {
    performAt(timeMs);
    nodes.forEach((guide, index) => {
      pointToWorld(skeleton.frames, BONE.head, roots[index], guide[0].now);
      for (let node = 1; node < NODE_COUNT; node += 1) {
        moveNode(guide[node], guide[node - 1], isInFront[index]);
      }
    });
  }

  function layDown() {
    performAt(0);
    nodes.forEach((guide, index) => {
      const root = [0, 0, 0];
      pointToWorld(skeleton.frames, BONE.head, roots[index], root);
      guide.forEach((node, depth) => {
        node.now = [root[0], root[1] - depth * SEGMENT_METERS, root[2]];
        node.before = [...node.now];
      });
    });
    for (let elapsed = 0; elapsed < SETTLING_MS; elapsed += STEP_MS) {
      step(0);
    }
  }

  layDown();
  for (let frame = 0; frame < storedFrames; frame += 1) {
    stored.set(
      nodes.flatMap((guide) => guide.flatMap(({ now }) => now)),
      frame * FRAME_LENGTH,
    );
    for (let substep = 0; substep < STEPS_PER_STORED_FRAME; substep += 1) {
      step((frame * STEPS_PER_STORED_FRAME + substep + 1) * STEP_MS);
    }
  }
  return stored;
}

/** Spreads the points over the sheet of hair: where each one sits between two guides and between two nodes. */
function spreadPoints(pointCount, random) {
  const guides = new Uint16Array(pointCount);
  const guideMixes = new Float32Array(pointCount);
  const nodes = new Uint16Array(pointCount);
  const nodeMixes = new Float32Array(pointCount);
  const depths = new Float32Array(pointCount);
  const brightness = [];
  const shift = random();

  for (let index = 0; index < pointCount; index += 1) {
    const { u, v } = spreadOverSquare(index, shift);
    const around = u * (GUIDE_COUNT - 1);
    const along = v * mix(SHORTEST_LOCK, 1, random());
    const node = along * (NODE_COUNT - 1);
    guides[index] = Math.min(GUIDE_COUNT - 2, Math.floor(around));
    guideMixes[index] = around - guides[index];
    nodes[index] = Math.min(NODE_COUNT - 2, Math.floor(node));
    nodeMixes[index] = node - nodes[index];
    depths[index] = random() * LOCK_DEPTH;
    brightness.push(mix(ROOT_BRIGHTNESS, TIP_BRIGHTNESS, along));
  }
  return { guides, guideMixes, nodes, nodeMixes, depths, brightness };
}

/**
 * @param {object} options
 * @param {object} options.shape Her shape, from `figure-shapes.js`.
 * @param {ReturnType<import('./skeleton.js').createSkeleton>} options.skeleton Hers.
 * @param {(timeMs: number) => void} options.performAt Sets the skeleton for a time.
 * @param {number} options.durationMs
 * @param {number} options.pointCount
 * @param {() => number} options.random
 * @returns {{ brightness: number[], write: (timeMs: number, out: Float32Array, firstPoint: number) => void }}
 */
export function createLongHair({ shape, skeleton, performAt, durationMs, pointCount, random }) {
  const roots = findGuideRoots(shape, skeleton.proportions);
  const stored = simulateGuides({ shape, skeleton, performAt, durationMs, roots });
  const points = spreadPoints(pointCount, random);
  const { guides, guideMixes, nodes, nodeMixes, depths } = points;
  const current = new Float32Array(FRAME_LENGTH);

  /** Sets the guides as they are at a time, between the two stored frames around it. */
  function readGuides(timeMs) {
    const frame = Math.floor(timeMs / STORED_FRAME_MS);
    const frameMix = timeMs / STORED_FRAME_MS - frame;
    const start = frame * FRAME_LENGTH;
    for (let index = 0; index < FRAME_LENGTH; index += 1) {
      const at = start + index;
      current[index] = mix(stored[at], stored[at + FRAME_LENGTH], frameMix);
    }
  }

  function write(timeMs, out, firstPoint) {
    readGuides(timeMs);
    for (let index = 0; index < pointCount; index += 1) {
      const nodeMix = nodeMixes[index];
      const guideMix = guideMixes[index];
      const depth = depths[index];
      const leftTemple = nodes[index] * 3;
      const rightTemple = leftTemple + LAST_GUIDE_START;
      const near = leftTemple + guides[index] * GUIDE_LENGTH;
      const far = near + GUIDE_LENGTH;
      const target = (firstPoint + index) * 3;
      for (let axis = 0; axis < 3; axis += 1) {
        const nearSide = mix(current[near + axis], current[near + axis + 3], nodeMix);
        const farSide = mix(current[far + axis], current[far + axis + 3], nodeMix);
        const inside = (current[leftTemple + axis] + current[rightTemple + axis]) / 2;
        out[target + axis] = mix(mix(nearSide, farSide, guideMix), inside, depth);
      }
    }
  }

  return { brightness: points.brightness, write };
}
