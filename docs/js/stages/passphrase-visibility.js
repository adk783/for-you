/**
 * Shows or masks the passphrase of the lock. The button always says what it will do next.
 */

const FIELD_TYPE = Object.freeze({ masked: 'password', shown: 'text' });
const ACTION_LABEL = Object.freeze({ show: 'Show', hide: 'Hide' });
const ACTION_OBJECT = 'passphrase';

/** Changes the type of a field under the caret: some browsers send the caret back to the start. */
function changeTypeKeepingCaret(field, type) {
  const { selectionStart, selectionEnd, selectionDirection } = field;
  field.type = type;
  // Safari gives the focus to a field whose selection is set: only the focused one is corrected.
  if (field.matches(':focus')) {
    field.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
  }
}

/**
 * Masks the field and labels the button.
 * @param {Object} options
 * @param {HTMLInputElement} options.field Field the passphrase is typed in.
 * @param {HTMLButtonElement} options.button Button that asks for the change.
 * @returns {{ toggle: () => void }} `toggle` shows a masked passphrase and masks a shown one. It
 *   keeps the text, the caret and the focus.
 */
export function createPassphraseVisibility({ field, button }) {
  let isShown = false;

  function apply() {
    changeTypeKeepingCaret(field, isShown ? FIELD_TYPE.shown : FIELD_TYPE.masked);
    const action = isShown ? ACTION_LABEL.hide : ACTION_LABEL.show;
    button.textContent = action;
    button.ariaLabel = `${action} ${ACTION_OBJECT}`;
  }

  apply();

  return {
    toggle() {
      isShown = !isShown;
      apply();
    },
  };
}
