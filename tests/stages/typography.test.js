import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setQuotes } from '../../docs/js/stages/typography.js';

test('straight apostrophes become typographic ones', () => {
  assert.equal(setQuotes("I'm sure you didn't"), 'I\u2019m sure you didn\u2019t');
});

test('straight double quotes open and close', () => {
  assert.equal(setQuotes('You said "go on" twice.'), 'You said \u201cgo on\u201d twice.');
  assert.equal(setQuotes('("yes")'), '(\u201cyes\u201d)');
});

test('single quotes open at the start of a word', () => {
  assert.equal(setQuotes("the word 'home' again"), 'the word \u2018home\u2019 again');
});

test('text that is already typeset is left as given', () => {
  const typeset = 'I\u2019m \u201chere\u201d, \u00bfno?';
  assert.equal(setQuotes(typeset), typeset);
});
