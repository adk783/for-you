/**
 * Pure geometry of the letter: the sheet that rises under the final message, and its way into
 * the envelope. All values in pixels.
 */

/** Room between the message and the edges of the sheet. */
const SIDE_MARGIN = 64;
const TOP_MARGIN = 44;
/** Under this width the sheet runs across the whole screen: on a phone it is the ground itself. */
const MIN_SHEET_WIDTH = 480;

/** Largest letter the envelope takes, relative to its own size: the paper needs some play. */
const WIDTH_IN_ENVELOPE = 0.92;
const HEIGHT_IN_ENVELOPE = 0.88;
/** The letter stands at the bottom of the pocket, less the thickness of the fold. */
const POCKET_BOTTOM_RATIO = 0.05;

/** The foot of the raised letter is already behind the edge of the pocket. */
const RAISED_TUCK = 10;
const MIN_RAISED_TOP = 16;

/**
 * @typedef {{ left: number, top: number, width: number, height: number }} Box
 * @typedef {import('./print-geometry.js').Pose} Pose
 */

/**
 * Cuts the sheet around the message where it stands on the screen, down to the bottom edge.
 * @param {{ viewportWidth: number, viewportHeight: number,
 *   message: { left: number, top: number, right: number } }} options
 * @returns {Box}
 */
export function layoutSheet({ viewportWidth, viewportHeight, message }) {
  const left = Math.max(0, Math.floor(message.left - SIDE_MARGIN));
  const top = Math.max(0, Math.floor(message.top - TOP_MARGIN));
  const wantedWidth = Math.max(MIN_SHEET_WIDTH, message.right + SIDE_MARGIN - left);
  return {
    left,
    top,
    width: Math.min(viewportWidth - left, Math.ceil(wantedWidth)),
    height: viewportHeight - top,
  };
}

/**
 * Places the letter at the three moments of its way.
 * @param {{ sheet: Box, envelope: import('./envelope-geometry.js').EnvelopeBox }} options
 * @returns {{ onGround: Pose, raised: Pose, inEnvelope: Pose }}
 */
export function layoutLetter({ sheet, envelope }) {
  const scale = Math.min(
    1,
    (envelope.width * WIDTH_IN_ENVELOPE) / sheet.width,
    (envelope.height * HEIGHT_IN_ENVELOPE) / sheet.height,
  );
  const height = sheet.height * scale;
  const left = envelope.left + (envelope.width - sheet.width * scale) / 2;
  const pocketBottom = envelope.top + envelope.height * (1 - POCKET_BOTTOM_RATIO);
  return {
    onGround: { left: sheet.left, top: sheet.top, scale: 1 },
    raised: { left, top: Math.max(MIN_RAISED_TOP, envelope.top + RAISED_TUCK - height), scale },
    inEnvelope: { left, top: pocketBottom - height, scale },
  };
}
