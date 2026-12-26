/**
 * The articulated body: turns a pose (angles of the trunk, places of the feet, targets of the wrists)
 * into one frame per bone. Limbs are solved by inverse kinematics, so bones never stretch.
 */
import { mix, smoothstep } from '../easing.js';
import {
  createFrames,
  directionToWorld,
  normalize,
  pointToWorld,
  setFrameAlong,
  setFrameAngles,
  setFrameHinged,
  setFrameOrigin,
} from './frames.js';
import { COLLARBONE_HALF_SPAN, NECK_SETBACK, SKULL_ADVANCE } from './proportions.js';

const DEGREES = Math.PI / 180;

/** Limb bones come in pairs: the left one, then the right one at the next index. */
export const BONE = Object.freeze({
  pelvis: 0,
  waist: 1,
  chest: 2,
  neck: 3,
  head: 4,
  collarbone: 5,
  upperArm: 7,
  forearm: 9,
  hand: 11,
  thigh: 13,
  shin: 15,
  foot: 17,
  toes: 19,
  fingers: 21,
});
export const BONE_COUNT = 23;

export const LEFT = 0;
export const RIGHT = 1;
/** Sign of the local x axis on each side. */
export const SIDE_SIGNS = Object.freeze([1, -1]);

const FORWARD = Object.freeze([0, 0, 1]);

/** A limb always keeps a trace of bend: a perfectly straight one snaps when it folds again. */
const MAX_LIMB_EXTENSION = 0.998;
const MIN_LIMB_EXTENSION = 0.35;

/** A standing leg is almost straight, never locked. */
const STANDING_LEG_EXTENSION = 0.993;
/** Softness of the passage from one standing leg to the other. */
const HEIGHT_BLEND_METERS = 0.007;

const COLLARBONE_MAX_LIFT = 30 * DEGREES;
const COLLARBONE_MAX_ADVANCE = 16 * DEGREES;
/** Slope of the arm (vertical over reach) at which the shoulder starts to follow it up. */
const COLLARBONE_LIFT_FROM_SLOPE = -0.35;

/**
 * Finds the middle joint and the end of a two-bone limb.
 * @param {ArrayLike<number>} root
 * @param {ArrayLike<number>} target Where the end should be. Brought back within reach if needed.
 * @param {number} upperLength
 * @param {number} lowerLength
 * @param {ArrayLike<number>} pole Direction in which the middle joint points.
 * @param {Float64Array} middle Receives the elbow or the knee.
 * @param {Float64Array} end Receives the wrist or the ankle.
 */
export function solveLimb(root, target, upperLength, lowerLength, pole, middle, end) {
  let x = target[0] - root[0];
  let y = target[1] - root[1];
  let z = target[2] - root[2];
  const wanted = Math.hypot(x, y, z);
  x /= wanted;
  y /= wanted;
  z /= wanted;
  const fullReach = upperLength + lowerLength;
  const reach = Math.min(
    fullReach * MAX_LIMB_EXTENSION,
    Math.max(fullReach * MIN_LIMB_EXTENSION, wanted),
  );
  const along = (upperLength ** 2 - lowerLength ** 2 + reach ** 2) / (2 * reach);
  const aside = Math.sqrt(Math.max(0, upperLength ** 2 - along ** 2));
  const poleAlong = pole[0] * x + pole[1] * y + pole[2] * z;
  const asideX = pole[0] - poleAlong * x;
  const asideY = pole[1] - poleAlong * y;
  const asideZ = pole[2] - poleAlong * z;
  const asideScale = aside / Math.hypot(asideX, asideY, asideZ);

  middle[0] = root[0] + x * along + asideX * asideScale;
  middle[1] = root[1] + y * along + asideY * asideScale;
  middle[2] = root[2] + z * along + asideZ * asideScale;
  end[0] = root[0] + x * reach;
  end[1] = root[1] + y * reach;
  end[2] = root[2] + z * reach;
}

/** Mutable description of one instant of a figure. Angles in radians, places in metres. */
export function createPose() {
  const createAngles = () => ({ yaw: 0, pitch: 0, roll: 0 });
  const createFoot = () => ({ ball: new Float64Array(3), yaw: 0, heelPitch: 0, toePitch: 0 });
  const createArm = () => ({
    wrist: new Float64Array(3),
    pole: new Float64Array(3),
    handDirection: new Float64Array(3),
    palm: new Float64Array(3),
    fingerCurl: 0,
  });
  return {
    pelvisPosition: new Float64Array(3),
    pelvis: createAngles(),
    chest: createAngles(),
    head: createAngles(),
    feet: [createFoot(), createFoot()],
    arms: [createArm(), createArm()],
  };
}

