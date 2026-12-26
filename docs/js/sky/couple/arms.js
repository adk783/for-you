/**
 * Poses the arms. A hand hangs, floats beside the body, holds the hand of the partner or rests on the
 * partner, and glides from one state to the next.
 */
import { mix, smoothstep } from '../easing.js';
import { blendToward, directionToWorld, normalize, pointToWorld } from './frames.js';
import { BONE, LEFT, RIGHT, SIDE_SIGNS } from './skeleton.js';

const DEGREES = Math.PI / 180;

/** A free hand trails behind the turns and the travels of the trunk. */
const TRAIL_MS = 190;
const FINGERTIP_TRAIL_MS = 300;
/** Wrist of a free arm, from the shoulder. `drop` is a share of the length of the arm. */
const HANGING_ARM = Object.freeze({ aside: 0.075, forward: 0.1, drop: 0.92 });
const FLOATING_ARM = Object.freeze({ aside: 0.27, forward: 0.14, drop: 0.62 });
const FREE_POLE_ASIDE = 0.55;
const HAND_DROOP = Object.freeze({ aside: 0.12, forward: 0.3, floatAside: 0.75 });
/** The arm swings opposite to the leg that steps. */
const ARM_SWING_METERS = 0.045;
const ARM_SWING_DELAY_MS = 160;

/** From the wrist to the point where two joined hands meet. */
const GRIP_TO_WRIST_METERS = 0.082;
/** Height of the grip above the shoulder at which the elbow has moved from under to beside the arm. */
const RAISED_GRIP_METERS = 0.25;
const LOW_GRIP_POLE = Object.freeze([0.4, -1, -0.12]);
const RAISED_GRIP_POLE = Object.freeze([1, -0.35, 0.15]);
/** Height of the grip above the shoulder between which the joined palms roll to face each other. */
const PALM_TURN_FROM_METERS = -0.2;
const PALM_TURN_TO_METERS = 0.33;
const GRIP_PALM_FORWARD = 0.3;

const RELAXED_CURL = 24 * DEGREES;
const GRIP_CURL = 58 * DEGREES;
const RESTING_CURL = 12 * DEGREES;

