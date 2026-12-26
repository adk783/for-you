/**
 * Plays the score: sets both skeletons for any instant.
 *
 * On top of the keys, both bodies share one slow pulse and follow the same rules: the hips go over the
 * standing leg and tilt, the rib cage answers the other way a little later, the head later still.
 */
import { smoothstep } from '../easing.js';
import { createArmPoser } from './arms.js';
import { createFootwork } from './footwork.js';
import { HER_PROPORTIONS, HIS_PROPORTIONS } from './proportions.js';
import { BEAT_MS, COUPLE_ORBIT, DURATION_MS, HER_SCORE, HIS_SCORE, JOINED_HANDS } from './score.js';
import { LEFT, RIGHT, createPose, createSkeleton } from './skeleton.js';
import { createFluidCurve } from './smooth-curve.js';
import { createAngleTrack, readScore, revolve } from './tracks.js';

const DEGREES = Math.PI / 180;

const CHEST_DELAY_MS = 110;
const HEAD_DELAY_MS = 230;

const HIP_TILT = 5.5 * DEGREES;
const SHOULDER_TILT = 4 * DEGREES;
const HEAD_TILT = 3 * DEGREES;
/** The hip of the free leg goes forward and the opposite shoulder with it. */
const HIP_TWIST = 4 * DEGREES;
const SHOULDER_TWIST = 3.5 * DEGREES;

/** Knees and chest give a little on every beat. */
const PULSE_DIP_METERS = 0.007;
const PULSE_CHEST_PITCH = 1.1 * DEGREES;
const PULSE_HEAD_PITCH = 1.5 * DEGREES;
const PULSE_GRIP_METERS = 0.011;

const BREATH_PERIOD_MS = 3700;
/** They do not breathe in step. */
const HER_BREATH_SHIFT_MS = 1300;
const BREATH_CHEST_PITCH = 1.4 * DEGREES;
const BREATH_HEAD_PITCH = 0.9 * DEGREES;
/** The breath ends with the last frame, so that whatever comes next starts from a rest. */
const REST_MS = 450;

function createDancer(score, proportions, orbit, breathShiftMs) {
  const tracks = readScore(score, orbit);
  return {
    tracks,
    breathShiftMs,
    pose: createPose(),
    skeleton: createSkeleton(proportions),
    footwork: createFootwork(tracks, proportions.ballForward),
  };
}

const presenceAt = (timeMs) => 1 - smoothstep(DURATION_MS - REST_MS, DURATION_MS, timeMs);

function breathAt(timeMs) {
  return Math.sin((timeMs / BREATH_PERIOD_MS) * 2 * Math.PI);
}

/** From 0 between two beats to 1 on the beat. */
function pulseAt(timeMs) {
  return (1 + Math.cos((timeMs / BEAT_MS) * 2 * Math.PI)) / 2;
}

function poseTrunk({ tracks, pose, skeleton, breathShiftMs }, timeMs) {
  const hipWeight = tracks.weight(timeMs);
  const chestTimeMs = timeMs - CHEST_DELAY_MS;
  const chestWeight = tracks.weight(chestTimeMs);
  const headTimeMs = timeMs - HEAD_DELAY_MS;
  const presence = presenceAt(timeMs);
  const breath = breathAt(timeMs + breathShiftMs) * presence;
  const lateBreath = breathAt(headTimeMs + breathShiftMs) * presence;

  pose.pelvis.yaw = tracks.yaw(timeMs) + hipWeight * HIP_TWIST;
  pose.pelvis.pitch = tracks.pelvisPitch(timeMs);
  pose.pelvis.roll = tracks.pelvisRoll(timeMs) + hipWeight * HIP_TILT;
  pose.chest.yaw = tracks.yaw(chestTimeMs) + tracks.chestTwist(timeMs) - chestWeight * SHOULDER_TWIST;
  pose.chest.pitch =
    tracks.chestPitch(timeMs) + pulseAt(chestTimeMs) * PULSE_CHEST_PITCH - breath * BREATH_CHEST_PITCH;
  pose.chest.roll = tracks.chestRoll(timeMs) - chestWeight * SHOULDER_TILT;
  pose.head.yaw = tracks.headYaw(timeMs);
  pose.head.pitch =
    tracks.headPitch(timeMs) +
    pulseAt(headTimeMs) * PULSE_HEAD_PITCH * presence +
    lateBreath * BREATH_HEAD_PITCH;
  pose.head.roll = tracks.headRoll(timeMs) + tracks.weight(headTimeMs) * HEAD_TILT;

  const yaw = tracks.yaw(timeMs);
  const shift = hipWeight * tracks.weightShift(timeMs);
  pose.pelvisPosition[0] = tracks.x(timeMs) + Math.cos(yaw) * shift;
  pose.pelvisPosition[1] =
    skeleton.proportions.hipHeight - tracks.drop(timeMs) - pulseAt(timeMs) * PULSE_DIP_METERS;
  pose.pelvisPosition[2] = tracks.z(timeMs) - Math.sin(yaw) * shift;
}

function poseBody(dancer, timeMs) {
  const { footwork, pose, skeleton } = dancer;
  footwork.writeFoot(LEFT, timeMs, pose.feet[LEFT]);
  footwork.writeFoot(RIGHT, timeMs, pose.feet[RIGHT]);
  skeleton.solveFeet(pose);
  poseTrunk(dancer, timeMs);
  skeleton.settlePelvis(pose);
  skeleton.solveTrunk(pose);
  skeleton.solveLegs(pose);
}

/** @returns {{ perform: (timeMs: number) => void, him: object, her: object }} */
export function createPerformance() {
  const orbit = createAngleTrack(COUPLE_ORBIT);
  const him = createDancer(HIS_SCORE, HIS_PROPORTIONS, orbit, 0);
  const her = createDancer(HER_SCORE, HER_PROPORTIONS, orbit, HER_BREATH_SHIFT_MS);
  const gripPath = revolve(
    createFluidCurve(JOINED_HANDS.x),
    createFluidCurve(JOINED_HANDS.z),
    orbit,
  );
  const gripHeight = createFluidCurve(JOINED_HANDS.y);
  const grip = new Float64Array(3);
  const poseArms = createArmPoser();

  function perform(timeMs) {
    poseBody(him, timeMs);
    poseBody(her, timeMs);
    grip[0] = gripPath.x(timeMs);
    grip[1] = gripHeight(timeMs) - pulseAt(timeMs - HEAD_DELAY_MS) * PULSE_GRIP_METERS;
    grip[2] = gripPath.z(timeMs);
    poseArms(him, her, timeMs, grip, 1);
    poseArms(her, him, timeMs, grip, -1);
  }

  return { perform, him, her };
}
