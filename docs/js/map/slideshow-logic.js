/** Decisions of the media view that need no DOM: which files, how long, what counts as a stall. */

/** How the time of a media on screen came to its end. */
export const MEDIA_OUTCOME = Object.freeze({
  /** A photo, which has no end of its own. */
  SHOWN: 'shown',
  /** A film played to its last frame. */
  ENDED: 'ended',
  /** The file cannot be loaded, decoded or played. */
  FAILED: 'failed',
  /** The film never started, or froze for too long. */
  STALLED: 'stalled',
});

/** Time the view still holds after each outcome, before the visit goes on. */
const HOLD_MS_BY_OUTCOME = Object.freeze({
  [MEDIA_OUTCOME.SHOWN]: 4500,
  [MEDIA_OUTCOME.ENDED]: 0,
  [MEDIA_OUTCOME.FAILED]: 1500,
  [MEDIA_OUTCOME.STALLED]: 0,
});

/** Long enough to let her tap `Sound on` when the browser refuses to start by itself. */
const STALL_LIMIT_MS = 10_000;

const SOUND_LABEL = Object.freeze({ ON: 'Sound on', OFF: 'Sound off' });
const AUTOPLAY_REFUSAL_ERROR = 'NotAllowedError';
/** The media on screen and the one after it. */
const KEPT_COUNT = 2;

/**
 * Time to wait once a media is over.
 * @param {string} outcome One of MEDIA_OUTCOME.
 * @returns {number} Milliseconds.
 */
export function holdAfterMs(outcome) {
  return HOLD_MS_BY_OUTCOME[outcome];
}

/**
 * Lists the files that must be ready: the media on screen and the next one of the visit, which
 * may belong to the next place. A long film is thus decrypted while the one before it plays.
 * @param {Array<{ photos: Array<{ file: string }> }>} places Places in the order of the visit.
 * @param {number} placeIndex
 * @param {number} mediaIndex Rank of the media in its place.
 * @returns {string[]}
 */
export function filesToKeep(places, placeIndex, mediaIndex) {
  return places
    .slice(placeIndex)
    .flatMap(({ photos }) => photos)
    .slice(mediaIndex, mediaIndex + KEPT_COUNT)
    .map(({ file }) => file);
}

/**
 * What the button under a film offers: the opposite of what is heard.
 * @param {{ isSilent: boolean }} film
 * @returns {string}
 */
export function soundLabel({ isSilent }) {
  return isSilent ? SOUND_LABEL.ON : SOUND_LABEL.OFF;
}

/**
 * Tells a browser that forbids sound without a tap from a start that was merely interrupted.
 * @param {Error} error Rejection of HTMLMediaElement.play().
 * @returns {boolean}
 */
export function isAutoplayRefusal(error) {
  return error.name === AUTOPLAY_REFUSAL_ERROR;
}

/**
 * Watches the progress of a film, so the visit never waits forever for one that does not move.
 * @param {number} startedAt Time in milliseconds, on the clock later given as `now`.
 * @returns {{ hasStalled: (observation: {
 *   now: number, position: number, isPageHidden: boolean }) => boolean }}
 *   `position` is the playback position. Time spent with the page hidden is not counted.
 */
export function createPlaybackWatch(startedAt) {
  let lastProgressAt = startedAt;
  let lastPosition = 0;
  return {
    hasStalled({ now, position, isPageHidden }) {
      if (isPageHidden || position !== lastPosition) {
        lastProgressAt = now;
        lastPosition = position;
      }
      return now - lastProgressAt > STALL_LIMIT_MS;
    },
  };
}
