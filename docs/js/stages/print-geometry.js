/**
 * Pure geometry of the print that comes out of the envelope. All values in pixels.
 *
 * The print is laid out at its largest size, the zoomed one, and scaled down everywhere else:
 * the browser then draws it sharp at the moment it is read from close up.
 */

const PAGE_MARGIN = 28;
const MAX_COLUMN_WIDTH = 528;
/** In landscape the column follows the height, so that question and answer stay on screen. */
const MAX_COLUMN_WIDTH_PER_HEIGHT = 0.9;

const ENVELOPE_GAP = 14;
/** The print waits just under the mouth of the pocket: nothing shows when the flap opens. */
const TUCK_DEPTH = 6;
/** How far the print rises, relative to the height of the envelope. */
const RISE_RATIO = 0.95;
const MIN_RAISED_TOP = 12;
/** The pocket hides the print down to this part of its front, from the mouth to the bottom. */
const POCKET_CUT_RATIO = 0.5;

const HEADING_GAP = 26;
const BOTTOM_MARGIN = 32;
const MIN_PRINT_HEIGHT = 120;
/** Where the question comes to rest once zoomed in, from the top of the screen. */
const QUESTION_TOP_RATIO = 0.32;

/**
 * @typedef {Object} Pose Position of the top left corner of the print, and its scale.
 * @property {number} left
 * @property {number} top
 * @property {number} scale
 *
 * @typedef {Object} PrintLayout
 * @property {number} width
 * @property {number} height
 * @property {{ inEnvelope: Pose, raised: Pose, whole: Pose, focused: Pose }} poses
 * @property {{ top: number, right: number, bottom: number, left: number }} trim
 *   What to cut on each side to keep only the question, in the unscaled print.
 * @property {{ inEnvelope: number, raised: number, whole: number }} pocketCut
 *   What to cut at the bottom while the pocket holds the print, in the unscaled print. The print
 *   is longer than the envelope: the cut stays behind the front and follows it when it leaves.
 * @property {number} questionBottom Where the answer can start, from the top of the screen.
 */

/**
 * Column that holds the text and the print.
 * @param {{ viewportWidth: number, viewportHeight: number }} viewport
 * @returns {{ left: number, width: number }}
 */
export function layoutColumn({ viewportWidth, viewportHeight }) {
  const width = Math.min(
    viewportWidth - 2 * PAGE_MARGIN,
    MAX_COLUMN_WIDTH,
    Math.round(viewportHeight * MAX_COLUMN_WIDTH_PER_HEIGHT),
  );
  return { left: (viewportWidth - width) / 2, width };
}

function scaleToFit(print, { width, height }) {
  return Math.min(width / print.width, height / print.height);
}

/** The print has its final size from the start, unless the envelope is too narrow for it. */
function poseInEnvelope(print, { envelope, wholeScale }) {
  const scale = Math.min(wholeScale, (envelope.width - 2 * ENVELOPE_GAP) / print.width);
  return {
    left: envelope.left + (envelope.width - print.width * scale) / 2,
    top: envelope.top + envelope.mouthDepth + TUCK_DEPTH,
    scale,
  };
}

function poseRaised(inEnvelope, envelope) {
  const top = Math.max(inEnvelope.top - envelope.height * RISE_RATIO, MIN_RAISED_TOP);
  return { ...inEnvelope, top };
}

/** Length of the print under a horizontal line of the screen, in the unscaled print. */
function lengthBelow(print, { top, scale }, line) {
  return print.height - (line - top) / scale;
}

function cutInPocket(print, { poses, envelope, envelopeDrop }) {
  const pocketHeight = envelope.height - envelope.mouthDepth;
  const cutLine = envelope.top + envelope.mouthDepth + pocketHeight * POCKET_CUT_RATIO;
  return {
    inEnvelope: lengthBelow(print, poses.inEnvelope, cutLine),
    raised: lengthBelow(print, poses.raised, cutLine),
    whole: lengthBelow(print, poses.whole, cutLine + envelopeDrop),
  };
}

function poseWhole(print, { column, top, viewportHeight }) {
  const height = Math.max(viewportHeight - top - BOTTOM_MARGIN, MIN_PRINT_HEIGHT);
  return { left: column.left, top, scale: scaleToFit(print, { width: column.width, height }) };
}

/**
 * Places the print at each moment of the opening.
 * @param {Object} options
 * @param {number} options.viewportWidth
 * @param {number} options.viewportHeight
 * @param {import('./envelope-geometry.js').EnvelopeBox} options.envelope
 * @param {number} options.headingBottom Bottom of the heading above the print.
 * @param {{ width: number, height: number }} options.image Size of the image, for its proportions.
 * @param {{ left: number, top: number, width: number, height: number }} options.focus
 *   The question, as fractions of the image.
 * @returns {PrintLayout} The envelope is expected to leave by the bottom, by the viewport height.
 */
export function layoutPrint({
  viewportWidth,
  viewportHeight,
  envelope,
  headingBottom,
  image,
  focus,
}) {
  const column = layoutColumn({ viewportWidth, viewportHeight });
  const width = column.width / focus.width;
  const print = { width, height: (width * image.height) / image.width };
  const contentTop = headingBottom + HEADING_GAP;
  const questionTop = Math.max(viewportHeight * QUESTION_TOP_RATIO, contentTop);

  const whole = poseWhole(print, { column, top: contentTop, viewportHeight });
  const inEnvelope = poseInEnvelope(print, { envelope, wholeScale: whole.scale });
  const raised = poseRaised(inEnvelope, envelope);
  const trim = {
    top: focus.top * print.height,
    right: (1 - focus.left - focus.width) * print.width,
    bottom: (1 - focus.top - focus.height) * print.height,
    left: focus.left * print.width,
  };
  return {
    ...print,
    poses: {
      inEnvelope,
      raised,
      whole,
      focused: { left: column.left - trim.left, top: questionTop - trim.top, scale: 1 },
    },
    pocketCut: cutInPocket(print, {
      poses: { inEnvelope, raised, whole },
      envelope,
      envelopeDrop: viewportHeight,
    }),
    trim,
    questionBottom: questionTop + focus.height * print.height,
  };
}
