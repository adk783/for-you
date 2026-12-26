/**
 * Spreads points evenly over a surface given by two parameters, denser where asked.
 */

import { spreadOverSquare } from './even-spread.js';

const ROWS = 56;
const COLUMNS = 40;
const FULL_TURN = 2 * Math.PI;
/**
 * @typedef {object} Surface
 * @property {number} from First value of the lengthwise parameter.
 * @property {number} to
 * @property {(at: number, angle: number, out: number[]) => void} place Writes the point (x, y, z)
 *   found at `at` along the surface and `angle` around it (radians, 0 in front, growing to +x).
 * @property {(at: number, angle: number) => number} density Relative number of points per area.
 */

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function findCell(cumulated, offset, count, wanted) {
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cumulated[offset + middle] < wanted) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const before = low === 0 ? 0 : cumulated[offset + low - 1];
  const size = cumulated[offset + low] - before;
  return low + (size > 0 ? (wanted - before) / size : 0);
}

/**
 * @param {Surface} surface
 * @returns {{ weight: number, sample: (index: number, shift: number) => { at: number, angle: number } }}
 *   `weight` is the area times the density. `sample` gives the parameters of the point number `index`.
 */
export function createSurfaceSampler(surface) {
  const rowStep = (surface.to - surface.from) / ROWS;
  const columnStep = FULL_TURN / COLUMNS;
  const rowTotals = new Float64Array(ROWS);
  const cellTotals = new Float64Array(ROWS * COLUMNS);
  const corner = [0, 0, 0];
  const lengthwise = [0, 0, 0];
  const around = [0, 0, 0];
  let weight = 0;

  for (let row = 0; row < ROWS; row += 1) {
    const at = surface.from + row * rowStep;
    let rowWeight = 0;
    for (let column = 0; column < COLUMNS; column += 1) {
      const angle = column * columnStep - Math.PI;
      surface.place(at, angle, corner);
      surface.place(at + rowStep, angle, lengthwise);
      surface.place(at, angle + columnStep, around);
      const area = distance(corner, lengthwise) * distance(corner, around);
      rowWeight += area * surface.density(at + rowStep / 2, angle + columnStep / 2);
      cellTotals[row * COLUMNS + column] = rowWeight;
    }
    weight += rowWeight;
    rowTotals[row] = weight;
  }

  function sample(index, shift) {
    const { u, v } = spreadOverSquare(index, shift);
    const row = findCell(rowTotals, 0, ROWS, u * weight);
    const offset = Math.min(ROWS - 1, Math.floor(row)) * COLUMNS;
    const column = findCell(cellTotals, offset, COLUMNS, v * cellTotals[offset + COLUMNS - 1]);
    return { at: surface.from + row * rowStep, angle: column * columnStep - Math.PI };
  }

  return { weight, sample };
}
