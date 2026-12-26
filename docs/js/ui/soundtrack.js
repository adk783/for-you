/**
 * The song of the ending. It starts on the last film of the visit and plays on, through the
 * night and the sky, until it ends by itself. One instance lives as long as the page.
 */

const FADE_OUT_MS = 900;
const FADE_OUT_STEP_MS = 50;
const FADE_OUT_STEP_COUNT = FADE_OUT_MS / FADE_OUT_STEP_MS;
const FULL_VOLUME = 1;

/**
 * @param {Object} [options]
 * @param {HTMLAudioElement} [options.audio] Element that plays the song.
 * @param {Document} [options.page] Page whose taps and visibility are followed.
 */
export function createSoundtrack({ audio = new Audio(), page = document } = {}) {
  let loadedUrl = null;
  /** True from the moment the song is asked for until it is stopped. */
  let isWanted = false;
  let fadeOut = null;
  let fadeOutStepsLeft = 0;
  let notifySoundChange = () => {};

  audio.preload = 'auto';
  audio.addEventListener('volumechange', () => notifySoundChange());
  audio.addEventListener('play', () => notifySoundChange());
  // Loading during a tap lets a phone play this element later without another tap.
  page.addEventListener('click', unlockSound, { capture: true, once: true });
  page.addEventListener('visibilitychange', followPage);

  function unlockSound() {
    if (!isWanted) {
      audio.load();
    }
  }

  /**
   * A browser may refuse to start the song: it then stays silent until her sound button.
   * Nothing starts in a hidden page: `followPage` starts the song when she comes back.
   */
  function play() {
    if (page.hidden) {
      return;
    }
    audio.play().catch(() => notifySoundChange());
  }

  /** A song goes on in a hidden page while the pictures wait: it waits with them. */
  function followPage() {
    if (!isWanted) {
      return;
    }
    if (page.hidden) {
      audio.pause();
    } else {
      play();
    }
  }

  function cancelFadeOut() {
    clearInterval(fadeOut);
    fadeOut = null;
    audio.volume = FULL_VOLUME;
  }

  function rest() {
    cancelFadeOut();
    audio.pause();
    audio.currentTime = 0;
  }

  /**
   * Some phones ignore the volume of a page and always read it as full: the steps are counted,
   * so that the song still stops at the end.
   */
  function lowerVolume() {
    fadeOutStepsLeft -= 1;
    if (fadeOutStepsLeft > 0) {
      audio.volume = (FULL_VOLUME * fadeOutStepsLeft) / FADE_OUT_STEP_COUNT;
    } else {
      rest();
    }
  }

  return {
    /**
     * Gives the song to play. Giving the same one again changes nothing.
     * @param {string} url Object URL of the decrypted sound file.
     */
    load(url) {
      if (url !== loadedUrl) {
        loadedUrl = url;
        audio.src = url;
      }
    },

    /**
     * Plays the song from its beginning.
     * @param {Object} [options]
     * @param {boolean} [options.isMuted] True when she had turned the sound off.
     */
    start({ isMuted = false } = {}) {
      cancelFadeOut();
      isWanted = true;
      audio.muted = isMuted;
      audio.currentTime = 0;
      play();
    },

    /** Fades the song out and rewinds it. Safe to call when nothing plays. */
    stop() {
      if (!isWanted) {
        return;
      }
      isWanted = false;
      fadeOutStepsLeft = FADE_OUT_STEP_COUNT;
      fadeOut = setInterval(lowerVolume, FADE_OUT_STEP_MS);
    },

    /** @returns {boolean} True when she hears nothing: muted, refused by the browser, or not started. */
    isSilent: () => audio.muted || audio.paused,

    /** Turns the sound on or off. Also starts a song the browser refused to start. */
    toggleSound() {
      if (isWanted && audio.paused) {
        audio.muted = false;
        play();
        return;
      }
      audio.muted = !audio.muted;
    },

    /**
     * Sets the one listener told when the sound goes on or off. The last one set wins.
     * @param {() => void} listener
     */
    onSoundChange(listener) {
      notifySoundChange = listener;
    },
  };
}
