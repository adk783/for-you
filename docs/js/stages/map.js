/**
 * Map stage: one continuous film. The camera dives from space onto the first address, the media
 * of the place plays by itself, the camera steps back and goes to the next address, and after
 * the last one it settles on a still view of the place, which a photograph of it may take over.
 * Nothing to tap. Orchestrates the map, the media view and that photograph.
 */
import { MAP_FIELD_OF_VIEW_DEG, createCameraPresets } from '../map/camera-presets.js';
import { createSlideshow } from '../map/slideshow.js';
import { fitStill } from '../map/still-fit.js';
import {
  DURATION_MS,
  EASING,
  REDUCED_MOTION_FADE_MS,
  animate,
  prefersReducedMotion,
  wait,
} from '../ui/motion.js';

/** From space to the first address, in one move. */
const DIVE_DURATION_MS = 8000;
/** From above two cities to an address: long enough for the buildings to be drawn on the way. */
const ZOOM_IN_DURATION_MS = 5000;
/** The building is held for a moment before the media covers it. */
const SETTLE_PAUSE_MS = DURATION_MS.medium;
/** The photograph of the place takes over the map slowly, as the camera would come to rest. */
const STILL_FADE_MS = 1800;
/** On the map, the ground looked at is the middle of the screen. */
const MAP_FEET = Object.freeze({ x: 0.5, y: 0.5 });
/** Height of a person standing on the map, as a share of the screen: larger than life, to be read. */
const MAP_FIGURE_HEIGHT_SHARE = 0.36;

function createLayer(className) {
  const layer = document.createElement('div');
  layer.className = className;
  return layer;
}

/**
 * Creates the map stage.
 *
 * @param {Object} options
 * @param {HTMLElement} options.root The stage's own section.
 * @param {Object} options.content Validated Content.
 * @param {(file: string) => Promise<string>} options.loadPhoto
 * @param {(file: string) => void} options.releasePhoto
 * @param {ReturnType<import('../map/map-provider.js').createMapProvider>} options.mapProvider
 *   Lends the map of the page. This stage gives it back once hidden, and never destroys it.
 * @param {ReturnType<import('../ui/soundtrack.js').createSoundtrack>|null} [options.soundtrack]
 *   Player of the song of the ending. It starts on the last place and is never stopped here.
 * @param {() => void} [options.onMapHidden] Called once, when the first film covers the map:
 *   a video plays on by itself, so heavy work goes unseen. Never called when no film can be shown.
 * @returns {{
 *   prepare: () => Promise<void>,
 *   run: () => Promise<{ originRect: null, groundView: GroundView }>,
 *   dispose: () => void,
 * }}
 *
 * @typedef {Object} GroundView The ground of the last still view, for whoever stands on it.
 * @property {number} tiltDegrees Tilt of the camera: 0 looks straight down, 90 is level.
 * @property {number} fieldOfViewDegrees Vertical field of view.
 * @property {{ x: number, y: number }} feet Where to stand, as fractions of the stage.
 * @property {number} figureHeightShare Height of a person there, as a share of the stage height.
 */
