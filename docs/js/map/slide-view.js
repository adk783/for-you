/**
 * One media with its caption and date: a photo, or a film shown by the shared player. It starts
 * as a Prussian blue sheet of its exact size, then develops into its true colours, like a
 * cyanotype.
 */
import { MEDIA_KIND } from '../core/content-schema.js';
import { formatDateLabel } from './date-label.js';
import { MEDIA_OUTCOME } from './slideshow-logic.js';

function createElement(tagName, className) {
  const element = document.createElement(tagName);
  element.className = className;
  return element;
}

function appendLine(parent, className, text) {
  if (text) {
    const line = createElement('p', className);
    line.textContent = text;
    parent.append(line);
  }
}

/** A photo behind the same interface as the film player. */
function createPhotoPlayer({ width, height }) {
  const image = createElement('img', 'slide__image');
  image.width = width;
  image.height = height;
  image.draggable = false;
  return {
    element: image,
    async load(url) {
      image.src = url;
      await image.decode();
    },
    play: async () => MEDIA_OUTCOME.SHOWN,
    stop() {},
    unload: () => image.removeAttribute('src'),
  };
}

function describeWith(element, description) {
  if (element instanceof HTMLImageElement) {
    element.alt = description;
  } else {
    element.setAttribute('aria-label', description);
  }
}

/**
 * @param {Object} media A Photo of the content, of any kind.
 * @param {Object} options
 * @param {string} options.title Rank and place of the media, spoken when there is no caption.
 * @param {ReturnType<import('./film-player.js').createFilmPlayer>} options.filmPlayer
 */
export function createSlideView(media, { title, filmPlayer }) {
  const isFilm = media.kind !== MEDIA_KIND.PHOTO;
  const player = isFilm ? filmPlayer : createPhotoPlayer(media);
  describeWith(player.element, media.caption ?? `${isFilm ? 'Video' : 'Photo'} ${title}`);

  const element = createElement('figure', 'slide');
  element.style.setProperty('--photo-ratio', String(media.width / media.height));
  const frame = createElement('div', 'slide__frame');
  frame.append(player.element, createElement('div', 'slide__wash'));
  const legend = createElement('figcaption', 'slide__legend');
  appendLine(legend, 'slide__caption', media.caption);
  appendLine(legend, 'slide__date', formatDateLabel(media.takenOn));
  element.append(frame, legend);

  return {
    element,
    frame,
    legend,
    isFilm,
    file: media.file,

    /**
     * Decodes the media behind its blue sheet.
     * @param {string} url Object URL of the media.
     * @throws {Error} When it cannot be decoded.
     */
    load: (url) => player.load(url),

    /**
     * Lets the blue sheet clear and shows the media, once.
     * @returns {Promise<string>} One of MEDIA_OUTCOME, when the media is over.
     */
    play() {
      element.setAttribute('data-developing', '');
      return player.play();
    },

    stop: () => player.stop(),

    /** Takes the media off the screen and frees it. */
    remove() {
      player.unload();
      element.remove();
    },
  };
}
