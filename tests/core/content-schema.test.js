import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BUNDLE_FILE_NAME,
  ContentValidationError,
  createManifest,
  validateContent,
  validateManifest,
} from '../../docs/js/core/content-schema.js';
import { generateSalt } from '../../docs/js/core/crypto.js';
import { fixtureContent } from '../fixtures/content.js';

function contentWith(mutate) {
  const content = structuredClone(fixtureContent);
  mutate(content);
  return content;
}

test('accepts a complete Content object and returns an equal one', () => {
  assert.deepEqual(validateContent(fixtureContent), structuredClone(fixtureContent));
});

test('accepts an empty list of sky bodies', () => {
  const content = contentWith((draft) => {
    draft.skyBodies = [];
  });
  assert.deepEqual(validateContent(content).skyBodies, []);
});

test('accepts a video among the photos of a place', () => {
  const content = contentWith((draft) => {
    draft.places[0].photos[0].kind = 'video';
  });
  assert.equal(validateContent(content).places[0].photos[0].kind, 'video');
});

const STILL = Object.freeze({
  file: 'still.enc',
  width: 2400,
  height: 2540,
  credit: 'Image by someone',
  feet: { x: 0.46, y: 0.87 },
  figureHeightShare: 0.32,
  tiltDegrees: 81.5,
  fieldOfViewDegrees: 68,
});

function closingViewWith(still) {
  return { rangeMeters: 75, tiltDegrees: 70, headingDegrees: 352, still };
}

test('accepts a closing view that ends on a still photograph', () => {
  const closingView = closingViewWith({ ...STILL, feet: { ...STILL.feet } });
  const content = contentWith((draft) => {
    draft.places.at(-1).closingView = closingView;
  });
  assert.deepEqual(validateContent(content).places.at(-1).closingView, closingView);
});

test('accepts a line shown when the sky appears', () => {
  const content = contentWith((draft) => {
    draft.skyLine = 'One line above the stars.';
  });
  assert.equal(validateContent(content).skyLine, 'One line above the stars.');
});

test('accepts a soundtrack', () => {
  const content = contentWith((draft) => {
    draft.soundtrack = { file: 'song.enc' };
  });
  assert.deepEqual(validateContent(content).soundtrack, { file: 'song.enc' });
});

test('accepts a closing view on a place', () => {
  const closingView = closingViewWith(null);
  const content = contentWith((draft) => {
    draft.places.at(-1).closingView = closingView;
  });
  assert.deepEqual(validateContent(content).places.at(-1).closingView, closingView);
});

test('accepts a place seen from far away', () => {
  const content = contentWith((draft) => {
    draft.places[0].viewRangeMeters = 1_500_000;
  });
  assert.equal(validateContent(content).places[0].viewRangeMeters, 1_500_000);
});

test('accepts a montage as the only media of a place', () => {
  const content = contentWith((draft) => {
    draft.places[0].photos[0].kind = 'montage';
  });
  assert.equal(validateContent(content).places[0].photos[0].kind, 'montage');
});

