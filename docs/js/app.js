/**
 * Application wiring: creates the content session, the veil and the stages,
 * then plays the stages in order, again and again: the last one ends on the closed envelope of
 * the first one, and each pass gets stages of its own. No stage logic lives here.
 */
import { createContentSession } from './core/content-loader.js';
import { STAGE_STATE, runStages } from './core/stage-runner.js';
import { MAP_MODE, createPageMapProvider } from './map/map-provider.js';
import { createClosingStage } from './stages/closing.js';
import { createEnvelopeStage } from './stages/envelope.js';
import { createLockStage } from './stages/lock.js';
import { createMapStage } from './stages/map.js';
import { createSkyStage } from './stages/sky.js';
import { DURATION_MS } from './ui/motion.js';
import { createScreenWakeLock } from './ui/screen-wake-lock.js';
import { createSoundtrack } from './ui/soundtrack.js';
import { createVeil } from './ui/veil.js';

const DATA_BASE_URL = new URL('../data/', import.meta.url);
const STAGE_NAME = Object.freeze({
  LOCK: 'lock',
  ENVELOPE: 'envelope',
  MAP: 'map',
  SKY: 'sky',
  CLOSING: 'closing',
});
const MAP_MODE_QUERY_PARAMETER = 'map';
const INK_COLOR_TOKEN = '--color-ink';

function stageRoot(name) {
  return document.getElementById(`stage-${name}`);
}

function setStageState(name, state) {
  stageRoot(name).dataset.state = state;
}

function readColorToken(tokenName) {
  return getComputedStyle(document.documentElement).getPropertyValue(tokenName).trim();
}

function chooseMapMode(content) {
  const requestedMode = new URLSearchParams(window.location.search).get(MAP_MODE_QUERY_PARAMETER);
  const hasNoKey = content.mapsApiKey === '';
  return requestedMode === MAP_MODE.FLAT || hasNoKey ? MAP_MODE.FLAT : MAP_MODE.GOOGLE;
}

/** Wraps a stage so the veil covers the screen once the stage has finished. */
function withVeilAfter(stage, veil, color) {
  return {
    async run(handoff) {
      const nextHandoff = await stage.run(handoff);
      await veil.cover({
        color,
        durationMs: DURATION_MS.slow,
        originRect: nextHandoff?.originRect ?? null,
      });
      return nextHandoff;
    },
  };
}

/** Wraps a stage so the veil lifts while the stage plays its entrance. */
function withVeilLifting(stage, veil) {
  return {
    run(handoff) {
      const reveal = veil.reveal({ durationMs: DURATION_MS.slow });
      return Promise.all([stage.run(handoff), reveal]).then(([nextHandoff]) => nextHandoff);
    },
  };
}

function showFatalError(error) {
  console.error(error);
  document.getElementById('fatal-error').removeAttribute('hidden');
}

/**
 * Builds the stages of one pass, and starts to prepare the map behind the envelope, so that
 * nothing loads in front of her. The sky is long to compute and would freeze the envelope: it is
 * prepared behind the first film.
 */
function createPass({
  content,
  photoLoader,
  mapProvider,
  veil,
  soundtrack,
  screenWakeLock,
  lineRect,
}) {
  const envelopeStage = createEnvelopeStage({
    root: stageRoot(STAGE_NAME.ENVELOPE),
    content,
    loadPhoto: photoLoader.loadPhoto,
    // Kept for the next pass: the envelope must open again even if the network is gone.
    releasePhoto: () => {},
    onOpen: () => {
      soundtrack.stop();
      screenWakeLock.start();
    },
  });
  // Created before the sky, which it prepares, and which in turn dismisses it.
  const mapStage = createMapStage({
    root: stageRoot(STAGE_NAME.MAP),
    content,
    ...photoLoader,
    mapProvider,
    soundtrack,
    onMapHidden: () => skyStage.prepare(),
  });
  // The night falls over the last view of the map: the map leaves once the sky hides it.
  const skyStage = createSkyStage({
    root: stageRoot(STAGE_NAME.SKY),
    content,
    onNightFallen: () => {
      setStageState(STAGE_NAME.MAP, STAGE_STATE.IDLE);
      mapStage.dispose();
    },
  });
  // The paper covers the night in the same way: the sky leaves once nothing shows it.
  const closingStage = createClosingStage({
    root: stageRoot(STAGE_NAME.CLOSING),
    content,
    lineRect,
    onNightGone: () => {
      setStageState(STAGE_NAME.SKY, STAGE_STATE.IDLE);
      skyStage.dispose();
    },
  });

  setStageState(STAGE_NAME.MAP, STAGE_STATE.PREPARING);
  const preparations = [envelopeStage, mapStage].map((stage) => stage.prepare());
  Promise.all(preparations).catch(showFatalError);

  const inkColor = readColorToken(INK_COLOR_TOKEN);
  return [
    { name: STAGE_NAME.ENVELOPE, stage: withVeilAfter(envelopeStage, veil, inkColor) },
    { name: STAGE_NAME.MAP, stage: withVeilLifting(mapStage, veil), staysUnderNext: true },
    { name: STAGE_NAME.SKY, stage: skyStage, staysUnderNext: true },
    { name: STAGE_NAME.CLOSING, stage: closingStage },
  ];
}

/** Every stage after the lock, for as long as she wants to open the envelope again. */
function* replayForever(dependencies) {
  while (true) {
    yield* createPass(dependencies);
  }
}

async function main() {
  const veil = createVeil(document.getElementById('veil'));
  const session = createContentSession({ dataBaseUrl: DATA_BASE_URL });

  const lockStage = createLockStage({
    root: stageRoot(STAGE_NAME.LOCK),
    unlock: (passphrase, options) => session.unlock(passphrase, options),
  });
  setStageState(STAGE_NAME.LOCK, STAGE_STATE.ACTIVE);
  const { content, handoff: lockHandoff } = await lockStage.run(null);

  const passes = replayForever({
    content,
    photoLoader: {
      loadPhoto: (file) => session.loadPhoto(file),
      releasePhoto: (file) => session.releasePhoto(file),
    },
    // One map for all the passes: each one created counts in the daily quota of the key.
    mapProvider: createPageMapProvider({
      mapMode: chooseMapMode(content),
      apiKey: content.mapsApiKey,
    }),
    veil,
    soundtrack: createSoundtrack(),
    screenWakeLock: createScreenWakeLock(),
    lineRect: lockHandoff.originRect,
  });
  const finishedLock = { name: STAGE_NAME.LOCK, stage: { run: async () => lockHandoff } };

  function* playEverything() {
    yield finishedLock;
    yield* passes;
  }

  await runStages(playEverything(), { setStageState });
}

main().catch(showFatalError);
