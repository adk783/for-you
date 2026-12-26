/**
 * Looking around with one finger: two angles added to the aim of the camera,
 * with inertia and soft limits. Pure state, advanced once per frame.
 */

const MS_PER_SECOND = 1000;
/** Time constants in milliseconds: each motion loses 63 percent of itself in that time. */
const GLIDE_TIME_MS = 420;
const RETURN_TIME_MS = 260;
const SPEED_MEMORY_MS = 45;
/** Resistance past a limit: how many degrees further the movement is halved. */
const RESISTANCE_DEG = 4;

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function createAxis() {
  let angle = 0;
  let speed = 0;
  let pending = 0;
  let minimum = -Infinity;
  let maximum = Infinity;

  const excess = () => angle - clamp(angle, minimum, maximum);

  return {
    get angle() {
      return angle;
    },
    set angle(value) {
      angle = value;
      speed = 0;
    },
    setLimits(from, to) {
      minimum = from;
      maximum = to;
    },
    drag(delta) {
      const isLeaving = excess() * delta > 0;
      const applied = isLeaving
        ? delta / (1 + (Math.abs(excess()) / RESISTANCE_DEG) ** 2)
        : delta;
      angle += applied;
      pending += applied;
    },
    trackSpeed(deltaMs) {
      const memory = Math.exp(-deltaMs / SPEED_MEMORY_MS);
      speed = speed * memory + (pending / deltaMs) * MS_PER_SECOND * (1 - memory);
      pending = 0;
    },
    glide(deltaMs) {
      angle += (speed * deltaMs) / MS_PER_SECOND;
      speed *= Math.exp(-deltaMs / GLIDE_TIME_MS);
      const beyond = excess();
      if (beyond !== 0) {
        angle -= beyond * (1 - Math.exp(-deltaMs / RETURN_TIME_MS));
        speed *= Math.exp(-deltaMs / SPEED_MEMORY_MS);
      }
    },
  };
}

/**
 * Creates the control.
 * @returns {object} `yawDeg` and `pitchDeg` are the offsets to add to the aim.
 */
export function createLookControl() {
  const yaw = createAxis();
  const pitch = createAxis();
  let isHeld = false;
  let homeStart = null;

  return {
    get yawDeg() {
      return yaw.angle;
    },
    get pitchDeg() {
      return pitch.angle;
    },
    get isHeld() {
      return isHeld;
    },

    /** Sets how far one can look. @param {{ yaw: number, pitchMin: number, pitchMax: number }} limits */
    setLimits({ yaw: yawLimit, pitchMin, pitchMax }) {
      yaw.setLimits(-yawLimit, yawLimit);
      pitch.setLimits(pitchMin, pitchMax);
    },

    /** A finger lands on the sky. */
    grab() {
      isHeld = true;
      homeStart = null;
    },

    /** The finger moves. */
    drag(yawDeltaDeg, pitchDeltaDeg) {
      yaw.drag(yawDeltaDeg);
      pitch.drag(pitchDeltaDeg);
    },

    /** The finger lifts: the movement goes on and dies away. */
    release() {
      isHeld = false;
    },

    /** Moves time forward. */
    advance(deltaMs) {
      if (deltaMs <= 0) {
        return;
      }
      if (isHeld) {
        yaw.trackSpeed(deltaMs);
        pitch.trackSpeed(deltaMs);
      } else {
        yaw.glide(deltaMs);
        pitch.glide(deltaMs);
      }
    },

    /**
     * Brings the aim back to the composed view, unless a finger holds the sky.
     * Call it once per frame while a progress goes from 0 to 1.
     */
    leadHome(progress) {
      if (isHeld) {
        return;
      }
      homeStart ??= { yaw: yaw.angle, pitch: pitch.angle };
      yaw.angle = homeStart.yaw * (1 - progress);
      pitch.angle = homeStart.pitch * (1 - progress);
    },
  };
}
