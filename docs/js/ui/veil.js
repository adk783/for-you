/**
 * Veil: a full-screen colour layer above every stage, used by the app to hide
 * the switch between two stages (envelope to map, map to sky).
 */
import { EASING, REDUCED_MOTION_FADE_MS, animate, prefersReducedMotion } from './motion.js';

const HIDDEN_ATTRIBUTE = 'hidden';

function circleClipPath(centerX, centerY, radius) {
  return `circle(${radius}px at ${centerX}px ${centerY}px)`;
}

function distanceToFarthestCorner(centerX, centerY) {
  const horizontal = Math.max(centerX, window.innerWidth - centerX);
  const vertical = Math.max(centerY, window.innerHeight - centerY);
  return Math.hypot(horizontal, vertical);
}

function growFromRect(element, originRect, durationMs) {
  const centerX = originRect.left + originRect.width / 2;
  const centerY = originRect.top + originRect.height / 2;
  const startRadius = Math.max(originRect.width, originRect.height) / 2;
  const endRadius = distanceToFarthestCorner(centerX, centerY);
  return animate(
    element,
    {
      clipPath: [
        circleClipPath(centerX, centerY, startRadius),
        circleClipPath(centerX, centerY, endRadius),
      ],
    },
    { duration: durationMs, easing: EASING.travel },
  );
}

function fade(element, fromOpacity, toOpacity, durationMs, easing) {
  return animate(element, { opacity: [fromOpacity, toOpacity] }, { duration: durationMs, easing });
}

/**
 * Creates the veil controller for a full-screen element.
 * @param {HTMLElement} element The veil element, hidden by default.
 * @returns {{
 *   cover: (options: { color: string, durationMs: number, originRect?: DOMRect|null }) => Promise<void>,
 *   reveal: (options: { durationMs: number }) => Promise<void>,
 * }}
 */
export function createVeil(element) {
  return {
    /**
     * Covers the screen with a colour. Grows as a circle from originRect when given,
     * fades in otherwise or under reduced motion.
     */
    async cover({ color, durationMs, originRect = null }) {
      element.style.backgroundColor = color;
      element.style.clipPath = '';
      element.style.opacity = '';
      element.removeAttribute(HIDDEN_ATTRIBUTE);

      if (prefersReducedMotion()) {
        await fade(element, 0, 1, REDUCED_MOTION_FADE_MS, 'linear');
        return;
      }
      if (originRect === null) {
        await fade(element, 0, 1, durationMs, EASING.paper);
        return;
      }
      await growFromRect(element, originRect, durationMs);
      element.style.clipPath = '';
    },

    /** Fades the veil out and hides it. */
    async reveal({ durationMs }) {
      const fadeDurationMs = prefersReducedMotion() ? REDUCED_MOTION_FADE_MS : durationMs;
      await fade(element, 1, 0, fadeDurationMs, EASING.leave);
      element.setAttribute(HIDDEN_ATTRIBUTE, '');
      element.style.opacity = '';
    },
  };
}
