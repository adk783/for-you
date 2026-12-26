/**
 * Envelope stage: the line of the lock lets an envelope through, she opens it, the print of their
 * first messages comes out, and the page ends on a full stop of ink. On a replay the envelope is
 * already there, closed: the last stage left it so. See SPEC.md section 5.2.
 */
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
  dropEnvelope,
  freeFromSlot,
  openFlap,
  placeEnvelope,
  pressEnvelope,
  putFlapBehind,
  releaseEnvelope,
  setBox,
} from './envelope-scene.js';
import { bottomCut, createOpeningPage, poseTransform } from './opening-page.js';

const LINE_THICKNESS_PX = 1;

/**
 * Beats after her tap, in milliseconds from the tap. Once open, the flap stays alone
 * for a moment, so that the star chart of its lining can be seen.
 */
const BEAT_MS = Object.freeze({
  released: 120,
  flapOpens: 350,
  printRises: 1850,
});
const RISE_MS = DURATION_MS.slow;
/** The print stands clear for an instant before the envelope leaves. */
const RAISED_REST_MS = DURATION_MS.quick;

function createElement(tagName, className, textContent = '') {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = textContent;
  return element;
}

function buildStage(root, content) {
  const ground = createElement('div', 'opening-ground paper');
  const drawing = createEnvelopeDrawing({ recipientName: content.recipientName });
  const line = createElement('div', 'envelope-line');
  const openButton = createElement('button', 'envelope-button');
  const page = createOpeningPage(content.opening);

  openButton.type = 'button';
  openButton.setAttribute('aria-label', `${content.recipientName}, open the envelope`);
  line.setAttribute('aria-hidden', 'true');
  root.replaceChildren(ground, drawing.slot, line, openButton, page.element);
  return { ground, drawing, line, openButton, page };
}

/** Places the closed envelope, and the button that lies over it. */
function placeClosedEnvelope({ root, elements, preferredTop }) {
  const { drawing, openButton } = elements;
  const geometry = placeEnvelope({ root, drawing, preferredTop });
  setBox(openButton, geometry.envelope);
  return geometry;
}

function fadeIn(element) {
  return animate(element, { opacity: [0, 1] }, { duration: REDUCED_MOTION_FADE_MS });
}

function fadeOut(element) {
  return animate(element, { opacity: [1, 0] }, { duration: REDUCED_MOTION_FADE_MS });
}

/** Focus given by the page, not by her: no focus ring until she uses the keyboard. */
function focusQuietly(element) {
  element.dataset.quietFocus = 'true';
  element.addEventListener('blur', () => delete element.dataset.quietFocus, { once: true });
  element.focus({ preventScroll: true });
}

function waitForClick(button) {
  return new Promise((resolve) => {
    button.addEventListener('click', resolve, { once: true });
  });
}

/** Shortens the line until it is only the fold of the envelope, then lets it go. */
async function closeLineOnFold({ line, envelope }) {
  const left = line.offsetLeft;
  const width = line.offsetWidth;
  await animate(
    line,
    {
      transform: [
        'translateX(0) scaleX(1)',
        `translateX(${envelope.left - left}px) scaleX(${envelope.width / width})`,
      ],
    },
    { duration: DURATION_MS.medium, easing: EASING.travel },
  );
  line.remove();
}

/** Slides the envelope down out of the line, as through the slot of a letterbox. */
async function deliverEnvelope({ elements, originRect, geometry }) {
  const { drawing, line } = elements;
  const { envelope } = geometry;

  const defaultRect = {
    left: 0,
    top: envelope.top,
    width: geometry.viewportWidth,
    height: LINE_THICKNESS_PX,
  };
  setBox(line, originRect ?? defaultRect);
  const lineTop = line.offsetTop;

  if (prefersReducedMotion()) {
    await fadeIn(drawing.slot);
    line.remove();
    freeFromSlot(drawing);
    return;
  }

  if (lineTop !== envelope.top) {
    drawing.body.style.visibility = 'hidden';
    await animate(
      line,
      { transform: ['translateY(0)', `translateY(${envelope.top - lineTop}px)`] },
      { duration: DURATION_MS.medium, easing: EASING.travel },
    );
    line.style.transform = '';
    line.style.top = `${envelope.top}px`;
    drawing.body.style.visibility = '';
  }

  drawing.body.style.willChange = 'transform';
  await animate(
    drawing.body,
    { transform: ['translateY(-100%)', 'translateY(0)'] },
    { duration: DURATION_MS.slow, easing: EASING.paper },
  );
  drawing.body.style.willChange = '';
  drawing.body.style.transform = '';
  freeFromSlot(drawing);

  // Not awaited: the envelope is already hers to open.
  closeLineOnFold({ line, envelope });
}

/** Styles of the print at a moment of the opening, with what the pocket hides of it. */
function printFrame({ poses, pocketCut }, poseName) {
  return { transform: poseTransform(poses[poseName]), clipPath: bottomCut(pocketCut[poseName]) };
}

