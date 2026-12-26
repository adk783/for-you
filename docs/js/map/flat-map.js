/**
 * Drawn map: a survey sheet in the Cyanotype palette, seen through the same camera as the
 * 3D map. Needs no network. Development map, and fallback when Google Maps is unavailable.
 */
import { EASING } from '../ui/motion.js';
import { createCubicBezier, interpolateCamera } from './camera-flight.js';
import { createLocalFrame } from './geography.js';
import { createGroundProjection } from './ground-projection.js';
import { createSurveyRenderer } from './survey-renderer.js';

const MAX_PIXEL_RATIO = 2;
const BEZIER_NUMBER_PATTERN = /[\d.]+/g;

const easeTravel = createCubicBezier(...EASING.travel.match(BEZIER_NUMBER_PATTERN).map(Number));

function readPalette(element) {
  const style = getComputedStyle(element);
  const token = (name) => style.getPropertyValue(name).trim();
  const ink = token('--color-ink');
  return {
    ink,
    inkClear: `${ink}00`,
    paper: token('--color-paper'),
    font: token('--font-sans'),
  };
}

/**
 * @param {Object} options
 * @param {import('./camera-presets.js').MapCamera} options.initialCamera Also the origin of the sheet.
 * @returns {import('./resilient-map.js').MapAdapter}
 */
export function createFlatMap({ initialCamera }) {
  const frame = createLocalFrame(initialCamera);
  const projection = createGroundProjection();
  const viewport = { width: 0, height: 0 };
  /** The sheet has no relief: whatever its altitude, the place looked at lies on it. */
  let sheetAltitude = initialCamera.altitude;
  const camera = toGroundCamera(initialCamera);

  const container = document.createElement('div');
  container.className = 'flat-map';
  const canvas = document.createElement('canvas');
  canvas.className = 'flat-map__sheet';
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);

  const context = canvas.getContext('2d', { alpha: false });
  const resizeObserver = new ResizeObserver(resize);
  let renderer = null;
  let flight = null;
  let frameRequest = null;
  let isPaused = false;

  function toGroundCamera({ latitude, longitude, altitude, range, tilt, heading }) {
    const up = altitude - sheetAltitude;
    return { ...frame.toGround(latitude, longitude), up, range, tilt, heading };
  }

  function requestFrame() {
    if (frameRequest === null && !isPaused && renderer !== null) {
      frameRequest = requestAnimationFrame(tick);
    }
  }

  function resize() {
    viewport.width = container.clientWidth;
    viewport.height = container.clientHeight;
    const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    canvas.width = Math.round(viewport.width * pixelRatio);
    canvas.height = Math.round(viewport.height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    requestFrame();
  }

  function finishFlight() {
    const { resolve } = flight;
    flight = null;
    resolve();
  }

  function advanceFlight(now) {
    if (flight === null) {
      return;
    }
    flight.startedAt ??= now;
    const time = (now - flight.startedAt) / flight.durationMs;
    interpolateCamera(flight.from, flight.to, easeTravel(time), camera);
    if (time >= 1) {
      finishFlight();
    }
  }

  function tick(now) {
    frameRequest = null;
    advanceFlight(now);
    projection.update(camera, viewport);
    renderer.draw(camera, viewport);
    if (flight !== null) {
      requestFrame();
    }
  }

  return {
    async mount(element) {
      element.append(container);
      renderer = createSurveyRenderer({
        context,
        projection,
        frame,
        palette: readPalette(element),
      });
      resizeObserver.observe(container);
      resize();
      document.fonts.ready.then(requestFrame);
    },

    whenSteady: () => Promise.resolve(),

    flyTo(targetCamera, { durationMs }) {
      if (flight !== null) {
        finishFlight();
      }
      sheetAltitude = targetCamera.altitude;
      if (durationMs === 0) {
        Object.assign(camera, toGroundCamera(targetCamera));
        requestFrame();
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        flight = {
          from: { ...camera },
          to: toGroundCamera(targetCamera),
          startedAt: null,
          durationMs,
          resolve,
        };
        requestFrame();
      });
    },

    pause() {
      isPaused = true;
      cancelAnimationFrame(frameRequest);
      frameRequest = null;
    },

    resume() {
      isPaused = false;
      requestFrame();
    },

    destroy() {
      resizeObserver.disconnect();
      cancelAnimationFrame(frameRequest);
      renderer = null;
      container.remove();
    },
  };
}
