import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_ALTITUDE_METERS,
  EDIT_MARKER,
  validateSourceContent,
} from '../../../tools/lib/source-content.mjs';

function createSource(mutate = () => {}) {
  const source = {
    recipientName: 'Clara',
    opening: {
      file: 'first messages.jpg',
      alt: 'Our first messages.',
      heading: { title: 'A sample conversation', dateline: 'Thursday 23 November 2023' },
      focus: { left: 0.3, top: 0.7, width: 0.7, height: 0.1 },
      answerLines: ['Still here.'],
    },
    places: [
      {
        name: 'The square',
        latitude: 46.0514,
        longitude: 14.506,
        photos: [{ file: 'IMG 1 (2).JPG', takenOn: '2024-04-06', caption: 'Rain.' }],
      },
      {
        name: 'The corner',
        latitude: 46.0499,
        longitude: 14.5086,
        altitudeMeters: 330,
        isMeetingPlace: true,
        photos: [{ file: 'été.jpg' }],
      },
    ],
    meeting: { localDateTime: '2023-11-25T21:50', timeZone: 'Europe/Ljubljana', placeName: 'Ljubljana' },
    finalMessage: { lines: ['Look up.'], signature: 'Me' },
  };
  mutate(source);
  return source;
}

test('fills in the optional fields', () => {
  const { places } = validateSourceContent(createSource());
  assert.equal(places[0].altitudeMeters, DEFAULT_ALTITUDE_METERS);
  assert.equal(places[0].isMeetingPlace, false);
  assert.equal(places[0].viewRangeMeters, null);
  assert.equal(places[1].altitudeMeters, 330);
  assert.deepEqual(places[1].photos, [{ file: 'été.jpg', takenOn: null, caption: null }]);
});

test('keeps the opening as written', () => {
  const source = createSource();
  assert.deepEqual(validateSourceContent(source).opening, source.opening);
});

test('treats an empty caption as no caption', () => {
  const source = createSource((s) => (s.places[0].photos[0].caption = ' '));
  assert.equal(validateSourceContent(source).places[0].photos[0].caption, null);
});

test('accepts a place that plays a montage instead of photos', () => {
  const source = createSource((s) => {
    delete s.places[0].photos;
    s.places[0].montage = 'the square.mp4';
  });

  const [place] = validateSourceContent(source).places;

  assert.equal(place.montage, 'the square.mp4');
  assert.deepEqual(place.photos, []);
});

test('gives a place with photos no montage', () => {
  assert.equal(validateSourceContent(createSource()).places[0].montage, null);
});

test('accepts the empty photosToPlace list left by the draft tool', () => {
  assert.doesNotThrow(() => validateSourceContent(createSource((s) => (s.photosToPlace = []))));
});

const REJECTIONS = [
  ['a text still to be edited', (s) => (s.places[0].name = `${EDIT_MARKER}: name`), /places\[0\]\.name.*edited/],
  ['a caption still to be edited', (s) => (s.places[0].photos[0].caption = EDIT_MARKER), /caption.*edited/],
  ['photos left to place', (s) => (s.photosToPlace = [{ file: 'a.jpg' }]), /photosToPlace/],
  ['a typo in a field name', (s) => (s.places[0].photos[0].captoin = 'x'), /captoin/],
  ['a photo path', (s) => (s.places[0].photos[0].file = '../a.jpg'), /file name/],
  ['a Windows photo path', (s) => (s.places[0].photos[0].file = 'x\\a.jpg'), /file name/],
  ['a drive-relative photo path', (s) => (s.places[0].photos[0].file = 'C:a.jpg'), /file name/],
  ['a missing meeting place', (s) => delete s.places[1].isMeetingPlace, /isMeetingPlace/],
  ['a meeting place that is not last', (s) => s.places.reverse(), /last/],
  ['a place without photos', (s) => (s.places[0].photos = []), /places\[0\]\.photos/],
  ['a place with neither photos nor montage', (s) => delete s.places[0].photos, /places\[0\]\.photos/],
  ['a place with both photos and a montage', (s) => (s.places[0].montage = 'a.mp4'), /places\[0\]\.photos: must be left out/],
  ['a montage path', (s) => { delete s.places[0].photos; s.places[0].montage = '../a.mp4'; }, /places\[0\]\.montage.*file name/],
  ['a montage that is not a video', (s) => { delete s.places[0].photos; s.places[0].montage = 'a.jpg'; }, /places\[0\]\.montage: must be an MP4 file/],
  ['swapped coordinates out of range', (s) => (s.places[0].latitude = 130), /places\[0\]\.latitude/],
  ['a missing opening', (s) => delete s.opening, /opening/],
  ['an opening image still to be chosen', (s) => (s.opening.file = `${EDIT_MARKER}: file`), /opening\.file.*edited/],
  ['an opening image path', (s) => (s.opening.file = '../a.jpg'), /opening\.file.*file name/],
  ['a text alternative still to be edited', (s) => (s.opening.alt = EDIT_MARKER), /opening\.alt.*edited/],
  ['a title still to be edited', (s) => (s.opening.heading.title = EDIT_MARKER), /opening\.heading\.title.*edited/],
  ['an answer still to be edited', (s) => (s.opening.answerLines = [EDIT_MARKER]), /opening\.answerLines\[0\].*edited/],
  ['a focus outside the image', (s) => (s.opening.focus.top = 0.95), /opening\.focus/],
  ['a missing meeting', (s) => delete s.meeting, /meeting/],
  ['a sky line still to be edited', (s) => (s.skyLine = EDIT_MARKER), /skyLine.*edited/],
  ['a soundtrack path', (s) => (s.soundtrack = { file: '../song.mp3' }), /soundtrack\.file.*file name/],
  ['a soundtrack that is not a sound file', (s) => (s.soundtrack = { file: 'song.jpg' }), /soundtrack\.file: must be a sound file/],
  ['a soundtrack starting before its beginning', (s) => (s.soundtrack = { file: 'song.mp3', startSeconds: -1 }), /soundtrack\.startSeconds/],
];