/** Plays the beats from her tap to the print lying whole on the paper. */
async function openEnvelope({ elements, geometry, imageReady }) {
  const { drawing, ground, page } = elements;
  const { print } = page;
  const layout = page.layOut(geometry);
  const [inEnvelope, raised, whole] = ['inEnvelope', 'raised', 'whole'].map((poseName) =>
    printFrame(layout, poseName),
  );
  const tappedAt = performance.now();
  const waitForBeat = (beatMs) => wait(Math.max(0, tappedAt + beatMs - performance.now()));

  Object.assign(print.style, inEnvelope);
  const printReady = imageReady.then(page.show);

  await pressEnvelope(drawing);
  await waitForBeat(BEAT_MS.released);
  releaseEnvelope(drawing);

  await waitForBeat(BEAT_MS.flapOpens);
  const flapOpened = openFlap(drawing);

  // On a slow connection the envelope waits open until the image has arrived.
  await Promise.all([flapOpened, waitForBeat(BEAT_MS.printRises), printReady]);
  // Past the vertical, the flap no longer covers the envelope: it goes behind the print.
  putFlapBehind(drawing);
  print.style.willChange = 'transform, clip-path';
  await animate(print, [inEnvelope, raised], { duration: RISE_MS, easing: EASING.travel });
  await wait(RAISED_REST_MS);

  // Same easing for all: the cut of the print then follows the front of the envelope exactly.
  await Promise.all([
    dropEnvelope(drawing, geometry.viewportHeight),
    animate(ground, { opacity: [0, 1] }, ENVELOPE_MOVE),
    animate(print, [raised, whole], ENVELOPE_MOVE),
  ]);
  print.style.willChange = '';
  drawing.slot.remove();
}

/** Reduced motion: the page appears complete, and she decides when to go on. */
async function openWithoutMotion({ elements, geometry, imageReady }) {
  const { drawing, ground, page } = elements;
  await Promise.all([fadeOut(drawing.slot), imageReady]);
  drawing.slot.remove();
  page.layOut(geometry);
  page.showEnd();
  page.show();
  await Promise.all([fadeIn(ground), fadeIn(page.element)]);
}

/**
 * Creates the envelope stage.
 * @param {Object} options
 * @param {HTMLElement} options.root The stage's own section.
 * @param {import('../core/content-schema.js').Content} options.content
 * @param {(file: string) => Promise<string>} options.loadPhoto
 * @param {(file: string) => void} options.releasePhoto
 * @param {() => void} [options.onOpen] Called when she taps the envelope.
 * @returns {{
 *   prepare: () => Promise<string>,
 *   run: (handoff: { originRect: DOMRect|null, isEnvelopeInPlace?: boolean }|null) =>
 *     Promise<{ originRect: DOMRect }>,
 * }} `prepare` downloads the image. `run` takes the lock's line and resolves, by itself, with the
 *   full stop that ends the answer. Under reduced motion it waits for her to continue.
 *   With `isEnvelopeInPlace`, the closed envelope is there from the first frame, without entrance.
 */
export function createEnvelopeStage({
  root,
  content,
  loadPhoto,
  releasePhoto,
  onOpen = () => {},
}) {
  const { file } = content.opening;
  let imageUrl = null;

  function prepare() {
    imageUrl ??= loadPhoto(file);
    return imageUrl;
  }

  async function showImage(print) {
    print.src = await prepare();
    await print.decode();
  }

  return {
    prepare,

    async run(handoff) {
      const originRect = handoff?.originRect ?? null;
      const elements = buildStage(root, content);
      const { openButton, drawing, page } = elements;
      const imageReady = showImage(page.print);
      const preferredTop = chooseFoldTop(root, originRect);

      let geometry = placeClosedEnvelope({ root, elements, preferredTop });
      const adaptToViewport = () => {
        geometry = placeClosedEnvelope({ root, elements, preferredTop });
      };

      if (handoff?.isEnvelopeInPlace) {
        elements.line.remove();
        freeFromSlot(drawing);
      } else {
        await deliverEnvelope({ elements, originRect, geometry });
      }
      adaptToViewport();
      window.addEventListener('resize', adaptToViewport);
      openButton.dataset.ready = 'true';
      focusQuietly(openButton);
      await waitForClick(openButton);
      window.removeEventListener('resize', adaptToViewport);
      delete openButton.dataset.ready;
      onOpen();

      const isMotionReduced = prefersReducedMotion();
      const open = isMotionReduced ? openWithoutMotion : openEnvelope;
      await open({ elements, geometry, imageReady });
      openButton.remove();
      page.element.focus({ preventScroll: true });
      const adaptPage = () => {
        // Height changes alone are the browser's own toolbars.
        if (root.clientWidth !== geometry.viewportWidth) {
          geometry = placeClosedEnvelope({ root, elements, preferredTop });
          page.adapt(geometry);
        }
      };
      window.addEventListener('resize', adaptPage);
      adaptPage();
      const lastFullStop = await (isMotionReduced ? page.waitForContinue() : page.play());
      window.removeEventListener('resize', adaptPage);
      releasePhoto(file);
      return { originRect: lastFullStop };
    },
  };
}
