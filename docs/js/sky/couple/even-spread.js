const R2_STEP_U = 0.7548776662466927;
const R2_STEP_V = 0.5698402909980532;

/**
 * Point number `index` of the R2 sequence, which covers a square more evenly than random draws.
 * @param {number} index
 * @param {number} shift Start of the sequence, in [0, 1).
 * @returns {{ u: number, v: number }} Both in [0, 1).
 */
export function spreadOverSquare(index, shift) {
  return {
    u: (shift + (index + 1) * R2_STEP_U) % 1,
    v: (shift + (index + 1) * R2_STEP_V) % 1,
  };
}
