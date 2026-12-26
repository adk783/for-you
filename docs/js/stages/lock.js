/**
 * Lock stage: one hairline to write on. The passphrase opens everything.
 * See SPEC.md section 5.1.
 */
import {
  DURATION_MS,
  EASING,
  REDUCED_MOTION_FADE_MS,
  animate,
  prefersReducedMotion,
} from '../ui/motion.js';
import { createProgressFollower, placeLockLine } from './lock-line.js';

const FIELD_ID = 'lock-passphrase';
const FIELD_LABEL = 'Passphrase';
const SUBMIT_LABEL = 'Open';
const MAX_PASSPHRASE_LENGTH = 256;

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
/** The thread of the line: straight when squeezed by CSS, hanging when released. */
const THREAD_VIEW_BOX = '0 0 100 1';
const THREAD_PATH = 'M0 0Q50 2 100 0';

/** Errors are recognised by name: this stage does not depend on the content loader. */
const MESSAGE_BY_ERROR_NAME = Object.freeze({
  WrongPassphraseError: 'Not quite. Take your time.',
  ContentUnavailableError: 'The connection was lost on the way. Please try again.',
});

/** Height the visible area may lose to browser bars alone, without a keyboard. */
const KEYBOARD_MIN_HEIGHT_PX = 120;
const KEYBOARD_CLOSE_TIMEOUT_MS = 700;

function createElement(tagName, className, properties = {}) {
  const element = document.createElement(tagName);
  element.className = className;
  Object.assign(element, properties);
  return element;
}

function createThread() {
  const svg = document.createElementNS(SVG_NAMESPACE, 'svg');
  svg.setAttribute('class', 'lock-thread');
  svg.setAttribute('viewBox', THREAD_VIEW_BOX);
  svg.setAttribute('preserveAspectRatio', 'none');
  const path = document.createElementNS(SVG_NAMESPACE, 'path');
  path.setAttribute('d', THREAD_PATH);
  svg.append(path);
  return svg;
}

function createField() {
  const field = createElement('textarea', 'lock-field', {
    id: FIELD_ID,
    name: FIELD_ID,
    rows: 1,
    maxLength: MAX_PASSPHRASE_LENGTH,
    spellcheck: false,
    autocomplete: 'off',
    // A non-empty placeholder lets CSS know when the field is empty.
    placeholder: ' ',
  });
  field.setAttribute('autocapitalize', 'none');
  field.setAttribute('autocorrect', 'off');
  field.setAttribute('enterkeyhint', 'go');
  return field;
}

function buildLock(root) {
  const form = createElement('form', 'lock-form', { noValidate: true, autocomplete: 'off' });
  const label = createElement('label', 'visually-hidden', {
    htmlFor: FIELD_ID,
    textContent: FIELD_LABEL,
  });
  const entry = createElement('div', 'lock-entry');
  const field = createField();
  const restingCaret = createElement('span', 'lock-caret');
  const line = createElement('div', 'lock-line');
  const fill = createElement('div', 'lock-fill');
  const footer = createElement('div', 'lock-footer');
  const message = createElement('p', 'lock-message');
  const submit = createElement('button', 'lock-submit text-button', {
    type: 'submit',
    textContent: SUBMIT_LABEL,
  });

  message.setAttribute('role', 'status');
  restingCaret.setAttribute('aria-hidden', 'true');
  line.setAttribute('aria-hidden', 'true');
  entry.append(field, restingCaret);
  line.append(createThread(), fill);
  footer.append(submit, message);
  form.append(label, entry, line, footer);
  root.replaceChildren(form);
  return { form, field, line, fill, footer, message, submit };
}

function readViewport(root) {
  const layoutHeight = root.clientHeight;
  const visual = window.visualViewport;
  return {
    layoutHeight,
    visibleTop: visual?.offsetTop ?? 0,
    visibleHeight: visual?.height ?? layoutHeight,
  };
}

