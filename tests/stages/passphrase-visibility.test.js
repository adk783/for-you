import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createPassphraseVisibility } from '../../docs/js/stages/passphrase-visibility.js';

/** Stands for the input: changing its type loses the caret, as some browsers do. */
function createFakeField({ isFocused = true } = {}) {
  let type = 'text';
  return {
    value: 'made up words',
    selectionStart: 0,
    selectionEnd: 0,
    selectionDirection: 'none',
    selectionRequests: 0,
    get type() {
      return type;
    },
    set type(nextType) {
      type = nextType;
      this.selectionStart = 0;
      this.selectionEnd = 0;
      this.selectionDirection = 'none';
    },
    matches(selector) {
      assert.equal(selector, ':focus');
      return isFocused;
    },
    setSelectionRange(start, end, direction) {
      this.selectionRequests += 1;
      Object.assign(this, {
        selectionStart: start,
        selectionEnd: end,
        selectionDirection: direction,
      });
    },
  };
}

function createFakeButton() {
  return {
    textContent: '',
    ariaLabel: null,
  };
}

function createVisibility(fieldOptions) {
  const field = createFakeField(fieldOptions);
  const button = createFakeButton();
  return { field, button, visibility: createPassphraseVisibility({ field, button }) };
}

test('the passphrase is masked at first, and the button offers to show it', () => {
  const { field, button } = createVisibility();

  assert.equal(field.type, 'password');
  assert.equal(button.textContent, 'Show');
  assert.equal(button.ariaLabel, 'Show passphrase');
});

test('toggling shows the passphrase, then masks it again', () => {
  const { field, button, visibility } = createVisibility();

  visibility.toggle();
  assert.equal(field.type, 'text');
  assert.equal(button.textContent, 'Hide');
  assert.equal(button.ariaLabel, 'Hide passphrase');

  visibility.toggle();
  assert.equal(field.type, 'password');
  assert.equal(button.textContent, 'Show');
  assert.equal(button.ariaLabel, 'Show passphrase');
});

test('toggling keeps the text, the caret and the selection', () => {
  const { field, visibility } = createVisibility();
  field.setSelectionRange(3, 7, 'backward');

  visibility.toggle();

  assert.equal(field.value, 'made up words');
  assert.equal(field.selectionStart, 3);
  assert.equal(field.selectionEnd, 7);
  assert.equal(field.selectionDirection, 'backward');
});

test('a field without the focus is left alone: selecting in it would take the focus', () => {
  const { field, visibility } = createVisibility({ isFocused: false });

  visibility.toggle();

  assert.equal(field.type, 'text');
  assert.equal(field.selectionRequests, 0);
});