export function createArmPoser() {
  const shoulder = new Float64Array(3);
  const local = new Float64Array(3);
  const world = new Float64Array(3);

  function poseFreeArm({ tracks, pose, skeleton }, side, timeMs) {
    const arm = pose.arms[side];
    const { proportions, frames } = skeleton;
    const armLength = proportions.upperArmLength + proportions.forearmLength;
    const sign = SIDE_SIGNS[side];
    const floating = tracks.arms[side].floatWeight(timeMs);
    const swing = sign * tracks.weight(timeMs - ARM_SWING_DELAY_MS) * ARM_SWING_METERS;
    const yaw = tracks.yaw(timeMs - TRAIL_MS);
    const aside = sign * mix(HANGING_ARM.aside, FLOATING_ARM.aside, floating);
    const forward = mix(HANGING_ARM.forward, FLOATING_ARM.forward, floating) + swing;
    const trailX = tracks.x(timeMs - TRAIL_MS) - tracks.x(timeMs);
    const trailZ = tracks.z(timeMs - TRAIL_MS) - tracks.z(timeMs);
    arm.wrist[0] = shoulder[0] + Math.cos(yaw) * aside + Math.sin(yaw) * forward + trailX;
    arm.wrist[1] = shoulder[1] - armLength * mix(HANGING_ARM.drop, FLOATING_ARM.drop, floating);
    arm.wrist[2] = shoulder[2] - Math.sin(yaw) * aside + Math.cos(yaw) * forward + trailZ;

    local[0] = sign * FREE_POLE_ASIDE;
    local[1] = -floating;
    local[2] = -1;
    directionToWorld(frames, BONE.chest, local, arm.pole);

    const handYaw = tracks.yaw(timeMs - FINGERTIP_TRAIL_MS);
    const handAside = sign * mix(HAND_DROOP.aside, HAND_DROOP.floatAside, floating);
    arm.handDirection[0] = Math.sin(handYaw) * HAND_DROOP.forward + Math.cos(handYaw) * handAside;
    arm.handDirection[1] = -1;
    arm.handDirection[2] = Math.cos(handYaw) * HAND_DROOP.forward - Math.sin(handYaw) * handAside;
    local[0] = -sign;
    local[1] = -floating;
    local[2] = -0.35;
    directionToWorld(frames, BONE.chest, local, arm.palm);
    arm.fingerCurl = RELAXED_CURL;
  }

  function blendGrip({ pose, skeleton }, partner, side, weight, grip, palmUp) {
    const arm = pose.arms[side];
    const isRaised = smoothstep(0, RAISED_GRIP_METERS, grip[1] - shoulder[1]);
    for (let axis = 0; axis < 3; axis += 1) {
      world[axis] = shoulder[axis] - grip[axis];
    }
    normalize(world);
    for (let axis = 0; axis < 3; axis += 1) {
      const wrist = grip[axis] + world[axis] * GRIP_TO_WRIST_METERS;
      arm.wrist[axis] = mix(arm.wrist[axis], wrist, weight);
      arm.handDirection[axis] = mix(arm.handDirection[axis], -world[axis], weight);
      local[axis] = mix(LOW_GRIP_POLE[axis], RAISED_GRIP_POLE[axis], isRaised);
    }
    local[0] *= SIDE_SIGNS[side];
    directionToWorld(skeleton.frames, BONE.chest, local, world);
    blendToward(arm.pole, world, weight);
    // Low, one hand lies in the other. Raised, the two palms face each other: between the two, the
    // wrists roll outward, on the far side of the couple.
    const partnerX = partner.pose.pelvisPosition[0] - pose.pelvisPosition[0];
    const partnerZ = partner.pose.pelvisPosition[2] - pose.pelvisPosition[2];
    const partnerDistance = Math.hypot(partnerX, partnerZ);
    const facing = smoothstep(PALM_TURN_FROM_METERS, PALM_TURN_TO_METERS, grip[1] - shoulder[1]);
    const roll = facing * Math.PI;
    const outward = -Math.sin(roll);
    const toPartner = (1 - Math.cos(roll)) / 2;
    world[0] = (toPartner * partnerX) / partnerDistance;
    world[1] = palmUp * (1 - toPartner);
    world[2] = GRIP_PALM_FORWARD * (1 - toPartner) + outward + (toPartner * partnerZ) / partnerDistance;
    blendToward(arm.palm, world, weight);
    arm.fingerCurl = mix(arm.fingerCurl, GRIP_CURL, weight);
  }

  /** Brings the hand onto the partner, around the body and not through it. */
  function blendEmbrace({ pose, skeleton }, partner, side, weight, { anchor, caress }) {
    const arm = pose.arms[side];
    const partnerFrames = partner.skeleton.frames;
    for (let axis = 0; axis < 3; axis += 1) {
      local[axis] = anchor.position[axis] + anchor.caress[axis] * caress;
    }
    pointToWorld(partnerFrames, anchor.bone, local, world);
    blendToward(arm.wrist, world, weight);
    directionToWorld(skeleton.frames, BONE.chest, anchor.detour, world);
    const detour = Math.sin(Math.PI * weight) ** 2;
    for (let axis = 0; axis < 3; axis += 1) {
      arm.wrist[axis] += world[axis] * detour;
    }
    directionToWorld(partnerFrames, anchor.bone, anchor.direction, world);
    blendToward(arm.handDirection, world, weight);
    directionToWorld(partnerFrames, anchor.bone, anchor.palm, world);
    blendToward(arm.palm, world, weight);
    directionToWorld(skeleton.frames, BONE.chest, anchor.pole, world);
    blendToward(arm.pole, world, weight);
    arm.fingerCurl = mix(arm.fingerCurl, RESTING_CURL, weight);
  }

  const contact = { anchor: null, caress: 0 };

  /**
   * Poses both arms of a dancer. The trunks of both dancers must be solved first.
   * @param {object} dancer
   * @param {object} partner
   * @param {number} timeMs
   * @param {ArrayLike<number>} grip Where the joined hands are, in world space.
   * @param {1 | -1} palmUp Whether the palm of the joined hand faces up or down.
   */
  return function poseArms(dancer, partner, timeMs, grip, palmUp) {
    for (let side = LEFT; side <= RIGHT; side += 1) {
      const arm = dancer.tracks.arms[side];
      dancer.skeleton.readShoulder(side, shoulder);
      poseFreeArm(dancer, side, timeMs);
      blendGrip(dancer, partner, side, arm.gripWeight(timeMs), grip, palmUp);
      contact.anchor = arm.anchor;
      contact.caress = arm.caressAmount(timeMs);
      blendEmbrace(dancer, partner, side, arm.embraceWeight(timeMs), contact);
      normalize(dancer.pose.arms[side].handDirection);
      dancer.skeleton.solveArm(dancer.pose, side);
    }
  };
}
