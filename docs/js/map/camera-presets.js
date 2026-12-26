/**
 * Where the camera stands at each moment of the visit. Pure logic, shared by both maps.
 *
 * @typedef {Object} MapCamera
 * @property {number} latitude   Point the camera looks at.
 * @property {number} longitude
 * @property {number} altitude   Absolute altitude of that point, metres.
 * @property {number} range      Distance from that point to the eye, metres.
 * @property {number} tilt       0 looks straight down, 90 at the horizon.
 * @property {number} heading    Degrees clockwise from north.
 */
import { createLocalFrame } from './geography.js';
import { createGroundProjection } from './ground-projection.js';

const OVERVIEW_TILT_DEG = 48;
const OVERVIEW_MIN_RANGE_METERS = 700;
/** Far enough to hold places spread over a continent. */
const OVERVIEW_MAX_RANGE_METERS = 9_000_000;
const OVERVIEW_RANGE_STEP = 1.04;
/** Free space around the places. */
const OVERVIEW_MARGIN_PX = Object.freeze({ top: 170, side: 44, bottom: 130 });

const DIVE_RANGE_RATIO = 5;
/** Above this the planet no longer fills the screen and the dive starts in empty space. */
const DIVE_MAX_RANGE_METERS = 1_200_000;
/** The dive always starts above the overview, even when the overview is already very high. */
const DIVE_MIN_RANGE_RATIO = 1.6;
const DIVE_START_HEADING_DEG = -28;

/** Close enough for one building to fill a good part of a phone. */
const PLACE_RANGE_METERS = 180;
const PLACE_TILT_DEG = 62;
/** Each place is approached from its own angle, so no two arrivals look the same. */
const PLACE_HEADINGS_DEG = Object.freeze([-22, 34, 16, -10, 24, -36]);

/** Closer than this, two places are one address: the camera turns around it instead of flying. */
const SAME_SPOT_MAX_METERS = 30;
/** Turn between two chapters of one address: clearly another side of the same building. */
const SAME_SPOT_TURN_DEG = 100;
const FULL_TURN_DEG = 360;
const HALF_TURN_DEG = 180;

/** At the end, the camera leaves the building until the place around it shows. */
const STEP_BACK_RATIO = 3;

/** Vertical field of view of the 3D map, in degrees: the default of Maps, set on purpose. */
export const MAP_FIELD_OF_VIEW_DEG = 35;

function middle(values) {
  return (Math.min(...values) + Math.max(...values)) / 2;
}

function average(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function fitsInsideMargins(point, { width, height }) {
  const { top, side, bottom } = OVERVIEW_MARGIN_PX;
  return (
    point.x >= side && point.x <= width - side && point.y >= top && point.y <= height - bottom
  );
}

/** Moves back step by step until every place is inside the margins. */
function findRangeShowingAll(groundPoints, viewport) {
  const projection = createGroundProjection();
  const camera = { east: 0, north: 0, up: 0, heading: 0, tilt: OVERVIEW_TILT_DEG, range: 0 };
  const point = { x: 0, y: 0 };
  const isVisible = ({ east, north }) =>
    projection.projectPoint(east, north, 0, point) && fitsInsideMargins(point, viewport);

  let range = OVERVIEW_MIN_RANGE_METERS;
  while (range < OVERVIEW_MAX_RANGE_METERS) {
    camera.range = range;
    projection.update(camera, viewport);
    if (groundPoints.every(isVisible)) {
      return range;
    }
    range *= OVERVIEW_RANGE_STEP;
  }
  return OVERVIEW_MAX_RANGE_METERS;
}

function createOverview(places, viewport) {
  const center = {
    latitude: middle(places.map((place) => place.latitude)),
    longitude: middle(places.map((place) => place.longitude)),
  };
  const frame = createLocalFrame(center);
  const groundPoints = places.map((place) => frame.toGround(place.latitude, place.longitude));
  return {
    ...center,
    altitude: average(places.map((place) => place.altitudeMeters)),
    range: findRangeShowingAll(groundPoints, viewport),
    tilt: OVERVIEW_TILT_DEG,
    heading: 0,
  };
}

/** Same view from further away: the camera steps back without turning. */
function steppingBackFrom(camera) {
  return { ...camera, range: camera.range * STEP_BACK_RATIO };
}

function distanceBetween(from, to) {
  const { east, north } = createLocalFrame(from).toGround(to.latitude, to.longitude);
  return Math.hypot(east, north);
}

/** Tells whether two places are one address. */
function isSameSpot(from, to) {
  return distanceBetween(from, to) <= SAME_SPOT_MAX_METERS;
}

/** Brings a heading back between -180 (excluded) and 180 degrees. */
function normalizeHeading(heading) {
  const turn = ((heading % FULL_TURN_DEG) + FULL_TURN_DEG) % FULL_TURN_DEG;
  return turn > HALF_TURN_DEG ? turn - FULL_TURN_DEG : turn;
}

/** Heading over each place. A place at the address of the one before it continues its turn. */
function chooseHeadings(places) {
  const headings = [];
  for (const [index, place] of places.entries()) {
    const isNextChapter = index > 0 && isSameSpot(places[index - 1], place);
    headings.push(
      isNextChapter
        ? normalizeHeading(headings[index - 1] + SAME_SPOT_TURN_DEG)
        : PLACE_HEADINGS_DEG[index % PLACE_HEADINGS_DEG.length],
    );
  }
  return headings;
}

/**
 * Computes every camera of the visit.
 * @param {Array<{ latitude: number, longitude: number, altitudeMeters: number }>} places All places,
 *   in the order of the visit, the meeting place included.
 * @param {{ width: number, height: number }} viewport
 * @returns {{
 *   diveStart: MapCamera,
 *   forPlace: (place: Object, index: number) => MapCamera,
 *   routeBetween: (from: Object, to: Object, toIndex: number) => MapCamera[],
 *   closingFor: (place: Object, index: number) => MapCamera,
 * }}
 */
export function createCameraPresets(places, viewport) {
  const overview = createOverview(places, viewport);
  const diveStart = {
    ...overview,
    range: Math.max(
      overview.range * DIVE_MIN_RANGE_RATIO,
      Math.min(overview.range * DIVE_RANGE_RATIO, DIVE_MAX_RANGE_METERS),
    ),
    tilt: 0,
    heading: DIVE_START_HEADING_DEG,
  };
  const headings = chooseHeadings(places);
  /** Camera over a place, given with its rank in the visit. Always the same for a given rank. */
  const forPlace = (place, index) => ({
    latitude: place.latitude,
    longitude: place.longitude,
    altitude: place.altitudeMeters,
    range: place.viewRangeMeters ?? PLACE_RANGE_METERS,
    tilt: PLACE_TILT_DEG,
    heading: headings[index],
  });
  /** Cameras to fly through, in order: up until both places show, then down onto the next one. */
  const routeBetween = (from, to, toIndex) => {
    const arrival = forPlace(to, toIndex);
    return isSameSpot(from, to) ? [arrival] : [createOverview([from, to], viewport), arrival];
  };
  /** Last still view of the visit: the one the place asks for, or the same view from further. */
  const closingFor = (place, index) => {
    const close = forPlace(place, index);
    const view = place.closingView ?? null;
    if (view === null) {
      return steppingBackFrom(close);
    }
    return {
      ...close,
      range: view.rangeMeters,
      tilt: view.tiltDegrees,
      heading: view.headingDegrees,
    };
  };
  return { diveStart, forPlace, routeBetween, closingFor };
}
