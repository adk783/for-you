/**
 * Strict reading of hand-edited text files.
 *
 * Encoding mistakes are refused instead of silently read as garbage: a passphrase misread at
 * build time would produce a site that nobody can open. Errors never quote the file content.
 */
import { readFile } from 'node:fs/promises';

const NUL_CHARACTER = '\0';
const JSON_ERROR_LOCATION = /line (\d+) column (\d+)/;

function decodeUtf8(bytes, path) {
  const text = decodeUtf8OrNull(bytes);
  if (text === null || text.includes(NUL_CHARACTER)) {
    throw new Error(`${path} is not saved as UTF-8. Save it again with the UTF-8 encoding.`);
  }
  return text;
}

function decodeUtf8OrNull(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Reads a UTF-8 text file, without its byte order mark.
 * @param {string} path
 * @returns {Promise<string>}
 * @throws {Error} When the file is missing or not UTF-8.
 */
export async function readTextFile(path) {
  try {
    return decodeUtf8(await readFile(path), path);
  } catch (error) {
    if (error.code === 'ENOENT') {
      throw new Error(`${path} was not found`, { cause: error });
    }
    throw error;
  }
}

/**
 * Reads a file that holds a single line, ignoring surrounding blank space.
 * @param {string} path
 * @returns {Promise<string>}
 * @throws {Error} When the file is missing, empty, has several lines or is not UTF-8.
 */
export async function readSingleLine(path) {
  const line = (await readTextFile(path)).trim();
  if (line === '') {
    throw new Error(`${path} is empty`);
  }
  if (/[\r\n]/.test(line)) {
    throw new Error(`${path} must contain only one line`);
  }
  return line;
}

/**
 * Reads a JSON file.
 * @param {string} path
 * @returns {Promise<unknown>}
 * @throws {Error} When the file is missing or is not JSON, with the location when known.
 */
export async function readJsonFile(path) {
  const text = await readTextFile(path);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(describeJsonMistake(path, error)); // eslint-disable-line preserve-caught-error -- its message quotes personal text
  }
}

function describeJsonMistake(path, error) {
  const location = JSON_ERROR_LOCATION.exec(error.message);
  const place = location === null ? '' : ` near line ${location[1]}, column ${location[2]}`;
  return (
    `${path} is not valid JSON${place}. Look for a missing or extra comma, ` +
    'or a double quote inside a text (write it \\").'
  );
}
