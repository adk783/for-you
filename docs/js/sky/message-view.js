/**
 * The words over the sky: opening line, caption, final message, signature.
 * Real text, readable by assistive technology.
 */
import { createFinalMessage } from '../ui/final-message.js';

const LOOK_AROUND_HINT = 'Drag the sky to look around.';

function createElement(tagName, className, text = '') {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

function createCaption({ localDateLabel, localTimeLabel, placeName }) {
  const caption = createElement('p', 'sky-caption');
  caption.append(
    createElement('span', 'sky-caption-line', `${localDateLabel}, ${localTimeLabel}`),
    createElement('span', 'sky-caption-line', placeName),
    createElement('span', 'sky-caption-line sky-caption-hint', LOOK_AROUND_HINT),
  );
  return caption;
}

/**
 * Creates the text layer.
 * @param {Object} options
 * @param {HTMLElement} options.container
 * @param {object} options.content Content of the bundle.
 * @returns {{ openingLine: HTMLElement|null, caption: HTMLElement, lines: HTMLElement[], signature: HTMLElement,
 *   fit: () => void, measureOpeningArea: () => DOMRect, measureCaptionArea: () => DOMRect,
 *   measureMessageArea: () => object }} `openingLine` is null when the content has none.
 */
export function createMessageView({ container, content }) {
  const caption = createCaption(content.meeting);
  const message = createFinalMessage(content.finalMessage);
  const openingLine =
    content.skyLine === null ? null : createElement('p', 'sky-opening-line', content.skyLine);
  container.append(...(openingLine === null ? [] : [openingLine]), caption, message.element);

  return {
    openingLine,
    caption,
    lines: message.lines,
    signature: message.signature,

    /** Sizes the message for the current screen. */
    fit: () => message.fit(container.clientHeight),

    /** Rectangle covered by the opening line, in viewport pixels. */
    measureOpeningArea: () => openingLine.getBoundingClientRect(),

    /** Rectangle covered by the caption, in viewport pixels. */
    measureCaptionArea: () => caption.getBoundingClientRect(),

    /** Rectangle covered by the message and the signature, in viewport pixels. */
    measureMessageArea: message.measure,
  };
}
