/**
 * Pure outlines of the pieces of paper an envelope is folded from, as SVG path data in pixels.
 */

/** How far from its point the tip of a flap starts to round, relative to the envelope width. */
const FLAP_TIP_ROUNDING = 0.055;
const BOTTOM_TIP_ROUNDING = 0.06;
const SIDE_TIP_ROUNDING = 0.04;
/** Rim of paper the lining leaves along the edges of the flap, relative to the envelope width. */
const LINING_RIM = 0.024;
/** Fine rule printed along the edges of the flap, outside: where it starts, where it ends. */
const RULE_RIM = 0.026;
const RULE_INNER_RIM = 0.0295;
/** The side panels reach past the middle, under the bottom one. */
const SIDE_REACH = 0.56;
/** The rounded tip of the bottom panel covers the point where the side panels cross. */
const BOTTOM_OVERLAP = 0.038;
const DECIMALS = 2;

/**
 * @typedef {Object} Corner
 * @property {number} x
 * @property {number} y
 * @property {number} [rounding]  Distance from the point where the curve starts. Sharp if absent.
 */

function format({ x, y }) {
  return `${Number(x.toFixed(DECIMALS))} ${Number(y.toFixed(DECIMALS))}`;
}

function moveTowards(from, to, distance) {
  const share = distance / Math.hypot(to.x - from.x, to.y - from.y);
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

/**
 * Draws a closed outline through corners, some of them rounded.
 * @param {Corner[]} corners The first one must be sharp.
 * @returns {string} SVG path data.
 */
export function roundedOutline(corners) {
  const segments = corners.map((corner, index) => {
    const command = index === 0 ? 'M' : 'L';
    if (corner.rounding === undefined) {
      return `${command}${format(corner)}`;
    }
    const start = moveTowards(corner, corners.at(index - 1), corner.rounding);
    const end = moveTowards(corner, corners[(index + 1) % corners.length], corner.rounding);
    return `${command}${format(start)}Q${format(corner)} ${format(end)}`;
  });
  return `${segments.join('')}Z`;
}

function mirrorDown(corners, height) {
  return corners.map((corner) => ({ ...corner, y: height - corner.y }));
}

function mirrorAcross(corners, width) {
  return corners.map((corner) => ({ ...corner, x: width - corner.x }));
}

function flapCorners({ width, flapDepth }) {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width / 2, y: flapDepth, rounding: width * FLAP_TIP_ROUNDING },
  ];
}

/** The triangle of the flap, moved in from its two free edges by the rim. */
function insetFlapCorners({ width, flapDepth }, rimRatio) {
  const edgeLength = Math.hypot(width / 2, flapDepth);
  const rim = width * rimRatio;
  const inset = (rim * edgeLength) / flapDepth;
  const tipInset = (rim * edgeLength) / (width / 2);
  return [
    { x: inset, y: 0 },
    { x: width - inset, y: 0 },
    { x: width / 2, y: flapDepth - tipInset, rounding: width * FLAP_TIP_ROUNDING },
  ];
}

function leftPanelCorners({ width, height, mouthDepth }) {
  const slope = mouthDepth / (width / 2);
  const reach = width * SIDE_REACH;
  return [
    { x: 0, y: 0 },
    { x: reach, y: reach * slope, rounding: width * SIDE_TIP_ROUNDING },
    { x: 0, y: height },
  ];
}

function bottomPanelCorners({ width, height, mouthDepth }) {
  return [
    { x: 0, y: height },
    { x: width / 2, y: mouthDepth - width * BOTTOM_OVERLAP, rounding: width * BOTTOM_TIP_ROUNDING },
    { x: width, y: height },
  ];
}

/**
 * Outlines every piece of the envelope. The open flap and its lining are given as seen once
 * turned over, tip up, in a box as high as the flap. The rule printed on the flap is what shows
 * of `flapRule` once `flapField` is laid over it.
 * @param {{ width: number, height: number, flapDepth: number, mouthDepth: number }} envelope
 * @returns {{ flap: string, flapRule: string, flapField: string, openFlap: string,
 *   flapLining: string, leftPanel: string, rightPanel: string, bottomPanel: string }}
 */
export function outlineEnvelope(envelope) {
  const { width, flapDepth } = envelope;
  const leftPanel = leftPanelCorners(envelope);
  return {
    flap: roundedOutline(flapCorners(envelope)),
    openFlap: roundedOutline(mirrorDown(flapCorners(envelope), flapDepth)),
    flapRule: roundedOutline(insetFlapCorners(envelope, RULE_RIM)),
    flapField: roundedOutline(insetFlapCorners(envelope, RULE_INNER_RIM)),
    flapLining: roundedOutline(mirrorDown(insetFlapCorners(envelope, LINING_RIM), flapDepth)),
    leftPanel: roundedOutline(leftPanel),
    rightPanel: roundedOutline(mirrorAcross(leftPanel, width)),
    bottomPanel: roundedOutline(bottomPanelCorners(envelope)),
  };
}
