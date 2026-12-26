/**
 * Measurements of the two figures, in metres, in the rest pose: standing straight on y = 0, facing
 * +z, arms hanging along the body.
 */

/**
 * @typedef {object} Proportions
 * @property {number} hipHeight Height of the hip joints and origin of the pelvis.
 * @property {number} hipHalfSpan Distance from the middle to a hip joint.
 * @property {number} waistHeight Joint between the pelvis and the lower back.
 * @property {number} chestHeight Joint between the lower back and the rib cage.
 * @property {number} shoulderHeight
 * @property {number} shoulderHalfSpan Distance from the middle to a shoulder joint.
 * @property {number} neckHeight Joint between the rib cage and the neck.
 * @property {number} skullHeight Joint between the neck and the head, level with the chin.
 * @property {number} headHeight From the chin to the top of the skull, without hair.
 * @property {number} thighLength
 * @property {number} shinLength
 * @property {number} ankleHeight
 * @property {number} ballForward From the ankle to the ball of the foot.
 * @property {number} upperArmLength
 * @property {number} forearmLength
 * @property {number} palmLength From the wrist to the knuckles.
 */

/** @type {Readonly<Proportions>} */
export const HIS_PROPORTIONS = Object.freeze({
  hipHeight: 0.96,
  hipHalfSpan: 0.088,
  waistHeight: 1.07,
  chestHeight: 1.22,
  shoulderHeight: 1.45,
  shoulderHalfSpan: 0.182,
  neckHeight: 1.5,
  skullHeight: 1.585,
  headHeight: 0.222,
  thighLength: 0.445,
  shinLength: 0.435,
  ankleHeight: 0.08,
  ballForward: 0.13,
  upperArmLength: 0.3,
  forearmLength: 0.265,
  palmLength: 0.092,
});

/** @type {Readonly<Proportions>} */
export const HER_PROPORTIONS = Object.freeze({
  hipHeight: 0.9,
  hipHalfSpan: 0.084,
  waistHeight: 0.99,
  chestHeight: 1.13,
  shoulderHeight: 1.34,
  shoulderHalfSpan: 0.15,
  neckHeight: 1.385,
  skullHeight: 1.47,
  headHeight: 0.206,
  thighLength: 0.42,
  shinLength: 0.405,
  ankleHeight: 0.075,
  ballForward: 0.115,
  upperArmLength: 0.275,
  forearmLength: 0.24,
  palmLength: 0.08,
});

/** The neck leans forward from the back of the rib cage to the base of the skull. */
export const NECK_SETBACK = -0.018;
export const SKULL_ADVANCE = 0.012;
/** Distance from the middle to the inner end of a collarbone. */
export const COLLARBONE_HALF_SPAN = 0.03;
