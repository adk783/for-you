/**
 * The final message, lines and signature. The sky and the letter build it from this one module,
 * so the same words stand at the same place, at the same size, in both stages.
 */
import { setQuotes } from '../stages/typography.js';

const MESSAGE_SIZE_PROPERTY = '--final-message-size';
const SIGNATURE_SIZE_PROPERTY = '--final-signature-size';
const WRAPPING_CLASS = 'is-wrapping';
/** Still easy to read, and small enough for a line of 43 letters on a phone 360 wide. */
const MIN_MESSAGE_SIZE_PX = 17;
const MIN_SIGNATURE_SIZE_PX = 16;
/** Tallest message, as a share of the screen: the sky must stay in sight. */
const MAX_MESSAGE_HEIGHT = 0.5;

function createElement(tagName, className, text = '') {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = text;
  return element;
}

function readFontSize(element) {
  return Number.parseFloat(getComputedStyle(element).fontSize);
}

/** Largest size, to a tenth of a pixel, that brings a text down by a ratio. */
function shrink(naturalSize, ratio) {
  return Math.floor(naturalSize * ratio * 10) / 10;
}

/**
 * Creates the message, in natural size until `fit` is called.
 * @param {{ lines: string[], signature: string }} finalMessage
 * @returns {{ element: HTMLElement, lines: HTMLElement[], signature: HTMLElement,
 *   fit: (screenHeight: number) => void,
 *   measure: () => { left: number, top: number, right: number, bottom: number } }}
 */
export function createFinalMessage(finalMessage) {
  const element = createElement('div', 'final-message');
  const text = createElement('p', 'final-message-text');
  const lines = finalMessage.lines.map((line) =>
    createElement('span', 'final-message-line', setQuotes(line)),
  );
  const signature = createElement(
    'p',
    'final-message-signature',
    setQuotes(finalMessage.signature),
  );
  text.append(...lines);
  element.append(text, signature);

  function fitLines(screenHeight) {
    text.classList.remove(WRAPPING_CLASS);
    text.style.removeProperty(MESSAGE_SIZE_PROPERTY);
    const widestLine = Math.max(0, ...lines.map((line) => line.offsetWidth));
    const ratio = Math.min(
      text.clientWidth / widestLine,
      (screenHeight * MAX_MESSAGE_HEIGHT) / text.offsetHeight,
    );
    if (ratio >= 1) {
      return;
    }
    const fittingSize = shrink(readFontSize(text), ratio);
    const size = Math.max(MIN_MESSAGE_SIZE_PX, fittingSize);
    text.style.setProperty(MESSAGE_SIZE_PROPERTY, `${size}px`);
    text.classList.toggle(WRAPPING_CLASS, size > fittingSize);
  }

  /** The signature stays on one line, and never larger than the message it signs. */
  function fitSignature() {
    signature.classList.remove(WRAPPING_CLASS);
    signature.style.removeProperty(SIGNATURE_SIZE_PROPERTY);
    const naturalSize = readFontSize(signature);
    const fittingSize = shrink(naturalSize, element.clientWidth / signature.offsetWidth);
    const wantedSize = Math.min(naturalSize, readFontSize(text));
    const size = Math.max(MIN_SIGNATURE_SIZE_PX, Math.min(wantedSize, fittingSize));
    signature.style.setProperty(SIGNATURE_SIZE_PROPERTY, `${size}px`);
    signature.classList.toggle(WRAPPING_CLASS, size > fittingSize);
  }

  return {
    element,
    lines,
    signature,

    /**
     * Sizes the message so that its longest line fits whole and the sky stays in sight.
     * Lines wrap only when that would make them too small to read.
     */
    fit(screenHeight) {
      fitLines(screenHeight);
      fitSignature();
    },

    /** Rectangle covered by the words, in viewport pixels. */
    measure() {
      const { left, top } = text.getBoundingClientRect();
      const right = Math.max(
        ...[...lines, signature].map((part) => part.getBoundingClientRect().right),
      );
      return { left, top, right, bottom: signature.getBoundingClientRect().bottom };
    },
  };
}
