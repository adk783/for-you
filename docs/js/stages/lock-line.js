/**
 * Pure logic of the lock's hairline: where it sits, and how it follows the unlock progress.
 */

const PREFERRED_POSITION = 1 / 3;
const ROOM_ABOVE_LINE_PX = 64;
const ROOM_BELOW_LINE_PX = 72;

/** Time constant with which the line catches up with its goal. */
const SETTLE_MS = 80;
/** Time constant of the slow advance that fills the wait between two milestones. */
const CREEP_MS = 1600;
/** Share of the remaining distance the line may cover on its own before the next milestone. */
const CREEP_SHARE = 0.7;
const COMPLETE_TOLERANCE = 0.005;

/**
 * Places the hairline on the upper third of the page, unless the on-screen keyboard
 * leaves it outside the visible part.
 * @param {{ layoutHeight: number, visibleTop: number, visibleHeight: number }} viewport
 *   Page height, then top and height of the part that is actually visible, in pixels.
 * @returns {number} Distance from the top of the page, in whole pixels.
 */
export function placeLockLine({ layoutHeight, visibleTop, visibleHeight }) {
  const preferredTop = layoutHeight * PREFERRED_POSITION;
  const lowestTop = visibleTop + visibleHeight - ROOM_BELOW_LINE_PX;
  const highestTop = visibleTop + ROOM_ABOVE_LINE_PX;
  return Math.round(Math.max(highestTop, Math.min(preferredTop, lowestTop)));
}

/**
 * Smooths real progress milestones into a value that always moves forward,
 * so a long key derivation never looks frozen.
 * @returns {{
 *   setMilestone: (progress: number) => void,
 *   advance: (elapsedMs: number) => number,
 *   isComplete: () => boolean,
 * }}
 */
export function createProgressFollower() {
  let milestone = 0;
  let sinceMilestoneMs = 0;
  let value = 0;

  return {
    /** Records a real progress value, from 0 to 1. Lower values than before are ignored. */
    setMilestone(progress) {
      const clamped = Math.min(1, Math.max(0, progress));
      if (clamped > milestone) {
        milestone = clamped;
        sinceMilestoneMs = 0;
      }
    },

    /** Moves the value forward by a slice of time and returns it. */
    advance(elapsedMs) {
      sinceMilestoneMs += elapsedMs;
      const creep = CREEP_SHARE * (1 - milestone) * (1 - Math.exp(-sinceMilestoneMs / CREEP_MS));
      const distance = milestone + creep - value;
      value += Math.max(0, distance) * (1 - Math.exp(-elapsedMs / SETTLE_MS));
      if (milestone === 1 && 1 - value < COMPLETE_TOLERANCE) {
        value = 1;
      }
      return value;
    },

    /** Tells whether the line has reached its end. */
    isComplete() {
      return value === 1;
    },
  };
}
