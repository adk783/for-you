/**
 * Footwork: where each foot is planted, and how it travels from one plant to the next. A planted foot
 * never slides; the body travels above it.
 */
import { mix, smoothstep } from '../easing.js';
import { SIDE_SIGNS } from './skeleton.js';
import { createFluidCurve } from './smooth-curve.js';

const DEGREES = Math.PI / 180;
const STEP_LIFT_METERS = 0.035;
const SWING_HEEL_PITCH = 34 * DEGREES;
/** Share of the heel pitch that the toes keep while the foot is in the air. */
const SWING_TOE_PITCH_RATIO = 0.35;
/** The heel leaves the ground this long before the foot does. */
const HEEL_LEAD_MS = 220;
const TOE_OUT = 9 * DEGREES;
/** On her toes, a foot turns on the spot with the body, by this share of the turn. */
const PIVOT_RATIO = 0.6;
const PIVOT_RISE = 12 * DEGREES;
/** The body will be half-way over the foot this long after the landing: the foot lands there. */
const LANDING_LEAD_MS = 160;

const KICK_LIFT_METERS = 0.2;
const KICK_BACK_METERS = 0.17;
const KICK_HEEL_PITCH = 78 * DEGREES;
const KICK_TOE_PITCH = 70 * DEGREES;

/**
 * @typedef {object} Step
 * @property {0 | 1} side Which foot moves.
 * @property {number} startMs When it leaves the ground.
 * @property {number} endMs When it lands.
 */

/**
 * @param {object} score
 * @param {Step[]} score.steps In order of time.
 * @param {(timeMs: number) => number} score.x Path of the body.
 * @param {(timeMs: number) => number} score.z
 * @param {(timeMs: number) => number} score.yaw Radians.
 * @param {(timeMs: number) => number} score.halfStance Distance from the middle to a foot, in metres.
 * @param {(timeMs: number) => number} score.rise How far the heels are off the ground, in radians.
 * @param {{ side: 0 | 1, amount: (timeMs: number) => number }} [score.kick] A foot folded behind.
 * @param {number} ballForward From the ankle to the ball of the foot, in metres.
 */
export function createFootwork(score, ballForward) {
  function planPlant(side, timeMs) {
    const yaw = score.yaw(timeMs);
    const aside = SIDE_SIGNS[side] * score.halfStance(timeMs);
    return {
      x: score.x(timeMs) + Math.cos(yaw) * aside + Math.sin(yaw) * ballForward,
      z: score.z(timeMs) - Math.sin(yaw) * aside + Math.cos(yaw) * ballForward,
      yaw: yaw + SIDE_SIGNS[side] * TOE_OUT,
      bodyYaw: yaw,
    };
  }

  const plants = SIDE_SIGNS.map((_, side) => [
    { ...planPlant(side, 0), startMs: -Infinity, endMs: -Infinity },
    ...score.steps
      .filter((step) => step.side === side)
      .map((step) => ({
        ...planPlant(side, step.endMs + LANDING_LEAD_MS),
        startMs: step.startMs,
        endMs: step.endMs,
      })),
  ]);

  function applyKick(foot, amount) {
    foot.ball[0] -= Math.sin(foot.yaw) * KICK_BACK_METERS * amount;
    foot.ball[1] += KICK_LIFT_METERS * amount;
    foot.ball[2] -= Math.cos(foot.yaw) * KICK_BACK_METERS * amount;
    foot.heelPitch = mix(foot.heelPitch, KICK_HEEL_PITCH, amount);
    foot.toePitch = mix(foot.toePitch, KICK_TOE_PITCH, amount);
  }

  /** Fills the pose of one foot at a given time. */
  function writeFoot(side, timeMs, foot) {
    const footPlants = plants[side];
    let next = 0;
    while (next < footPlants.length - 1 && footPlants[next + 1].startMs <= timeMs) {
      next += 1;
    }
    const target = footPlants[next];
    const origin = footPlants[Math.max(0, next - 1)];
    const upcoming = footPlants[next + 1];
    const swing = next === 0 ? 1 : smoothstep(target.startMs, target.endMs, timeMs);
    const airborne = swing < 1 ? Math.sin(Math.PI * swing) : 0;

    foot.ball[0] = mix(origin.x, target.x, swing);
    foot.ball[1] = STEP_LIFT_METERS * airborne;
    foot.ball[2] = mix(origin.z, target.z, swing);
    const rise = score.rise(timeMs);
    const pivoted = score.yaw(timeMs) - mix(origin.bodyYaw, target.bodyYaw, swing);
    foot.yaw =
      mix(origin.yaw, target.yaw, swing) + pivoted * PIVOT_RATIO * smoothstep(0, PIVOT_RISE, rise);

    const peelsOff =
      upcoming === undefined
        ? 0
        : smoothstep(upcoming.startMs - HEEL_LEAD_MS, upcoming.startMs, timeMs);
    const peelRatio = 0.5;
    const settling = next === 0 ? 0 : 1 - swing;
    const swingPitch =
      SWING_HEEL_PITCH * Math.max(peelsOff * peelRatio, settling * peelRatio + airborne * peelRatio);
    foot.heelPitch = rise + swingPitch;
    foot.toePitch = SWING_HEEL_PITCH * SWING_TOE_PITCH_RATIO * airborne;
    if (score.kick?.side === side) {
      applyKick(foot, score.kick.amount(timeMs));
    }
  }

  return { writeFoot };
}

/**
 * Where the weight is: on the standing leg while the other foot is in the air, then it travels to the
 * foot that has landed. Between the steps it goes where the score asks.
 * @param {Step[]} steps
 * @param {[number, number][]} idleKeys Weight at other times, away from the steps.
 * @returns {(timeMs: number) => number} From -1 (all on the right leg) to 1 (all on the left leg).
 */
export function createWeightCurve(steps, idleKeys) {
  const stepKeys = steps.map(({ side, startMs, endMs }) => [
    (startMs + endMs) / 2,
    -SIDE_SIGNS[side],
  ]);
  return createFluidCurve([...stepKeys, ...idleKeys].sort(([a], [b]) => a - b));
}
