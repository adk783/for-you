import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_MUSIC_FADE_OUT_SECONDS,
  FIT,
  MEDIA_KIND,
  readMontageEdit,
} from '../../../tools/lib/montage-edit.mjs';

function createEdit(mutate = () => {}) {
  const edit = {
    music: { file: 'song.mp3', startSeconds: 31.5 },
    segments: [
      { file: 'IMG_0001.JPEG', seconds: 1.8 },
      { file: 'clip.MOV', startSeconds: 0.8, seconds: 2.6 },
    ],
  };
  mutate(edit);
  return edit;
}

test('fills the defaults of a minimal edit', () => {
  const { music, segments } = readMontageEdit(createEdit());

  assert.deepEqual(music, {
    file: 'song.mp3',
    startSeconds: 31.5,
    fadeOutSeconds: DEFAULT_MUSIC_FADE_OUT_SECONDS,
  });
  assert.deepEqual(segments[0], {
    file: 'IMG_0001.JPEG',
    kind: MEDIA_KIND.PHOTO,
    seconds: 1.8,
    startSeconds: 0,
    rotateDegrees: 0,
    fit: FIT.COVER,
    focus: { x: 0.5, y: 0.5 },
  });
  assert.equal(segments[1].kind, MEDIA_KIND.VIDEO);
  assert.equal(segments[1].startSeconds, 0.8);
});

test('keeps the rotation, the fit and the focus that the editor chose', () => {
  const { segments } = readMontageEdit(createEdit((edit) => {
    Object.assign(edit.segments[0], { rotateDegrees: 180, fit: 'contain', focus: { x: 0.2, y: 0.9 } });
  }));

  assert.equal(segments[0].rotateDegrees, 180);
  assert.equal(segments[0].fit, FIT.CONTAIN);
  assert.deepEqual(segments[0].focus, { x: 0.2, y: 0.9 });
});

test('keeps a music fade of zero for a song that ends by itself', () => {
  const { music } = readMontageEdit(createEdit((edit) => {
    edit.music.fadeOutSeconds = 0;
  }));

  assert.equal(music.fadeOutSeconds, 0);
});

const REJECTED_EDITS = [
  ['an edit that is not an object', () => [], /edit must be an object/],
  ['an unknown field at the root', (edit) => { edit.title = 'x'; }, /edit\.title is not a known field/],
  ['an unknown field in a segment', (edit) => { edit.segments[0].zoom = 2; }, /segments\[0\]\.zoom is not a known field/],
  ['no segment', (edit) => { edit.segments = []; }, /segments must list at least one segment/],
  ['a file with a folder', (edit) => { edit.segments[0].file = '../secret.jpg'; }, /segments\[0\]\.file must be a plain file name/],
  ['a music file with a folder', (edit) => { edit.music.file = 'a/b.mp3'; }, /music\.file must be a plain file name/],
  ['a segment that is too short', (edit) => { edit.segments[0].seconds = 0.4; }, /segments\[0\]\.seconds must be between 1 and 6/],
  ['a segment that is too long', (edit) => { edit.segments[1].seconds = 9; }, /segments\[1\]\.seconds must be between 1 and 6/],
  ['a duration that is not a number', (edit) => { edit.segments[0].seconds = '2'; }, /segments\[0\]\.seconds must be between 1 and 6/],
  ['a start time on a photo', (edit) => { edit.segments[0].startSeconds = 1; }, /segments\[0\]\.startSeconds only applies to a video/],
  ['a negative start time', (edit) => { edit.segments[1].startSeconds = -1; }, /segments\[1\]\.startSeconds must be 0 or more/],
  ['a rotation that is not a quarter turn', (edit) => { edit.segments[0].rotateDegrees = 45; }, /segments\[0\]\.rotateDegrees must be 0, 90, 180 or 270/],
  ['an unknown fit', (edit) => { edit.segments[0].fit = 'stretch'; }, /segments\[0\]\.fit must be cover or contain/],
  ['a focus outside the picture', (edit) => { edit.segments[0].focus = { x: 1.2, y: 0.5 }; }, /segments\[0\]\.focus\.x must be between 0 and 1/],
  ['a negative music start', (edit) => { edit.music.startSeconds = -3; }, /music\.startSeconds must be 0 or more/],
  ['a music fade that is too long', (edit) => { edit.music.fadeOutSeconds = 30; }, /music\.fadeOutSeconds must be between 0 and 10/],
  ['a missing music', (edit) => { delete edit.music; }, /music must be an object/],
];

for (const [name, mutate, expected] of REJECTED_EDITS) {
  test(`rejects ${name}`, () => {
    const edit = createEdit();
    const candidate = mutate(edit) ?? edit;

    assert.throws(() => readMontageEdit(candidate), expected);
  });
}
