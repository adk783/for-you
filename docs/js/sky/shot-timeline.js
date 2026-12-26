/**
 * The continuous shot, from the square to the open sky, as one function of time.
 * Nothing here cuts: each quantity goes once from 0 to its final value.
 */
import { DURATION_MS, EASING } from '../ui/motion.js';
import { createEasing, mix, smoothstep } from './easing.js';

/** Opacity of the night during the dance: the place stays recognisable. */
export const DEEP_NIGHT = 0.7;

const NIGHT_FALL_MS = 1800;
const GATHERING_START_MS = 900;
const GATHERING_MS = DURATION_MS.journey + DURATION_MS.medium;

/** The rise. Times count from the end of the kiss. */
const RISE_MS = 9400;
const NIGHT_CLOSING_START_MS = 300;
const NIGHT_CLOSING_MS = 2000;
/** The land and the horizon only show once the map is hidden: their edge would cut it in two. */
const OPENING_MS = 2400;
const TILT_START_MS = 1100;
const TILT_MS = 7600;
const REVEAL_START_MS = 2800;
const REVEAL_MS = 6600;

const FIRST_LIMITING_MAGNITUDE = 0;
const LAST_LIMITING_MAGNITUDE = 9;

/**
 * Creates the timeline.
 * @param {number} choreographyMs Length of the choreography, kiss included.
 * @returns {{ durationMs: number, riseStartMs: number, nightFallenMs: number,
 *   sample: (timeMs: number) => ShotSample }}
 *   `nightFallenMs` is the moment the night becomes fully opaque.
 *   `sample` returns the same object every time, changed in place.
 *
 * @typedef {Object} ShotSample
 * @property {number} night Opacity of the night layer.
 * @property {number} opening 0 a plain night, 1 the air, the land and the horizon are there.
 * @property {number} gathering 0 the points are scattered, 1 they form the couple.
 * @property {number} danceMs Time of the choreography.
 * @property {number} rise 0 on the ground, 1 every point has become its star.
 * @property {number} tilt 0 the camera faces the couple, 1 it faces the sky. Eased.
 * @property {number} haze Strength of the Milky Way.
 * @property {number} limitingMagnitude Faintest magnitude that has started to show.
 */
export function createShotTimeline(choreographyMs) {
  const travel = createEasing(EASING.travel);
  const danceStartMs = GATHERING_START_MS + GATHERING_MS;
  const riseStartMs = danceStartMs + choreographyMs;
  const nightFallenMs = riseStartMs + NIGHT_CLOSING_START_MS + NIGHT_CLOSING_MS;
  const sampleState = {
    night: 0,
    opening: 0,
    gathering: 0,
    danceMs: 0,
    rise: 0,
    tilt: 0,
    haze: 0,
    limitingMagnitude: FIRST_LIMITING_MAGNITUDE,
  };
  const linear = (startMs, lengthMs, timeMs) =>
    Math.min(1, Math.max(0, (timeMs - startMs) / lengthMs));

  return {
    durationMs: riseStartMs + RISE_MS,
    riseStartMs,
    nightFallenMs,
    sample(timeMs) {
      const riseMs = timeMs - riseStartMs;
      const reveal = linear(REVEAL_START_MS, REVEAL_MS, riseMs);
      const closing = smoothstep(
        NIGHT_CLOSING_START_MS,
        NIGHT_CLOSING_START_MS + NIGHT_CLOSING_MS,
        riseMs,
      );
      const closed = closing === 1 ? 1 : mix(DEEP_NIGHT, 1, closing);
      sampleState.night = closing > 0 ? closed : DEEP_NIGHT * smoothstep(0, NIGHT_FALL_MS, timeMs);
      sampleState.opening = smoothstep(nightFallenMs, nightFallenMs + OPENING_MS, timeMs);
      sampleState.gathering = linear(GATHERING_START_MS, GATHERING_MS, timeMs);
      sampleState.danceMs = Math.min(choreographyMs, Math.max(0, timeMs - danceStartMs));
      sampleState.rise = linear(0, RISE_MS, riseMs);
      sampleState.tilt = travel(linear(TILT_START_MS, TILT_MS, riseMs));
      sampleState.haze = smoothstep(0, 1, reveal);
      sampleState.limitingMagnitude = mix(
        FIRST_LIMITING_MAGNITUDE,
        LAST_LIMITING_MAGNITUDE,
        reveal,
      );
      return sampleState;
    },
  };
}