/**
 * @param {import('./proportions.js').Proportions} proportions
 */
export function createSkeleton(proportions) {
  const frames = createFrames(BONE_COUNT);
  const root = new Float64Array(3);
  const middle = new Float64Array(3);
  const end = new Float64Array(3);
  const direction = new Float64Array(3);
  const front = new Float64Array(3);
  const armReach = proportions.upperArmLength + proportions.forearmLength;

  const waistOffset = [0, proportions.waistHeight - proportions.hipHeight, 0];
  const chestOffset = [0, proportions.chestHeight - proportions.waistHeight, 0];
  const neckOffset = [0, proportions.neckHeight - proportions.chestHeight, NECK_SETBACK];
  const skullOffset = [
    0,
    proportions.skullHeight - proportions.neckHeight,
    SKULL_ADVANCE - NECK_SETBACK,
  ];
  const collarboneOffsets = SIDE_SIGNS.map((sign) => [
    sign * COLLARBONE_HALF_SPAN,
    proportions.shoulderHeight - proportions.chestHeight,
    0,
  ]);
  const shoulderOffsets = SIDE_SIGNS.map((sign) => [
    sign * (proportions.shoulderHalfSpan - COLLARBONE_HALF_SPAN),
    0,
    0,
  ]);
  const restingShoulders = SIDE_SIGNS.map((sign) => [
    sign * proportions.shoulderHalfSpan,
    proportions.shoulderHeight - proportions.chestHeight,
    0,
  ]);
  const hipOffsets = SIDE_SIGNS.map((sign) => [sign * proportions.hipHalfSpan, 0, 0]);
  const knucklesOffset = [0, -proportions.palmLength, 0];
  const ankleOffset = [0, proportions.ankleHeight, -proportions.ballForward];

  function attach(bone, parent, offset) {
    pointToWorld(frames, parent, offset, root);
    setFrameOrigin(frames, bone, root);
  }

  function setBlendedAngles(bone, from, to) {
    setFrameAngles(
      frames,
      bone,
      mix(from.yaw, to.yaw, 0.5),
      mix(from.pitch, to.pitch, 0.5),
      mix(from.roll, to.roll, 0.5),
    );
  }

  /** Places the pelvis, the spine and the head. */
  function solveTrunk(pose) {
    const { pelvis, chest, head } = pose;
    setFrameAngles(frames, BONE.pelvis, pelvis.yaw, pelvis.pitch, pelvis.roll);
    setFrameOrigin(frames, BONE.pelvis, pose.pelvisPosition);
    setBlendedAngles(BONE.waist, pelvis, chest);
    attach(BONE.waist, BONE.pelvis, waistOffset);
    setFrameAngles(frames, BONE.chest, chest.yaw, chest.pitch, chest.roll);
    attach(BONE.chest, BONE.waist, chestOffset);
    setBlendedAngles(BONE.neck, chest, head);
    attach(BONE.neck, BONE.chest, neckOffset);
    setFrameAngles(frames, BONE.head, head.yaw, head.pitch, head.roll);
    attach(BONE.head, BONE.neck, skullOffset);
  }

  function setLimbFrames(upperBone, lowerBone, kneeLikeSign) {
    direction[0] = middle[0] - root[0];
    direction[1] = middle[1] - root[1];
    direction[2] = middle[2] - root[2];
    normalize(direction);
    const chordMiddle = 0.5;
    front[0] = kneeLikeSign * (middle[0] - mix(root[0], end[0], chordMiddle));
    front[1] = kneeLikeSign * (middle[1] - mix(root[1], end[1], chordMiddle));
    front[2] = kneeLikeSign * (middle[2] - mix(root[2], end[2], chordMiddle));
    setFrameAlong(frames, upperBone, direction, front);
    setFrameOrigin(frames, upperBone, root);
    direction[0] = end[0] - middle[0];
    direction[1] = end[1] - middle[1];
    direction[2] = end[2] - middle[2];
    normalize(direction);
    setFrameAlong(frames, lowerBone, direction, front);
    setFrameOrigin(frames, lowerBone, middle);
  }

  function solveFeet(pose) {
    for (let side = LEFT; side <= RIGHT; side += 1) {
      const foot = pose.feet[side];
      setFrameAngles(frames, BONE.toes + side, foot.yaw, foot.toePitch, 0);
      setFrameOrigin(frames, BONE.toes + side, foot.ball);
      setFrameAngles(frames, BONE.foot + side, foot.yaw, foot.heelPitch, 0);
      setFrameOrigin(frames, BONE.foot + side, foot.ball);
    }
  }

  /**
   * Lowers the pelvis until both feet are within reach, as the knee of the free leg does: the hips
   * draw an arc over the standing foot. The feet must be solved first.
   */
  function settlePelvis(pose) {
    const { pelvis, pelvisPosition } = pose;
    setFrameAngles(frames, BONE.pelvis, pelvis.yaw, pelvis.pitch, pelvis.roll);
    const legReach = (proportions.thighLength + proportions.shinLength) * STANDING_LEG_EXTENSION;
    let crowding = Math.exp(-pelvisPosition[1] / HEIGHT_BLEND_METERS);
    for (let side = LEFT; side <= RIGHT; side += 1) {
      pointToWorld(frames, BONE.foot + side, ankleOffset, end);
      directionToWorld(frames, BONE.pelvis, hipOffsets[side], direction);
      const x = pelvisPosition[0] + direction[0] - end[0];
      const z = pelvisPosition[2] + direction[2] - end[2];
      const highest = end[1] + Math.sqrt(legReach ** 2 - x * x - z * z) - direction[1];
      crowding += Math.exp(-highest / HEIGHT_BLEND_METERS);
    }
    pelvisPosition[1] = -Math.log(crowding) * HEIGHT_BLEND_METERS;
  }

  /** Places both legs. The feet and the trunk must be solved first. */
  function solveLegs(pose) {
    for (let side = LEFT; side <= RIGHT; side += 1) {
      const foot = pose.feet[side];
      const ankle = end;
      pointToWorld(frames, BONE.foot + side, ankleOffset, ankle);
      pointToWorld(frames, BONE.pelvis, hipOffsets[side], root);
      const kneeYaw = mix(foot.yaw, pose.pelvis.yaw, 0.5);
      front[0] = Math.sin(kneeYaw);
      front[1] = 0;
      front[2] = Math.cos(kneeYaw);
      solveLimb(root, ankle, proportions.thighLength, proportions.shinLength, front, middle, end);
      setLimbFrames(BONE.thigh + side, BONE.shin + side, 1);
    }
  }

  /** Lets the shoulder follow the hand up and forward, as a real shoulder blade does. */
  function solveCollarbone(pose, side) {
    const { wrist } = pose.arms[side];
    attach(BONE.collarbone + side, BONE.chest, collarboneOffsets[side]);
    const slope = (wrist[1] - root[1]) / armReach;
    directionToWorld(frames, BONE.chest, FORWARD, front);
    const advance =
      ((wrist[0] - root[0]) * front[0] + (wrist[2] - root[2]) * front[2]) / armReach;
    const lift = COLLARBONE_MAX_LIFT * smoothstep(COLLARBONE_LIFT_FROM_SLOPE, 1, slope);
    const forward = COLLARBONE_MAX_ADVANCE * smoothstep(0, 1, advance);
    const sign = SIDE_SIGNS[side];
    setFrameAngles(
      frames,
      BONE.collarbone + side,
      pose.chest.yaw - sign * forward,
      pose.chest.pitch,
      pose.chest.roll + sign * lift,
    );
  }

  /** World position of a shoulder joint for the current trunk, before the arm pulls on it. */
  function readShoulder(side, out) {
    pointToWorld(frames, BONE.chest, restingShoulders[side], out);
  }

  /** Places one arm. The trunk must be solved first. */
  function solveArm(pose, side) {
    const arm = pose.arms[side];
    solveCollarbone(pose, side);
    pointToWorld(frames, BONE.collarbone + side, shoulderOffsets[side], root);
    solveLimb(
      root,
      arm.wrist,
      proportions.upperArmLength,
      proportions.forearmLength,
      arm.pole,
      middle,
      end,
    );
    setLimbFrames(BONE.upperArm + side, BONE.forearm + side, -1);
    setFrameAlong(frames, BONE.hand + side, arm.handDirection, arm.palm);
    setFrameOrigin(frames, BONE.hand + side, end);
    setFrameHinged(frames, BONE.fingers + side, BONE.hand + side, arm.fingerCurl);
    attach(BONE.fingers + side, BONE.hand + side, knucklesOffset);
  }

  return { frames, proportions, solveFeet, settlePelvis, solveTrunk, solveLegs, solveArm, readShoulder };
}
