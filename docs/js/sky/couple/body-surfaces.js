/**
 * Builds the surfaces of a figure from its rings, in the rest pose, with the bones that carry them.
 */
import { smoothstep } from '../easing.js';
import { COLLARBONE_HALF_SPAN, NECK_SETBACK, SKULL_ADVANCE } from './proportions.js';
import { BONE, BONE_COUNT, LEFT, RIGHT, SIDE_SIGNS } from './skeleton.js';
import { createSmoothCurve } from './smooth-curve.js';

const DEGREES = Math.PI / 180;

/** Half of the length over which two bones share the points around their joint. */
const SPINE_BLEND_METERS = 0.07;
const NECK_BLEND_METERS = 0.03;
const HIP_BLEND_METERS = 0.07;
const KNEE_BLEND_METERS = 0.05;
const ELBOW_BLEND_METERS = 0.03;
const TOE_BLEND_METERS = 0.02;
/** The outer part of the upper trunk follows the collarbones. */
const SHOULDER_BLEND_FROM = 0.45;

const FACE_DENSITY = 1.7;
const PROFILE_DENSITY = 11;
const PROFILE_HALF_ANGLE = 13 * DEGREES;
const NOSE_HALF_ANGLE = 15 * DEGREES;
const HAND_DENSITY = 3.2;
const HAIR_DENSITY = 6;
/** How far hair points may stand off the smooth outline, as a share of the size of the head. */
const HAIR_SCATTER = 0.13;
/** The skin under the hair hardly shows. */
const SCALP_DENSITY = 0.5;
const HEM_DENSITY = 2.6;
const HEM_HALF_WIDTH_METERS = 0.008;
const SOLE_DENSITY = 0.25;
const HAIRLINE_SOFTNESS = 0.05;

const FINGER_DENSITY = 4;
/** From the index to the little finger. */
const FINGER_LENGTH_RATIOS = [0.92, 1, 0.94, 0.76];
const FINGER_MIDDLE_RANK = 1.5;
const FINGER_TAPER = 0.35;
const FINGER_FAN = 0.12;
/** How far the tips bend toward the palm, as a share of the length of the fingers. */
const FINGER_ROUNDNESS = 0.3;

const THUMB_LENGTH_METERS = 0.062;
const THUMB_RADIUS_METERS = 0.0105;
const THUMB_START_METERS = 0.03;
const THUMB_SPREAD = 0.75;

const bell = (offset, halfWidth) => Math.exp(-((offset / halfWidth) ** 2));

function createOutline(rings) {
  const readColumn = (column) => createSmoothCurve(rings.map((ring) => [ring[0], ring[column]]));
  return {
    from: rings[0][0],
    to: rings.at(-1)[0],
    halfWidth: readColumn(1),
    front: readColumn(2),
    back: readColumn(3),
  };
}

/** Rest position of the origin of every bone. In the rest pose every frame is parallel to the world. */
export function createRestOrigins(proportions) {
  const origins = Array.from({ length: BONE_COUNT }, () => [0, 0, 0]);
  const { hipHeight, shoulderHeight, thighLength, upperArmLength, forearmLength } = proportions;
  origins[BONE.pelvis] = [0, hipHeight, 0];
  origins[BONE.waist] = [0, proportions.waistHeight, 0];
  origins[BONE.chest] = [0, proportions.chestHeight, 0];
  origins[BONE.neck] = [0, proportions.neckHeight, NECK_SETBACK];
  origins[BONE.head] = [0, proportions.skullHeight, SKULL_ADVANCE];
  SIDE_SIGNS.forEach((sign, side) => {
    const shoulder = sign * proportions.shoulderHalfSpan;
    const hip = sign * proportions.hipHalfSpan;
    origins[BONE.collarbone + side] = [sign * COLLARBONE_HALF_SPAN, shoulderHeight, 0];
    origins[BONE.upperArm + side] = [shoulder, shoulderHeight, 0];
    origins[BONE.forearm + side] = [shoulder, shoulderHeight - upperArmLength, 0];
    origins[BONE.hand + side] = [shoulder, shoulderHeight - upperArmLength - forearmLength, 0];
    origins[BONE.fingers + side] = [
      shoulder,
      shoulderHeight - upperArmLength - forearmLength - proportions.palmLength,
      0,
    ];
    origins[BONE.thigh + side] = [hip, hipHeight, 0];
    origins[BONE.shin + side] = [hip, hipHeight - thighLength, 0];
    origins[BONE.foot + side] = [hip, 0, proportions.ballForward];
    origins[BONE.toes + side] = [hip, 0, proportions.ballForward];
  });
  return origins;
}

