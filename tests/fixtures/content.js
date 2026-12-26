/**
 * A valid decrypted content, for the tests and the harness pages. It tells the same invented
 * story as `tools/lib/demo-content.mjs`. This file is public: nothing personal belongs here.
 */

const PORTRAIT = { width: 1200, height: 1600 };
const LANDSCAPE = { width: 1600, height: 1200 };
const SQUARE = { width: 1400, height: 1400 };
const PANORAMA = { width: 2400, height: 1000 };
const PHONE_SCREEN = { width: 1080, height: 2340 };
const LJUBLJANA_ALTITUDE_METERS = 298;

function photo(file, size, takenOn, caption) {
  return { file, kind: 'photo', width: size.width, height: size.height, takenOn, caption };
}

function place({ id, name, latitude, longitude, isMeetingPlace = false, photos }) {
  return {
    id,
    name,
    latitude,
    longitude,
    altitudeMeters: LJUBLJANA_ALTITUDE_METERS,
    viewRangeMeters: null,
    closingView: null,
    isMeetingPlace,
    photos,
  };
}

/** @type {import('../../docs/js/core/content-schema.js').Content} */
export const fixtureContent = Object.freeze({
  version: 1,
  recipientName: 'Clara',
  opening: {
    file: 'first-messages.enc',
    ...PHONE_SCREEN,
    alt: 'Sample messages. The last one asks: Did you ever find the way back?',
    heading: {
      title: 'A sample conversation, all invented',
      dateline: 'Saturday 25 November 2023',
    },
    focus: { left: 0.25, top: 0.72, width: 0.75, height: 0.06 },
    answerLines: ['Not really.', 'I stopped looking, too.'],
  },
  places: [
    place({
      id: 'square',
      name: 'Prešeren Square',
      latitude: 46.0514,
      longitude: 14.506,
      photos: [
        photo('square-1.enc', PORTRAIT, '2024-04-06', 'The square before anyone was awake.'),
        photo('square-2.enc', LANDSCAPE, '2024-04-06', 'Rain, five minutes later.'),
        photo('square-3.enc', SQUARE, '2024-04-06', null),
      ],
    }),
    place({
      id: 'bridge',
      name: 'The Dragon Bridge',
      latitude: 46.052,
      longitude: 14.5104,
      photos: [
        photo('bridge-1.enc', PORTRAIT, '2024-04-06', 'Four dragons and one long conversation.'),
        photo('bridge-2.enc', PANORAMA, null, 'Wider than it looks.'),
      ],
    }),
    place({
      id: 'river',
      name: 'By the river',
      latitude: 46.0465,
      longitude: 14.5045,
      photos: [
        photo('river-1.enc', LANDSCAPE, '2024-04-07', 'The long way back.'),
        photo('river-2.enc', PORTRAIT, '2024-04-07', null),
      ],
    }),
    place({
      id: 'corner',
      name: 'The corner where it started',
      latitude: 46.0499,
      longitude: 14.5086,
      isMeetingPlace: true,
      photos: [photo('corner-1.enc', PORTRAIT, '2023-11-25', 'Here.')],
    }),
  ],
  meeting: {
    isoDateTimeUtc: '2023-11-25T20:50:00Z',
    localDateLabel: '25 November 2023',
    localTimeLabel: '21:50',
    latitude: 46.0499,
    longitude: 14.5086,
    placeName: 'Ljubljana',
  },
  skyBodies: [
    { name: 'Moon', rightAscensionHours: 2.7263, declinationDeg: 17.1672, magnitude: -12.3 },
    { name: 'Jupiter', rightAscensionHours: 2.3603, declinationDeg: 12.6655, magnitude: -2.8 },
    { name: 'Saturn', rightAscensionHours: 22.2174, declinationDeg: -12.8498, magnitude: 0.7 },
  ],
  finalMessage: {
    lines: ['This is a sample sky.', 'It is the real one, though,', 'for that place and that minute.'],
    signature: 'Happy birthday, Clara.',
  },
  skyLine: null,
  soundtrack: null,
  mapsApiKey: '',
});
