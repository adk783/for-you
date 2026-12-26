import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createCameraPresets } from '../../docs/js/map/camera-presets.js';
import { createLocalFrame } from '../../docs/js/map/geography.js';
import { createGroundProjection } from '../../docs/js/map/ground-projection.js';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

function place(latitude, longitude) {
  return { latitude, longitude, altitudeMeters: 320 };
}

const PLACES = [
  place(46.0514, 14.5060),
  place(46.0507, 14.5011),
  place(46.0517, 14.5162),
  place(46.0471, 14.5087),
];

function angleBetween(from, to) {
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

function projectAll(places, camera, viewport) {
  const frame = createLocalFrame(camera);
  const projection = createGroundProjection();
  projection.update({ east: 0, north: 0, up: 0, ...camera }, viewport);
  return places.map(({ latitude, longitude }) => {
    const ground = frame.toGround(latitude, longitude);
    const point = { x: 0, y: 0 };
    projection.projectPoint(ground.east, ground.north, 0, point);
    return point;
  });
}

/** The view from above that shows two places at once. */
function viewAbove(from, to, viewport) {
  return createCameraPresets([from, to], viewport).routeBetween(from, to, 1)[0];
}

const PAIRS = {
  'one city': [PLACES[1], PLACES[2]],
  'one country': [place(46.0461, 14.4896), place(46.5547, 15.6459)],
  'one continent': [place(59.9, 10.8), place(46.1, 14.5)],
};

for (const [name, viewport] of Object.entries({ PHONE, DESKTOP })) {
  for (const [area, pair] of Object.entries(PAIRS)) {
    test(`the view between two places of ${area} shows both inside the margins (${name})`, () => {
      for (const point of projectAll(pair, viewAbove(...pair, viewport), viewport)) {
        assert.ok(point.x >= 30 && point.x <= viewport.width - 30, `x ${point.x}`);
        assert.ok(point.y >= 130 && point.y <= viewport.height - 90, `y ${point.y}`);
      }
    });
  }
}

test('a place can be seen from its own distance', () => {
  const far = { ...place(52.2, 19.3), viewRangeMeters: 1_500_000 };
  const presets = createCameraPresets([PLACES[0], far], PHONE);
  assert.equal(presets.forPlace(far, 1).range, 1_500_000);
});

test('a place is seen from close enough for its building to fill the screen', () => {
  const { range } = createCameraPresets(PLACES, PHONE).forPlace(PLACES[0], 0);
  assert.ok(range >= 150 && range <= 220, `range ${range}`);
});

test('the dive starts in low orbit for places of one country, higher for a continent', () => {
  const country = PAIRS['one country'];
  const continent = PAIRS['one continent'];
  const rangeOf = (places) => createCameraPresets(places, PHONE).diveStart.range;
  assert.ok(rangeOf(country) > viewAbove(...country, PHONE).range);
  assert.ok(rangeOf(country) <= 1_200_000);
  assert.ok(rangeOf(continent) > viewAbove(...continent, PHONE).range);
});

test('between two places of one city the camera also steps back before it zooms in', () => {
  const presets = createCameraPresets(PLACES, PHONE);
  const [above, arrival, ...rest] = presets.routeBetween(PLACES[0], PLACES[1], 1);
  assert.deepEqual(rest, []);
  assert.deepEqual(arrival, presets.forPlace(PLACES[1], 1));
  assert.ok(above.range > arrival.range * 3);
});

test('between two cities the camera first rises until it sees both', () => {
  const ljubljana = place(46.0461, 14.4896);
  const maribor = place(46.5547, 15.6459);
  const presets = createCameraPresets([ljubljana, maribor], PHONE);
  const [above, arrival, ...rest] = presets.routeBetween(ljubljana, maribor, 1);
  assert.deepEqual(rest, []);
  assert.deepEqual(arrival, presets.forPlace(maribor, 1));
  assert.ok(above.range > arrival.range * 10);
  for (const point of projectAll([ljubljana, maribor], above, PHONE)) {
    assert.ok(point.x >= 30 && point.x <= PHONE.width - 30, `x ${point.x}`);
    assert.ok(point.y >= 130 && point.y <= PHONE.height - 90, `y ${point.y}`);
  }
});

test('a single place still gives a dive from above, not an infinite zoom', () => {
  const { diveStart } = createCameraPresets([PLACES[0]], PHONE);
  assert.ok(diveStart.range >= 3000);
  assert.equal(diveStart.latitude, PLACES[0].latitude);
});

test('the dive starts straight down, over the middle of the places', () => {
  const [from, to] = PAIRS['one continent'];
  const { diveStart } = createCameraPresets([from, to], PHONE);
  assert.equal(diveStart.tilt, 0);
  assert.equal(diveStart.latitude, (from.latitude + to.latitude) / 2);
});

test('a place camera looks at the place, at its own altitude, close and tilted', () => {
  const presets = createCameraPresets(PLACES, PHONE);
  const camera = presets.forPlace(PLACES[2], 2);
  assert.equal(camera.latitude, PLACES[2].latitude);
  assert.equal(camera.altitude, 320);
  assert.ok(camera.range < presets.diveStart.range);
  assert.ok(camera.tilt >= 45 && camera.tilt < 90);
});

test('chapters at one address turn around it by a clearly visible angle', () => {
  const room = () => place(46.0461, 14.4896);
  const places = [PLACES[0], room(), room(), room(), place(46.5547, 15.6459), room()];
  const presets = createCameraPresets(places, PHONE);
  const cameras = places.map((shown, index) => presets.forPlace(shown, index));
  for (const index of [2, 3]) {
    const turn = Math.abs(angleBetween(cameras[index - 1].heading, cameras[index].heading));
    assert.ok(turn >= 60 && turn <= 120, `turn ${turn}`);
    assert.deepEqual(
      { ...cameras[index], heading: 0 },
      { ...cameras[index - 1], heading: 0 },
    );
    assert.deepEqual(presets.routeBetween(places[index - 1], places[index], index), [cameras[index]]);
  }
  assert.ok(cameras.every(({ heading }) => heading > -180 && heading <= 180));
});

test('a place seen again after another city keeps a normal arrival', () => {
  const places = [place(46.0461, 14.4896), place(46.5547, 15.6459), place(46.0461, 14.4896)];
  const alone = createCameraPresets([PLACES[0], PLACES[1], PLACES[2]], PHONE);
  const presets = createCameraPresets(places, PHONE);
  assert.equal(presets.forPlace(places[2], 2).heading, alone.forPlace(PLACES[2], 2).heading);
  assert.equal(presets.routeBetween(places[1], places[2], 2).length, 2);
});

test('only places a few steps apart are the same spot', () => {
  const room = place(46.0461, 14.4896);
  const legCount = (other) =>
    createCameraPresets([room, other], PHONE).routeBetween(room, other, 1).length;
  assert.equal(legCount(place(46.0461, 14.4896)), 1);
  assert.equal(legCount(place(46.0462, 14.4897)), 1);
  assert.equal(legCount(place(46.0471, 14.4896)), 2);
});

test('without a closing view, the last view steps back from the place without turning', () => {
  const presets = createCameraPresets(PLACES, PHONE);
  const close = presets.forPlace(PLACES[3], 3);
  const farther = presets.closingFor(PLACES[3], 3);
  assert.ok(farther.range >= close.range * 3);
  assert.deepEqual({ ...farther, range: 0 }, { ...close, range: 0 });
});

test('the last view is the one the place asks for, around the same point', () => {
  const closingView = { rangeMeters: 75, tiltDegrees: 70, headingDegrees: 352 };
  const last = { ...PLACES[3], closingView };
  const presets = createCameraPresets([...PLACES.slice(0, 3), last], PHONE);
  const close = presets.forPlace(last, 3);
  const closing = presets.closingFor(last, 3);
  assert.deepEqual(
    { range: closing.range, tilt: closing.tilt, heading: closing.heading },
    { range: 75, tilt: 70, heading: 352 },
  );
  assert.deepEqual(
    [closing.latitude, closing.longitude, closing.altitude],
    [close.latitude, close.longitude, close.altitude],
  );
});
