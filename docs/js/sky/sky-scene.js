/**
 * The state of the shot and the camera, advanced once per frame and handed to the
 * renderer. The stage changes a few amounts, everything else follows from them.
 */
import { createSkyRotation, horizontalToVector, rotateVectors } from '../core/astronomy.js';
import {
  DEFAULT_GROUND_VIEW,
  aimCamera,
  createCamera,
  createCoupleShot,
  pitchForHorizonAt,
  projectDirection,
  skyFocal,
} from './camera.js';
import { mix, smoothstep } from './easing.js';
import { createLookControl } from './look-control.js';
import { createRenderer } from './renderer.js';
import { chooseAccentStar } from './sky-model.js';

const MAX_PIXEL_RATIO = 2;
const DEG_PER_RAD = 180 / Math.PI;

/** Height in CSS pixels of a figure whose points have the right spacing, and how far it may vary. */
const REFERENCE_FIGURE_HEIGHT = 370;
const MIN_BODY_SCALE = 0.45;
const MAX_BODY_SCALE = 1.25;

/** Aim of the planetarium. */
export const SKY_PITCH_DEG = 43;
/** About twelve times the real speed: felt after a while, never seen moving. */
const SKY_TURN_DEG_PER_SECOND = 0.05;

const LOOK_YAW_LIMIT_DEG = 130;
const LOWEST_PITCH_DEG = 4;
const HIGHEST_PITCH_DEG = 84;

/** Room kept around the accent star in the final composition. */
const ACCENT_EDGE_MARGIN = 40;
const ACCENT_MIN_ALTITUDE_SINE = 0.25;

function createNoWords() {
  return { left: 0, top: 0, right: 0, bottom: 0 };
}

/**
 * Creates the scene and its canvas. The canvas can be drawn before it is on the page.
 * @param {Object} options
 * @param {import('./sky-model.js').SkyModel} options.model
 * @param {object} options.choreography
 * @param {number} options.azimuthDeg Direction the camera faces.
 * @param {object} options.assets What the renderer draws, `field` included.
 * @param {() => void} options.onLost Called when the drawing context goes away.
 */