const bindTo = (bone) => ({ first: bone, second: bone, secondWeight: 0 });

/** Shares a point between the two bones around the nearest joint, met in order along a part. */
function bindAcross(joints, position) {
  for (const { at, blend, before, after } of joints) {
    if (position < at - blend) {
      return bindTo(before);
    }
    if (position <= at + blend) {
      return {
        first: before,
        second: after,
        secondWeight: smoothstep(at - blend, at + blend, position),
      };
    }
  }
  return bindTo(joints.at(-1).after);
}

function createTrunk(rings, proportions) {
  const outline = createOutline(rings);
  const joints = [
    { at: proportions.waistHeight, blend: SPINE_BLEND_METERS, before: BONE.pelvis, after: BONE.waist },
    { at: proportions.chestHeight, blend: SPINE_BLEND_METERS, before: BONE.waist, after: BONE.chest },
  ];
  const beltHeight = proportions.hipHeight + (proportions.waistHeight - proportions.hipHeight) / 2;
  return {
    from: outline.from,
    to: outline.to,
    brightness: 0.45,
    place(at, angle, out) {
      const aside = Math.sin(angle);
      const depth = Math.cos(angle);
      out[0] = outline.halfWidth(at) * aside;
      out[1] = at;
      out[2] = depth * (depth > 0 ? outline.front(at) : outline.back(at));
    },
    density: (at) => 1 + HEM_DENSITY * bell(at - beltHeight, HEM_HALF_WIDTH_METERS),
    bind([x, y]) {
      const outer = smoothstep(SHOULDER_BLEND_FROM, 1, Math.abs(x) / proportions.shoulderHalfSpan);
      const upper = smoothstep(proportions.chestHeight, proportions.shoulderHeight, y);
      if (outer * upper > 0) {
        const side = x > 0 ? LEFT : RIGHT;
        return {
          first: BONE.chest,
          second: BONE.collarbone + side,
          secondWeight: outer * upper,
        };
      }
      return bindAcross(joints, y);
    },
  };
}

function createNeck(rings, proportions) {
  const outline = createOutline(rings);
  const { neckHeight, skullHeight } = proportions;
  const joints = [
    { at: neckHeight, blend: NECK_BLEND_METERS, before: BONE.chest, after: BONE.neck },
    { at: skullHeight, blend: NECK_BLEND_METERS, before: BONE.neck, after: BONE.head },
  ];
  return {
    from: outline.from,
    to: outline.to,
    brightness: 0.55,
    place(at, angle, out) {
      const depth = Math.cos(angle);
      const advance = NECK_SETBACK + (at / (skullHeight - neckHeight)) * (SKULL_ADVANCE - NECK_SETBACK);
      out[0] = outline.halfWidth(at) * Math.sin(angle);
      out[1] = neckHeight + at;
      out[2] = advance + depth * (depth > 0 ? outline.front(at) : outline.back(at));
    },
    density: () => 1.7,
    bind: ([, y]) => bindAcross(joints, y),
  };
}

/**
 * The skull and the face. `place` writes a point of it, moved outward by a thickness in metres.
 */
export function createHeadOutline(rings, proportions) {
  const outline = createOutline(rings);
  const relief = createSmoothCurve(rings.map((ring) => [ring[0], ring[4]]));
  const { headHeight, skullHeight } = proportions;
  function place(at, angle, thickness, out) {
    const depth = Math.cos(angle);
    const reach = depth > 0 ? outline.front(at) : outline.back(at);
    const middle = relief(at) * bell(angle, NOSE_HALF_ANGLE);
    out[0] = (outline.halfWidth(at) * headHeight + thickness) * Math.sin(angle);
    out[1] = skullHeight + at * headHeight + thickness * Math.max(0, at) ** 2;
    out[2] = SKULL_ADVANCE + (reach * headHeight + thickness) * depth + middle * headHeight;
  }
  return { from: outline.from, to: outline.to, place };
}

