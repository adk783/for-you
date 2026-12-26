/**
 * Keeps the screen of the phone on during the long scenes nobody touches. The browser drops the
 * lock each time the page is hidden, so it is asked for again when the page shows.
 */

/**
 * @param {Object} [options]
 * @param {Navigator} [options.browser] Gives the Screen Wake Lock API, when it has one.
 * @param {Document} [options.page] Page whose visibility is followed.
 */
export function createScreenWakeLock({ browser = navigator, page = document } = {}) {
  let isWanted = false;
  let isRequestPending = false;
  /** The last WakeLockSentinel given by the browser. */
  let lock = null;

  page.addEventListener('visibilitychange', requestLock);

  /** Without the API, or when the phone refuses, the visit goes on with a screen that may sleep. */
  async function requestLock() {
    const isHeld = lock !== null && !lock.released;
    if (!isWanted || !browser.wakeLock || page.hidden || isRequestPending || isHeld) {
      return;
    }
    isRequestPending = true;
    try {
      lock = await browser.wakeLock.request('screen');
    } catch {
      lock = null;
    } finally {
      isRequestPending = false;
    }
  }

  return {
    /** Keeps the screen on from now on. Safe to call again at each pass. Never throws. */
    start() {
      isWanted = true;
      requestLock();
    },
  };
}
