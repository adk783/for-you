/**
 * Deterministic randomness: the same seed always draws the same sky.
 */
import { mix, smoothstep } from './easing.js';

const UINT32_RANGE = 2 ** 32;
/** Large odd constants that spread neighbouring lattice cells over the whole integer range. */
const HASH_PRIMES = [0x27d4eb2d, 0x165667b1, 0x9e3779b1];
const HASH_FINALIZER = 0x85ebca6b;
const OCTAVE_FREQUENCY = 2.03;
const OCTAVE_GAIN = 0.5;

/**
 * Creates a random number generator (mulberry32).
 * @param {number} seed Integer.
 * @returns {() => number} Numbers in [0, 1).
 */
export function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / UINT32_RANGE;
  };
}

function hashCell(x, y, z, seed) {
  let hash =
    seed ^
    Math.imul(x, HASH_PRIMES[0]) ^
    Math.imul(y, HASH_PRIMES[1]) ^
    Math.imul(z, HASH_PRIMES[2]);
  hash = Math.imul(hash ^ (hash >>> 15), HASH_FINALIZER);
  return ((hash ^ (hash >>> 13)) >>> 0) / UINT32_RANGE;
}

function valueNoise(x, y, z, seed) {
  const cellX = Math.floor(x);
  const cellY = Math.floor(y);
  const cellZ = Math.floor(z);
  const blendX = smoothstep(0, 1, x - cellX);
  const blendY = smoothstep(0, 1, y - cellY);
  const blendZ = smoothstep(0, 1, z - cellZ);
  const edge = (offsetY, offsetZ) =>
    mix(
      hashCell(cellX, cellY + offsetY, cellZ + offsetZ, seed),
      hashCell(cellX + 1, cellY + offsetY, cellZ + offsetZ, seed),
      blendX,
    );
  return mix(mix(edge(0, 0), edge(1, 0), blendY), mix(edge(0, 1), edge(1, 1), blendY), blendZ);
}

/**
 * Creates a smooth cloud-like noise.
 * @param {{ seed: number, octaves: number }} options
 * @returns {(x: number, y: number, z: number) => number} Values in [0, 1].
 */
export function createFractalNoise({ seed, octaves }) {
  return (x, y, z) => {
    let sum = 0;
    let gain = 1;
    let totalGain = 0;
    let frequency = 1;
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += gain * valueNoise(x * frequency, y * frequency, z * frequency, seed + octave);
      totalGain += gain;
      gain *= OCTAVE_GAIN;
      frequency *= OCTAVE_FREQUENCY;
    }
    return sum / totalGain;
  };
}
