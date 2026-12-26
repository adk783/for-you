/**
 * The page the envelope opens on: the print of their first messages under its heading, then
 * the question it ends with, close up, and his answer typed below. Builds the page and plays it.
 */
import { DURATION_MS, EASING, animate, wait } from '../ui/motion.js';
import { layoutColumn, layoutPrint } from './print-geometry.js';
import { planKeystrokes } from './typing-rhythm.js';
import { setQuotes } from './typography.js';

const ANSWER_STAMP = 'Today';
const CONTINUE_LABEL = 'Come with me';

/** Rests of the sequence, in milliseconds. */
const REST_MS = Object.freeze({
  readPrint: 4000,
  readQuestion: 700,
  beforeTyping: 1100,
  readAnswer: 2300,
});
/** The surroundings of the question are cut away once the zoom is almost there. */
const TRIM_DELAY_MS = 1500;
/** Room around the uncut print for its paper border and its shadow. */
const EDGE_ROOM_PX = 24;
const UNTRIMMED = `inset(-${EDGE_ROOM_PX}px)`;
/** Size of a full stop, relative to the text: the ink of the next transition spreads from it. */
const FULL_STOP_RATIO = 0.12;

function createElement(tagName, className, textContent = '') {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = textContent;
  return element;
}

function createHeading({ title, dateline }) {
  const heading = createElement('header', 'opening-heading');
  heading.append(
    createElement('h2', 'opening-title', setQuotes(title)),
    createElement('p', 'opening-meta', dateline),
  );
  return heading;
}

function createPrint({ alt, width, height }) {
  const print = createElement('img', 'opening-print');
  print.alt = alt;
  print.width = width;
  print.height = height;
  print.draggable = false;
  return print;
}

/** The answer is typed for the eye, and given whole, as one sentence, to a screen reader. */
function createAnswer(lines) {
  const answer = createElement('div', 'opening-answer');
  const stamp = createElement('p', 'opening-meta', ANSWER_STAMP);
  const spoken = createElement('p', 'visually-hidden');
  const typed = createElement('div', 'opening-typed');
  const typedLines = lines.map(() => {
    const line = createElement('p', 'opening-line');
    line.append(document.createTextNode(''));
    return line;
  });
  spoken.setAttribute('aria-live', 'polite');
  typed.setAttribute('aria-hidden', 'true');
  typed.append(...typedLines);
  answer.append(stamp, spoken, typed);
  return { answer, stamp, spoken, typedLines };
}

/**
 * Transform that puts the print in one of its poses.
 * @param {import('./print-geometry.js').Pose} pose
 * @returns {string}
 */
export function poseTransform({ left, top, scale }) {
  return `translate(${left}px, ${top}px) scale(${scale})`;
}

function trimClipPath({ top, right, bottom, left }) {
  return `inset(${top}px ${right}px ${bottom}px ${left}px)`;
}

/**
 * Clip path that hides the lower part of the print, and leaves its border and shadow elsewhere.
 * @param {number} length In the unscaled print.
 * @returns {string}
 */
export function bottomCut(length) {
  return `inset(-${EDGE_ROOM_PX}px -${EDGE_ROOM_PX}px ${length}px)`;
}

/**
 * Creates the opening page, not shown yet.
 * @param {Object} opening The `opening` of the content.
 * @returns {{
 *   element: HTMLElement,
 *   print: HTMLImageElement,
 *   layOut: (space: { viewportWidth: number, viewportHeight: number,
 *     envelope: import('./envelope-geometry.js').EnvelopeBox }) => import('./print-geometry.js').PrintLayout,
 *   adapt: (space: Object) => void,
 *   show: () => void,
 *   play: () => Promise<DOMRect>,
 *   showEnd: () => void,
 *   waitForContinue: () => Promise<DOMRect>,
 * }}
 */
