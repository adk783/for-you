/**
 * GLSL shared by the passes: the camera, the air near the horizon, the land, the room for words.
 * Directions are [east, north, up].
 */

export const CAMERA_GLSL = `
uniform mat3 u_view;      // rows: right, up, forward
uniform vec2 u_screen;    // CSS pixels
uniform float u_focal;    // CSS pixels

vec4 projectToClip(vec3 position) {
  vec3 seen = u_view * position;
  return vec4(seen.xy * 2.0 * u_focal / u_screen, 0.0, seen.z);
}
`;

export const HORIZON_GLSL = `
/** Height of the far hills, as the sine of an altitude: a low, quiet line. */
float landHeight(vec3 direction) {
  float azimuth = atan(direction.x, direction.y);
  return 0.017
    + 0.0065 * sin(azimuth * 3.0 + 1.3)
    + 0.0035 * sin(azimuth * 8.0 + 0.4)
    + 0.0012 * sin(azimuth * 23.0 + 2.1);
}

/** What the air lets through at an altitude, given by its sine. */
float airClarity(float altitudeSine) {
  return exp(-0.2 * (1.0 / (max(altitudeSine, 0.0) + 0.06) - 0.94));
}
`;

export const QUIET_GLSL = `
uniform vec4 u_quietRect;   // left, top, right, bottom of the words, CSS pixels
uniform float u_quietAmount;

/** Dims what shines behind the words, with a soft edge. */
float quietFactor(vec2 screenPoint) {
  vec2 outside = max(max(u_quietRect.xy - screenPoint, screenPoint - u_quietRect.zw), 0.0);
  float closeness = 1.0 - smoothstep(0.0, 34.0, length(outside));
  return mix(1.0, 0.14, closeness * u_quietAmount);
}
`;

/**
 * Sends the uniforms used by the shared chunks. A program without one of them ignores it.
 * @param {WebGL2RenderingContext} gl
 * @param {Record<string, WebGLUniformLocation>} uniforms
 * @param {object} scene
 */
export function sendSharedUniforms(gl, uniforms, { camera, quietRect, quietAmount }) {
  gl.uniformMatrix3fv(uniforms.u_view, true, camera.view);
  gl.uniform2f(uniforms.u_screen, camera.width, camera.height);
  gl.uniform1f(uniforms.u_focal, camera.focal);
  gl.uniform4f(
    uniforms.u_quietRect,
    quietRect.left,
    quietRect.top,
    quietRect.right,
    quietRect.bottom,
  );
  gl.uniform1f(uniforms.u_quietAmount, quietAmount);
}
