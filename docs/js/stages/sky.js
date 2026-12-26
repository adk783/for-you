/**
 * Sky stage. One continuous shot: night falls on the square, two figures made of
 * light dance and kiss, their points rise and become the real stars of that night,
 * then his final message, held until she has read it. This file only holds the order and timing of the beats.
 */
import { createAssetsStore } from '../sky/assets-store.js';
import { EMPTY_CATALOG, loadCatalog } from '../sky/catalog.js';
import { createClock } from '../sky/clock.js';
import { listenToDrag } from '../sky/drag-input.js';
import { createEasing, mix } from '../sky/easing.js';
import { createMessageView } from '../sky/message-view.js';
import { readingTimeMs } from '../sky/reading-time.js';
import { createShotTimeline } from '../sky/shot-timeline.js';
import { createSkyAssets } from '../sky/sky-assets.js';
import { SKY_PITCH_DEG, createSkyScene } from '../sky/sky-scene.js';
import { createStarLabels } from '../sky/star-labels.js';
import {
  DURATION_MS,
  EASING,
  REDUCED_MOTION_FADE_MS,
  animate,
  prefersReducedMotion,
} from '../ui/motion.js';

/** The line that opens the sky, about sixty letters, is read twice in this time. */
const OPENING_LINE_HOLD_MS = 4000;
const LOOKING_MS = 9000;
/** While she explores the sky the message waits, but not forever. */
const CALM_MS = 3000;
const LONGEST_LOOKING_MS = 30_000;
const CALM_CHECK_MS = 250;
const STILL_POSE_MS = 3600;
const LINE_MS = 900;
const LINE_PAUSE_MS = 500;
const LINE_RISE_PX = 8;
/** Land left between the horizon and the first line of the message. */
const HORIZON_MARGIN_PX = 44;

/** Shared by every pass of the page: a replay computes nothing again. */
const assetsStore = createAssetsStore({ loadCatalog, createAssets: createSkyAssets });

const travel = createEasing(EASING.travel);
const settle = createEasing(EASING.paper);

function fade(element, from, to, durationMs) {
  const easing = to > from ? EASING.paper : EASING.leave;
  return animate(element, { opacity: [from, to] }, { duration: durationMs, easing });
}

function raiseLine(element) {
  return animate(
    element,
    { opacity: [0, 1], transform: [`translateY(${LINE_RISE_PX}px)`, 'translateY(0)'] },
    { duration: LINE_MS, easing: EASING.paper },
  );
}

function loadFonts() {
  return Promise.allSettled([
    document.fonts.load('34px "Ibarra Real Nova"'),
    document.fonts.load('italic 15px "Ibarra Real Nova"'),
    document.fonts.load('13px "Familjen Grotesk"'),
  ]);
}

/**
 * Creates the sky stage.
 * @param {Object} options
 * @param {HTMLElement} options.root Transparent until the night has fallen.
 * @param {object} options.content Content of the decrypted bundle (SPEC.md section 4.3).
 * @param {() => void} [options.onNightFallen] Called once, when the night has become fully
 *   opaque: what stands behind the stage can be hidden.
 * @returns {{ prepare: () => Promise<void>, run: (handoff?: object|null) => Promise<null>,
 *   dispose: () => void }} A Stage. `run` resolves with the message still on screen, once she has
 *   had time to read it. `dispose` frees the drawing context, the loop and the listeners: call it
 *   when nothing shows the stage any more.
 *   `handoff.groundView`, a GroundView of `sky/camera.js`, describes the still picture behind the
 *   stage and the spot where the couple stands on it.
 */
