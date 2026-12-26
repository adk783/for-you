/**
 * Shared motion language: easings, duration scale and a Web Animations API helper.
 * Values mirror docs/css/tokens.css (the Web Animations API cannot read CSS variables).
 */

/** Named easings. See SPEC.md section 3.2 for when to use each. */
export const EASING = Object.freeze({
  paper: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
  fold: 'cubic-bezier(0.65, 0, 0.25, 1)',
  travel: 'cubic-bezier(0.45, 0, 0.15, 1)',
  leave: 'cubic-bezier(0.4, 0, 1, 1)',
});

/** Duration scale in milliseconds. Pick from this scale instead of inventing values. */
export const DURATION_MS = Object.freeze({
  instant: 120,
  quick: 280,
  medium: 600,
  slow: 1100,
  journey: 2800,
});

/** Duration of the opacity fade that replaces every beat under reduced motion. */
export const REDUCED_MOTION_FADE_MS = 200;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Tells whether the user asked the system to reduce motion.
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/**
 * Animates an element and keeps its final frame once finished.
 *
 * The end state is committed to inline styles and the animation is removed,
 * so finished animations do not pile up on the element.
 *
 * @param {Element} element Element to animate.
 * @param {Keyframe[]|PropertyIndexedKeyframes} keyframes Web Animations keyframes.
 * @param {KeyframeAnimationOptions} options Timing options. `fill` defaults to 'both'.
 * @returns {Promise<void>} Resolves when the animation has finished.
 */
export async function animate(element, keyframes, options) {
  const animation = element.animate(keyframes, { fill: 'both', ...options });
  await animation.finished;
  if (element.isConnected) {
    animation.commitStyles();
  }
  animation.cancel();
}

/**
 * Waits for a duration.
 * @param {number} durationMs
 * @returns {Promise<void>}
 */
export function wait(durationMs) {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}
