/**
 * Draws the survey sheet of the drawn map on a canvas: coordinate grid, scale bar and north. Everything on it is true.
 */
import {
  GRID_STEPS_ARCSECONDS,
  firstGridLine,
  formatArcseconds,
  formatDistance,
  gridLineOpacity,
} from './survey.js';

const ARCSECONDS_PER_DEGREE = 3600;

const LINE_WIDTH_PX = 0.75;
const GRID_LINES_EACH_SIDE = 44;
const GRID_LEVEL_OPACITY = Object.freeze([0.42, 0.42, 0.42, 0.42, 0.24, 0.11]);

const ANNOTATION_FONT_SIZE_PX = 11;
const ANNOTATION_OPACITY = 0.66;
const ANNOTATION_MARGIN_PX = 28;
const ANNOTATION_MAX_HEADING_DEG = 5;
/** Labels sit on the lines of one grid level, one line in two. Arc seconds. */
const LABELLED_GRID_STEP = 10;
const LABEL_STEP = 20;
const LONGITUDE_LABEL_Y = 34;
const LABEL_LIFT_PX = 5;
const LABEL_BAND_PX = Object.freeze({ top: 70, bottom: 110 });
const LABEL_EDGE_CLEARANCE_PX = 64;

const SCALE_LENGTHS_METERS = Object.freeze([
  50, 100, 200, 500, 1000, 2000, 5000, 10_000, 100_000, 500_000, 1_000_000,
]);
const SCALE_MAX_LENGTH_PX = 120;
const SHEET_FOOT_PX = 48;
const SCALE_TICK_PX = 6;
const NORTH_LENGTH_PX = 30;
const NORTH_HEAD_PX = 7;

const HAZE_HEIGHT_RATIO = 0.6;

/** Annotations belong to the sheet read upright: they leave as soon as the view turns. */
function annotationOpacity(camera) {
  return Math.max(0, 1 - Math.abs(camera.heading) / ANNOTATION_MAX_HEADING_DEG);
}

/**
 * @param {Object} options
 * @param {CanvasRenderingContext2D} options.context
 * @param {ReturnType<import('./ground-projection.js').createGroundProjection>} options.projection
 * @param {ReturnType<import('./geography.js').createLocalFrame>} options.frame
 * @param {{ paper: string, ink: string, font: string }} options.palette
 * @returns {{ draw: (camera: Object, viewport: Object) => void }}
 */
