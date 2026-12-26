/**
 * The envelope on the screen: its place, and the gestures it is capable of. The first stage
 * opens it, the last one fills and closes it: both must show the very same object.
 */
import { DURATION_MS, EASING, animate } from '../ui/motion.js';
import { cutEnvelope } from './envelope-drawing.js';
import { layoutEnvelope } from './envelope-geometry.js';

/** Where the fold of the envelope goes when there is no line to start from. */
const DEFAULT_FOLD_POSITION = 1 / 3;

const FLAP_MS = DURATION_MS.slow;
/** Share of the turn the flap takes to stand upright, where its shadow appears or is gone. */
const FLAP_UPRIGHT_SHARE = 0.47;
/** The side of the flap that turns away from the light darkens, the other one comes to it. */
const FLAP_SHADE_OPACITY = 0.45;
const FLAP_CLOSED = 'rotateX(0deg)';
const FLAP_OPEN = 'rotateX(180deg)';
const SHADOW_CAST = 'scaleY(1)';
const SHADOW_DRAWN_IN = 'scaleY(0)';
/** Past the vertical, the open flap goes behind whatever stands in the pocket. */
const FLAP_BEHIND_CLASS = 'is-behind';

const PRESSED_SCALE = 0.985;
/** Timing of the envelope when it leaves or comes: what moves with it must share it exactly. */
export const ENVELOPE_MOVE = Object.freeze({ duration: DURATION_MS.slow, easing: EASING.travel });

/** @typedef {import('./envelope-drawing.js').EnvelopeElements} EnvelopeElements */

/** Places an element in pixels. @param {HTMLElement} element @param {object} box */
export function setBox(element, { left, top, width, height }) {
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
  element.style.width = `${width}px`;
  element.style.height = `${height}px`;
}

/**
 * Height of the fold on the screen: the line of the lock, which every pass comes back to.
 * @param {HTMLElement} root
 * @param {{ top: number }|null} lineRect
 */
export function chooseFoldTop(root, lineRect) {
  return lineRect?.top ?? root.clientHeight * DEFAULT_FOLD_POSITION;
}

/** Shrinks the name until its longest word fits on the envelope. */
function fitName(name) {
  name.style.fontSize = '';
  const overflow = name.scrollWidth / name.clientWidth;
  if (overflow > 1) {
    const naturalSize = Number.parseFloat(getComputedStyle(name).fontSize);
    name.style.fontSize = `${Math.floor(naturalSize / overflow)}px`;
  }
}

/**
 * Measures the stage, then places and cuts the envelope for it.
 * @param {{ root: HTMLElement, drawing: EnvelopeElements, preferredTop: number }} options
 * @returns {{ envelope: import('./envelope-geometry.js').EnvelopeBox,
 *   viewportWidth: number, viewportHeight: number }}
 */
export function placeEnvelope({ root, drawing, preferredTop }) {
  const viewportWidth = root.clientWidth;
  const viewportHeight = root.clientHeight;
  const envelope = layoutEnvelope({ viewportWidth, viewportHeight, preferredTop });
  setBox(drawing.slot, { left: 0, top: envelope.top, width: viewportWidth, height: viewportHeight });
  setBox(drawing.body, { ...envelope, top: 0 });
  cutEnvelope(drawing.body, envelope);
  fitName(drawing.name);
  return { envelope, viewportWidth, viewportHeight };
}

/** Lets the shadow and the open flap go past the slot of the envelope. @param {EnvelopeElements} drawing */
export function freeFromSlot({ slot }) {
  slot.classList.add('is-delivered');
}

function moveLayers(layers, transform, timing) {
  return Promise.all(layers.map((layer) => animate(layer, { transform }, timing)));
}

/** A finger presses the envelope. @param {EnvelopeElements} drawing */
export function pressEnvelope({ layers }) {
  return moveLayers(layers, ['scale(1)', `scale(${PRESSED_SCALE})`], {
    duration: DURATION_MS.instant,
    easing: EASING.paper,
  });
}

/** The finger lifts. @param {EnvelopeElements} drawing */
export function releaseEnvelope({ layers }) {
  return moveLayers(layers, [`scale(${PRESSED_SCALE})`, 'scale(1)'], {
    duration: DURATION_MS.quick,
    easing: EASING.paper,
  });
}

/** Sends the envelope down, out of the screen. @param {EnvelopeElements} drawing @param {number} distance */
export function dropEnvelope({ layers }, distance) {
  return moveLayers(layers, ['translateY(0)', `translateY(${distance}px)`], ENVELOPE_MOVE);
}

/** Brings the envelope back from below. @param {EnvelopeElements} drawing @param {number} distance */
export function raiseEnvelope({ layers }, distance) {
  return moveLayers(layers, [`translateY(${distance}px)`, 'translateY(0)'], ENVELOPE_MOVE);
}

/** Puts the open flap behind what stands in the pocket. @param {EnvelopeElements} drawing */
export function putFlapBehind({ flapLayer }) {
  flapLayer.classList.add(FLAP_BEHIND_CLASS);
}

/** Shows the envelope already open, its flap up. @param {EnvelopeElements} drawing */
export function holdFlapOpen(drawing) {
  drawing.flap.style.transform = FLAP_OPEN;
  drawing.flapShadow.style.opacity = '0';
  putFlapBehind(drawing);
}

/** Turns the flap up and over. @param {EnvelopeElements} drawing */
export async function openFlap({ flap, flapShadow, outsideShade, insideShade }) {
  const turning = { duration: FLAP_MS, easing: EASING.fold };
  flap.style.willChange = 'transform';
  await Promise.all([
    animate(flap, { transform: [FLAP_CLOSED, FLAP_OPEN] }, turning),
    animate(outsideShade, { opacity: [0, FLAP_SHADE_OPACITY, FLAP_SHADE_OPACITY] }, turning),
    animate(insideShade, { opacity: [FLAP_SHADE_OPACITY, FLAP_SHADE_OPACITY, 0] }, turning),
    animate(
      flapShadow,
      { opacity: [1, 0], transform: [SHADOW_CAST, SHADOW_DRAWN_IN] },
      { duration: FLAP_MS * FLAP_UPRIGHT_SHARE, easing: EASING.leave },
    ),
  ]);
  flap.style.willChange = '';
}

/** Turns the flap down over the pocket. @param {EnvelopeElements} drawing */
export async function closeFlap({ flap, flapLayer, flapShadow, outsideShade, insideShade }) {
  const turning = { duration: FLAP_MS, easing: EASING.fold };
  const uprightMs = FLAP_MS * FLAP_UPRIGHT_SHARE;
  flapLayer.classList.remove(FLAP_BEHIND_CLASS);
  flap.style.willChange = 'transform';
  await Promise.all([
    animate(flap, { transform: [FLAP_OPEN, FLAP_CLOSED] }, turning),
    animate(insideShade, { opacity: [0, FLAP_SHADE_OPACITY, FLAP_SHADE_OPACITY] }, turning),
    animate(outsideShade, { opacity: [FLAP_SHADE_OPACITY, FLAP_SHADE_OPACITY, 0] }, turning),
    animate(
      flapShadow,
      { opacity: [0, 1], transform: [SHADOW_DRAWN_IN, SHADOW_CAST] },
      { delay: uprightMs, duration: FLAP_MS - uprightMs, easing: EASING.paper },
    ),
  ]);
  flap.style.willChange = '';
}