/** Share of hair at a place of the head: 0 on the face, 1 inside the hair. */
function createHairMask(hairlineDegrees) {
  const hairline = createSmoothCurve(hairlineDegrees);
  return (at, angle) => {
    const limit = hairline(Math.abs(angle) / DEGREES);
    return smoothstep(limit - HAIRLINE_SOFTNESS, limit, at);
  };
}

function createHeadParts(shape, proportions) {
  const outline = createHeadOutline(shape.head, proportions);
  const hairMask = createHairMask(shape.hairlineDegrees);
  const hairThickness = createSmoothCurve(shape.hairThickness);
  const bind = () => bindTo(BONE.head);
  const { from, to } = outline;
  const face = {
    from,
    to,
    brightness: 0.6,
    place: (at, angle, out) => outline.place(at, angle, 0, out),
    density(at, angle) {
      const skin = FACE_DENSITY + PROFILE_DENSITY * bell(angle, PROFILE_HALF_ANGLE);
      return skin + (SCALP_DENSITY - skin) * hairMask(at, angle);
    },
    bind,
  };
  const hair = {
    from,
    to,
    brightness: 0.8,
    place: (at, angle, out) => outline.place(at, angle, hairThickness(at), out),
    density: (at, angle) => HAIR_DENSITY * hairMask(at, angle),
    bind,
    scatter: {
      ratio: HAIR_SCATTER,
      center: [0, proportions.skullHeight + proportions.headHeight / 2, SKULL_ADVANCE],
    },
  };
  return [face, hair];
}

/**
 * A piece of limb that hangs from `origin`. `bindAt` gives the bones for a distance from it.
 */
function createLimbSegment({ rings, origin, density, brightness, bindAt }) {
  const outline = createOutline(rings);
  return {
    from: outline.from,
    to: outline.to,
    brightness,
    place(at, angle, out) {
      const depth = Math.cos(angle);
      out[0] = origin[0] + outline.halfWidth(at) * Math.sin(angle);
      out[1] = origin[1] - at;
      out[2] = origin[2] + depth * (depth > 0 ? outline.front(at) : outline.back(at));
    },
    density,
    bind: ([, y]) => bindAt(origin[1] - y),
  };
}

/** Four fingers, side by side, bent toward the palm by their own roundness. */
function createFingers(side, origin, { length, radius, spacing }) {
  const sign = SIDE_SIGNS[side];
  return FINGER_LENGTH_RATIOS.map((ratio, rank) => {
    const aside = sign * spacing * (FINGER_MIDDLE_RANK - rank);
    return {
      from: 0,
      to: 1,
      brightness: 0.85,
      place(at, angle, out) {
        const along = at * length * ratio;
        const thickness = radius * Math.sqrt(Math.max(0, 1 - at ** 6)) * (1 - at * FINGER_TAPER);
        out[0] = origin[0] + aside * (1 + at * FINGER_FAN) + thickness * Math.sin(angle);
        out[1] = origin[1] - along;
        out[2] = origin[2] + at * at * length * FINGER_ROUNDNESS + thickness * Math.cos(angle);
      },
      density: () => FINGER_DENSITY,
      bind: () => bindTo(BONE.fingers + side),
    };
  });
}

function createThumb(side, origin) {
  const sign = SIDE_SIGNS[side];
  const rootAside = 0.02;
  return {
    from: 0,
    to: 1,
    brightness: 0.8,
    place(at, angle, out) {
      const radius = THUMB_RADIUS_METERS * Math.sqrt(Math.max(0, 1 - at ** 4));
      const along = at * THUMB_LENGTH_METERS;
      out[0] = origin[0] + sign * (rootAside + along * THUMB_SPREAD) + radius * Math.sin(angle);
      out[1] = origin[1] - THUMB_START_METERS - along;
      out[2] = origin[2] + along * 0.25 + radius * Math.cos(angle);
    },
    density: () => HAND_DENSITY,
    bind: () => bindTo(BONE.hand + side),
  };
}

