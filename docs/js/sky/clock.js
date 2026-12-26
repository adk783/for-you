/**
 * The one clock of the stage. It only runs while the page is drawn, so a hidden
 * page pauses the show instead of skipping a part of it.
 */

/** A longer gap between two frames means the page was hidden or stuck. */
const LONGEST_FRAME_MS = 100;

/**
 * Creates the clock.
 * @param {{ requestFrame?: (callback: (time: number) => void) => void }} [options]
 */
export function createClock({ requestFrame = (callback) => requestAnimationFrame(callback) } = {}) {
  const frame = { elapsedMs: 0, deltaMs: 0 };
  const running = new Set();
  let lastTime = null;
  let isStopped = false;

  function advanceTo(time) {
    frame.deltaMs = lastTime === null ? 0 : Math.min(LONGEST_FRAME_MS, time - lastTime);
    frame.elapsedMs += frame.deltaMs;
    lastTime = time;
    for (const step of running) {
      step();
    }
  }

  /** Plays a duration. `onProgress` receives 0 to 1, ends with exactly 1. */
  function play(durationMs, onProgress) {
    return new Promise((resolve) => {
      const startMs = frame.elapsedMs;
      const step = () => {
        const progress = Math.min(1, (frame.elapsedMs - startMs) / durationMs);
        onProgress(progress);
        if (progress === 1) {
          running.delete(step);
          resolve();
        }
      };
      running.add(step);
    });
  }

  return {
    play,

    /** Resolves after a time. */
    wait: (durationMs) => play(durationMs, () => {}),

    /**
     * Starts the loop. It runs until `stop`.
     * @param {(frame: { elapsedMs: number, deltaMs: number }) => void} drawFrame
     */
    start(drawFrame) {
      const onFrame = (time) => {
        if (isStopped) {
          return;
        }
        advanceTo(time);
        drawFrame(frame);
        requestFrame(onFrame);
      };
      requestFrame(onFrame);
    },

    /** Stops for good. What was still playing never ends. */
    stop() {
      isStopped = true;
      running.clear();
    },
  };
}
