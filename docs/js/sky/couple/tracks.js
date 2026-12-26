/**
 * Turns the score, written in plain keys, into the curves that move the two dancers.
 */
import { createWeightCurve } from './footwork.js';
import { createFluidCurve } from './smooth-curve.js';

const DEGREES = Math.PI / 180;
const ANGLE_TRACKS = [
  'yaw',
  'pelvisPitch',
  'pelvisRoll',
  'chestTwist',
  'chestPitch',
  'chestRoll',
  'headYaw',
  'headPitch',
  'headRoll',
  'rise',
];
const LENGTH_TRACKS = ['x', 'z', 'halfStance', 'drop', 'weightShift'];

const never = () => 0;
const readWeight = (keys) => (keys === undefined ? never : createFluidCurve(keys));

export function createAngleTrack(keys) {
  return createFluidCurve(keys.map(([timeMs, degrees]) => [timeMs, degrees * DEGREES]));
}

/**
 * Turns a path around the middle of the couple, which slowly revolves while they dance.
 * @param {(timeMs: number) => number} x
 * @param {(timeMs: number) => number} z
 * @param {(timeMs: number) => number} orbit Angle of the couple, in radians.
 */
export function revolve(x, z, orbit) {
  return {
    x: (timeMs) => x(timeMs) * Math.cos(orbit(timeMs)) + z(timeMs) * Math.sin(orbit(timeMs)),
    z: (timeMs) => z(timeMs) * Math.cos(orbit(timeMs)) - x(timeMs) * Math.sin(orbit(timeMs)),
  };
}

/**
 * @param {object} score One of the two scores of `score.js`.
 * @param {(timeMs: number) => number} orbit Angle of the couple, in radians.
 */
export function readScore(score, orbit) {
  const angles = Object.fromEntries(
    ANGLE_TRACKS.map((name) => [name, createAngleTrack(score[name])]),
  );
  const lengths = Object.fromEntries(
    LENGTH_TRACKS.map((name) => [name, createFluidCurve(score[name])]),
  );
  return {
    ...angles,
    ...lengths,
    ...revolve(lengths.x, lengths.z, orbit),
    yaw: (timeMs) => angles.yaw(timeMs) + orbit(timeMs),
    headYaw: (timeMs) => angles.headYaw(timeMs) + orbit(timeMs),
    weight: createWeightCurve(score.steps, score.idleWeight),
    steps: score.steps,
    kick: score.kick && { side: score.kick.side, amount: createFluidCurve(score.kick.amount) },
    arms: score.arms.map(({ float, grip, embrace, caress, anchor }) => ({
      floatWeight: readWeight(float),
      gripWeight: readWeight(grip),
      embraceWeight: readWeight(embrace),
      caressAmount: readWeight(caress),
      anchor,
    })),
  };
}
