/**
 * The couple made of points: two figures that meet, dance one turn, hold each other and kiss.
 */
import { createBody, shareOut } from './figure.js';
import { HER_SHAPE, HIS_SHAPE } from './figure-shapes.js';
import { createLongHair } from './hair.js';
import { createPerformance } from './performance.js';
import { createRandom } from './random.js';
import { DURATION_MS } from './score.js';

const DEFAULT_POINT_COUNT = 7000;
const SEED = 4711;
/** Relative numbers of points: his body, her body, her long hair. */
const POINT_SHARES = [45, 40, 15];
const HIM = 0;
const HER = 1;

/**
 * @param {{ pointCount?: number }} [options] Total points for both figures.
 * @returns {{
 *   pointCount: number,
 *   durationMs: number,
 *   brightness: Float32Array,
 *   figureOf: Uint8Array,
 *   writePositions: (timeMs: number, out: Float32Array) => void
 * }} `durationMs` runs from the first pose to the end of the kiss hold. `brightness` holds a fixed
 *   weight in 0..1 per point, `figureOf` 0 for him and 1 for her. `writePositions` fills `out` with
 *   x, y, z per point, in metres: x to the viewer's right, y up, z toward the viewer, feet on y = 0,
 *   the couple centred on x = 0, z = 0. The time is clamped to [0, durationMs].
 */
export function createCoupleChoreography({ pointCount = DEFAULT_POINT_COUNT } = {}) {
  const random = createRandom(SEED);
  const { perform, him, her } = createPerformance();
  const [hisCount, herCount, hairCount] = shareOut(pointCount, POINT_SHARES);
  const hisBody = createBody(HIS_SHAPE, him.skeleton.proportions, hisCount, random);
  const herBody = createBody(HER_SHAPE, her.skeleton.proportions, herCount, random);
  const hair = createLongHair({
    shape: HER_SHAPE,
    skeleton: her.skeleton,
    performAt: perform,
    durationMs: DURATION_MS,
    pointCount: hairCount,
    random,
  });

  const brightness = Float32Array.from([
    ...hisBody.brightness,
    ...herBody.brightness,
    ...hair.brightness,
  ]);
  const figureOf = new Uint8Array(pointCount).fill(HIM, 0, hisCount).fill(HER, hisCount);

  function writePositions(timeMs, out) {
    const time = Math.min(DURATION_MS, Math.max(0, timeMs));
    perform(time);
    hisBody.skin.write(him.skeleton.frames, out, 0);
    herBody.skin.write(her.skeleton.frames, out, hisCount);
    hair.write(time, out, hisCount + herCount);
  }

  return { pointCount, durationMs: DURATION_MS, brightness, figureOf, writePositions };
}
