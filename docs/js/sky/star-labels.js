/**
 * Names beside the stars: real text that follows the sky.
 */
import { projectDirection } from './camera.js';

const LABEL_CLASS = 'sky-label';
const PLANET_CLASS = 'sky-label--planet';
/** Names leave before they touch the edges of the screen or the haze of the horizon. */
const EDGE_MARGIN = 20;
const LOWEST_ALTITUDE_SINE = 0.09;

function createLabel(text, isPlanet) {
  const element = document.createElement('span');
  element.className = isPlanet ? `${LABEL_CLASS} ${PLANET_CLASS}` : LABEL_CLASS;
  element.textContent = text;
  return element;
}

function isInsideScreen(x, y, labelWidth, { width, height }) {
  return (
    x > EDGE_MARGIN &&
    x + labelWidth < width - EDGE_MARGIN &&
    y > EDGE_MARGIN &&
    y < height - EDGE_MARGIN
  );
}

/**
 * Creates the names.
 * @param {Object} options
 * @param {HTMLElement} options.container
 * @param {Array<{ name: string, labelVector: number[] }>} options.constellations
 * @param {Array<{ name: string, vector: number[] }>} options.planets
 * @returns {{ layer: HTMLElement, place: (camera: object, turn: (vector: number[], output: Float32Array) => void) => void }}
 */
export function createStarLabels({ container, constellations, planets }) {
  const layer = document.createElement('div');
  layer.className = 'sky-labels';
  layer.setAttribute('aria-hidden', 'true');
  const labels = [
    ...constellations.map(({ name, labelVector }) => ({
      element: createLabel(name, false),
      vector: labelVector,
    })),
    ...planets.map(({ name, vector }) => ({ element: createLabel(name, true), vector })),
  ];
  layer.append(...labels.map(({ element }) => element));
  container.append(layer);
  /** Measured at the first frame: the stage has no layout while it is being prepared. */
  let widths = null;

  const direction = new Float32Array(3);
  const point = new Float32Array(3);

  return {
    /** Element whose opacity shows or hides every name. */
    layer,

    /**
     * Moves the names with the sky.
     * @param {object} camera
     * @param {(vector: number[], output: Float32Array) => void} turn Applies the rotation of the sky.
     */
    place(camera, turn) {
      widths ??= labels.map(({ element }) => element.offsetWidth);
      labels.forEach(({ element, vector }, index) => {
        turn(vector, direction);
        projectDirection(camera, direction, point);
        const [x, y, depth] = point;
        const isInView =
          depth > 0 &&
          direction[2] > LOWEST_ALTITUDE_SINE &&
          isInsideScreen(x, y, widths[index], camera);
        element.classList.toggle('is-in-view', isInView);
        element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      });
    },
  };
}