function createArmParts(shape, proportions, origins, side) {
  const { upperArmLength, forearmLength } = proportions;
  const [upperArm, forearm, hand] = [BONE.upperArm + side, BONE.forearm + side, BONE.hand + side];
  const elbow = { blend: ELBOW_BLEND_METERS, before: upperArm, after: forearm };
  const wrist = { at: forearmLength, blend: ELBOW_BLEND_METERS / 2, before: forearm, after: hand };
  return [
    createLimbSegment({
      rings: shape.upperArm,
      origin: origins[upperArm],
      density: () => 1.25,
      brightness: 0.5,
      bindAt: (at) => bindAcross([{ ...elbow, at: upperArmLength }], at),
    }),
    createLimbSegment({
      rings: shape.forearm,
      origin: origins[forearm],
      density: () => 1.7,
      brightness: 0.6,
      bindAt: (at) => bindAcross([{ ...elbow, at: 0 }, wrist], at),
    }),
    createLimbSegment({
      rings: shape.hand,
      origin: origins[hand],
      density: () => HAND_DENSITY,
      brightness: 0.8,
      bindAt: () => bindTo(hand),
    }),
    createThumb(side, origins[hand]),
    ...createFingers(side, origins[BONE.fingers + side], shape.fingers),
  ];
}

function createShoe(rings, origins, side, proportions) {
  const [x] = origins[BONE.foot + side];
  const halfWidth = createSmoothCurve(rings.map(([at, width]) => [at, width]));
  const height = createSmoothCurve(rings.map(([at, , top]) => [at, top]));
  const toeJoint = {
    at: proportions.ballForward,
    blend: TOE_BLEND_METERS,
    before: BONE.foot + side,
    after: BONE.toes + side,
  };
  return {
    from: rings[0][0],
    to: rings.at(-1)[0],
    brightness: 0.55,
    place(at, angle, out) {
      out[0] = x + halfWidth(at) * Math.sin(angle);
      out[1] = height(at) * Math.max(0, Math.cos(angle));
      out[2] = at;
    },
    density: (at, angle) => (Math.cos(angle) > 0 ? 1.9 : SOLE_DENSITY),
    bind: ([, , z]) => bindAcross([toeJoint], z),
  };
}

function createLegParts(shape, proportions, origins, side) {
  const [thigh, shin] = [BONE.thigh + side, BONE.shin + side];
  const knee = { blend: KNEE_BLEND_METERS, before: thigh, after: shin };
  const hip = { at: 0, blend: HIP_BLEND_METERS, before: BONE.pelvis, after: thigh };
  const cuff = shape.shin.at(-1)[0];
  return [
    createLimbSegment({
      rings: shape.thigh,
      origin: origins[thigh],
      density: () => 1,
      brightness: 0.45,
      bindAt: (at) => bindAcross([hip, { ...knee, at: proportions.thighLength }], at),
    }),
    createLimbSegment({
      rings: shape.shin,
      origin: origins[shin],
      density: (at) => 1.15 + HEM_DENSITY * bell(at - cuff, HEM_HALF_WIDTH_METERS),
      brightness: 0.45,
      bindAt: (at) => bindAcross([{ ...knee, at: 0 }], at),
    }),
    createShoe(shape.shoe, origins, side, proportions),
  ];
}

/** @returns Every surface of a figure, each with its shape, its density and the bones it follows. */
export function createBodySurfaces(shape, proportions) {
  const origins = createRestOrigins(proportions);
  const parts = [
    createTrunk(shape.trunk, proportions),
    createNeck(shape.neck, proportions),
    ...createHeadParts(shape, proportions),
  ];
  for (const side of [LEFT, RIGHT]) {
    parts.push(...createArmParts(shape, proportions, origins, side));
    parts.push(...createLegParts(shape, proportions, origins, side));
  }
  return parts;
}
