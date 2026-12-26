/**
 * Pure geometry of the envelope: a landscape one, seen from the side of its flap.
 * All values in pixels.
 */

const SIDE_MARGIN = 20;
const BOTTOM_MARGIN = 44;
const TOP_MARGIN = 20;
const MAX_WIDTH = 480;
/** Under this width the envelope leaves the line of the lock to find more room. */
const MIN_WIDTH = 240;
/** Proportions, relative to the width. */
const HEIGHT_RATIO = 5 / 7;
const FLAP_DEPTH_RATIO = 0.44;
const MOUTH_DEPTH_RATIO = 0.365;

/**
 * @typedef {Object} EnvelopeBox
 * @property {number} left
 * @property {number} top         Position of the fold the flap turns on.
 * @property {number} width
 * @property {number} height
 * @property {number} flapDepth   Length of the flap from the fold to its tip.
 * @property {number} mouthDepth  From the fold to the lowest point of the open pocket.
 */

/** Widest envelope that holds in the space under the fold, and whose open flap holds above it. */
function fitWidth({ viewportWidth, roomAbove, roomBelow }) {
  return Math.floor(
    Math.min(
      viewportWidth - 2 * SIDE_MARGIN,
      MAX_WIDTH,
      roomAbove / FLAP_DEPTH_RATIO,
      roomBelow / HEIGHT_RATIO,
    ),
  );
}

/** Place of the fold when the open envelope takes the whole height of a low screen. */
function placeFoldFreely(viewportHeight) {
  const flapShare = FLAP_DEPTH_RATIO / (FLAP_DEPTH_RATIO + HEIGHT_RATIO);
  return Math.round(TOP_MARGIN + (viewportHeight - 2 * TOP_MARGIN) * flapShare);
}

/**
 * Sizes the envelope so that its fold stays on the lock's line whenever it can.
 * @param {{ viewportWidth: number, viewportHeight: number, preferredTop: number }} options
 * @returns {EnvelopeBox}
 */
export function layoutEnvelope({ viewportWidth, viewportHeight, preferredTop }) {
  let top = Math.round(preferredTop);
  let fittedWidth = fitWidth({
    viewportWidth,
    roomAbove: top - TOP_MARGIN,
    roomBelow: viewportHeight - top - BOTTOM_MARGIN,
  });

  if (fittedWidth < Math.min(MIN_WIDTH, viewportWidth - 2 * SIDE_MARGIN)) {
    top = placeFoldFreely(viewportHeight);
    fittedWidth = fitWidth({
      viewportWidth,
      roomAbove: top - TOP_MARGIN,
      roomBelow: viewportHeight - top - TOP_MARGIN,
    });
  }

  // Same parity as the viewport: both side margins are then whole pixels.
  const width = fittedWidth - ((viewportWidth - fittedWidth) % 2);
  return {
    left: (viewportWidth - width) / 2,
    top,
    width,
    height: Math.round(width * HEIGHT_RATIO),
    flapDepth: Math.round(width * FLAP_DEPTH_RATIO),
    mouthDepth: Math.round(width * MOUTH_DEPTH_RATIO),
  };
}
