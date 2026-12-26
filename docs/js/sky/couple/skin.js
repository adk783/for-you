/**
 * Points that follow the bones: each one keeps its place in the frame of one or two bones.
 */
import { FRAME_STRIDE } from './frames.js';

/**
 * @param {number[][]} origins Rest position of every bone.
 * @param {{ position: number[], first: number, second: number, secondWeight: number }[]} points
 */
export function createSkin(origins, points) {
  const count = points.length;
  const firstFrames = Uint16Array.from(points, ({ first }) => first * FRAME_STRIDE);
  const secondFrames = Uint16Array.from(points, ({ second }) => second * FRAME_STRIDE);
  const secondWeights = Float32Array.from(points, ({ secondWeight }) => secondWeight);
  const toLocal = (boneName) =>
    Float32Array.from(
      points.flatMap((point) =>
        point.position.map((value, axis) => value - origins[point[boneName]][axis]),
      ),
    );
  const firstLocals = toLocal('first');
  const secondLocals = toLocal('second');

  /** Writes the points at the start of `out`, from the number `firstPoint` on. */
  function write(frames, out, firstPoint) {
    for (let index = 0; index < count; index += 1) {
      const at = index * 3;
      const target = (firstPoint + index) * 3;
      const a = firstFrames[index];
      const ax = firstLocals[at];
      const ay = firstLocals[at + 1];
      const az = firstLocals[at + 2];
      let x = frames[a] * ax + frames[a + 3] * ay + frames[a + 6] * az + frames[a + 9];
      let y = frames[a + 1] * ax + frames[a + 4] * ay + frames[a + 7] * az + frames[a + 10];
      let z = frames[a + 2] * ax + frames[a + 5] * ay + frames[a + 8] * az + frames[a + 11];
      const weight = secondWeights[index];
      if (weight > 0) {
        const b = secondFrames[index];
        const bx = secondLocals[at];
        const by = secondLocals[at + 1];
        const bz = secondLocals[at + 2];
        x += (frames[b] * bx + frames[b + 3] * by + frames[b + 6] * bz + frames[b + 9] - x) * weight;
        y +=
          (frames[b + 1] * bx + frames[b + 4] * by + frames[b + 7] * bz + frames[b + 10] - y) * weight;
        z +=
          (frames[b + 2] * bx + frames[b + 5] * by + frames[b + 8] * bz + frames[b + 11] - z) * weight;
      }
      out[target] = x;
      out[target + 1] = y;
      out[target + 2] = z;
    }
  }

  return { count, write };
}