export function createSurveyRenderer({ context, projection, frame, palette }) {
  const segment = { x1: 0, y1: 0, x2: 0, y2: 0 };
  const point = { x: 0, y: 0 };
  const origin = frame.toGeographic(0, 0);
  const levels = GRID_STEPS_ARCSECONDS.map((step, index) => createGridLevel(step, index));

  function createGridLevel(stepArcseconds, index) {
    const stepDegrees = stepArcseconds / ARCSECONDS_PER_DEGREE;
    const cell = frame.toGround(origin.latitude + stepDegrees, origin.longitude + stepDegrees);
    return {
      stepArcseconds,
      firstRow: 0,
      firstColumn: 0,
      corner: { east: 0, north: 0 },
      cell,
      lineZero: frame.toGround(0, 0),
      count: GRID_LINES_EACH_SIDE * 2 + 1,
      opacity: GRID_LEVEL_OPACITY[index],
    };
  }

  /** Centres a level on the camera, which may be countries away from the origin of the sheet. */
  function surroundCamera(level, { east, north }) {
    const { cell, lineZero, corner } = level;
    level.firstRow = firstGridLine(north - lineZero.north, cell.north, GRID_LINES_EACH_SIDE);
    level.firstColumn = firstGridLine(east - lineZero.east, cell.east, GRID_LINES_EACH_SIDE);
    corner.north = lineZero.north + level.firstRow * cell.north;
    corner.east = lineZero.east + level.firstColumn * cell.east;
  }

  function traceGroundSegment(eastA, northA, eastB, northB) {
    if (projection.projectSegment(eastA, northA, eastB, northB, segment)) {
      context.moveTo(segment.x1, segment.y1);
      context.lineTo(segment.x2, segment.y2);
    }
  }

  function drawGridLevel(level, pixelsPerMeter) {
    const opacity = level.opacity * gridLineOpacity(level.cell.east * pixelsPerMeter);
    if (opacity === 0) {
      return;
    }
    const { corner, cell, count } = level;
    const eastEnd = corner.east + cell.east * (count - 1);
    const northEnd = corner.north + cell.north * (count - 1);
    context.globalAlpha = opacity;
    context.beginPath();
    for (let line = 0; line < count; line += 1) {
      const north = corner.north + cell.north * line;
      const east = corner.east + cell.east * line;
      traceGroundSegment(corner.east, north, eastEnd, north);
      traceGroundSegment(east, corner.north, east, northEnd);
    }
    context.stroke();
  }

  /** Lets the far lines dissolve instead of piling up at the horizon. */
  function drawHaze(viewport) {
    const horizon = projection.horizonY();
    const hazeHeight = viewport.height * HAZE_HEIGHT_RATIO;
    if (horizon + hazeHeight <= 0) {
      return;
    }
    const gradient = context.createLinearGradient(0, horizon, 0, horizon + hazeHeight);
    gradient.addColorStop(0, palette.ink);
    gradient.addColorStop(1, palette.inkClear);
    context.globalAlpha = 1;
    context.fillStyle = gradient;
    context.fillRect(0, horizon - 1, viewport.width, hazeHeight + 1);
  }

  function drawLatitudes(level, viewport) {
    context.textAlign = 'left';
    for (let line = 0; line < level.count; line += 1) {
      const seconds = (level.firstRow + line) * level.stepArcseconds;
      const north = level.corner.north + level.cell.north * line;
      const isInBand =
        projection.projectPoint(0, north, 0, point) &&
        point.y > LABEL_BAND_PX.top &&
        point.y < viewport.height - LABEL_BAND_PX.bottom;
      if (isInBand && seconds % LABEL_STEP === 0) {
        context.fillText(formatArcseconds(seconds), ANNOTATION_MARGIN_PX, point.y - LABEL_LIFT_PX);
      }
    }
  }

  function drawLongitudes(level, viewport) {
    const pixelsPerMeter = projection.pixelsPerMeterAtRow(LONGITUDE_LABEL_Y);
    context.textAlign = 'center';
    for (let line = 0; line < level.count; line += 1) {
      const seconds = (level.firstColumn + line) * level.stepArcseconds;
      const x = viewport.width / 2 + (level.corner.east + level.cell.east * line) * pixelsPerMeter;
      const isInside =
        x > LABEL_EDGE_CLEARANCE_PX && x < viewport.width - LABEL_EDGE_CLEARANCE_PX;
      if (isInside && seconds % LABEL_STEP === 0) {
        context.fillText(formatArcseconds(seconds), x, LONGITUDE_LABEL_Y);
      }
    }
  }

  function drawScaleBar(viewport) {
    const y = viewport.height - SHEET_FOOT_PX;
    const pixelsPerMeter = projection.pixelsPerMeterAtRow(y);
    const fits = (meters) => meters * pixelsPerMeter <= SCALE_MAX_LENGTH_PX;
    const meters = SCALE_LENGTHS_METERS.findLast(fits) ?? SCALE_LENGTHS_METERS[0];
    const start = ANNOTATION_MARGIN_PX;
    const length = meters * pixelsPerMeter;
    context.beginPath();
    context.moveTo(start, y - SCALE_TICK_PX);
    context.lineTo(start, y);
    context.lineTo(start + length, y);
    context.lineTo(start + length, y - SCALE_TICK_PX);
    context.moveTo(start + length / 2, y - SCALE_TICK_PX / 2);
    context.lineTo(start + length / 2, y);
    context.stroke();
    context.textAlign = 'left';
    context.fillText(formatDistance(meters), start, y + ANNOTATION_FONT_SIZE_PX + LABEL_LIFT_PX);
  }

  function drawNorth(viewport) {
    const x = viewport.width - ANNOTATION_MARGIN_PX - NORTH_HEAD_PX;
    const foot = viewport.height - SHEET_FOOT_PX;
    const tip = foot - NORTH_LENGTH_PX;
    context.beginPath();
    context.moveTo(x, foot);
    context.lineTo(x, tip);
    context.lineTo(x - NORTH_HEAD_PX / 2, tip + NORTH_HEAD_PX * 1.5);
    context.stroke();
    context.textAlign = 'center';
    context.fillText('N', x, foot + ANNOTATION_FONT_SIZE_PX + LABEL_LIFT_PX);
  }

  function drawAnnotations(viewport, opacity) {
    const labelledLevel = levels.find((level) => level.stepArcseconds === LABELLED_GRID_STEP);
    const isGridReadable =
      labelledLevel.cell.east * projection.pixelsPerMeterAtRow(viewport.height / 2) >
      LABEL_EDGE_CLEARANCE_PX / 2;
    context.fillStyle = palette.paper;
    context.font = `${ANNOTATION_FONT_SIZE_PX}px ${palette.font}`;
    context.globalAlpha = ANNOTATION_OPACITY * opacity;
    if (isGridReadable) {
      drawLatitudes(labelledLevel, viewport);
      drawLongitudes(labelledLevel, viewport);
    }
    drawScaleBar(viewport);
    drawNorth(viewport);
  }

  return {
    /** Draws one frame. The projection must already be updated for this camera. */
    draw(camera, viewport) {
      context.globalAlpha = 1;
      context.fillStyle = palette.ink;
      context.fillRect(0, 0, viewport.width, viewport.height);
      context.strokeStyle = palette.paper;
      context.lineWidth = LINE_WIDTH_PX;

      const pixelsPerMeter = projection.pixelsPerMeterAtCenter(camera);
      levels.forEach((level) => {
        surroundCamera(level, camera);
        drawGridLevel(level, pixelsPerMeter);
      });
      drawHaze(viewport);

      const opacity = annotationOpacity(camera);
      if (opacity > 0) {
        drawAnnotations(viewport, opacity);
      }
    },
  };
}
