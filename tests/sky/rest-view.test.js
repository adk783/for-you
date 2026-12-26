import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

import { computeSkyBodies } from '../../tools/lib/sky-bodies.mjs';
import { chooseConstellations, chooseRestAzimuthDeg } from '../../docs/js/sky/rest-view.js';
import { createSkyModel } from '../../docs/js/sky/sky-model.js';

const readData = async (name) =>
  JSON.parse(await readFile(new URL(`../../docs/data/${name}`, import.meta.url), 'utf8'));
const catalog = {
  stars: await readData('stars.json'),
  constellations: await readData('constellations.json'),
};

/** Azimuth of Alnilam that night, from its J2000 coordinates and the sidereal time (2.10 h). */
const ORION_BELT_AZIMUTH_DEG = 119.7;

function createNight(isoDateTimeUtc) {
  const meeting = { isoDateTimeUtc, latitude: 46.05, longitude: 14.51 };
  return createSkyModel({ catalog, meeting, skyBodies: computeSkyBodies(meeting) });
}

test('a late autumn night over Ljubljana is best seen toward Orion, in the south-east', () => {
  const model = createNight('2023-11-25T20:50:00Z');
  const azimuth = chooseRestAzimuthDeg(model);
  assert.ok(Math.abs(azimuth - ORION_BELT_AZIMUTH_DEG) < 30, `azimuth ${azimuth}`);
  const names = chooseConstellations(model, azimuth).map(({ name }) => name);
  assert.ok(names.includes('Orion'));
  assert.ok(names.includes('Taurus'));
  assert.ok(names.length <= 5);
});

test('an empty catalog still gives a direction', () => {
  const model = createSkyModel({
    catalog: { stars: { positions: [], magnitudes: [], colorIndices: [] }, constellations: [] },
    meeting: { isoDateTimeUtc: '2023-11-25T20:50:00Z', latitude: 46.05, longitude: 14.51 },
    skyBodies: [],
  });
  assert.ok(Number.isFinite(chooseRestAzimuthDeg(model)));
  assert.deepEqual(chooseConstellations(model, 180), []);
});
