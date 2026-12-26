import assert from 'node:assert/strict';
import { test } from 'node:test';

import exifr from 'exifr';
import sharp from 'sharp';

import {
  IMAGE_PRESET,
  encodePhoto,
  isHeic,
  readPhotoFacts,
} from '../../../tools/lib/photo-files.mjs';

const GPS_EXIF = {
  IFD2: { DateTimeOriginal: '2024:04:06 23:30:00' },
  IFD3: {
    GPSLatitudeRef: 'N',
    GPSLatitude: '46/1 3/1 504/100',
    GPSLongitudeRef: 'W',
    GPSLongitude: '14/1 30/1 2160/100',
  },
};

const PERSONAL_TAGS = ['DateTimeOriginal', 'CreateDate', 'GPSLatitude', 'GPSLongitude'];

function createImage(width, height) {
  return sharp({ create: { width, height, channels: 3, background: '#274b73' } });
}

function heicHeader(brand) {
  return Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from(`ftyp${brand}`), Buffer.alloc(12)]);
}

/** exifr cannot open WebP, so the metadata a WebP carries is moved into a JPEG for it. */
async function readMetadataOfWebp(webpBytes) {
  const jpegBytes = await sharp(webpBytes).keepMetadata().jpeg().toBuffer();
  return exifr.parse(jpegBytes, PERSONAL_TAGS);
}

test('isHeic recognises iPhone files by content, not by name', async () => {
  assert.equal(isHeic(heicHeader('heic')), true);
  assert.equal(isHeic(heicHeader('mif1')), true);
  assert.equal(isHeic(heicHeader('avif')), false);
  assert.equal(isHeic(await createImage(4, 4).jpeg().toBuffer()), false);
  assert.equal(isHeic(Buffer.alloc(3)), false);
});

test('readPhotoFacts reads signed coordinates and the date the camera clock showed', async () => {
  const bytes = await createImage(8, 8).withExif(GPS_EXIF).jpeg().toBuffer();
  const facts = await readPhotoFacts(bytes);
  assert.ok(Math.abs(facts.position.latitude - 46.0514) < 1e-6);
  assert.ok(Math.abs(facts.position.longitude + 14.506) < 1e-6);
  assert.equal(facts.takenOn, '2024-04-06');
  assert.equal(facts.takenAt, '2024-04-06 23:30:00');
});

test('readPhotoFacts gives nulls for a photo without metadata', async () => {
  const bytes = await createImage(8, 8).jpeg().toBuffer();
  assert.deepEqual(await readPhotoFacts(bytes), { position: null, takenOn: null, takenAt: null });
});

test('readPhotoFacts ignores zeroed dates and the null island position', async () => {
  const bytes = await createImage(8, 8)
    .withExif({
      IFD2: { DateTimeOriginal: '0000:00:00 00:00:00' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '0/1 0/1 0/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '0/1 0/1 0/1',
      },
    })
    .jpeg()
    .toBuffer();
  assert.deepEqual(await readPhotoFacts(bytes), { position: null, takenOn: null, takenAt: null });
});

test('encodePhoto applies the orientation, limits the long side and drops all metadata', async () => {
  const bytes = await createImage(2400, 1200)
    .withExif(GPS_EXIF)
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  assert.ok(await exifr.gps(bytes), 'the source must carry GPS for this test to mean anything');

  const { data, width, height } = await encodePhoto(bytes, IMAGE_PRESET.PHOTO);
  assert.deepEqual([width, height], [800, 1600]);
  const metadata = await sharp(data).metadata();
  assert.equal(metadata.format, 'webp');
  assert.deepEqual([metadata.width, metadata.height], [width, height]);
  for (const kind of ['exif', 'icc', 'iptc', 'xmp', 'orientation']) {
    assert.equal(metadata[kind], undefined);
  }
  assert.equal(await readMetadataOfWebp(data), undefined);
});

test('the metadata probe used above does detect metadata left in a WebP', async () => {
  const jpegBytes = await createImage(8, 8).withExif(GPS_EXIF).jpeg().toBuffer();
  const leakyWebp = await sharp(jpegBytes).keepMetadata().webp().toBuffer();
  const metadata = await readMetadataOfWebp(leakyWebp);
  assert.ok(metadata.GPSLatitude);
  assert.ok(metadata.DateTimeOriginal);
});

test('encodePhoto never enlarges a small photo', async () => {
  const { width, height } = await encodePhoto(
    await createImage(300, 200).png().toBuffer(),
    IMAGE_PRESET.PHOTO,
  );
  assert.deepEqual([width, height], [300, 200]);
});

test('encodePhoto keeps every pixel of a phone screenshot, so it can be zoomed', async () => {
  const bytes = await createImage(1080, 2340).withExif(GPS_EXIF).jpeg().toBuffer();
  const { data, width, height } = await encodePhoto(bytes, IMAGE_PRESET.SCREENSHOT);
  assert.deepEqual([width, height], [1080, 2340]);
  assert.equal(await readMetadataOfWebp(data), undefined);
});

test('encodePhoto explains what to do with HEIC and with unreadable files', async () => {
  await assert.rejects(encodePhoto(heicHeader('heic'), IMAGE_PRESET.PHOTO), /export.*JPEG/i);
  await assert.rejects(encodePhoto(Buffer.from('not an image'), IMAGE_PRESET.PHOTO), /cannot be read/);
});
