/**
 * Builds the compact star catalog of the sky stage from the d3-celestial data.
 * Usage: npm run build:stars
 *
 * The whole sky is kept: trimming it to one latitude would reveal, in a public
 * file, where the sky is seen from.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE_DIRECTORY = new URL('../node_modules/d3-celestial/', import.meta.url);
const OUTPUT_DIRECTORY = new URL('../docs/data/', import.meta.url);
const NOTICE_FILE_NAME = 'stars-LICENSE.txt';
const NOTICE_HEADER =
  'stars.json and constellations.json are derived from d3-celestial (https://github.com/ofrohn/d3-celestial).\n\n';

const DEG_PER_TURN = 360;
const POSITION_DECIMALS = 2;
const MAGNITUDE_DECIMALS = 2;
/** The renderer only tints stars brighter than this, so fainter ones carry no colour index. */
const TINTED_MAGNITUDE_LIMIT = 2;

function roundTo(value, decimals) {
  return Number(value.toFixed(decimals));
}

function compactPosition([longitude, latitude]) {
  const rightAscension = (longitude + DEG_PER_TURN) % DEG_PER_TURN;
  return [roundTo(rightAscension, POSITION_DECIMALS), roundTo(latitude, POSITION_DECIMALS)];
}

/**
 * Packs star features into flat arrays, brightest first.
 * @param {Array<object>} features GeoJSON features of stars.6.json.
 * @returns {{ positions: number[], magnitudes: number[], colorIndices: number[] }}
 *   `positions` holds right ascension and declination pairs in degrees (J2000),
 *   `colorIndices` the B-V index of the leading, tinted stars only.
 */
export function compactStars(features) {
  const sorted = features.toSorted((a, b) => a.properties.mag - b.properties.mag);
  const tinted = sorted.filter((star) => star.properties.mag < TINTED_MAGNITUDE_LIMIT);
  return {
    positions: sorted.flatMap((star) => compactPosition(star.geometry.coordinates)),
    magnitudes: sorted.map((star) => roundTo(star.properties.mag, MAGNITUDE_DECIMALS)),
    colorIndices: tinted.map((star) => roundTo(Number(star.properties.bv), MAGNITUDE_DECIMALS)),
  };
}

function groupById(features) {
  const groups = new Map();
  for (const feature of features) {
    groups.set(feature.id, [...(groups.get(feature.id) ?? []), feature]);
  }
  return groups;
}

/**
 * Joins constellation lines with their Latin name, rank and label position.
 * @param {Array<object>} lineFeatures GeoJSON features of constellations.lines.json.
 * @param {Array<object>} nameFeatures GeoJSON features of constellations.json.
 * @returns {Array<{ name: string, rank: number, label: number[], lines: number[][] }>}
 */
export function compactConstellations(lineFeatures, nameFeatures) {
  const namesById = groupById(nameFeatures);
  return lineFeatures.map((feature) => {
    // Serpens comes in two parts sharing one identifier, in the same order in both files.
    const name = namesById.get(feature.id).shift();
    return {
      name: name.properties.name,
      rank: Number(name.properties.rank),
      label: compactPosition(name.geometry.coordinates),
      lines: feature.geometry.coordinates.map((line) => line.flatMap(compactPosition)),
    };
  });
}

async function readFeatures(fileName) {
  const source = await readFile(new URL(`data/${fileName}`, SOURCE_DIRECTORY), 'utf8');
  return JSON.parse(source).features;
}

function writeOutput(fileName, text) {
  return writeFile(new URL(fileName, OUTPUT_DIRECTORY), text);
}

async function main() {
  const [stars, lines, names, license] = await Promise.all([
    readFeatures('stars.6.json'),
    readFeatures('constellations.lines.json'),
    readFeatures('constellations.json'),
    readFile(new URL('LICENSE', SOURCE_DIRECTORY), 'utf8'),
  ]);
  await mkdir(OUTPUT_DIRECTORY, { recursive: true });
  await Promise.all([
    writeOutput('stars.json', JSON.stringify(compactStars(stars))),
    writeOutput('constellations.json', JSON.stringify(compactConstellations(lines, names))),
    writeOutput(NOTICE_FILE_NAME, NOTICE_HEADER + license),
  ]);
  console.log(`Wrote ${stars.length} stars and ${lines.length} constellations.`);
}

const isRunDirectly = resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url);
if (isRunDirectly) {
  await main();
}
