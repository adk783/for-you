/**
 * Full-screen view of the media of one place. It opens, plays each photo and film once, and
 * closes by itself. The only controls are the sound of a film and a way to skip it.
 */
import { DURATION_MS, EASING, animate, wait } from '../ui/motion.js';
import { createFilmPlayer } from './film-player.js';
import { createPhotoWindow } from './photo-window.js';
import { createSlideView } from './slide-view.js';
import { MEDIA_OUTCOME, filesToKeep, holdAfterMs, soundLabel } from './slideshow-logic.js';

const SKIP_LABEL = 'Skip';
const ORIGIN_SCALE = 0.04;
/**
 * The heaviest film, about 29 MB, takes two minutes to arrive at 2 Mbit/s: it is worth waiting
 * for. Past this the visit goes on.
 */
const FILE_READY_TIMEOUT_MS = 120_000;

function createElement(tagName, className) {
  const element = document.createElement(tagName);
  element.className = className;
  return element;
}

function fade(element, from, to) {
  return animate(
    element,
    { opacity: [from, to] },
    { duration: DURATION_MS.quick, easing: EASING.paper },
  );
}

/** One of the buttons under a film. */
function createFilmButton() {
  const button = createElement('button', 'action-button action-button--secondary');
  button.type = 'button';
  return button;
}

/** Transform that brings a rectangle down to a small mark at the centre of another one. */
function transformToCenterOf(outer, rect) {
  const shiftX = outer.left + outer.width / 2 - (rect.left + rect.width / 2);
  const shiftY = outer.top + outer.height / 2 - (rect.top + rect.height / 2);
  return `translate(${shiftX}px, ${shiftY}px) scale(${ORIGIN_SCALE})`;
}

function buildDom(root) {
  const element = createElement('div', 'slideshow');
  element.hidden = true;
  element.tabIndex = -1;
  element.setAttribute('role', 'region');

  const backdrop = createElement('div', 'slideshow__backdrop');
  const header = createElement('header', 'slideshow__header');
  const title = createElement('h2', 'slideshow__title');
  header.append(title);
  const viewport = createElement('div', 'slideshow__viewport');

  const footer = createElement('div', 'slideshow__footer');
  const soundButton = createFilmButton();
  const skipButton = createFilmButton();
  skipButton.textContent = SKIP_LABEL;
  footer.append(soundButton, skipButton);

  element.append(backdrop, header, viewport, footer);
  root.append(element);
  return { element, backdrop, header, title, viewport, footer, soundButton, skipButton };
}

/**
 * @param {Object} options
 * @param {HTMLElement} options.root Element the view is added to.
 * @param {Object[]} options.places Places of the content, in the order of the visit.
 * @param {(file: string) => Promise<string>} options.loadPhoto
 * @param {(file: string) => void} options.releasePhoto
 */