export function createSkyScene({ model, choreography, azimuthDeg, assets, onLost }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'sky-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = createRenderer({ canvas, assets, onLost });
  const look = createLookControl();

  const screen = { width: window.innerWidth, height: window.innerHeight };
  const [groundEast, groundNorth] = horizontalToVector({ altitudeDeg: 0, azimuthDeg });
  let groundView = DEFAULT_GROUND_VIEW;
  let coupleShot = createCoupleShot(screen, groundView);
  let focalOfSky = skyFocal(screen);
  let restPitchDeg = SKY_PITCH_DEG;
  let shotTilt = 0;
  let lastPoseMs = null;

  /** Everything the renderer reads. One object, changed in place. */
  const scene = {
    camera: createCamera(),
    pixelRatio: 1,
    timeSeconds: 0,
    skyTurn: new Float32Array(9),
    toGalactic: new Float32Array(9),
    groundRight: Float32Array.from([groundNorth, -groundEast, 0]),
    groundForward: Float32Array.from([groundEast, groundNorth, 0]),
    feetPosition: new Float32Array(3),
    posePositions: new Float32Array(assets.field.bodyCount * 3),
    night: 0,
    opening: 0,
    bodyScale: 1,
    gathering: 0,
    rise: 0,
    haze: 0,
    poolAmount: 0,
    limitingMagnitude: 0,
    lineProgress: 0,
    lineOpacity: 0,
    quietRect: createNoWords(),
    quietAmount: 0,
    accentIndex: -1,
    accentAmount: 0,
    moonOpacity: 0,
    pole: horizontalToVector({ altitudeDeg: model.latitudeDeg, azimuthDeg: 0 }),
    moon: model.moon && { direction: new Float32Array(3), sunDirection: new Float32Array(3) },
  };

  const turnVector = (vector, output) => rotateVectors(scene.skyTurn, vector, output);

  function turnSky(angleDeg) {
    createSkyRotation({ latitudeDeg: model.latitudeDeg, angleDeg }, scene.skyTurn);
    // Galactic axes turned with the sky: rows of a rotation turn like vectors.
    rotateVectors(scene.skyTurn, model.galacticAxes, scene.toGalactic);
    if (scene.moon !== null) {
      turnVector(model.moon.vector, scene.moon.direction);
      turnVector(model.moon.sunVector, scene.moon.sunDirection);
    }
  }

  function updateLookLimits() {
    look.setLimits({
      yaw: LOOK_YAW_LIMIT_DEG,
      pitchMin: LOWEST_PITCH_DEG - restPitchDeg,
      pitchMax: HIGHEST_PITCH_DEG - restPitchDeg,
    });
  }

  function aim() {
    // Mixing the logarithms makes the field open at a steady pace.
    const focal = Math.exp(mix(Math.log(coupleShot.focal), Math.log(focalOfSky), shotTilt));
    aimCamera(scene.camera, {
      ...screen,
      focal,
      pitchDeg: mix(coupleShot.pitchDeg, restPitchDeg, shotTilt) + look.pitchDeg,
      azimuthDeg: azimuthDeg + look.yawDeg,
    });
  }

  function placeCouple() {
    coupleShot = createCoupleShot(screen, groundView);
    const { right, forward, up } = coupleShot.feet;
    scene.feetPosition[0] = scene.groundForward[0] * forward + scene.groundRight[0] * right;
    scene.feetPosition[1] = scene.groundForward[1] * forward + scene.groundRight[1] * right;
    scene.feetPosition[2] = up;
    const figureHeight = groundView.figureHeightShare * screen.height;
    scene.bodyScale = Math.min(
      MAX_BODY_SCALE,
      Math.max(MIN_BODY_SCALE, figureHeight / REFERENCE_FIGURE_HEIGHT),
    );
  }

  function pose(danceMs) {
    if (danceMs !== lastPoseMs) {
      choreography.writePositions(danceMs, scene.posePositions);
      lastPoseMs = danceMs;
    }
  }

  function draw() {
    aim();
    renderer?.draw(scene);
  }

  function resize({ width, height }) {
    screen.width = width;
    screen.height = height;
    scene.pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
    focalOfSky = skyFocal(screen);
    placeCouple();
  }

  resize(screen);
  turnSky(0);
  updateLookLimits();
  pose(0);

  return {
    canvas,
    look,
    camera: scene.camera,
    isAvailable: renderer !== null,
    turnVector,
    resize,

    /**
     * Puts the couple on the ground that the picture behind the stage shows.
     * @param {import('./camera.js').GroundView} view
     */
    standOn(view) {
      groundView = view;
      placeCouple();
    },

    /** Draws every pass once, so that the driver has compiled them before the show. */
    warmUp() {
      Object.assign(scene, { lineOpacity: 1, moonOpacity: 1 });
      draw();
      Object.assign(scene, { lineOpacity: 0, moonOpacity: 0 });
    },

    /**
     * Shows one moment of the shot.
     * @param {import('./shot-timeline.js').ShotSample} sample
     */
    showShot({ night, opening, gathering, danceMs, rise, tilt, haze, limitingMagnitude }) {
      scene.night = night;
      scene.opening = opening;
      scene.gathering = gathering;
      scene.rise = rise;
      scene.haze = haze;
      scene.moonOpacity = haze;
      scene.limitingMagnitude = limitingMagnitude;
      scene.poolAmount = smoothstep(0, 1, gathering) * (1 - smoothstep(0, 0.32, rise));
      shotTilt = tilt;
      pose(danceMs);
    },

    /** Draws the constellations, one after the other. */
    showLines(progress) {
      scene.lineProgress = progress;
      scene.lineOpacity = 1;
    },

    /** Fades the constellations. */
    fadeLines(opacity) {
      scene.lineOpacity = opacity;
    },

    /** Dims what shines behind the words. */
    quietWords(rect, amount) {
      Object.assign(scene.quietRect, rect);
      scene.quietAmount = amount;
    },

    /**
     * Pitch that leaves the ground under the words.
     * @param {number} y Screen height of the horizon.
     */
    pitchForHorizonAt: (y) =>
      Math.max(LOWEST_PITCH_DEG, pitchForHorizonAt({ y, height: screen.height, focal: focalOfSky })),

    /** Aims the resting view. @param {number} pitchDeg */
    restAt(pitchDeg) {
      restPitchDeg = pitchDeg;
      updateLookLimits();
    },

    /**
     * Turns the view with the finger: the star under it stays under it.
     * @param {number} deltaX CSS pixels.
     * @param {number} deltaY
     */
    dragBy(deltaX, deltaY) {
      const degPerPixel = DEG_PER_RAD / focalOfSky;
      const pitch = (restPitchDeg + look.pitchDeg) / DEG_PER_RAD;
      look.drag(-deltaX * (degPerPixel / Math.max(0.4, Math.cos(pitch))), deltaY * degPerPixel);
    },

    /**
     * Picks the star that takes the accent colour: bright, and clear of the words.
     * @param {number} lowestY Screen height above which it must stand.
     */
    selectAccentStar(lowestY) {
      const direction = new Float32Array(3);
      const point = new Float32Array(3);
      const starIndex = chooseAccentStar(model, (index) => {
        turnVector(model.vectors.subarray(index * 3, index * 3 + 3), direction);
        projectDirection(scene.camera, direction, point);
        const [x, y, depth] = point;
        return (
          depth > 0 &&
          direction[2] > ACCENT_MIN_ALTITUDE_SINE &&
          x > ACCENT_EDGE_MARGIN &&
          x < screen.width - ACCENT_EDGE_MARGIN &&
          y > ACCENT_EDGE_MARGIN &&
          y < lowestY - ACCENT_EDGE_MARGIN
        );
      });
      scene.accentIndex = assets.field.indexOfStar(starIndex);
    },

    /** Gives the chosen star the accent colour. */
    warmAccentStar(amount) {
      scene.accentAmount = amount;
    },

    /** Advances what never stops, the turning sky and the glide of the view, then draws. */
    drawFrame({ elapsedMs, deltaMs }) {
      scene.timeSeconds = elapsedMs / 1000;
      turnSky(scene.timeSeconds * SKY_TURN_DEG_PER_SECOND);
      look.advance(deltaMs);
      draw();
    },

    /** Frees the drawing context. Nothing can be drawn afterwards. */
    dispose: () => renderer?.dispose(),
  };
}
