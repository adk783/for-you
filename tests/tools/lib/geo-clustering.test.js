import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CLUSTER_RADIUS_METERS,
  clusterByDistance,
  haversineMeters,
} from '../../../tools/lib/geo-clustering.mjs';

const ORIGIN = { latitude: 46.0514, longitude: 14.506 };
const METERS_PER_DEGREE_OF_LATITUDE = 111_195;

function northOfOrigin(meters) {
  return { ...ORIGIN, latitude: ORIGIN.latitude + meters / METERS_PER_DEGREE_OF_LATITUDE };
}

test('haversineMeters is zero for identical points', () => {
  assert.equal(haversineMeters(ORIGIN, ORIGIN), 0);
});

test('haversineMeters matches a known distance (Oslo to Copenhagen, 483.3 km)', () => {
  const oslo = { latitude: 59.9139, longitude: 10.7522 };
  const copenhagen = { latitude: 55.6761, longitude: 12.5683 };
  assert.ok(Math.abs(haversineMeters(oslo, copenhagen) - 483_309) < 500);
});

test('haversineMeters is short across the 180 degree meridian', () => {
  const west = { latitude: 0, longitude: 179.999 };
  const east = { latitude: 0, longitude: -179.999 };
  assert.ok(haversineMeters(west, east) < 250);
});

test('groups close photos and separates distant ones, keeping input order', () => {
  const photos = [
    { file: 'a', ...northOfOrigin(0) },
    { file: 'b', ...northOfOrigin(1000) },
    { file: 'c', ...northOfOrigin(40) },
    { file: 'd', ...northOfOrigin(1030) },
  ];
  const clusters = clusterByDistance(photos);
  assert.deepEqual(
    clusters.map((cluster) => cluster.items.map((photo) => photo.file)),
    [['a', 'c'], ['b', 'd']],
  );
});

test('places the cluster at the average of its photos', () => {
  const [cluster] = clusterByDistance([northOfOrigin(0), northOfOrigin(60)]);
  assert.ok(haversineMeters(cluster, northOfOrigin(30)) < 0.5);
});

test('does not chain a whole walk into one place', () => {
  const stepMeters = CLUSTER_RADIUS_METERS * 0.8;
  const walk = Array.from({ length: 12 }, (_, index) => northOfOrigin(index * stepMeters));
  assert.ok(clusterByDistance(walk).length > 2);
});

test('returns no cluster for no photo', () => {
  assert.deepEqual(clusterByDistance([]), []);
});
