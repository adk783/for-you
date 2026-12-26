/**
 * Owner of the one map of the page. A map outlives the stage that shows it: it is lent to each
 * pass of the story, and rests between two of them. Creating one costs a map load of the Google
 * quota, and a map that is kept shows its first view at once.
 */
import { createFlatMap } from './flat-map.js';
import { createGoogleMap } from './google-map.js';
import { createResilientMap } from './resilient-map.js';

/** The 3D map of Google, or the drawn map that needs no network. */
export const MAP_MODE = Object.freeze({ GOOGLE: 'google', FLAT: 'flat' });

/**
 * @param {Object} options
 * @param {HTMLElement} options.layer Element every map is mounted in. Whoever borrows the map
 *   puts it on the page first.
 * @param {(options: {
 *   initialCamera: import('./camera-presets.js').MapCamera,
 *   onFallback: () => void,
 * }) => import('./resilient-map.js').MapAdapter} options.createMap
 *   `onFallback` tells that the map shown is not the one that was wanted.
 * @returns {{
 *   layer: HTMLElement,
 *   borrow: (initialCamera: import('./camera-presets.js').MapCamera) =>
 *     Promise<import('./resilient-map.js').MapAdapter>,
 *   giveBack: () => void,
 * }} `borrow` resolves with the mounted map, on the given camera. `giveBack` takes the layer off
 *   the page: call it as soon as nothing shows the map any more. A second call does nothing.
 */
export function createMapProvider({ layer, createMap }) {
  let map = null;
  let isNewMapNeeded = true;
  let isLent = false;

  function onFallback() {
    isNewMapNeeded = true;
  }

  return {
    layer,

    async borrow(initialCamera) {
      isLent = true;
      if (isNewMapNeeded) {
        isNewMapNeeded = false;
        map?.destroy();
        map = createMap({ initialCamera, onFallback });
        await map.mount(layer);
      } else {
        await map.flyTo(initialCamera, { durationMs: 0 });
        map.resume();
      }
      return map;
    },

    /** A Google map that is only hidden goes on drawing: off the page it stops. */
    giveBack() {
      if (isLent) {
        isLent = false;
        map.pause();
        layer.remove();
      }
    },
  };
}

function createLayer() {
  const layer = document.createElement('div');
  layer.className = 'map-stage__map';
  // The camera is never hers to move: a drag would lose the way of the visit.
  layer.inert = true;
  return layer;
}

/**
 * Creates the provider of the map of the site. No map is created before the first `borrow`.
 *
 * @param {Object} options
 * @param {'google'|'flat'} options.mapMode A MAP_MODE.
 * @param {string} options.apiKey Google Maps key, used by the google mode only.
 * @returns {ReturnType<typeof createMapProvider>}
 */
export function createPageMapProvider({ mapMode, apiKey }) {
  function createDrawnMap({ initialCamera }) {
    return createFlatMap({ initialCamera });
  }

  function createRealMap({ initialCamera, onFallback }) {
    return createResilientMap({
      createPrimary: (onFailure) => createGoogleMap({ apiKey, initialCamera, onFailure }),
      createFallback: () => createDrawnMap({ initialCamera }),
      onFallback,
    });
  }

  return createMapProvider({
    layer: createLayer(),
    createMap: mapMode === MAP_MODE.GOOGLE ? createRealMap : createDrawnMap,
  });
}
