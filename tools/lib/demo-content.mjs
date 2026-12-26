/**
 * Generates an invented source folder, so the site can be built and tried without personal data.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import sharp from 'sharp';

import { normalizePassphrase } from '../../docs/js/core/passphrase.js';
import { SOURCE_LAYOUT } from './source-layout.mjs';

/** Public on purpose: it only ever protects invented content. */
export const DEMO_PASSPHRASE = 'Paper boats on a quiet river';

const JSON_INDENT = 2;
const JPEG_QUALITY = 80;
const SECONDS_PER_DEGREE = 3600;
const SECONDS_PER_MINUTE = 60;
const CENTISECONDS_PER_SECOND = 100;
/** EXIF orientation of a phone held upright: the pixels are stored lying on their side. */
const PHONE_UPRIGHT_ORIENTATION = 6;
const PHONE_SENSOR_ROTATION_DEG = 270;

const PORTRAIT = { width: 1200, height: 1600 };
const LANDSCAPE = { width: 1600, height: 1200 };
const SQUARE = { width: 1400, height: 1400 };
const PANORAMA = { width: 2400, height: 1000 };

const PHONE_SCREEN = { width: 1080, height: 2340 };

const PALETTE = Object.freeze({
  LIGHT_SKY: '#8fa6b5',
  PALE_SKY: '#c3cec9',
  DUSK: '#3d6a8c',
  GROUND: '#1d416b',
  DEEP_GROUND: '#12294a',
  SUN: '#e9ece6',
});

const DEMO_PLACES = [
  {
    name: 'Prešeren Square',
    latitude: 46.0514,
    longitude: 14.506,
    photos: [
      { file: 'square-1.jpg', size: PORTRAIT, takenAt: '2024-04-06T10:12:00', hasGps: true, isStoredSideways: true, caption: 'The square before anyone was awake.' },
      { file: 'square-2.jpg', size: LANDSCAPE, takenAt: '2024-04-06T10:40:00', hasGps: true, caption: 'Rain, five minutes later.' },
      { file: 'square-3.jpg', size: SQUARE, takenAt: '2024-04-06T11:05:00', hasGps: true, caption: null },
    ],
  },
  {
    name: 'The Dragon Bridge',
    latitude: 46.052,
    longitude: 14.5104,
    photos: [
      { file: 'bridge-1.jpg', size: PORTRAIT, takenAt: '2024-04-06T15:20:00', hasGps: true, caption: 'Four dragons and one long conversation.' },
      { file: 'bridge-2.jpg', size: PANORAMA, takenAt: null, hasGps: false, caption: 'Wider than it looks.' },
    ],
  },
  {
    name: 'By the river',
    latitude: 46.0465,
    longitude: 14.5045,
    photos: [
      { file: 'river-1.jpg', size: LANDSCAPE, takenAt: '2024-04-07T17:30:00', hasGps: true, caption: 'The long way back.' },
      { file: 'river-2.jpg', size: PORTRAIT, takenAt: '2024-04-07T17:48:00', hasGps: true, caption: null },
    ],
  },
  {
    name: 'The corner where it started',
    latitude: 46.0499,
    longitude: 14.5086,
    isMeetingPlace: true,
    photos: [
      { file: 'corner-1.jpg', size: PORTRAIT, takenAt: '2023-11-25T22:05:00', hasGps: true, caption: 'Here.' },
    ],
  },
];

const DEMO_TEXTS = {
  recipientName: 'Clara',
  opening: {
    file: 'first-messages.jpg',
    alt: 'Sample messages. The last one asks: Did you ever find the way back?',
    heading: {
      title: 'A sample conversation, all invented',
      dateline: 'Saturday 25 November 2023',
    },
    focus: { left: 0.25, top: 0.72, width: 0.75, height: 0.06 },
    answerLines: ['Not really.', 'I stopped looking, too.'],
  },
  meeting: {
    localDateTime: '2023-11-25T21:50',
    timeZone: 'Europe/Ljubljana',
    placeName: 'Ljubljana',
  },
  finalMessage: {
    lines: ['This is a sample sky.', 'It is the real one, though,', 'for that place and that minute.'],
    signature: 'Happy birthday, Clara.',
  },
};

