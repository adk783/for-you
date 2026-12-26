import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseHexColor, starColor, starLight } from '../../docs/js/sky/star-style.js';

test('a brighter star is never smaller, dimmer or less glowing', () => {
  let previous = starLight(-4);
  for (let magnitude = -3.5; magnitude <= 7; magnitude += 0.5) {
    const light = starLight(magnitude);
    assert.ok(light.coreRadius <= previous.coreRadius);
    assert.ok(light.intensity <= previous.intensity);
    assert.ok(light.haloRadius <= previous.haloRadius);
    previous = light;
  }
});

test('only the brightest stars glow', () => {
  assert.ok(starLight(0).haloRadius > 0);
  assert.equal(starLight(3.5).haloRadius, 0);
  assert.equal(starLight(6).haloRadius, 0);
});

test('a planet does not become a blob', () => {
  assert.deepEqual(starLight(-4.4), starLight(-2.8));
});

test('hot stars lean to blue, cool stars to amber, and none is saturated', () => {
  const [hotRed, , hotBlue] = starColor(-0.2);
  const [coolRed, , coolBlue] = starColor(1.6);
  assert.ok(hotBlue > hotRed);
  assert.ok(coolRed > coolBlue);
  for (const colorIndex of [-1, -0.3, 0, 0.5, 1, 2, 5]) {
    const color = starColor(colorIndex);
    assert.ok(Math.max(...color) <= 1);
    assert.ok(Math.min(...color) > 0.5 * Math.max(...color));
  }
});

test('reads a design token colour', () => {
  assert.deepEqual(parseHexColor('#ff0033'), [1, 0, 0.2]);
});
