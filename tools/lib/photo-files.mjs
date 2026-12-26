/**
 * Reading facts from the owner's photos, and re-encoding them without any metadata.
 */
import exifr from 'exifr';
import sharp from 'sharp';

/**
 * How large and how finely an image is published. A screenshot is zoomed on a phone with three
 * pixels per point, so it keeps the full height of a phone screen and crisp letters.
 */
export const IMAGE_PRESET = Object.freeze({
  PHOTO: Object.freeze({ maxSidePixels: 1600, webpQuality: 82 }),
  SCREENSHOT: Object.freeze({ maxSidePixels: 3200, webpQuality: 90 }),
});

const FILE_TYPE_BOX = 'ftyp';
const FILE_TYPE_BOX_OFFSET = 4;
const BRAND_OFFSET = 8;
const BRAND_LENGTH = 4;
const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1']);
const EXIF_DATE_TIME_PATTERN = /^(\d{4}):(\d{2}):(\d{2}) \d{2}:\d{2}:\d{2}/;
const FIRST_PLAUSIBLE_YEAR = 1900;
const EXIF_TAGS = [
  'DateTimeOriginal',
  'CreateDate',
  'GPSLatitude',
  'GPSLatitudeRef',
  'GPSLongitude',
  'GPSLongitudeRef',
];
const METADATA_KINDS = ['exif', 'icc', 'iptc', 'xmp', 'orientation'];

/** What to do with HEIC photos, which the installed sharp build cannot read. */
export const HEIC_ADVICE = 'HEIC photos are not supported, export them as JPEG first';

/**
 * Tells whether a file is HEIC, from its content. Phones sometimes name such files `.jpg`.
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
export function isHeic(bytes) {
  const header = Buffer.from(bytes.subarray(0, BRAND_OFFSET + BRAND_LENGTH)).toString('latin1');
  const hasFileTypeBox = header.slice(FILE_TYPE_BOX_OFFSET, BRAND_OFFSET) === FILE_TYPE_BOX;
  return hasFileTypeBox && HEIC_BRANDS.has(header.slice(BRAND_OFFSET));
}

async function readExifTags(bytes) {
  try {
    // Raw values keep the date as the camera clock showed it, free of any time zone guess.
    return (await exifr.parse(bytes, { pick: EXIF_TAGS, reviveValues: false })) ?? {};
  } catch {
    // exifr throws on formats it does not know: such a photo simply has no usable facts.
    return {};
  }
}

function readPosition({ latitude, longitude }) {
  const isUsable = Number.isFinite(latitude) && Number.isFinite(longitude);
  const isUnsetByCamera = latitude === 0 && longitude === 0;
  return isUsable && !isUnsetByCamera ? { latitude, longitude } : null;
}

function readCaptureDate({ DateTimeOriginal, CreateDate }) {
  const match = EXIF_DATE_TIME_PATTERN.exec(DateTimeOriginal ?? CreateDate);
  if (match === null || Number(match[1]) < FIRST_PLAUSIBLE_YEAR) {
    return { takenOn: null, takenAt: null };
  }
  const [dateTime, year, month, day] = match;
  const takenOn = `${year}-${month}-${day}`;
  return { takenOn, takenAt: dateTime.replace(`${year}:${month}:${day}`, takenOn) };
}

/**
 * Reads where and when a photo was taken.
 * @param {Uint8Array} bytes
 * @returns {Promise<{
 *   position: { latitude: number, longitude: number } | null,
 *   takenOn: string | null,
 *   takenAt: string | null,
 * }>} `takenOn` is `YYYY-MM-DD`; `takenAt` adds the local time and sorts as text.
 */
export async function readPhotoFacts(bytes) {
  const tags = await readExifTags(bytes);
  return { position: readPosition(tags), ...readCaptureDate(tags) };
}

async function assertHasNoMetadata(webpBytes) {
  const metadata = await sharp(webpBytes).metadata();
  const remainingKinds = METADATA_KINDS.filter((kind) => metadata[kind] !== undefined);
  if (remainingKinds.length > 0) {
    throw new Error(`metadata survived the conversion: ${remainingKinds.join(', ')}`);
  }
}

/**
 * Re-encodes a photo for publication: upright, limited in size, WebP, without metadata.
 * @param {Uint8Array} bytes Original file.
 * @param {{ maxSidePixels: number, webpQuality: number }} preset One of IMAGE_PRESET.
 * @returns {Promise<{ data: Buffer, width: number, height: number }>}
 * @throws {Error} When the file is HEIC, unreadable, or keeps metadata after conversion.
 */
export async function encodePhoto(bytes, preset) {
  if (isHeic(bytes)) {
    throw new Error(HEIC_ADVICE);
  }
  const { data, info } = await convertToWebp(bytes, preset);
  await assertHasNoMetadata(data);
  return { data, width: info.width, height: info.height };
}

async function convertToWebp(bytes, { maxSidePixels, webpQuality }) {
  try {
    // sharp drops all metadata and converts to sRGB unless told to keep them.
    return await sharp(bytes)
      .autoOrient()
      .resize({
        width: maxSidePixels,
        height: maxSidePixels,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: webpQuality })
      .toBuffer({ resolveWithObject: true });
  } catch (error) {
    throw new Error(`the image cannot be read (${error.message})`, { cause: error });
  }
}
