/**
 * The arithmetic of a montage: when each clip starts, how long it is rendered,
 * how a picture is cropped to the frame, and how the clips are chained with crossfades.
 * Times are counted in whole frames so that a long montage does not drift.
 */

export const FRAMES_PER_SECOND = 30;

/** How long two neighbours overlap. Each clip but the last is rendered this much longer. */
export const CROSSFADE_SECONDS = 0.3;

const MILLISECOND_DIGITS = 3;

function toFrames(seconds) {
  return Math.round(seconds * FRAMES_PER_SECOND);
}

function toSeconds(frames) {
  return frames / FRAMES_PER_SECOND;
}

function formatSeconds(seconds) {
  return String(Number(seconds.toFixed(MILLISECOND_DIGITS)));
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/**
 * Lays the segments on the timeline.
 * @param {Array<{ seconds: number, startSeconds: number }>} segments In playing order.
 * @returns {{ totalSeconds: number, clips: Array<object> }} Each clip is its segment plus
 *   `atSeconds` (start on the timeline), `frameCount` (frames to render, crossfade included)
 *   and `sourceEndSeconds` (where the clip ends in its source video).
 */
export function planTimeline(segments) {
  let elapsedSeconds = 0;
  let startFrame = 0;
  const clips = segments.map((segment, index) => {
    const isLast = index === segments.length - 1;
    elapsedSeconds += segment.seconds;
    // Each cut is rounded from the running total, so rounding errors never add up.
    const nextStartFrame = toFrames(elapsedSeconds);
    const frameCount = nextStartFrame - startFrame + (isLast ? 0 : toFrames(CROSSFADE_SECONDS));
    const clip = {
      ...segment,
      atSeconds: toSeconds(startFrame),
      frameCount,
      sourceEndSeconds: segment.startSeconds + toSeconds(frameCount),
    };
    startFrame = nextStartFrame;
    return clip;
  });
  return { totalSeconds: toSeconds(startFrame), clips };
}

/**
 * Sizes and places a picture so that it fills the frame, keeping the focus as central as the
 * edges of the picture allow.
 * @param {{ width: number, height: number }} picture Size of the upright source.
 * @param {{ width: number, height: number }} frame Size to fill.
 * @param {{ x: number, y: number }} focus Point to keep in view, as fractions of the picture.
 * @returns {{
 *   resized: { width: number, height: number },
 *   offset: { left: number, top: number },
 *   focusInFrame: { x: number, y: number },
 * }} `focusInFrame` is where the focus lands in the cropped frame, as fractions.
 */
export function coverCrop(picture, frame, focus) {
  const scale = Math.max(frame.width / picture.width, frame.height / picture.height);
  const resized = {
    width: Math.max(frame.width, Math.round(picture.width * scale)),
    height: Math.max(frame.height, Math.round(picture.height * scale)),
  };
  const focusPixel = { x: focus.x * resized.width, y: focus.y * resized.height };
  const offset = {
    left: clamp(Math.round(focusPixel.x - frame.width / 2), 0, resized.width - frame.width),
    top: clamp(Math.round(focusPixel.y - frame.height / 2), 0, resized.height - frame.height),
  };
  return {
    resized,
    offset,
    focusInFrame: {
      x: clamp((focusPixel.x - offset.left) / frame.width, 0, 1),
      y: clamp((focusPixel.y - offset.top) / frame.height, 0, 1),
    },
  };
}

/**
 * Builds the ffmpeg filter graph that crossfades the clips in order.
 * @param {Array<{ atSeconds: number }>} clips Clips from `planTimeline`, one ffmpeg input each.
 * @returns {{ filter: string, outputLabel: string }} `filter` is empty for a single clip.
 */
export function crossfadeGraph(clips) {
  const steps = [];
  let previousLabel = '[0:v]';
  for (let index = 1; index < clips.length; index += 1) {
    const label = `[x${index}]`;
    const fade = `xfade=transition=fade:duration=${formatSeconds(CROSSFADE_SECONDS)}`
      + `:offset=${formatSeconds(clips[index].atSeconds)}`;
    steps.push(`${previousLabel}[${index}:v]${fade}${label}`);
    previousLabel = label;
  }
  return { filter: steps.join(';'), outputLabel: previousLabel };
}
