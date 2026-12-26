import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  CROSSFADE_SECONDS,
  FRAMES_PER_SECOND,
  coverCrop,
  crossfadeGraph,
  planTimeline,
} from '../../../tools/lib/montage-plan.mjs';

const PORTRAIT_FRAME = { width: 720, height: 1280 };

function segment(seconds, extra = {}) {
  return { file: 'a.jpg', seconds, startSeconds: 0, ...extra };
}

test('starts each segment where the previous one hands over', () => {
  const { clips } = planTimeline([segment(2), segment(1.5), segment(3)]);

  assert.deepEqual(clips.map((clip) => clip.atSeconds), [0, 2, 3.5]);
});

test('lets every segment but the last run on under the next one', () => {
  const { clips } = planTimeline([segment(2), segment(3)]);

  assert.equal(clips[0].frameCount, Math.round((2 + CROSSFADE_SECONDS) * FRAMES_PER_SECOND));
  assert.equal(clips[1].frameCount, 3 * FRAMES_PER_SECOND);
});

test('counts the total as the sum of the segments', () => {
  const { totalSeconds } = planTimeline([segment(2), segment(1.5), segment(3)]);

  assert.equal(totalSeconds, 6.5);
});

test('keeps the total exact over many uneven segments', () => {
  const segments = Array.from({ length: 90 }, () => segment(1.7));

  assert.equal(planTimeline(segments).totalSeconds, 153);
});

test('tells how much of a source video a clip needs', () => {
  const { clips } = planTimeline([segment(2, { startSeconds: 1.2 }), segment(2)]);

  assert.equal(clips[0].sourceEndSeconds, 1.2 + clips[0].frameCount / FRAMES_PER_SECOND);
});

test('fills a portrait frame from a landscape picture, centred on the focus', () => {
  const crop = coverCrop({ width: 4000, height: 3000 }, PORTRAIT_FRAME, { x: 0.5, y: 0.5 });

  assert.deepEqual(crop.resized, { width: 1707, height: 1280 });
  assert.deepEqual(crop.offset, { left: 494, top: 0 });
});

test('moves the crop toward an off-centre focus without leaving the picture', () => {
  const crop = coverCrop({ width: 4000, height: 3000 }, PORTRAIT_FRAME, { x: 0.95, y: 0.5 });

  assert.equal(crop.offset.left, crop.resized.width - PORTRAIT_FRAME.width);
});

test('reports where the focus lands inside the cropped frame', () => {
  const centred = coverCrop({ width: 4000, height: 3000 }, PORTRAIT_FRAME, { x: 0.5, y: 0.5 });
  const clamped = coverCrop({ width: 4000, height: 3000 }, PORTRAIT_FRAME, { x: 1, y: 0.5 });

  assert.ok(Math.abs(centred.focusInFrame.x - 0.5) < 0.01);
  assert.equal(clamped.focusInFrame.x, 1);
});

test('crops a tall picture vertically', () => {
  const crop = coverCrop({ width: 1080, height: 2340 }, PORTRAIT_FRAME, { x: 0.5, y: 0 });

  assert.deepEqual(crop.resized, { width: 720, height: 1560 });
  assert.deepEqual(crop.offset, { left: 0, top: 0 });
});

test('chains one crossfade per handover, at the time the next clip starts', () => {
  const { clips } = planTimeline([segment(2), segment(1.5), segment(3)]);

  const { filter, outputLabel } = crossfadeGraph(clips);

  assert.equal(
    filter,
    '[0:v][1:v]xfade=transition=fade:duration=0.3:offset=2[x1];'
    + '[x1][2:v]xfade=transition=fade:duration=0.3:offset=3.5[x2]',
  );
  assert.equal(outputLabel, '[x2]');
});

test('needs no crossfade for a single clip', () => {
  const { clips } = planTimeline([segment(2)]);

  assert.deepEqual(crossfadeGraph(clips), { filter: '', outputLabel: '[0:v]' });
});

test('does not drift when durations are not whole frames', () => {
  const beatSeconds = 60 / 94;
  const segments = Array.from({ length: 60 }, () => segment(2 * beatSeconds));

  const { clips, totalSeconds } = planTimeline(segments);

  const lastCutError = Math.abs(clips.at(-1).atSeconds - 59 * 2 * beatSeconds);
  assert.ok(lastCutError <= 0.5 / FRAMES_PER_SECOND, `last cut is off by ${lastCutError} s`);
  assert.ok(Math.abs(totalSeconds - 60 * 2 * beatSeconds) <= 0.5 / FRAMES_PER_SECOND);
});
