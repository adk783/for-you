/**
 * How a magnitude and a colour index look on screen.
 */
import { mix, smoothstep } from './easing.js';

/** Venus or Jupiter would otherwise become blobs. */
const BRIGHTEST_DRAWN_MAGNITUDE = -2.6;
/** Eye and screen compress brightness: one magnitude is a factor 2.5 of light, not on a display. */
const INTENSITY_AT_MAGNITUDE_ZERO = 2.1;
const INTENSITY_FALLOFF = -0.16;
/** Above this, a star grows a wider halo instead of a wider burnt disc. */
const MAX_INTENSITY = 2.6;
const CORE_RADIUS_AT_MAGNITUDE_ZERO = 1.4;
const CORE_RADIUS_FALLOFF = -0.05;
const MIN_CORE_RADIUS = 0.62;
/** Only stars brighter than this spread a halo. */
const HALO_MAGNITUDE_LIMIT = 2.6;
const HALO_RADIUS = 46;

/** B-V index and the colour it stands for, kept pale as the eye sees it. */
const COLOR_STOPS = [
  { colorIndex: -0.3, color: [0.72, 0.83, 1] },
  { colorIndex: 0, color: [0.84, 0.91, 1] },
  { colorIndex: 0.4, color: [0.98, 0.98, 0.96] },
  { colorIndex: 0.8, color: [1, 0.92, 0.79] },
  { colorIndex: 1.6, color: [1, 0.78, 0.58] },
];

/**
 * Size and strength of a star.
 * @param {number} magnitude
 * @returns {{ coreRadius: number, intensity: number, haloRadius: number }}
 *   Radii in CSS pixels. `intensity` may exceed 1: the core then burns to white.
 */
export function starLight(magnitude) {
  const drawnMagnitude = Math.max(magnitude, BRIGHTEST_DRAWN_MAGNITUDE);
  const haloAmount = 1 - smoothstep(BRIGHTEST_DRAWN_MAGNITUDE, HALO_MAGNITUDE_LIMIT, drawnMagnitude);
  return {
    coreRadius: Math.max(
      MIN_CORE_RADIUS,
      CORE_RADIUS_AT_MAGNITUDE_ZERO * 10 ** (CORE_RADIUS_FALLOFF * drawnMagnitude),
    ),
    intensity: Math.min(
      MAX_INTENSITY,
      INTENSITY_AT_MAGNITUDE_ZERO * 10 ** (INTENSITY_FALLOFF * drawnMagnitude),
    ),
    haloRadius: HALO_RADIUS * haloAmount,
  };
}

/**
 * Colour of a star.
 * @param {number} colorIndex B-V index.
 * @returns {number[]} Red, green, blue from 0 to 1.
 */
export function starColor(colorIndex) {
  const next = COLOR_STOPS.findIndex((stop) => stop.colorIndex >= colorIndex);
  if (next === 0) {
    return COLOR_STOPS[0].color;
  }
  if (next === -1) {
    return COLOR_STOPS.at(-1).color;
  }
  const from = COLOR_STOPS[next - 1];
  const to = COLOR_STOPS[next];
  const share = (colorIndex - from.colorIndex) / (to.colorIndex - from.colorIndex);
  return from.color.map((channel, index) => mix(channel, to.color[index], share));
}

/**
 * Parses a colour written as #rrggbb.
 * @param {string} hexColor
 * @returns {number[]} Red, green, blue from 0 to 1.
 */
export function parseHexColor(hexColor) {
  const value = Number.parseInt(hexColor.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255);
}

/**
 * Reads the colours of the design tokens.
 * @param {Element} element Any element of the page.
 * @returns {{ zenith: number[], horizon: number[], paper: number[], accent: number[] }}
 */
export function readSkyPalette(element) {
  const styles = getComputedStyle(element);
  const readColor = (token) => parseHexColor(styles.getPropertyValue(token).trim());
  return {
    zenith: readColor('--color-night-zenith'),
    horizon: readColor('--color-night-horizon'),
    paper: readColor('--color-paper'),
    accent: readColor('--color-accent'),
  };
}