const REJECTIONS = [
  ['another version', (c) => (c.version = 2), 'version'],
  ['a missing recipient', (c) => delete c.recipientName, 'recipientName'],
  ['a blank recipient', (c) => (c.recipientName = '  '), 'recipientName'],
  ['a missing opening', (c) => delete c.opening, 'opening'],
  ['a leftover letter', (c) => (c.letter = { salutation: 'Hi' }), 'content'],
  ['an opening image that is not encrypted', (c) => (c.opening.file = 'a.jpg'), 'opening.file'],
  ['an opening image without a width', (c) => delete c.opening.width, 'opening.width'],
  ['an opening image without a text alternative', (c) => (c.opening.alt = ' '), 'opening.alt'],
  ['a heading without a date line', (c) => delete c.opening.heading.dateline, 'opening.heading.dateline'],
  ['a heading with a blank title', (c) => (c.opening.heading.title = ' '), 'opening.heading.title'],
  ['a focus given in pixels', (c) => (c.opening.focus.left = 300), 'opening.focus.left'],
  ['an empty focus', (c) => (c.opening.focus.height = 0), 'opening.focus.height'],
  ['a focus past the right edge', (c) => (c.opening.focus = { left: 0.5, top: 0, width: 0.6, height: 0.1 }), 'opening.focus'],
  ['a focus past the bottom edge', (c) => (c.opening.focus = { left: 0, top: 0.95, width: 1, height: 0.1 }), 'opening.focus'],
  ['an answer without lines', (c) => (c.opening.answerLines = []), 'opening.answerLines'],
  ['a blank answer line', (c) => (c.opening.answerLines[0] = ''), 'opening.answerLines[0]'],
  ['places that are not a list', (c) => (c.places = {}), 'places'],
  ['a soundtrack kept under its source name', (c) => (c.soundtrack = { file: 'song.mp3' }), 'soundtrack.file'],
  ['a soundtrack left out', (c) => delete c.soundtrack, 'soundtrack'],
  ['a blank sky line', (c) => (c.skyLine = ' '), 'skyLine'],
  ['a sky line left out', (c) => delete c.skyLine, 'skyLine'],
  ['no place at all', (c) => (c.places = []), 'places'],
  ['a duplicate place id', (c) => (c.places[1].id = c.places[0].id), 'places'],
  ['a latitude out of range', (c) => (c.places[0].latitude = 90.1), 'places[0].latitude'],
  ['a longitude out of range', (c) => (c.places[0].longitude = -181), 'places[0].longitude'],
  ['a latitude given as text', (c) => (c.places[0].latitude = '46.1'), 'places[0].latitude'],
  ['a NaN altitude', (c) => (c.places[0].altitudeMeters = NaN), 'places[0].altitudeMeters'],
  ['a view from too close', (c) => (c.places[0].viewRangeMeters = 20), 'places[0].viewRangeMeters'],
  [
    'a closing view from too close',
    (c) => (c.places[0].closingView = { ...closingViewWith(null), rangeMeters: 10 }),
    'places[0].closingView.rangeMeters',
  ],
  [
    'a closing view looking above the horizon',
    (c) => (c.places[0].closingView = { ...closingViewWith(null), tiltDegrees: 95 }),
    'places[0].closingView.tiltDegrees',
  ],
  [
    'a closing view without a heading',
    (c) => (c.places[0].closingView = { rangeMeters: 75, tiltDegrees: 70, still: null }),
    'places[0].closingView',
  ],
  [
    'a still whose feet are outside the image',
    (c) => (c.places[0].closingView = closingViewWith({ ...STILL, feet: { x: 0.5, y: 1.2 } })),
    'places[0].closingView.still.feet.y',
  ],
  [
    'a still with figures of no height',
    (c) => (c.places[0].closingView = closingViewWith({ ...STILL, figureHeightShare: 0 })),
    'places[0].closingView.still.figureHeightShare',
  ],
  [
    'a still kept under its source name',
    (c) => (c.places[0].closingView = closingViewWith({ ...STILL, file: 'dance floor.jpg' })),
    'places[0].closingView.still.file',
  ],
  ['a non-boolean flag', (c) => (c.places[0].isMeetingPlace = 0), 'places[0].isMeetingPlace'],
  ['no meeting place', (c) => (c.places.at(-1).isMeetingPlace = false), 'places'],
  ['two meeting places', (c) => (c.places[0].isMeetingPlace = true), 'places'],
  ['a meeting place that is not last', (c) => c.places.reverse(), 'places'],
  ['a place without photos', (c) => (c.places[0].photos = []), 'places[0].photos'],
  ['a file name with a slash', (c) => (c.places[0].photos[0].file = 'a/b.enc'), 'photos[0].file'],
  ['a file name with a backslash', (c) => (c.places[0].photos[0].file = 'a\\b.enc'), 'photos[0].file'],
  ['a parent folder', (c) => (c.places[0].photos[0].file = '..enc'), 'photos[0].file'],
  ['an absolute URL', (c) => (c.places[0].photos[0].file = 'https:x.enc'), 'photos[0].file'],
  ['another extension', (c) => (c.places[0].photos[0].file = 'a.jpg'), 'photos[0].file'],
  ['a trailing line break', (c) => (c.places[0].photos[0].file = 'a.enc\n'), 'photos[0].file'],
  [
    'the same photo file twice',
    (c) => (c.places[1].photos[0].file = c.places[0].photos[0].file),
    'places',
  ],
  ['an unknown media kind', (c) => (c.places[0].photos[0].kind = 'gif'), 'photos[0].kind'],
  ['a missing media kind', (c) => delete c.places[0].photos[0].kind, 'photos[0].kind'],
  ['a zero width', (c) => (c.places[0].photos[0].width = 0), 'photos[0].width'],
  ['a fractional height', (c) => (c.places[0].photos[0].height = 1.5), 'photos[0].height'],
  ['an impossible date', (c) => (c.places[0].photos[0].takenOn = '2025-02-30'), 'photos[0].takenOn'],
  ['a non-ISO date', (c) => (c.places[0].photos[0].takenOn = '14/03/2025'), 'photos[0].takenOn'],
  ['an undefined caption', (c) => delete c.places[0].photos[0].caption, 'photos[0].caption'],
  ['a meeting time without Z', (c) => (c.meeting.isoDateTimeUtc = '2024-09-21T19:40:00'), 'meeting.isoDateTimeUtc'],
  ['an impossible meeting hour', (c) => (c.meeting.isoDateTimeUtc = '2024-09-21T25:40:00Z'), 'meeting.isoDateTimeUtc'],
  ['a malformed local time', (c) => (c.meeting.localTimeLabel = '9:40 pm'), 'meeting.localTimeLabel'],
  ['a meeting latitude out of range', (c) => (c.meeting.latitude = -91), 'meeting.latitude'],
  ['a right ascension of 24 hours', (c) => (c.skyBodies[0].rightAscensionHours = 24), 'skyBodies[0].rightAscensionHours'],
  ['a declination out of range', (c) => (c.skyBodies[0].declinationDeg = 91), 'skyBodies[0].declinationDeg'],
  ['a missing magnitude', (c) => delete c.skyBodies[0].magnitude, 'skyBodies[0].magnitude'],
  ['a final message without lines', (c) => (c.finalMessage.lines = []), 'finalMessage.lines'],
  ['a missing Maps key field', (c) => delete c.mapsApiKey, 'mapsApiKey'],
  ['an unknown field', (c) => (c.places[0].secretNote = 'x'), 'places[0]'],
];

