/**
 * Running ffmpeg on one of the owner's files, and checking that what comes out says nothing
 * about him. Needs the `ffmpeg` and `ffprobe` commands on the PATH.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const TEMPORARY_FOLDER_PREFIX = 'published-media-';
/** Tags that say when, where or with what a recording was made. */
const PERSONAL_TAG_PATTERN = /creation_time|location|make|model|com\.apple|com\.android/i;

const run = promisify(execFile);

/** Arguments that leave no metadata, no chapter and no encoder tag in the written file. */
export const WITHOUT_METADATA = Object.freeze(['-map_metadata', '-1', '-map_chapters', '-1']);
export const WITHOUT_ENCODER_TAG = Object.freeze(['-fflags', '+bitexact', '-flags:a', '+bitexact']);

/**
 * Reads facts about a media file.
 * @param {string} path
 * @param {string[]} entries ffprobe arguments choosing what to read.
 * @returns {Promise<object>} The parsed JSON report of ffprobe.
 */
export async function probe(path, entries) {
  const { stdout } = await run('ffprobe', ['-v', 'error', ...entries, '-of', 'json', path]);
  return JSON.parse(stdout);
}

async function assertHasNoPersonalTag(path) {
  const { format = {}, streams = [] } = await probe(path, ['-show_entries', 'format_tags:stream_tags']);
  const tagNames = [format, ...streams].flatMap(({ tags = {} }) => Object.keys(tags));
  const personalTags = tagNames.filter((name) => PERSONAL_TAG_PATTERN.test(name));
  if (personalTags.length > 0) {
    throw new Error(`metadata survived the conversion: ${personalTags.join(', ')}`);
  }
}

async function convert(sourcePath, publishedPath, createArguments, noun) {
  try {
    await run('ffmpeg', createArguments(sourcePath, publishedPath));
  } catch (error) {
    const reason = error.code === 'ENOENT' ? 'ffmpeg is not installed' : String(error.stderr).trim();
    throw new Error(`the ${noun} cannot be read (${reason})`, { cause: error });
  }
}

/**
 * Converts a source file in a temporary folder and returns the bytes to publish.
 * @param {string} sourcePath Original file.
 * @param {Object} recipe
 * @param {string} recipe.noun What the file is, for the error message ("video", "soundtrack").
 * @param {string} recipe.publishedFileName Name of the temporary result: its extension picks the container.
 * @param {(sourcePath: string, publishedPath: string) => string[]} recipe.createArguments ffmpeg arguments.
 * @param {(publishedPath: string) => Promise<object>} [recipe.describe] Reads facts to return with the bytes.
 * @returns {Promise<{ data: Buffer }>} The bytes, with the facts read by `describe`.
 * @throws {Error} When the file cannot be read, or keeps personal metadata after conversion.
 */
export async function convertForPublication(
  sourcePath,
  { noun, publishedFileName, createArguments, describe = async () => ({}) },
) {
  const workDir = await mkdtemp(join(tmpdir(), TEMPORARY_FOLDER_PREFIX));
  const publishedPath = join(workDir, publishedFileName);
  try {
    await convert(sourcePath, publishedPath, createArguments, noun);
    await assertHasNoPersonalTag(publishedPath);
    return { data: await readFile(publishedPath), ...(await describe(publishedPath)) };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