for (const [title, mutate, expectedMessage] of REJECTIONS) {
  test(`rejects ${title}`, () => {
    assert.throws(() => validateSourceContent(createSource(mutate)), expectedMessage);
  });
}

test('has no sky line by default', () => {
  assert.equal(validateSourceContent(createSource()).skyLine, null);
});

test('keeps the line shown when the sky appears', () => {
  const source = createSource((draft) => {
    draft.skyLine = 'One line above the stars.';
  });
  assert.equal(validateSourceContent(source).skyLine, 'One line above the stars.');
});

test('has no soundtrack by default', () => {
  assert.equal(validateSourceContent(createSource()).soundtrack, null);
});

test('keeps the soundtrack, played from its beginning by default', () => {
  const source = createSource((draft) => {
    draft.soundtrack = { file: 'our song.mp3' };
  });
  assert.deepEqual(validateSourceContent(source).soundtrack, { file: 'our song.mp3', startSeconds: 0 });
});

test('keeps the moment the soundtrack starts from', () => {
  const source = createSource((draft) => {
    draft.soundtrack = { file: 'our song.m4a', startSeconds: 10.5 };
  });
  assert.equal(validateSourceContent(source).soundtrack.startSeconds, 10.5);
});

test('keeps the closing view of a place and leaves it out by default', () => {
  const closingView = { rangeMeters: 75, tiltDegrees: 70, headingDegrees: 352 };
  const source = createSource((draft) => {
    draft.places.at(-1).closingView = closingView;
  });
  const { places } = validateSourceContent(source);
  assert.deepEqual(places.at(-1).closingView, { ...closingView, still: null });
  assert.equal(places[0].closingView, null);
});

test('keeps the still photograph of a closing view, with no credit by default', () => {
  const still = {
    file: 'courtyard.jpg',
    feet: { x: 0.46, y: 0.87 },
    figureHeightShare: 0.32,
    tiltDegrees: 81.5,
    fieldOfViewDegrees: 68,
  };
  const source = createSource((draft) => {
    draft.places.at(-1).closingView = { rangeMeters: 75, tiltDegrees: 70, headingDegrees: 352, still };
  });
  const published = validateSourceContent(source).places.at(-1).closingView.still;
  assert.deepEqual(published, { ...still, credit: null });
});

test('refuses a still photograph given with a folder', () => {
  const source = createSource((draft) => {
    draft.places.at(-1).closingView = {
      rangeMeters: 75,
      tiltDegrees: 70,
      headingDegrees: 352,
      still: { file: '../x.jpg', feet: { x: 0.5, y: 0.8 }, figureHeightShare: 0.3, tiltDegrees: 80, fieldOfViewDegrees: 60 },
    };
  });
  assert.throws(() => validateSourceContent(source), /closingView\.still\.file/);
});

test('keeps the distance a place is seen from', () => {
  const source = createSource((draft) => {
    draft.places[0].viewRangeMeters = 1_500_000;
  });
  assert.equal(validateSourceContent(source).places[0].viewRangeMeters, 1_500_000);
});
