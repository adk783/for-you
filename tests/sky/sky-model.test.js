import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { chooseAccentStar, createSkyModel } from '../../docs/js/sky/sky-model.js';
import { fixtureContent } from '../fixtures/content.js';

const readData = async (name) =>
  JSON.parse(await readFile(new URL(`../../docs/data/${name}`, import.meta.url), 'utf8'));
const catalog = {
  stars: await readData('stars.json'),
  constellations: await readData('constellations.json'),
};
/** Capella: brightest star high in the sky of the fixture evening, with its galactic coordinates. */
const CAPELLA = { magnitude: 0.08, longitudeDeg: 162.59, latitudeDeg: 4.57 };
const HIGH_ALTITUDE_SINE = 0.5;

function createModel(skyBodies = fixtureContent.skyBodies) {
  return createSkyModel({ catalog, meeting: fixtureContent.meeting, skyBodies });
}

function toGalactic(model, vector) {
  const axis = (row) =>
    model.galacticAxes[row * 3] * vector[0] +
    model.galacticAxes[row * 3 + 1] * vector[1] +
    model.galacticAxes[row * 3 + 2] * vector[2];
  return {
    longitudeDeg: (Math.atan2(axis(1), axis(0)) * 180) / Math.PI,
    latitudeDeg: (Math.asin(axis(2)) * 180) / Math.PI,
  };
}

test('keeps the whole sphere, so the sky can turn forever, brightest first', () => {
  const model = createModel();
  const planetCount = fixtureContent.skyBodies.length - 1;
  assert.equal(model.count, catalog.stars.magnitudes.length + planetCount);
  assert.equal(model.vectors.length, model.count * 3);
  for (let index = 1; index < model.count; index += 1) {
    assert.ok(model.magnitudes[index] >= model.magnitudes[index - 1]);
  }
});

test('the Moon stands apart from the points, or is missing', () => {
  const { moon } = createModel();
  assert.ok(Math.abs(Math.hypot(...moon.vector) - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(...moon.sunVector) - 1) < 1e-6);
  assert.equal(createModel([]).moon, null);
});

test('places a known star at its galactic coordinates', () => {
  const model = createModel();
  const index = chooseAccentStar(
    model,
    (candidate) => model.vectors[candidate * 3 + 2] > HIGH_ALTITUDE_SINE,
  );
  assert.equal(model.magnitudes[index], Math.fround(CAPELLA.magnitude));
  const { longitudeDeg, latitudeDeg } = toGalactic(
    model,
    model.vectors.subarray(index * 3, index * 3 + 3),
  );
  assert.ok(Math.abs(longitudeDeg - CAPELLA.longitudeDeg) < 0.05);
  assert.ok(Math.abs(latitudeDeg - CAPELLA.latitudeDeg) < 0.05);
});

test('the accent star falls back to the next candidate, or to none', () => {
  const model = createModel();
  const first = chooseAccentStar(model, () => true);
  assert.notEqual(
    chooseAccentStar(model, (index) => index !== first),
    first,
  );
  assert.equal(
    chooseAccentStar(model, () => false),
    -1,
  );
});

test('a constellation carries its segments and the place of its name', () => {
  const { constellations } = createModel();
  const cygnus = constellations.find(({ name }) => name === 'Cygnus');
  assert.equal(cygnus.segments.length % 6, 0);
  assert.ok(cygnus.segments.length > 0);
  assert.equal(cygnus.labelVector.length, 3);
});

test('an empty catalog gives an empty sky instead of an error', () => {
  const model = createSkyModel({
    catalog: { stars: { positions: [], magnitudes: [], colorIndices: [] }, constellations: [] },
    meeting: fixtureContent.meeting,
    skyBodies: [],
  });
  assert.equal(model.count, 0);
});