/** An invented conversation, drawn as plain notes. The last one fills the focus of the opening. */
function drawMessagesSvg({ width, height }) {
  const question = DEMO_TEXTS.opening.focus;
  const notes = [
    { left: 0.08, top: 0.2, width: 0.62, height: 0.06, text: 'Is this the sample map?' },
    { left: 0.25, top: 0.36, width: 0.67, height: 0.06, text: 'It is. The city moved.' },
    { left: 0.08, top: 0.52, width: 0.7, height: 0.06, text: 'Turn left at the river.' },
    { ...question, text: 'Did you ever find the way back?' },
  ];
  const drawnNotes = notes.map(
    (note) => `<rect x="${note.left * width}" y="${note.top * height}" width="${note.width * width}" height="${note.height * height}" fill="${PALETTE.DUSK}"/>
    <text x="${(note.left + 0.03) * width}" y="${(note.top + note.height * 0.62) * height}" fill="${PALETTE.SUN}" font-family="Arial, sans-serif" font-size="${width * 0.043}">${note.text}</text>`,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="${PALETTE.DEEP_GROUND}"/>
    ${drawnNotes.join('')}
  </svg>`;
}

function drawLandscapeSvg({ file, size: { width, height } }, index) {
  const horizon = height * 0.62;
  const sunRadius = Math.min(width, height) * 0.09;
  const sunX = width * (0.25 + 0.17 * (index % 4));
  const isDusk = index % 2 === 1;
  const sky = isDusk ? PALETTE.DUSK : PALETTE.PALE_SKY;
  const hills = isDusk ? PALETTE.GROUND : PALETTE.LIGHT_SKY;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="${width}" height="${height}" fill="${sky}"/>
    <circle cx="${sunX}" cy="${height * 0.3}" r="${sunRadius}" fill="${PALETTE.SUN}"/>
    <path d="M0 ${horizon} Q ${width * 0.3} ${horizon - height * 0.16} ${width * 0.6} ${horizon} T ${width} ${horizon - height * 0.05} V ${height} H 0 Z" fill="${hills}"/>
    <path d="M0 ${height * 0.8} Q ${width * 0.5} ${height * 0.68} ${width} ${height * 0.82} V ${height} H 0 Z" fill="${PALETTE.DEEP_GROUND}"/>
    <text x="${width * 0.06}" y="${height * 0.95}" fill="${PALETTE.SUN}" font-family="Georgia, serif" font-size="${Math.min(width, height) * 0.035}">${file}</text>
  </svg>`;
}

/** Writes an angle the way EXIF stores it: degrees, minutes, seconds as fractions. */
function toExifAngle(degrees) {
  const totalSeconds = Math.abs(degrees) * SECONDS_PER_DEGREE;
  const wholeDegrees = Math.floor(totalSeconds / SECONDS_PER_DEGREE);
  const wholeMinutes = Math.floor((totalSeconds % SECONDS_PER_DEGREE) / SECONDS_PER_MINUTE);
  const centiseconds = Math.round((totalSeconds % SECONDS_PER_MINUTE) * CENTISECONDS_PER_SECOND);
  return `${wholeDegrees}/1 ${wholeMinutes}/1 ${centiseconds}/${CENTISECONDS_PER_SECOND}`;
}

function createExif({ takenAt, hasGps }, { latitude, longitude }) {
  const exif = {};
  if (takenAt !== null) {
    exif.IFD2 = { DateTimeOriginal: takenAt.replaceAll('-', ':').replace('T', ' ') };
  }
  if (hasGps) {
    exif.IFD3 = {
      GPSLatitudeRef: latitude < 0 ? 'S' : 'N',
      GPSLatitude: toExifAngle(latitude),
      GPSLongitudeRef: longitude < 0 ? 'W' : 'E',
      GPSLongitude: toExifAngle(longitude),
    };
  }
  return exif;
}

async function renderPhoto(photo, place, index) {
  const drawing = sharp(Buffer.from(drawLandscapeSvg(photo, index)));
  const image = photo.isStoredSideways
    ? drawing.rotate(PHONE_SENSOR_ROTATION_DEG).withMetadata({ orientation: PHONE_UPRIGHT_ORIENTATION })
    : drawing;
  return image.withExifMerge(createExif(photo, place)).jpeg({ quality: JPEG_QUALITY }).toBuffer();
}

function toSourcePlace(place) {
  return {
    ...place,
    photos: place.photos.map(({ file, takenAt, caption }) => ({
      file,
      takenOn: takenAt === null ? null : takenAt.split('T')[0],
      caption,
    })),
  };
}

async function writePhotos(photosDir) {
  const { file } = DEMO_TEXTS.opening;
  const messages = sharp(Buffer.from(drawMessagesSvg(PHONE_SCREEN)));
  await writeFile(join(photosDir, file), await messages.jpeg({ quality: JPEG_QUALITY }).toBuffer());

  const photos = DEMO_PLACES.flatMap((place) => place.photos.map((photo) => ({ photo, place })));
  for (const [index, { photo, place }] of photos.entries()) {
    await writeFile(join(photosDir, photo.file), await renderPhoto(photo, place, index));
  }
  return photos.length;
}

function createDemoContent() {
  const { recipientName, opening, meeting, finalMessage } = DEMO_TEXTS;
  return { recipientName, opening, places: DEMO_PLACES.map(toSourcePlace), meeting, finalMessage };
}

/**
 * Tells whether a source is the untouched demo content. One edited text makes it a real one.
 * @param {unknown} source Parsed content.json.
 * @returns {boolean}
 */
export function isDemoContent(source) {
  return isDeepStrictEqual(source, createDemoContent());
}

/**
 * Tells whether a passphrase opens the same data as the demo one, however it is typed.
 * @param {string} passphrase
 * @returns {boolean}
 */
export function isDemoPassphrase(passphrase) {
  return normalizePassphrase(passphrase) === normalizePassphrase(DEMO_PASSPHRASE);
}

/**
 * Writes the demo source folder, replacing the files of a previous run.
 * @param {{ outDir: string }} options
 * @returns {Promise<{ placeCount: number, photoCount: number }>}
 */
export async function writeDemoContent({ outDir }) {
  const photosDir = join(outDir, SOURCE_LAYOUT.PHOTOS_DIRECTORY);
  await mkdir(photosDir, { recursive: true });
  const photoCount = await writePhotos(photosDir);
  const content = createDemoContent();
  await writeFile(
    join(outDir, SOURCE_LAYOUT.CONTENT_FILE),
    `${JSON.stringify(content, null, JSON_INDENT)}\n`,
  );
  await writeFile(join(outDir, SOURCE_LAYOUT.PASSPHRASE_FILE), `${DEMO_PASSPHRASE}\n`);
  return { placeCount: content.places.length, photoCount };
}
