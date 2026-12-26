/**
 * Owns the canvas and its WebGL context, survives the loss of it, and draws the
 * scene pass by pass. It holds no state of the show: everything comes from the scene.
 */
import { createBackdropPass } from './gl/backdrop-pass.js';
import { createLinesPass } from './gl/lines-pass.js';
import { createMoonPass } from './gl/moon-pass.js';
import { createPointsPass } from './gl/points-pass.js';

const CONTEXT_OPTIONS = Object.freeze({
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  powerPreference: 'high-performance',
});

/**
 * Creates the renderer.
 * @param {Object} options
 * @param {HTMLCanvasElement} options.canvas
 * @param {object} options.assets Point field, constellations, haze pixels and palette.
 * @param {() => void} options.onLost Called when the context goes away: nothing is drawn until it returns.
 * @returns {{ draw: (scene: object) => void, dispose: () => void }|null} Null when WebGL2 or the shaders fail.
 */
export function createRenderer({ canvas, assets, onLost }) {
  const gl = canvas.getContext('webgl2', CONTEXT_OPTIONS);
  if (gl === null) {
    return null;
  }
  let passes = [];

  function build() {
    // Light adds up; opacity is only set by the backdrop, so the points shine over the map.
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    passes = [
      createBackdropPass(gl, assets),
      createLinesPass(gl, assets),
      createPointsPass(gl, assets),
      createMoonPass(gl),
    ];
  }

  try {
    build();
  } catch (error) {
    console.warn('The sky cannot be drawn on this device.', error);
    return null;
  }
  function handleLoss(event) {
    event.preventDefault();
    passes = [];
    // Browsers paint a canvas without context white: what stands behind must show instead.
    canvas.style.visibility = 'hidden';
    onLost();
  }

  function handleReturn() {
    build();
    canvas.style.visibility = '';
  }

  canvas.addEventListener('webglcontextlost', handleLoss);
  canvas.addEventListener('webglcontextrestored', handleReturn);

  return {
    /** Draws one frame. The canvas follows the size of the camera. */
    draw(scene) {
      const width = Math.round(scene.camera.width * scene.pixelRatio);
      const height = Math.round(scene.camera.height * scene.pixelRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      passes.forEach((pass) => pass.draw(scene));
    },

    /**
     * Gives the context back at once, with everything it holds: a phone only allows a few of
     * them, and frees a forgotten one late.
     */
    dispose() {
      canvas.removeEventListener('webglcontextlost', handleLoss);
      canvas.removeEventListener('webglcontextrestored', handleReturn);
      passes = [];
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