export function createOpeningPage(opening) {
  const answerLines = opening.answerLines.map(setQuotes);
  const element = createElement('article', 'opening');
  const heading = createHeading(opening.heading);
  const print = createPrint(opening);
  const { answer, stamp, spoken, typedLines } = createAnswer(answerLines);
  const caret = createElement('span', 'opening-caret');
  const continueButton = createElement('button', 'action-button', CONTINUE_LABEL);
  let layout = null;

  continueButton.type = 'button';
  element.tabIndex = -1;
  element.setAttribute('aria-label', opening.heading.title);
  element.append(heading, print, answer);

  /** Measures the page for a screen size. Resting poses are applied by the caller or by settle(). */
  function layOut({ viewportWidth, viewportHeight, envelope }) {
    const column = layoutColumn({ viewportWidth, viewportHeight });
    element.style.setProperty('--column-left', `${column.left}px`);
    element.style.setProperty('--column-width', `${column.width}px`);
    layout = layoutPrint({
      viewportWidth,
      viewportHeight,
      envelope,
      headingBottom: heading.offsetTop + heading.offsetHeight,
      image: opening,
      focus: opening.focus,
    });
    print.style.width = `${layout.width}px`;
    print.style.height = `${layout.height}px`;
    answer.style.top = `${layout.questionBottom}px`;
    return layout;
  }

  /** Puts the question at its final place. Also corrects it if the screen changed meanwhile. */
  function settle() {
    print.style.transform = poseTransform(layout.poses.focused);
    print.style.clipPath = trimClipPath(layout.trim);
  }

  function lieWhole() {
    print.style.transform = poseTransform(layout.poses.whole);
    print.style.clipPath = UNTRIMMED;
  }

  /** Puts the print where the current beat leaves it. */
  let restPrint = settle;

  async function zoomOnQuestion() {
    const { whole, focused } = layout.poses;
    restPrint = settle;
    print.style.willChange = 'transform, clip-path';
    await Promise.all([
      animate(heading, { opacity: [1, 0] }, { duration: DURATION_MS.quick, easing: EASING.leave }),
      animate(
        print,
        { transform: [poseTransform(whole), poseTransform(focused)] },
        { duration: DURATION_MS.journey, easing: EASING.travel },
      ),
      animate(
        print,
        { clipPath: [UNTRIMMED, trimClipPath(layout.trim)] },
        { delay: TRIM_DELAY_MS, duration: DURATION_MS.slow, easing: EASING.fold },
      ),
    ]);
    print.style.willChange = '';
    // The screen may have changed on the way.
    settle();
  }

  function announceAnswer() {
    spoken.textContent = answerLines.join(' ');
  }

  function write(lineIndex, text) {
    typedLines[lineIndex].firstChild.data = text;
  }

  async function typeAnswer() {
    typedLines[0].append(caret);
    await wait(REST_MS.beforeTyping);
    announceAnswer();
    caret.dataset.typing = 'true';
    for (const { lineIndex, text, delayMs } of planKeystrokes(answerLines)) {
      await wait(delayMs);
      if (caret.parentElement !== typedLines[lineIndex]) {
        typedLines[lineIndex].append(caret);
      }
      write(lineIndex, text);
    }
    delete caret.dataset.typing;
  }

  /** Where the last full stop is printed. The caret stands on the baseline, just after it. */
  function measureLastFullStop() {
    const lastLine = typedLines.at(-1);
    const { data } = lastLine.firstChild;
    const range = document.createRange();
    range.setStart(lastLine.firstChild, data.length - 1);
    range.setEnd(lastLine.firstChild, data.length);
    const character = range.getBoundingClientRect();
    const size = Number.parseFloat(getComputedStyle(lastLine).fontSize) * FULL_STOP_RATIO;
    const baseline = caret.getBoundingClientRect().bottom;
    return new DOMRect(
      character.left + (character.width - size) / 2,
      baseline - size,
      size,
      size,
    );
  }

  return {
    element,
    print,
    layOut,

    /** Follows a new screen size without disturbing what is being played. */
    adapt(space) {
      layOut(space);
      restPrint();
    },

    show() {
      element.dataset.open = 'true';
    },

    /**
     * Plays the page from the print lying whole to the complete answer. Nothing she does
     * can shorten it: every beat is meant to be seen.
     * @returns {Promise<DOMRect>} The last full stop, once she has had time to read.
     */
    async play() {
      const appear = { duration: DURATION_MS.medium, easing: EASING.paper };
      lieWhole();
      restPrint = lieWhole;
      await animate(heading, { opacity: [0, 1] }, appear);
      await wait(REST_MS.readPrint);
      await zoomOnQuestion();
      await wait(REST_MS.readQuestion);
      await animate(stamp, { opacity: [0, 1] }, { ...appear, duration: DURATION_MS.quick });
      await typeAnswer();
      await wait(REST_MS.readAnswer);
      return measureLastFullStop();
    },

    /** Puts the page in its end state at once, for reduced motion, with a button to go on. */
    showEnd() {
      heading.style.opacity = '1';
      stamp.style.opacity = '1';
      settle();
      announceAnswer();
      answerLines.forEach((line, lineIndex) => write(lineIndex, line));
      typedLines.at(-1).append(caret);
      caret.hidden = true;
      answer.append(continueButton);
    },

    /** Resolves with the last full stop once she asks to go on. */
    waitForContinue() {
      return new Promise((resolve) => {
        continueButton.addEventListener('click', () => resolve(measureLastFullStop()), {
          once: true,
        });
      });
    },
  };
}
