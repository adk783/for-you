/**
 * Closing stage: a sheet of paper rises under the message she is reading, the night leaves, the
 * sheet turns out to be a letter, and the letter goes into the envelope of the beginning. It is
 * the opening played backwards, and it ends on the first screen. See SPEC.md section 5.6.
 */
import { createFinalMessage } from '../ui/final-message.js';
import {
  DURATION_MS,
  EASING,
  REDUCED_MOTION_FADE_MS,
  animate,
  prefersReducedMotion,
  wait,
} from '../ui/motion.js';
import { createEnvelopeDrawing } from './envelope-drawing.js';
import {
  ENVELOPE_MOVE,
  chooseFoldTop,
  closeFlap,
  freeFromSlot,
  holdFlapOpen,
  placeEnvelope,
  pressEnvelope,
  raiseEnvelope,
  releaseEnvelope,
  setBox,
} from './envelope-scene.js';
import { layoutLetter, layoutSheet } from './letter-geometry.js';
import { poseTransform } from './opening-page.js';

/** The sheet starts this far under the screen, so that its shadow does not show before it. */
const HIDDEN_ROOM_PX = 24;

const REST_MS = Object.freeze({
  /** The words, now in ink, stay in their place while the stars go out around them. */
  onPaper: 2200,
  /** The letter stands above the envelope: the mirror of the print when it came out. */
  raised: DURATION_MS.quick,
  /** The letter is in, the lining of stars is seen once more. */
  open: DURATION_MS.quick,
  /** Without motion the letter is one more still picture to read. */
  stillLetter: 3000,
});

function createElement(tagName, className) {
  const element = document.createElement(tagName);
  element.className = className;
  return element;
}

function buildStage(root, content) {
  const ground = createElement('div', 'closing-ground');
  const drawing = createEnvelopeDrawing({ recipientName: content.recipientName });
  const sheet = createElement('div', 'closing-sheet paper');
  // The words were read in the sky a moment ago: they are not announced again.
  sheet.setAttribute('aria-hidden', 'true');
  root.replaceChildren(ground, drawing.slot, sheet);
  return { ground, drawing, sheet };
}

/**
 * Writes the message on the sheet, each word exactly over the same word of the sky.
 * @returns {{ words: HTMLElement, box: import('./letter-geometry.js').Box }}
 */
function writeLetter({ root, sheet, finalMessage }) {
  const message = createFinalMessage(finalMessage);
  const words = message.element;
  root.append(words);
  message.fit(root.clientHeight);
  const place = words.getBoundingClientRect();
  const box = layoutSheet({
    viewportWidth: root.clientWidth,
    viewportHeight: root.clientHeight,
    message: message.measure(),
  });
  setBox(sheet, { left: 0, top: 0, width: box.width, height: box.height });
  setBox(words, {
    left: place.left - box.left,
    top: place.top - box.top,
    width: place.width,
    height: place.height,
  });
  sheet.append(words);
  return { words, box };
}

/** The paper slides up under the words: the sheet climbs, the words on it do not move. */
async function raiseSheet({ sheet, words, box }) {
  const timing = { duration: DURATION_MS.slow, easing: EASING.travel };
  const distance = box.height + HIDDEN_ROOM_PX;
  const hidden = poseTransform({ left: box.left, top: box.top + distance, scale: 1 });
  const inPlace = poseTransform({ left: box.left, top: box.top, scale: 1 });
  words.style.willChange = 'transform';
  await Promise.all([
    animate(sheet, { transform: [hidden, inPlace] }, timing),
    animate(words, { transform: [`translateY(${-distance}px)`, 'translateY(0)'] }, timing),
  ]);
  words.style.willChange = '';
  words.style.transform = '';
}

function moveLetter(sheet, from, to) {
  return animate(sheet, { transform: [poseTransform(from), poseTransform(to)] }, ENVELOPE_MOVE);
}

/**
 * Creates the closing stage.
 * @param {Object} options
 * @param {HTMLElement} options.root Transparent until the night has left.
 * @param {import('../core/content-schema.js').Content} options.content
 * @param {{ top: number }|null} options.lineRect The line of the lock, which the first envelope
 *   came out of: this one comes back to the same place.
 * @param {() => void} [options.onNightGone] Called once, when the ink is opaque: what stands
 *   behind the stage can be hidden.
 * @returns {{ run: () => Promise<{ originRect: DOMRect|null, isEnvelopeInPlace: true }> }}
 *   `run` resolves on the closed envelope, for an envelope stage to take over at the same place.
 */
export function createClosingStage({ root, content, lineRect, onNightGone = () => {} }) {
  async function dissolveNight(ground, durationMs) {
    await animate(ground, { opacity: [0, 1] }, { duration: durationMs, easing: EASING.travel });
    onNightGone();
  }

  function build() {
    const elements = buildStage(root, content);
    const geometry = placeEnvelope({
      root,
      drawing: elements.drawing,
      preferredTop: chooseFoldTop(root, lineRect),
    });
    freeFromSlot(elements.drawing);
    const letter = writeLetter({ root, sheet: elements.sheet, finalMessage: content.finalMessage });
    return { ...elements, ...letter, geometry };
  }

  async function play({ ground, drawing, sheet, words, box, geometry }) {
    const { onGround, raised, inEnvelope } = layoutLetter({
      sheet: box,
      envelope: geometry.envelope,
    });
    holdFlapOpen(drawing);
    drawing.slot.style.visibility = 'hidden';
    sheet.style.willChange = 'transform';

    await raiseSheet({ sheet, words, box });
    const nightGone = dissolveNight(ground, DURATION_MS.journey);
    await wait(REST_MS.onPaper);

    drawing.slot.style.visibility = '';
    await Promise.all([
      moveLetter(sheet, onGround, raised),
      raiseEnvelope(drawing, geometry.viewportHeight),
      nightGone,
    ]);
    await wait(REST_MS.raised);
    await moveLetter(sheet, raised, inEnvelope);
    await wait(REST_MS.open);

    await closeFlap(drawing);
    sheet.remove();
    // The thumb on the wax: the same gesture as the tap that opens it.
    await pressEnvelope(drawing);
    await releaseEnvelope(drawing);
  }

  /** Reduced motion: the letter, then the closed envelope, joined by short fades. */
  async function playStill({ ground, drawing, sheet, box }) {
    const fade = (element, from, to) =>
      animate(element, { opacity: [from, to] }, { duration: REDUCED_MOTION_FADE_MS });
    sheet.style.transform = poseTransform({ left: box.left, top: box.top, scale: 1 });
    drawing.slot.style.opacity = '0';

    await fade(sheet, 0, 1);
    await dissolveNight(ground, REDUCED_MOTION_FADE_MS);
    await wait(REST_MS.stillLetter);
    await fade(sheet, 1, 0);
    await fade(drawing.slot, 0, 1);
  }

  return {
    async run() {
      const scene = build();
      await (prefersReducedMotion() ? playStill(scene) : play(scene));
      return { originRect: lineRect, isEnvelopeInPlace: true };
    },
  };
}
