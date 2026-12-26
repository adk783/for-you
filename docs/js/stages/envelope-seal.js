/**
 * The seal of the envelope: blue wax, pressed with the Big Dipper. Drawing only.
 */
import { createSvgElement } from './svg-element.js';

const SIZE = 64;
const CENTRE = SIZE / 2;
/** Radius of the flat part the stamp has pressed into the wax. */
const STAMP_RADIUS = 21.5;
/** Edge of the wax, poured by hand: never quite a circle. */
const WAX_OUTLINE =
  'M62.1 32.0C62.2 36.1 60.2 41.0 58.1 44.6C56.0 48.2 52.5 51.1 49.2 53.6C45.9 56.2 42.2 58.8 38.3 59.7' +
  'C34.4 60.7 29.7 60.1 25.8 59.1C21.9 58.1 18.0 56.0 14.9 53.5C11.7 51.0 8.7 47.6 7.0 44.1' +
  'C5.2 40.5 4.7 36.2 4.4 32.0C4.1 27.8 3.9 23.1 5.3 19.1C6.8 15.2 9.7 10.7 13.1 8.4' +
  'C16.6 6.0 21.7 5.5 25.9 5.1C30.0 4.7 34.1 5.0 37.9 6.0C41.8 7.0 45.5 8.7 48.7 11.0' +
  'C52.0 13.3 55.0 16.4 57.2 19.9C59.4 23.4 61.9 27.9 62.1 32.0Z';

/** The Big Dipper from its true coordinates, bowl first: x, y, radius. */
const DIPPER_STARS = Object.freeze([
  [43.1, 25.4, 2],
  [45.1, 30.9, 1.8],
  [37.9, 35.3, 1.8],
  [34.4, 32.1, 1.5],
  [28.7, 33.2, 2],
  [24.1, 33.5, 1.9],
  [18.9, 38.5, 2],
]);
const DIPPER_LINE = 'M34.4 32.1L43.1 25.4L45.1 30.9L37.9 35.3L34.4 32.1L28.7 33.2L24.1 33.5L18.9 38.5';

function createRelief(className) {
  return createSvgElement('g', { class: className }, [
    createSvgElement('path', { d: DIPPER_LINE }),
    ...DIPPER_STARS.map(([cx, cy, r]) => createSvgElement('circle', { cx, cy, r })),
  ]);
}

function createStampEdge(className) {
  return createSvgElement('circle', { class: className, cx: CENTRE, cy: CENTRE, r: STAMP_RADIUS });
}

/**
 * Creates the seal seen from the front. Light comes from the top left, as on the whole envelope:
 * every relief is drawn three times, its shadow, its lit side, then its own colour.
 * @returns {SVGElement}
 */
export function createSeal() {
  return createSvgElement('svg', { class: 'envelope-seal', viewBox: `0 0 ${SIZE} ${SIZE}` }, [
    createSvgElement('path', { class: 'seal-wax-shadow', d: WAX_OUTLINE }),
    createSvgElement('path', { class: 'seal-wax-light', d: WAX_OUTLINE }),
    createSvgElement('path', { class: 'seal-wax', d: WAX_OUTLINE }),
    createStampEdge('seal-stamp-light'),
    createStampEdge('seal-stamp-shadow'),
    createStampEdge('seal-stamp'),
    createRelief('seal-relief-shadow'),
    createRelief('seal-relief-light'),
    createRelief('seal-relief'),
  ]);
}

/**
 * Creates the back of the seal: the bit of wax that hangs past the tip of the flap.
 * @returns {SVGElement}
 */
export function createSealBack() {
  return createSvgElement(
    'svg',
    { class: 'envelope-seal envelope-seal-back', viewBox: `0 0 ${SIZE} ${SIZE}` },
    ['seal-wax-light', 'seal-wax'].map((name) =>
      createSvgElement('path', { class: name, d: WAX_OUTLINE }),
    ),
  );
}
