/**
 * Framing of a still photograph that fills the viewport, and of the two people who stand in it.
 */
const RADIANS_PER_DEGREE = Math.PI / 180;

/** Offset of one side of the image so that a point keeps its fraction of the frame. */
function offsetKeeping(fraction, imageSize, viewportSize) {
  return fraction * (viewportSize - imageSize);
}

/**
 * Fits a photograph over a viewport, cropping what does not fit. The spot where the two people
 * stand keeps the place it has in the photograph, so the crop never loses them. The camera of the
 * part left visible is worked out from the camera of the whole photograph.
 *
 * @param {{ width: number, height: number, feet: { x: number, y: number },
 *   figureHeightShare: number, tiltDegrees: number, fieldOfViewDegrees: number }} still
 *   Size in pixels, then the framing fields of the content (see readStillFraming()).
 * @param {{ width: number, height: number }} viewport In CSS pixels.
 * @returns {{
 *   box: { left: number, top: number, width: number, height: number },
 *   groundView: { tiltDegrees: number, fieldOfViewDegrees: number,
 *     feet: { x: number, y: number }, figureHeightShare: number },
 * }} The box of the whole image in the viewport, and the ground as the viewport shows it: feet as
 *   fractions of the viewport, figure height as a share of its height, vertical field of view.
 */
export function fitStill(still, viewport) {
  const scale = Math.max(viewport.width / still.width, viewport.height / still.height);
  const width = still.width * scale;
  const height = still.height * scale;
  const left = offsetKeeping(still.feet.x, width, viewport.width);
  const top = offsetKeeping(still.feet.y, height, viewport.height);

  const focalLength = height / 2 / Math.tan((still.fieldOfViewDegrees / 2) * RADIANS_PER_DEGREE);
  const halfBand = viewport.height / 2;
  /** How far under the middle of the photograph the middle of the visible band is. */
  const bandDrop = halfBand - top - height / 2;
  const angleTo = (offset) => Math.atan(offset / focalLength) / RADIANS_PER_DEGREE;

  return {
    box: { left, top, width, height },
    groundView: {
      tiltDegrees: still.tiltDegrees - angleTo(bandDrop),
      fieldOfViewDegrees: angleTo(bandDrop + halfBand) - angleTo(bandDrop - halfBand),
      feet: { ...still.feet },
      figureHeightShare: (still.figureHeightShare * height) / viewport.height,
    },
  };
}
