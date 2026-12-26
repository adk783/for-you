/**
 * Photorealistic 3D map, built on the `gmp-map-3d` element of the Google Maps JavaScript API.
 * References: https://developers.google.com/maps/documentation/javascript/reference/3d-map
 * and https://developers.google.com/maps/documentation/javascript/reference/3d-map-draw
 */
import { wait } from '../ui/motion.js';
import { MAP_FIELD_OF_VIEW_DEG } from './camera-presets.js';
import { loadMaps3dLibrary } from './google-loader.js';

const READY_TIMEOUT_MS = 12_000;
const STEADY_TIMEOUT_MS = 10_000;
/** The end event may come late on a slow phone; the visit goes on without it after this delay. */
const FLIGHT_END_GRACE_MS = 800;
/** An end event before this share of the flight belongs to the previous flight. */
const FLIGHT_MIN_ELAPSED_RATIO = 0.8;
/** Google documents tilt limits up to 90 degrees: the horizon in the middle of the screen. */
const MAX_TILT_DEG = 90;
const MAP_DESCRIPTION = 'Aerial view of the places of our story';

function isWebglAvailable() {
  const canvas = document.createElement('canvas');
  return canvas.getContext('webgl2') !== null || canvas.getContext('webgl') !== null;
}

function toCenter({ latitude, longitude, altitude }) {
  return { lat: latitude, lng: longitude, altitude };
}

function toCameraOptions(camera) {
  return {
    center: toCenter(camera),
    range: camera.range,
    tilt: Math.min(camera.tilt, MAX_TILT_DEG),
    heading: camera.heading,
  };
}

/**
 * @param {Object} options
 * @param {string} options.apiKey
 * @param {import('./camera-presets.js').MapCamera} options.initialCamera
 * @param {(error: Error) => void} options.onFailure Called when the map stops being usable.
 * @returns {import('./resilient-map.js').MapAdapter}
 */
export function createGoogleMap({ apiKey, initialCamera, onFailure }) {
  const container = document.createElement('div');
  container.className = 'google-map';
  let library = null;
  let map = null;
  let steady = null;
  let isDestroyed = false;

  function watchFirstSteadyState() {
    const isDrawn = new Promise((resolve) => {
      map.addEventListener('gmp-steadychange', (event) => {
        if (event.isSteady) {
          resolve();
        }
      });
    });
    return Promise.race([isDrawn, wait(STEADY_TIMEOUT_MS)]);
  }

  function createMapElement() {
    map = new library.Map3DElement({
      ...toCameraOptions(initialCamera),
      mode: 'SATELLITE',
      fov: MAP_FIELD_OF_VIEW_DEG,
      defaultUIHidden: true,
      description: MAP_DESCRIPTION,
    });
    map.className = 'google-map__view';
    map.addEventListener('gmp-error', () => onFailure(new Error('The 3D map could not start')));
    steady = watchFirstSteadyState();
    container.append(map);
  }

  function waitForFlightEnd(durationMs) {
    const startedAt = performance.now();
    return new Promise((resolve) => {
      function finish() {
        clearTimeout(timer);
        map.removeEventListener('gmp-animationend', onAnimationEnd);
        resolve();
      }
      function onAnimationEnd() {
        if (performance.now() - startedAt >= durationMs * FLIGHT_MIN_ELAPSED_RATIO) {
          finish();
        }
      }
      const timer = setTimeout(finish, durationMs + FLIGHT_END_GRACE_MS);
      map.addEventListener('gmp-animationend', onAnimationEnd);
    });
  }

  return {
    async mount(element) {
      if (!isWebglAvailable()) {
        throw new Error('WebGL is not available');
      }
      element.append(container);
      library = await loadMaps3dLibrary({
        apiKey,
        timeoutMs: READY_TIMEOUT_MS,
        onKeyRejected: onFailure,
      });
      if (!isDestroyed) {
        createMapElement();
      }
    },

    whenSteady: () => steady,

    async flyTo(camera, { durationMs }) {
      map.stopCameraAnimation();
      map.flyCameraTo({
        endCamera: toCameraOptions(camera),
        durationMillis: durationMs,
      });
      if (durationMs > 0) {
        await waitForFlightEnd(durationMs);
      }
    },

    /** The API has no pause: stop the camera and take the view out of rendering. */
    pause() {
      map.stopCameraAnimation();
      container.setAttribute('data-paused', '');
    },

    resume: () => container.removeAttribute('data-paused'),

    destroy() {
      isDestroyed = true;
      container.remove();
    },
  };
}
