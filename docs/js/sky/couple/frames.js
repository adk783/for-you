/**
 * Bone frames. A set of frames is one flat Float64Array with 12 numbers per bone: the X axis (toward
 * the left hand of the figure), the Y axis (up), the Z axis (forward), then the origin, all in metres
 * in world space. Nothing here allocates: results go to the arrays given by the caller.
 */

export const FRAME_STRIDE = 12;
const ORIGIN = 9;

export const createFrames = (count) => new Float64Array(count * FRAME_STRIDE);

/** Scales a vector to length 1, in place. */
export function normalize(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  vector[0] /= length;
  vector[1] /= length;
  vector[2] /= length;
}

/** Moves a vector toward another one, in place. */
export function blendToward(vector, target, weight) {
  vector[0] += (target[0] - vector[0]) * weight;
  vector[1] += (target[1] - vector[1]) * weight;
  vector[2] += (target[2] - vector[2]) * weight;
}

/**
 * Orients a frame. Angles in radians: yaw 0 faces the viewer and grows toward the viewer's right,
 * a positive pitch leans forward, a positive roll leans to the figure's own right.
 */
export function setFrameAngles(frames, bone, yaw, pitch, roll) {
  const at = bone * FRAME_STRIDE;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const cosRoll = Math.cos(roll);
  const sinRoll = Math.sin(roll);
  frames[at] = cosRoll * cosYaw + sinPitch * sinRoll * sinYaw;
  frames[at + 1] = cosPitch * sinRoll;
  frames[at + 2] = -cosRoll * sinYaw + sinPitch * sinRoll * cosYaw;
  frames[at + 3] = -sinRoll * cosYaw + sinPitch * cosRoll * sinYaw;
  frames[at + 4] = cosPitch * cosRoll;
  frames[at + 5] = sinRoll * sinYaw + sinPitch * cosRoll * cosYaw;
  frames[at + 6] = cosPitch * sinYaw;
  frames[at + 7] = -sinPitch;
  frames[at + 8] = cosPitch * cosYaw;
}

/** Orients a frame so that -Y runs along `direction` (unit vector) and Z is as close as possible to `front`. */
export function setFrameAlong(frames, bone, direction, front) {
  const at = bone * FRAME_STRIDE;
  const yx = -direction[0];
  const yy = -direction[1];
  const yz = -direction[2];
  const along = front[0] * yx + front[1] * yy + front[2] * yz;
  let zx = front[0] - along * yx;
  let zy = front[1] - along * yy;
  let zz = front[2] - along * yz;
  const length = Math.hypot(zx, zy, zz);
  zx /= length;
  zy /= length;
  zz /= length;
  frames[at] = yy * zz - yz * zy;
  frames[at + 1] = yz * zx - yx * zz;
  frames[at + 2] = yx * zy - yy * zx;
  frames[at + 3] = yx;
  frames[at + 4] = yy;
  frames[at + 5] = yz;
  frames[at + 6] = zx;
  frames[at + 7] = zy;
  frames[at + 8] = zz;
}

/**
 * Orients a frame as a hinge on another one: turned around its X axis, so that what hangs from it
 * swings toward the Z axis when the angle (radians) grows.
 */
export function setFrameHinged(frames, bone, parent, angle) {
  const at = bone * FRAME_STRIDE;
  const from = parent * FRAME_STRIDE;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  for (let axis = 0; axis < 3; axis += 1) {
    const up = frames[from + 3 + axis];
    const front = frames[from + 6 + axis];
    frames[at + axis] = frames[from + axis];
    frames[at + 3 + axis] = cosine * up - sine * front;
    frames[at + 6 + axis] = cosine * front + sine * up;
  }
}

export function setFrameOrigin(frames, bone, origin) {
  const at = bone * FRAME_STRIDE + ORIGIN;
  frames[at] = origin[0];
  frames[at + 1] = origin[1];
  frames[at + 2] = origin[2];
}

/** Turns a direction given in the frame of a bone into a world direction. */
export function directionToWorld(frames, bone, local, out) {
  const at = bone * FRAME_STRIDE;
  const x = local[0];
  const y = local[1];
  const z = local[2];
  out[0] = frames[at] * x + frames[at + 3] * y + frames[at + 6] * z;
  out[1] = frames[at + 1] * x + frames[at + 4] * y + frames[at + 7] * z;
  out[2] = frames[at + 2] * x + frames[at + 5] * y + frames[at + 8] * z;
}

/** Turns a point given in the frame of a bone into a world point. */
export function pointToWorld(frames, bone, local, out) {
  directionToWorld(frames, bone, local, out);
  const at = bone * FRAME_STRIDE + ORIGIN;
  out[0] += frames[at];
  out[1] += frames[at + 1];
  out[2] += frames[at + 2];
}

/** Turns a world point into a point in the frame of a bone. */
export function pointToLocal(frames, bone, world, out) {
  const at = bone * FRAME_STRIDE;
  const x = world[0] - frames[at + 9];
  const y = world[1] - frames[at + 10];
  const z = world[2] - frames[at + 11];
  out[0] = frames[at] * x + frames[at + 1] * y + frames[at + 2] * z;
  out[1] = frames[at + 3] * x + frames[at + 4] * y + frames[at + 5] * z;
  out[2] = frames[at + 6] * x + frames[at + 7] * y + frames[at + 8] * z;
}
