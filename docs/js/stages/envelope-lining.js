/**
 * The lining of the envelope: a printed star chart that runs from the flap into the pocket.
 * Drawing only. Coordinates are in hundredths of the envelope width, on the open envelope:
 * the tip of the flap is at 0, the fold at 44.
 */
import { createSvgElement } from './svg-element.js';

const CHART_WIDTH = 100;
const FOLD_POSITION = 44;
const POCKET_LENGTH = 500 / 7;

/** The celestial pole, found from the bowl of the Dipper as sailors do. Above the paper. */
const POLE = Object.freeze({ x: 49.8, y: -20 });
const PARALLEL_RADII = Object.freeze([30, 42, 54, 66, 78, 90, 102]);
const MERIDIAN_COUNT = 24;
const MERIDIAN_LENGTH = 150;
const FULL_TURN = 2 * Math.PI;

/**
 * Stars: x, y, radius, opacity. The first seven are the Big Dipper, placed from its true
 * coordinates. The others are only company.
 */
const STARS = Object.freeze([
  [64.3, 20.3, 0.62, 1],
  [67.2, 28.4, 0.56, 1],
  [56.7, 34.9, 0.56, 1],
  [51.5, 30.2, 0.46, 0.9],
  [43.2, 31.7, 0.62, 1],
  [36.4, 32.2, 0.6, 1],
  [28.7, 39.6, 0.62, 1],
  [50.6, 9.2, 0.3, 0.7],
  [46.1, 15.8, 0.34, 0.75],
  [55.4, 14.1, 0.25, 0.6],
  [40.2, 21.6, 0.26, 0.6],
  [51.8, 21.3, 0.24, 0.55],
  [33.6, 25.4, 0.32, 0.7],
  [73.9, 24.7, 0.25, 0.6],
  [46.8, 38.8, 0.26, 0.6],
  [77.6, 34.3, 0.34, 0.75],
  [63.4, 38.7, 0.25, 0.6],
  [19.8, 36.4, 0.3, 0.7],
  [14.6, 41.2, 0.24, 0.55],
  [86.3, 40.4, 0.26, 0.6],
  [71.2, 41.5, 0.3, 0.6],
  [38.9, 41.8, 0.24, 0.55],
  [22.4, 47.3, 0.3, 0.7],
  [35.1, 50.6, 0.24, 0.6],
  [47.9, 47.2, 0.36, 0.8],
  [58.3, 52.8, 0.28, 0.65],
  [68.8, 48.1, 0.24, 0.6],
  [80.2, 46.7, 0.32, 0.7],
  [42.7, 58.4, 0.3, 0.7],
  [53.6, 63.1, 0.26, 0.6],
  [64.5, 58.9, 0.3, 0.65],
  [48.8, 71.4, 0.26, 0.6],
]);
/** Figure of the Dipper: indexes in STARS. */
const DIPPER_PATH = Object.freeze([3, 0, 1, 2, 3, 4, 5, 6]);

function createParallels() {
  return PARALLEL_RADII.map((r) => createSvgElement('circle', { cx: POLE.x, cy: POLE.y, r }));
}

function createMeridians() {
  return Array.from({ length: MERIDIAN_COUNT }, (_, index) => {
    const angle = (index * FULL_TURN) / MERIDIAN_COUNT;
    return createSvgElement('line', {
      x1: POLE.x,
      y1: POLE.y,
      x2: POLE.x + Math.cos(angle) * MERIDIAN_LENGTH,
      y2: POLE.y + Math.sin(angle) * MERIDIAN_LENGTH,
    });
  });
}

function createStars() {
  return STARS.map(([cx, cy, r, opacity]) => createSvgElement('circle', { cx, cy, r, opacity }));
}

function createChart(top, height) {
  const dipper = DIPPER_PATH.map((index) => STARS[index].slice(0, 2).join(' ')).join(' ');
  return createSvgElement(
    'svg',
    { class: 'envelope-chart', viewBox: `0 ${top} ${CHART_WIDTH} ${height}` },
    [
      createSvgElement('g', { class: 'chart-grid' }, [...createParallels(), ...createMeridians()]),
      createSvgElement('polyline', { class: 'chart-figure', points: dipper }),
      createSvgElement('g', { class: 'chart-stars' }, createStars()),
    ],
  );
}

/**
 * Creates the part of the chart printed inside the flap, tip up.
 * @returns {SVGElement}
 */
export function createFlapChart() {
  return createChart(0, FOLD_POSITION);
}

/**
 * Creates the part of the chart that goes on inside the pocket.
 * @returns {SVGElement}
 */
export function createPocketChart() {
  return createChart(FOLD_POSITION, POCKET_LENGTH);
}