function isKeyboardOpen(root) {
  const { layoutHeight, visibleHeight } = readViewport(root);
  return layoutHeight - visibleHeight > KEYBOARD_MIN_HEIGHT_PX;
}

/** Resolves once the on-screen keyboard has left, or after a safety delay. */
function waitForKeyboardToClose(root) {
  const visual = window.visualViewport;
  if (!visual || !isKeyboardOpen(root)) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const finish = () => {
      visual.removeEventListener('resize', finishWhenClosed);
      clearTimeout(safetyTimer);
      resolve();
    };
    const finishWhenClosed = () => {
      if (!isKeyboardOpen(root)) {
        finish();
      }
    };
    const safetyTimer = setTimeout(finish, KEYBOARD_CLOSE_TIMEOUT_MS);
    visual.addEventListener('resize', finishWhenClosed);
  });
}

function fitFieldToText(field) {
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

/** Keeps the line in the visible part of the page until the signal aborts. */
function keepLineVisible({ root, form, signal }) {
  const place = () => {
    form.style.setProperty('--lock-line-top', `${placeLockLine(readViewport(root))}px`);
  };
  place();
  window.addEventListener('resize', place, { signal });
  window.visualViewport?.addEventListener('resize', place, { signal });
  window.visualViewport?.addEventListener('scroll', place, { signal });
}

/**
 * Drives the fill of the line from real progress.
 * `finish()` runs the line to its end; `stop()` freezes it where it is.
 */
function startProgressLine(fill) {
  const follower = createProgressFollower();
  let previousTimestamp = null;
  let frameRequest = 0;
  let notifyComplete = () => {};

  const drawFrame = (timestamp) => {
    const elapsedMs = previousTimestamp === null ? 0 : timestamp - previousTimestamp;
    previousTimestamp = timestamp;
    fill.style.transform = `scaleX(${follower.advance(elapsedMs)})`;
    if (follower.isComplete()) {
      notifyComplete();
      return;
    }
    frameRequest = requestAnimationFrame(drawFrame);
  };

  fill.style.transform = 'scaleX(0)';
  fill.style.opacity = '1';
  fill.style.willChange = 'transform';
  frameRequest = requestAnimationFrame(drawFrame);

  return {
    setMilestone: follower.setMilestone,
    finish() {
      return new Promise((resolve) => {
        notifyComplete = resolve;
        follower.setMilestone(1);
      });
    },
    stop() {
      cancelAnimationFrame(frameRequest);
      fill.style.willChange = '';
    },
  };
}

/** Stretches the line from the margins to both edges of the screen. */
async function stretchLine(line) {
  const { left, width } = line.getBoundingClientRect();
  line.style.willChange = 'transform';
  await animate(
    line,
    {
      transform: [
        'translateX(0) scaleX(1)',
        `translateX(${-left}px) scaleX(${window.innerWidth / width})`,
      ],
    },
    { duration: DURATION_MS.medium, easing: EASING.travel },
  );
  line.style.willChange = '';
}

function fadeOut(element, durationMs) {
  return animate(
    element,
    { opacity: [getComputedStyle(element).opacity, 0] },
    { duration: durationMs, easing: EASING.leave },
  );
}

async function playEntrance({ line, form }) {
  if (prefersReducedMotion()) {
    await animate(form, { opacity: [0, 1] }, { duration: REDUCED_MOTION_FADE_MS });
    return;
  }
  await animate(
    line,
    { transform: ['scaleX(0)', 'scaleX(1)'] },
    { duration: DURATION_MS.slow, easing: EASING.paper },
  );
  line.style.transform = '';
}

async function playExit({ root, field, line, fill, footer }) {
  field.blur();
  await waitForKeyboardToClose(root);
  if (prefersReducedMotion()) {
    await Promise.all([
      fadeOut(field, REDUCED_MOTION_FADE_MS),
      fadeOut(footer, REDUCED_MOTION_FADE_MS),
    ]);
    line.style.transform = `translateX(${-line.getBoundingClientRect().left}px) scaleX(${
      window.innerWidth / line.offsetWidth
    })`;
  } else {
    await Promise.all([fadeOut(field, DURATION_MS.quick), fadeOut(footer, DURATION_MS.quick)]);
    await stretchLine(line);
  }
  return { originRect: fill.getBoundingClientRect() };
}

/**
 * Lets her try until the passphrase opens the content.
 * @returns {Promise<import('../core/content-schema.js').Content>}
 *   Rejects only with an error this stage has no words for.
 */
function askUntilUnlocked({ elements, unlock, signal }) {
  const { form, field, line, fill, message, submit } = elements;
  let isUnlocking = false;

  const clearMessage = () => {
    delete form.dataset.outcome;
    line.dataset.tension = 'tight';
  };

  const showFailure = async (text, progressLine) => {
    progressLine.stop();
    message.textContent = text;
    form.dataset.outcome = 'failed';
    line.dataset.tension = 'slack';
    const durationMs = prefersReducedMotion() ? REDUCED_MOTION_FADE_MS : DURATION_MS.quick;
    await fadeOut(fill, durationMs);
  };

  return new Promise((resolve, reject) => {
    const tryPassphrase = async () => {
      if (isUnlocking) {
        return;
      }
      if (field.value.trim() === '') {
        field.focus();
        return;
      }
      isUnlocking = true;
      clearMessage();
      form.dataset.busy = 'true';
      const progressLine = startProgressLine(fill);
      try {
        const content = await unlock(field.value, { onProgress: progressLine.setMilestone });
        await progressLine.finish();
        progressLine.stop();
        resolve(content);
      } catch (error) {
        const text = MESSAGE_BY_ERROR_NAME[error?.name];
        if (text === undefined) {
          progressLine.stop();
          reject(error);
          return;
        }
        await showFailure(text, progressLine);
        delete form.dataset.busy;
        isUnlocking = false;
      }
    };

    form.addEventListener(
      'submit',
      (event) => {
        event.preventDefault();
        tryPassphrase();
      },
      { signal },
    );
    field.addEventListener(
      'beforeinput',
      (event) => {
        const isEnter = event.inputType === 'insertLineBreak' || event.inputType === 'insertParagraph';
        if (isEnter || isUnlocking) {
          event.preventDefault();
        }
        if (isEnter) {
          tryPassphrase();
        }
      },
      { signal },
    );
    field.addEventListener(
      'input',
      () => {
        clearMessage();
        fitFieldToText(field);
      },
      { signal },
    );
    // Pressing the button must not take the focus: on a phone the keyboard would close.
    submit.addEventListener('mousedown', (event) => event.preventDefault(), { signal });
  });
}

/**
 * Creates the lock stage.
 * @param {Object} options
 * @param {HTMLElement} options.root The stage's own section.
 * @param {(passphrase: string, options: { onProgress: (progress: number) => void }) => Promise<object>} options.unlock
 *   Resolves with the content. Rejects with an error named 'WrongPassphraseError' or
 *   'ContentUnavailableError', after which she can try again.
 * @returns {{ run: () => Promise<{ content: object, handoff: { originRect: DOMRect } }> }}
 *   `originRect` is the hairline, stretched across the whole screen.
 */
export function createLockStage({ root, unlock }) {
  return {
    async run() {
      const elements = buildLock(root);
      const { form, field } = elements;
      const listeners = new AbortController();
      const { signal } = listeners;

      keepLineVisible({ root, form, signal });
      root.addEventListener(
        'click',
        (event) => {
          if (event.target === root || event.target === form) {
            field.focus();
          }
        },
        { signal },
      );
      const unlocked = askUntilUnlocked({ elements, unlock, signal });
      const entrance = playEntrance(elements);

      // On a touch screen a focus without a tap shows neither caret nor keyboard.
      if (window.matchMedia('(pointer: fine)').matches) {
        field.focus({ preventScroll: true });
      }

      const [content] = await Promise.all([unlocked, entrance]);
      const handoff = await playExit({ root, ...elements });
      listeners.abort();
      return { content, handoff };
    },
  };
}
