import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import sharp from 'sharp';

import { proposePlaces } from '../../../tools/lib/place-proposal.mjs';
import { validateSourceContent } from '../../../tools/lib/source-content.mjs';

const silentLogger = { info() {}, warning() {}, error() {} };
const SQUARE_LATITUDE = '46/1 3/1 504/100';
const RIVER_LATITUDE = '46/1 2/1 4740/100';
let rootDir;
let photosDir;
let outFile;

function createJpeg({ latitude, takenAt }) {
  const exif = {
    ...(takenAt && { IFD2: { DateTimeOriginal: takenAt } }),
    ...(latitude && {
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: latitude,
        GPSLongitudeRef: 'E',
        GPSLongitude: '14/1 30/1 2160/100',
      },
    }),
  };
  const image = sharp({ create: { width: 8, height: 8, channels: 3, background: '#274b73' } });
  return image.withExif(exif).jpeg().toBuffer();
}

before(async () => {
  rootDir = await mkdtemp(join(tmpdir(), 'propose-'));
  photosDir = join(rootDir, 'photos');
  outFile = join(rootDir, 'content.json');
  await mkdir(photosDir);
  const photos = {
    'square-late.jpg': { latitude: SQUARE_LATITUDE, takenAt: '2024:04:06 18:00:00' },
    'square-early.jpg': { latitude: SQUARE_LATITUDE, takenAt: '2024:04:06 09:00:00' },
    'square-undated.jpg': { latitude: SQUARE_LATITUDE },
    'river-first-day.jpg': { latitude: RIVER_LATITUDE, takenAt: '2023:11:25 21:00:00' },
    'nowhere.jpg': { takenAt: '2024:04:07 10:00:00' },
  };
  for (const [name, facts] of Object.entries(photos)) {
    await writeFile(join(photosDir, name), await createJpeg(facts));
  }
  await writeFile(join(photosDir, 'clip.mov'), 'video');
});
after(() => rm(rootDir, { recursive: true }));

test('drafts places from GPS, photos by date, earliest place as meeting place and last', async () => {
  const summary = await proposePlaces({ photosDir, outFile, logger: silentLogger });
  const draft = JSON.parse(await readFile(outFile, 'utf8'));

  assert.deepEqual(
    draft.places.map((place) => place.photos.map((photo) => photo.file)),
    [['square-early.jpg', 'square-late.jpg', 'square-undated.jpg'], ['river-first-day.jpg']],
  );
  assert.deepEqual(
    draft.places.map((place) => place.isMeetingPlace),
    [false, true],
  );
  assert.equal(draft.places[0].photos[0].takenOn, '2024-04-06');
  assert.ok(Math.abs(draft.places[0].latitude - 46.0514) < 1e-5);
  assert.deepEqual(draft.photosToPlace, [
    { file: 'nowhere.jpg', takenOn: '2024-04-07', caption: null },
  ]);
  assert.deepEqual(summary.withoutPosition, ['nowhere.jpg']);
  assert.deepEqual(summary.withoutDate, ['square-undated.jpg']);
  assert.deepEqual(summary.ignored, ['clip.mov']);
});

test('the draft cannot be built until it has been edited', async () => {
  const draft = JSON.parse(await readFile(outFile, 'utf8'));
  assert.throws(() => validateSourceContent(draft), /photosToPlace/);
  assert.throws(() => validateSourceContent({ ...draft, photosToPlace: [] }), /edited/);
});

test('refuses to overwrite an edited file, unless forced', async () => {
  await writeFile(outFile, 'edited by hand');
  await assert.rejects(proposePlaces({ photosDir, outFile, logger: silentLogger }), /--force/);
  assert.equal(await readFile(outFile, 'utf8'), 'edited by hand');

  await proposePlaces({ photosDir, outFile, canOverwrite: true, logger: silentLogger });
  assert.equal(JSON.parse(await readFile(outFile, 'utf8')).places.length, 2);
});

test('stops on HEIC photos with an explanation', async () => {
  const heicDir = join(rootDir, 'heic');
  await mkdir(heicDir);
  await writeFile(join(heicDir, 'IMG_1.HEIC'), 'anything');
  const outcome = proposePlaces({
    photosDir: heicDir,
    outFile: join(rootDir, 'other.json'),
    logger: silentLogger,
  });
  await assert.rejects(outcome, /JPEG.*IMG_1\.HEIC/);
});
