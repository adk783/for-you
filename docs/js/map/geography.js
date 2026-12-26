/** Small-area geography: a flat local frame in metres around a point. Accurate over a city. */

const METERS_PER_DEGREE_LATITUDE = 111_320;

/** Degrees to radians factor. */
export const RADIANS_PER_DEGREE = Math.PI / 180;

/**
 * Creates a frame whose origin is a geographic point, with east and north in metres.
 * @param {{ latitude: number, longitude: number }} origin
 * @returns {{
 *   toGround: (latitude: number, longitude: number) => { east: number, north: number },
 *   toGeographic: (east: number, north: number) => { latitude: number, longitude: number },
 * }}
 */
export function createLocalFrame(origin) {
  const metersPerDegreeLongitude =
    METERS_PER_DEGREE_LATITUDE * Math.cos(origin.latitude * RADIANS_PER_DEGREE);
  return {
    toGround: (latitude, longitude) => ({
      east: (longitude - origin.longitude) * metersPerDegreeLongitude,
      north: (latitude - origin.latitude) * METERS_PER_DEGREE_LATITUDE,
    }),
    toGeographic: (east, north) => ({
      latitude: origin.latitude + north / METERS_PER_DEGREE_LATITUDE,
      longitude: origin.longitude + east / metersPerDegreeLongitude,
    }),
  };
}