export function createMapStage({
  root,
  content,
  loadPhoto,
  releasePhoto,
  mapProvider,
  soundtrack = null,
  onMapHidden = () => {},
}) {
  const { places } = content;
  const isMotionReduced = prefersReducedMotion();

  let map = null;
  let slideshow = null;
  let stillLayer = null;
  /** The soundtrack once its file is decrypted. Null until then: the films keep their sound. */
  let readySong = null;
  let stopFollowingResize = () => {};
  let mounting = null;
  let preparation = null;
  let hasMapBeenHidden = false;

  /** Computed at each use: the phone may have been turned since the last time. */
  function cameraPresets() {
    return createCameraPresets(places, { width: root.clientWidth, height: root.clientHeight });
  }

  function fadeMap(from, to) {
    return animate(
      mapProvider.layer,
      { opacity: [from, to] },
      { duration: REDUCED_MOTION_FADE_MS, easing: 'linear' },
    );
  }

  /** Travels to a camera, or cuts to it behind a short fade under reduced motion. */
  async function travelTo(camera, durationMs) {
    if (!isMotionReduced) {
      await map.flyTo(camera, { durationMs });
      return;
    }
    await fadeMap(1, 0);
    await map.flyTo(camera, { durationMs: 0 });
    await fadeMap(0, 1);
  }

  /** Flies from the previous place, or from space when there is none. */
  async function flyToPlace(place, previousPlace) {
    const presets = cameraPresets();
    const placeIndex = places.indexOf(place);
    if (previousPlace === null) {
      await travelTo(presets.forPlace(place, placeIndex), DIVE_DURATION_MS);
      return;
    }
    const route = presets.routeBetween(previousPlace, place, placeIndex);
    const arrival = route.pop();
    // Under reduced motion each leg is a cut: only the arrival is worth showing.
    for (const camera of isMotionReduced ? [] : route) {
      await travelTo(camera, DURATION_MS.journey);
    }
    await travelTo(arrival, ZOOM_IN_DURATION_MS);
  }

  function hideMap() {
    map.pause();
    if (!hasMapBeenHidden) {
      hasMapBeenHidden = true;
      onMapHidden();
    }
  }

  async function visitPlace(place, previousPlace) {
    slideshow.preload(place);
    await flyToPlace(place, previousPlace);
    await wait(SETTLE_PAUSE_MS);
    await slideshow.play({
      place,
      onOpened: hideMap,
      onClosing: () => map.resume(),
      song: place === places.at(-1) ? readySong : null,
    });
  }

  /** Decrypts the song of the ending. Without it the visit simply keeps its own sounds. */
  async function loadSong() {
    if (soundtrack === null || content.soundtrack === null) {
      return;
    }
    try {
      soundtrack.load(await loadPhoto(content.soundtrack.file));
      readySong = soundtrack;
    } catch {
      readySong = null;
    }
  }

  /** The first film is needed within the minute, the song at the last place only. */
  async function loadMediaInOrder() {
    const [firstPlace] = places;
    slideshow.preload(firstPlace);
    // The session shares one download per file: asking again only tells when it is over.
    await loadPhoto(firstPlace.photos[0].file).catch(() => {});
    await loadSong();
  }

  async function visitAllPlaces() {
    let previousPlace = null;
    for (const place of places) {
      await visitPlace(place, previousPlace);
      previousPlace = place;
    }
  }

  function stageSize() {
    return { width: root.clientWidth, height: root.clientHeight };
  }

  function layOutStill(image, still) {
    const { box } = fitStill(still, stageSize());
    for (const side of ['left', 'top', 'width', 'height']) {
      image.style[side] = `${box[side]}px`;
    }
  }

  function createStillLayer(still, imageUrl) {
    const layer = createLayer('map-stage__still');
    const image = new Image();
    image.className = 'map-stage__still-image';
    image.alt = '';
    image.src = imageUrl;
    layer.append(image);
    if (still.credit !== null) {
      const credit = createLayer('map-stage__still-credit');
      credit.textContent = still.credit;
      layer.append(credit);
    }
    const layOut = () => layOutStill(image, still);
    layOut();
    window.addEventListener('resize', layOut);
    stopFollowingResize = () => window.removeEventListener('resize', layOut);
    return layer;
  }

  /** Lets the photograph of the place take over the map. One that cannot be read leaves the map. */
  async function showStill(still, loading) {
    let imageUrl;
    try {
      imageUrl = await loading;
    } catch {
      return null;
    }
    stillLayer = createStillLayer(still, imageUrl);
    root.append(stillLayer);
    const duration = isMotionReduced ? REDUCED_MOTION_FADE_MS : STILL_FADE_MS;
    await animate(stillLayer, { opacity: [0, 1] }, { duration, easing: EASING.travel });
    // Hidden for good: the dance of the next stage needs all the power of the phone.
    mapProvider.giveBack();
    return fitStill(still, stageSize()).groundView;
  }

  /** Rests on the last view of the visit, and says what ground it shows: the night falls there. */
  async function settleOnClosingView() {
    const lastIndex = places.length - 1;
    const lastPlace = places[lastIndex];
    const still = lastPlace.closingView?.still ?? null;
    const stillLoading = still === null ? null : loadPhoto(still.file);
    // Reported by showStill(): the camera travels first, whatever becomes of the photograph.
    stillLoading?.catch(() => {});
    const closing = cameraPresets().closingFor(lastPlace, lastIndex);
    await travelTo(closing, DURATION_MS.journey);
    const stillGround = still === null ? null : await showStill(still, stillLoading);
    return (
      stillGround ?? {
        tiltDegrees: closing.tilt,
        fieldOfViewDegrees: MAP_FIELD_OF_VIEW_DEG,
        feet: { ...MAP_FEET },
        figureHeightShare: MAP_FIGURE_HEIGHT_SHARE,
      }
    );
  }

  async function borrowMap() {
    map = await mapProvider.borrow(cameraPresets().diveStart);
  }

  function build() {
    root.replaceChildren(mapProvider.layer);
    slideshow = createSlideshow({ root, places, loadPhoto, releasePhoto });
    mounting = borrowMap();
  }

  async function prepareOnce() {
    build();
    loadMediaInOrder();
    await mounting;
    await map.whenSteady();
  }

  /** Readies the map behind the envelope. Resolves once its first view is drawn. */
  function prepare() {
    preparation ??= prepareOnce();
    return preparation;
  }

  return {
    prepare,

    /** Plays the whole visit, from space to the last place, and resolves on a still view of it. */
    async run() {
      prepare();
      await mounting;
      await visitAllPlaces();
      const groundView = await settleOnClosingView();
      return { originRect: null, groundView };
    },

    /** Gives the map back, if it still shows, and frees the photograph. Call it once hidden. */
    dispose() {
      mapProvider.giveBack();
      stopFollowingResize();
      stillLayer?.remove();
    },
  };
}
