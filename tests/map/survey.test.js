import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  firstGridLine,
  formatArcseconds,
  formatDistance,
  gridLineOpacity,
} from '../../docs/js/map/survey.js';

test('distances read like a surveyor wrote them', () => {
  assert.equal(formatDistance(364), '360 m');
  assert.equal(formatDistance(1140), '1.1 km');
  assert.equal(formatDistance(996), '1.0 km');
  assert.equal(formatDistance(500_000), '500 km');
});

test('arc seconds are written as degrees, minutes, seconds', () => {
  assert.equal(formatArcseconds(49 * 3600 + 44 * 60 + 50), '49°44′50″');
  assert.equal(formatArcseconds(13 * 3600 + 5), '13°00′05″');
});

test('grid lines appear only once they are far enough apart on screen', () => {
  assert.equal(gridLineOpacity(5), 0);
  assert.equal(gridLineOpacity(500), 1);
  assert.ok(gridLineOpacity(40) > 0 && gridLineOpacity(40) < 1);
});

test('the grid follows the camera, on whole multiples of its step', () => {
  assert.equal(firstGridLine(1003, 10, 4), 96);
  assert.equal(firstGridLine(-1003, 10, 4), -104);
});