export function createSlideshow({ root, places, loadPhoto, releasePhoto }) {
  const dom = buildDom(root);
  const photoWindow = createPhotoWindow({ loadPhoto, releasePhoto });
  const filmPlayer = createFilmPlayer({ onSoundChange: showSoundLabel });
  /** What her sound button acts on: the films, then the song that covers them. */
  let soundSource = filmPlayer;
  let slide = null;

  function showSoundLabel() {
    dom.soundButton.textContent = soundLabel({ isSilent: soundSource.isSilent() });
  }

  /** From here on the films are silent and the song plays, unless she turned the sound off. */
  function startSong(song) {
    filmPlayer.giveWayToSong();
    soundSource = song;
    song.onSoundChange(showSoundLabel);
    song.start({ isMuted: !filmPlayer.wantsSound() });
  }

  /** Waits for a decrypted file. Gives null when it cannot be had in a reasonable time. */
  async function waitForFile(file) {
    photoWindow.keep(slide === null ? [file] : [slide.file, file]);
    try {
      return await Promise.race([
        photoWindow.get(file),
        wait(FILE_READY_TIMEOUT_MS).then(() => null),
      ]);
    } catch {
      return null;
    }
  }

  async function dismissSlide() {
    if (slide !== null) {
      await fade(slide.element, 1, 0);
      slide.remove();
      slide = null;
    }
  }

  /**
   * Puts the next media in place of the current one, ready to be seen.
   * @returns {Promise<boolean>} False when the media is unusable and must be skipped.
   */
  async function replaceSlide(place, mediaIndex) {
    const media = place.photos[mediaIndex];
    const url = await waitForFile(media.file);
    if (url === null) {
      return false;
    }
    await dismissSlide();
    const nextSlide = createSlideView(media, {
      title: `${mediaIndex + 1}, ${place.name}`,
      filmPlayer,
    });
    try {
      await nextSlide.load(url);
    } catch {
      nextSlide.remove();
      return false;
    }
    slide = nextSlide;
    photoWindow.keep(filesToKeep(places, places.indexOf(place), mediaIndex));
    dom.viewport.replaceChildren(slide.element);
    dom.soundButton.hidden = !slide.isFilm;
    dom.skipButton.hidden = !slide.isFilm;
    showSoundLabel();
    return true;
  }

  async function playOpening() {
    const { frame } = slide;
    const surroundings = [dom.header, dom.footer, slide.legend];
    const start = transformToCenterOf(
      dom.element.getBoundingClientRect(),
      frame.getBoundingClientRect(),
    );
    const arriving = { duration: DURATION_MS.medium, easing: EASING.paper };
    surroundings.forEach((element) => {
      element.style.opacity = 0;
    });
    frame.style.willChange = 'transform';
    await Promise.all([
      animate(dom.backdrop, { opacity: [0, 1] }, arriving),
      animate(frame, { transform: [start, 'none'] }, arriving),
    ]);
    frame.style.willChange = '';
    surroundings.forEach((element) => fade(element, 0, 1));
  }

  async function open(place, onOpened) {
    dom.title.textContent = place.name;
    dom.element.setAttribute('aria-label', place.name);
    dom.element.hidden = false;
    dom.element.focus({ preventScroll: true });
    await playOpening();
    onOpened();
  }

  function shrinkSlide(leaving) {
    const { frame } = slide;
    const end = transformToCenterOf(
      dom.element.getBoundingClientRect(),
      frame.getBoundingClientRect(),
    );
    return animate(frame, { transform: ['none', end], opacity: [1, 1, 0] }, leaving);
  }

  async function playClosing() {
    const leaving = { duration: DURATION_MS.medium, easing: EASING.fold };
    [dom.header, dom.footer, slide?.legend].forEach((element) => element && fade(element, 1, 0));
    await Promise.all([
      animate(dom.backdrop, { opacity: [1, 0] }, leaving),
      slide === null ? null : shrinkSlide(leaving),
    ]);
  }

  async function close(onClosing) {
    slide?.stop();
    onClosing();
    await playClosing();
    dom.element.hidden = true;
    slide?.remove();
    slide = null;
    [dom.element, dom.backdrop, dom.header, dom.footer].forEach((element) => {
      element.style.opacity = '';
    });
  }

  dom.soundButton.addEventListener('click', () => soundSource.toggleSound());
  dom.skipButton.addEventListener('click', () => filmPlayer.skip());

  return {
    /**
     * Starts loading the first media of a place, so it is ready when the camera arrives.
     * @param {Object} place A Place of the content.
     */
    preload(place) {
      photoWindow.keep([place.photos[0].file]);
    },

    /**
     * Shows every media of a place once, one after the other, and closes. Opens only when the
     * first one is ready. An unusable media is skipped.
     * @param {Object} options
     * @param {Object} options.place A Place of the content.
     * @param {() => void} options.onOpened Called once the map is fully hidden.
     * @param {() => void} options.onClosing Called just before the map shows again.
     * @param {ReturnType<import('../ui/soundtrack.js').createSoundtrack>|null} [options.song]
     *   Song that starts with this place and plays on after it, over silent films.
     * @returns {Promise<void>} Resolves when the view has left the screen. Never rejects.
     */
    async play({ place, onOpened, onClosing, song = null }) {
      if (song !== null) {
        startSong(song);
      }
      let isOpen = false;
      for (const mediaIndex of place.photos.keys()) {
        if (!(await replaceSlide(place, mediaIndex))) {
          await wait(holdAfterMs(MEDIA_OUTCOME.FAILED));
          continue;
        }
        if (isOpen) {
          await fade(slide.element, 0, 1);
        } else {
          await open(place, onOpened);
          isOpen = true;
        }
        await wait(holdAfterMs(await slide.play()));
      }
      if (isOpen) {
        await close(onClosing);
      }
    },
  };
}
