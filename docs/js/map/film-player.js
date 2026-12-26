/**
 * The one video element of the visit, reused for every film. Phones grant the right to play
 * with sound to an element rather than to a page: with a single element, one tap is enough
 * for the whole visit.
 */
import { wait } from '../ui/motion.js';
import { MEDIA_OUTCOME, createPlaybackWatch, isAutoplayRefusal } from './slideshow-logic.js';

/** Phones may hold a film back until it plays: past this delay it is shown anyway. */
const FIRST_FRAME_TIMEOUT_MS = 1500;
const PROGRESS_CHECK_INTERVAL_MS = 500;

function createVideoElement() {
  const video = document.createElement('video');
  video.className = 'slide__image';
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  video.disablePictureInPicture = true;
  return video;
}

/**
 * @param {Object} options
 * @param {() => void} options.onSoundChange Told when the sound goes on or off.
 */
export function createFilmPlayer({ onSoundChange }) {
  const video = createVideoElement();
  /** Her choice: it holds for the films that follow. */
  let isSoundWanted = true;
  /** False once a song covers the films: they then play without their own sound. */
  let isOwnSoundHeard = true;

  video.addEventListener('volumechange', onSoundChange);
  // Loading during a tap unlocks the sound of the element in Safari. Any earlier tap will do.
  document.addEventListener('click', unlockSound, { capture: true, once: true });

  function unlockSound() {
    if (!video.hasAttribute('src')) {
      video.load();
    }
  }

  function untilFirstFrame() {
    return new Promise((resolve, reject) => {
      video.addEventListener('loadeddata', resolve, { once: true });
      video.addEventListener('error', () => reject(new Error('The film cannot be decoded')), {
        once: true,
      });
    });
  }

  /**
   * A browser may refuse to start a film with sound long after her tap: the picture then plays
   * silent and the sound button brings the music. If even that is refused, the button starts it.
   * Nothing starts in a hidden page: the progress check starts the film when she comes back.
   */
  function start() {
    if (document.hidden) {
      return;
    }
    video.play().catch((error) => {
      if (isAutoplayRefusal(error) && !video.muted) {
        video.muted = true;
        video.play().catch(() => {});
      }
    });
  }

  /** The system pauses a film when she answers a call or changes app: it goes on by itself. */
  function resumeIfPaused() {
    if (video.paused && !video.ended) {
      start();
    }
  }

  return {
    element: video,

    isSilent: () => video.muted,

    /** @returns {boolean} False once she has turned the sound off. */
    wantsSound: () => isSoundWanted,

    /** Silences the films from now on, whatever she chose: a song plays over them. */
    giveWayToSong() {
      isOwnSoundHeard = false;
      video.muted = true;
    },

    /**
     * Prepares a film, up to its first frame when the phone allows it.
     * @param {string} url Object URL of the film.
     * @throws {Error} When the film cannot be decoded.
     */
    async load(url) {
      video.src = url;
      await Promise.race([untilFirstFrame(), wait(FIRST_FRAME_TIMEOUT_MS)]);
    },

    /**
     * Plays the loaded film once.
     * @returns {Promise<string>} One of MEDIA_OUTCOME. Always resolves.
     */
    play() {
      return new Promise((resolve) => {
        const listening = new AbortController();
        const { signal } = listening;
        let watch = createPlaybackWatch(performance.now());

        function finish(outcome) {
          clearInterval(progressCheck);
          listening.abort();
          resolve(outcome);
        }

        /** A phone freezes hidden pages: the time spent away must not count as a stall. */
        function restartWatch() {
          watch = createPlaybackWatch(performance.now());
        }

        function checkProgress() {
          const isStalled = watch.hasStalled({
            now: performance.now(),
            position: video.currentTime,
            isPageHidden: document.hidden,
          });
          if (isStalled) {
            finish(MEDIA_OUTCOME.STALLED);
          } else {
            resumeIfPaused();
          }
        }

        const progressCheck = setInterval(checkProgress, PROGRESS_CHECK_INTERVAL_MS);
        document.addEventListener('visibilitychange', restartWatch, { signal });
        video.addEventListener('ended', () => finish(MEDIA_OUTCOME.ENDED), { signal });
        video.addEventListener('error', () => finish(MEDIA_OUTCOME.FAILED), { signal });
        if (video.error !== null) {
          finish(MEDIA_OUTCOME.FAILED);
          return;
        }
        video.muted = !(isSoundWanted && isOwnSoundHeard);
        start();
      });
    },

    /** Turns the sound on or off. Also starts a film the browser refused to start. */
    toggleSound() {
      isSoundWanted = video.muted;
      video.muted = !isSoundWanted;
      resumeIfPaused();
    },

    stop: () => video.pause(),

    /** Frees the film, and keeps the element for the next one. */
    unload() {
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
}
