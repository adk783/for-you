/**
 * Grouping of photo positions into places. Pure logic.
 */

/** A photo joins a place when it was taken within this distance of the place's center. */
export const CLUSTER_RADIUS_METERS = 120;

const EARTH_RADIUS_METERS = 6_371_000;
const DEGREES_TO_RADIANS = Math.PI / 180;

/**
 * Great-circle distance between two positions.
 * @param {{ latitude: number, longitude: number }} from
 * @param {{ latitude: number, longitude: number }} to
 * @returns {number} Distance in meters.
 */
export function haversineMeters(from, to) {
  const fromLatitude = from.latitude * DEGREES_TO_RADIANS;
  const toLatitude = to.latitude * DEGREES_TO_RADIANS;
  const halfLatitudeDelta = (toLatitude - fromLatitude) / 2;
  const halfLongitudeDelta = ((to.longitude - from.longitude) * DEGREES_TO_RADIANS) / 2;
  const halfChordSquared =
    Math.sin(halfLatitudeDelta) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(halfLongitudeDelta) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(Math.min(1, halfChordSquared)));
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function findNearestCluster(clusters, item) {
  const candidates = clusters
    .map((cluster) => ({ cluster, distance: haversineMeters(cluster, item) }))
    .filter(({ distance }) => distance <= CLUSTER_RADIUS_METERS)
    .sort((left, right) => left.distance - right.distance);
  return candidates[0]?.cluster;
}

function addToCluster(cluster, item) {
  cluster.items.push(item);
  cluster.latitude = average(cluster.items.map(({ latitude }) => latitude));
  cluster.longitude = average(cluster.items.map(({ longitude }) => longitude));
}

/**
 * Groups positioned items, each joining the nearest center within CLUSTER_RADIUS_METERS.
 * Comparing with centers, not neighbours, keeps a walk from merging into a single place.
 *
 * @template {{ latitude: number, longitude: number }} T
 * @param {T[]} items In the order clusters should be created.
 * @returns {Array<{ latitude: number, longitude: number, items: T[] }>} Centers with their items.
 */
export function clusterByDistance(items) {
  const clusters = [];
  for (const item of items) {
    const nearestCluster = findNearestCluster(clusters, item);
    if (nearestCluster === undefined) {
      clusters.push({ latitude: item.latitude, longitude: item.longitude, items: [item] });
    } else {
      addToCluster(nearestCluster, item);
    }
  }
  return clusters;
}