export function createSkyStage({ root, content, onNightFallen = () => {} }) {
  const clock = createClock();
  const night = document.createElement('div');
  night.className = 'sky-night';

  let preparation = null;
  let scene = null;
  let choreographyMs = 0;
  let labels = null;
  let view = null;
  let sizeObserver = null;
  /** Lays the current act out again after a change of size. */
  let recompose = () => {};
  let lastTouchMs = 0;
  let nowMs = 0;
  /** Placing the names costs a layout at each frame: only done while they can be seen. */
  let areNamesShown = false;

  function buildScene({ model, choreography, azimuthDeg, assets }) {
    const onLost = () => (night.style.opacity = '1');
    scene = createSkyScene({ model, choreography, azimuthDeg, assets, onLost });
    choreographyMs = choreography.durationMs;
    labels = createStarLabels({
      container: root,
      constellations: assets.constellations,
      planets: model.planets,
    });
    scene.warmUp();
  }

  async function prepareScene() {
    const [skyAssets] = await Promise.all([assetsStore.get(content), loadFonts()]);
    buildScene(skyAssets);
  }

  /** Never rejects: a failed download is tried again when the stage runs. */
  async function prepare() {
    preparation ??= prepareScene().catch((error) => {
      console.warn('The sky is not ready yet.', error);
    });
    await preparation;
  }

  /** The words matter more than the stars: without a catalog the show still plays. */
  async function finishPreparation() {
    await prepare();
    if (scene === null) {
      const createStarlessAssets = () => createSkyAssets({ catalog: EMPTY_CATALOG, content });
      buildScene(await assetsStore.get(content).catch(createStarlessAssets));
    }
  }

  function handleResize() {
    scene.resize({ width: root.clientWidth, height: root.clientHeight });
    view.fit();
    recompose();
  }

  function drawFrame(frame) {
    nowMs = frame.elapsedMs;
    scene.drawFrame(frame);
    if (areNamesShown) {
      labels.place(scene.camera, scene.turnVector);
    }
  }

  function build(handoff) {
    root.prepend(night, scene.canvas);
    if (handoff?.groundView !== undefined) {
      scene.standOn(handoff.groundView);
    }
    view = createMessageView({ container: root, content });
    handleResize();
    sizeObserver = new ResizeObserver(handleResize);
    sizeObserver.observe(root);
    clock.start(drawFrame);
  }

  function coverMap() {
    night.style.opacity = '1';
    onNightFallen();
  }

  async function playShot() {
    const timeline = createShotTimeline(choreographyMs);
    let isMapCovered = false;
    await clock.play(timeline.durationMs, (progress) => {
      const timeMs = progress * timeline.durationMs;
      scene.showShot(timeline.sample(timeMs));
      if (!isMapCovered && timeMs >= timeline.nightFallenMs) {
        isMapCovered = true;
        coverMap();
      }
    });
  }

  function letHerLookAround() {
    const touch = () => (lastTouchMs = nowMs);
    listenToDrag(scene.canvas, {
      onGrab: () => {
        touch();
        scene.look.grab();
      },
      onDrag: (deltaX, deltaY) => {
        touch();
        scene.dragBy(deltaX, deltaY);
      },
      onRelease: () => scene.look.release(),
    });
  }

  /** Waits at least a time, and longer while she is dragging the sky. */
  async function waitUntilSheHasLooked(shortestMs) {
    const startMs = nowMs;
    await clock.wait(shortestMs);
    while (
      (scene.look.isHeld || nowMs - lastTouchMs < CALM_MS) &&
      nowMs - startMs < LONGEST_LOOKING_MS
    ) {
      await clock.wait(CALM_CHECK_MS);
    }
  }

  function composeCaption(amount) {
    scene.quietWords(view.measureCaptionArea(), amount);
  }

  /** One line alone under the new sky. It has left before the annotations come. */
  async function playOpeningLine(fadeInMs, fadeOutMs) {
    const { openingLine } = view;
    if (openingLine === null) {
      return;
    }
    const compose = (amount) => scene.quietWords(view.measureOpeningArea(), amount);
    recompose = () => compose(1);
    await Promise.all([fade(openingLine, 0, 1, fadeInMs), clock.play(fadeInMs, compose)]);
    await clock.wait(OPENING_LINE_HOLD_MS);
    recompose = () => {};
    await Promise.all([
      fade(openingLine, 1, 0, fadeOutMs),
      clock.play(fadeOutMs, (progress) => compose(1 - progress)),
    ]);
    openingLine.remove();
  }

  async function playPlanetarium() {
    letHerLookAround();
    await playOpeningLine(DURATION_MS.slow, DURATION_MS.medium);
    await clock.play(DURATION_MS.journey, scene.showLines);
    recompose = () => composeCaption(1);
    areNamesShown = true;
    await Promise.all([
      fade(labels.layer, 0, 1, DURATION_MS.slow),
      fade(view.caption, 0, 1, DURATION_MS.slow),
      clock.play(DURATION_MS.slow, composeCaption),
    ]);
    await waitUntilSheHasLooked(LOOKING_MS);
    await hideAnnotations(DURATION_MS.slow);
  }

  async function hideAnnotations(durationMs) {
    recompose = () => {};
    await Promise.all([
      fade(labels.layer, 1, 0, durationMs),
      fade(view.caption, 1, 0, durationMs),
      clock.play(durationMs, (progress) => {
        scene.fadeLines(1 - progress);
        composeCaption(1 - progress);
      }),
    ]);
    areNamesShown = false;
  }

  /** Lowers the eyes until the ground lies under the words. `progress` goes from 0 to 1. */
  function composeClosing(progress) {
    const area = view.measureMessageArea();
    const pitchDeg = Math.min(SKY_PITCH_DEG, scene.pitchForHorizonAt(area.top - HORIZON_MARGIN_PX));
    scene.restAt(mix(SKY_PITCH_DEG, pitchDeg, progress));
    scene.quietWords(area, progress);
  }

  async function lowerEyes() {
    await clock.play(DURATION_MS.journey, (progress) => {
      composeClosing(travel(progress));
      scene.look.leadHome(travel(progress));
    });
    recompose = () => composeClosing(1);
  }

  function warmAccentStar(durationMs) {
    scene.selectAccentStar(view.measureMessageArea().top);
    return clock.play(durationMs, (progress) => scene.warmAccentStar(settle(progress)));
  }

  async function playMessage() {
    for (const line of view.lines) {
      await raiseLine(line);
      await clock.wait(LINE_PAUSE_MS);
    }
    await Promise.all([raiseLine(view.signature), warmAccentStar(DURATION_MS.journey)]);
  }

  function showWholeMessage() {
    return Promise.all(
      [...view.lines, view.signature].map((element) =>
        fade(element, 0, 1, REDUCED_MOTION_FADE_MS),
      ),
    );
  }

  async function changeStill(show) {
    await fade(scene.canvas, 1, 0, REDUCED_MOTION_FADE_MS);
    show();
    await fade(scene.canvas, 0, 1, REDUCED_MOTION_FADE_MS);
  }

  /** Reduced motion: three still pictures and short fades. Nothing moves. */
  async function playStill() {
    const { durationMs, riseStartMs, sample } = createShotTimeline(choreographyMs);
    scene.showShot(sample(riseStartMs));
    await fade(scene.canvas, 0, 1, REDUCED_MOTION_FADE_MS);
    await clock.wait(STILL_POSE_MS);

    await fade(night, 0, 1, REDUCED_MOTION_FADE_MS);
    coverMap();
    await changeStill(() => scene.showShot(sample(durationMs)));
    letHerLookAround();
    await playOpeningLine(REDUCED_MOTION_FADE_MS, REDUCED_MOTION_FADE_MS);
    scene.showLines(1);
    composeCaption(1);
    areNamesShown = true;
    await clock.play(REDUCED_MOTION_FADE_MS, scene.fadeLines);
    await Promise.all(
      [labels.layer, view.caption].map((element) => fade(element, 0, 1, REDUCED_MOTION_FADE_MS)),
    );
    await waitUntilSheHasLooked(LOOKING_MS);
    await hideAnnotations(REDUCED_MOTION_FADE_MS);
    await changeStill(() => {
      composeClosing(1);
      scene.look.leadHome(1);
    });
    recompose = () => composeClosing(1);
    await Promise.all([showWholeMessage(), warmAccentStar(REDUCED_MOTION_FADE_MS)]);
  }

  /** Without WebGL: the colour of the night, and his words. */
  async function playWithoutSky() {
    await fade(night, 0, 1, DURATION_MS.slow);
    coverMap();
    for (const element of [...view.lines, view.signature]) {
      await raiseLine(element);
    }
  }

  function letHerRead() {
    return waitUntilSheHasLooked(readingTimeMs(view.lines.length));
  }

  async function run(handoff) {
    await finishPreparation();
    build(handoff);
    if (!scene.isAvailable) {
      await playWithoutSky();
    } else if (prefersReducedMotion()) {
      await playStill();
    } else {
      await playShot();
      await playPlanetarium();
      await lowerEyes();
      await playMessage();
    }
    await letHerRead();
    return null;
  }

  function dispose() {
    clock.stop();
    sizeObserver.disconnect();
    scene.dispose();
    root.replaceChildren();
  }

  return { prepare, run, dispose };
}
