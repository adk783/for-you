/**
 * One map for the stage, whatever happens underneath: starts on the primary map and moves
 * to the fallback when the primary fails, at any moment of the visit, without losing the
 * camera.
 *
 * @typedef {Object} MapAdapter
 * @property {(element: HTMLElement) => Promise<void>} mount  Builds the map. Rejects when it cannot.
 * @property {() => Promise<void>} whenSteady                 Resolves once the first view is drawn.
 * @property {(camera: import('./camera-presets.js').MapCamera,
 *   options: { durationMs: number }) => Promise<void>} flyTo
 *   Moves the camera. A duration of 0 jumps.
 * @property {() => void} pause
 * @property {() => void} resume
 * @property {() => void} destroy
 */

/**
 * @param {Object} options
 * @param {(onFailure: (error: Error) => void) => MapAdapter} options.createPrimary
 *   Receives a callback to report a failure that happens during or after the mount, never before.
 * @param {() => MapAdapter} options.createFallback
 * @param {() => void} [options.onFallback] Called once, when the fallback takes over.
 * @returns {MapAdapter}
 */
export function createResilientMap({ createPrimary, createFallback, onFallback = () => {} }) {
  let element = null;
  let lastCamera = null;
  let isPaused = false;
  let isDestroyed = false;
  let fallbackMount = null;
  let hasPrimaryFailed = false;
  let announceFailure;
  const primaryFailure = new Promise((resolve) => {
    announceFailure = resolve;
  });

  function reportFailure() {
    if (!isDestroyed) {
      hasPrimaryFailed = true;
      announceFailure();
    }
  }

  let active = createPrimary(reportFailure);

  async function mountFallback() {
    onFallback();
    active.destroy();
    active = createFallback();
    await active.mount(element);
    if (lastCamera !== null) {
      await active.flyTo(lastCamera, { durationMs: 0 });
    }
    if (isPaused) {
      active.pause();
    }
  }

  function switchToFallback() {
    fallbackMount ??= mountFallback();
    return fallbackMount;
  }

  const switched = primaryFailure.then(switchToFallback);

  return {
    async mount(mountElement) {
      element = mountElement;
      const primaryMount = active.mount(element).catch(reportFailure);
      await Promise.race([primaryMount, primaryFailure]);
      if (hasPrimaryFailed) {
        await switchToFallback();
      }
    },
    async whenSteady() {
      await Promise.race([active.whenSteady(), switched]);
    },
    async flyTo(camera, options) {
      lastCamera = camera;
      await Promise.race([active.flyTo(camera, options), switched]);
    },
    pause() {
      isPaused = true;
      active.pause();
    },
    resume() {
      isPaused = false;
      active.resume();
    },
    destroy() {
      isDestroyed = true;
      active.destroy();
    },
  };
}