for (const [title, mutate, expectedPath] of REJECTIONS) {
  test(`rejects ${title}`, () => {
    const content = contentWith(mutate);
    assert.throws(
      () => validateContent(content),
      (error) => error instanceof ContentValidationError && error.message.includes(expectedPath),
    );
  });
}

for (const value of [null, undefined, [], 'text', 3]) {
  test(`rejects a root value of ${JSON.stringify(value)}`, () => {
    assert.throws(() => validateContent(value), ContentValidationError);
  });
}

test('error messages never quote the offending text', () => {
  const content = contentWith((draft) => {
    draft.places[0].photos[0].takenOn = 'private words';
  });
  assert.throws(
    () => validateContent(content),
    (error) => !error.message.includes('private words'),
  );
});

test('reads back the salt and bundle name of a manifest it created', () => {
  const salt = generateSalt();
  const manifest = JSON.parse(JSON.stringify(createManifest(salt)));
  assert.deepEqual(validateManifest(manifest), { salt, bundleFile: BUNDLE_FILE_NAME });
});

const MANIFEST_REJECTIONS = [
  ['another version', (m) => (m.version = 2)],
  ['a missing kdf', (m) => delete m.kdf],
  ['a weaker iteration count', (m) => (m.kdf.iterations = 1000)],
  ['another hash', (m) => (m.kdf.hash = 'SHA-1')],
  ['a short salt', (m) => (m.kdf.saltBase64 = 'AAAA')],
  ['a salt that is not base64', (m) => (m.kdf.saltBase64 = '***')],
  ['a bundle outside the data folder', (m) => (m.bundleFile = '../bundle.enc')],
];

for (const [title, mutate] of MANIFEST_REJECTIONS) {
  test(`rejects a manifest with ${title}`, () => {
    const manifest = createManifest(generateSalt());
    mutate(manifest);
    assert.throws(() => validateManifest(manifest), ContentValidationError);
  });
}
