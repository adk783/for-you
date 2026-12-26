/**
 * Everything behind the points, in one full-screen draw: the night over the map,
 * then the air, the Milky Way haze, the land and the light the couple throws on the ground.
 */
import { HAZE_MAP } from '../milky-way.js';
import { createProgram } from './program.js';
import { HORIZON_GLSL, QUIET_GLSL, sendSharedUniforms } from './shared-glsl.js';

const VERTEX = `
out vec2 v_corner;
void main() {
  v_corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  gl_Position = vec4(v_corner, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;
uniform mat3 u_view;
uniform vec2 u_screen;
uniform float u_focal;
uniform mat3 u_toGalactic;
uniform sampler2D u_hazeMap;
uniform float u_hazeLatitudeLimit;
uniform vec3 u_zenith;
uniform vec3 u_horizon;
uniform vec3 u_lamp;
uniform float u_night;
uniform float u_opening;
uniform float u_haze;
uniform float u_poolAmount;
uniform vec3 u_poolCenter;
in vec2 v_corner;
out vec4 fragColor;
${HORIZON_GLSL}
${QUIET_GLSL}

const float TAU = 6.2831853;

float hazeAt(vec3 direction) {
  vec3 galactic = u_toGalactic * direction;
  vec2 place = vec2(
    atan(galactic.y, galactic.x) / TAU,
    asin(clamp(galactic.z, -1.0, 1.0)) / (2.0 * u_hazeLatitudeLimit) + 0.5
  );
  return texture(u_hazeMap, place).r;
}

vec3 skyColor(vec3 direction, float quiet) {
  float altitude = max(direction.z, 0.0);
  vec3 air = mix(u_zenith * 0.62, u_horizon * 0.86, exp(-altitude * 4.2));
  vec3 lampGlow = u_lamp * 0.085 * exp(-altitude * 13.0);
  float haze = hazeAt(direction) * airClarity(altitude) * u_haze * quiet;
  vec3 milk = mix(vec3(0.40, 0.52, 0.76), vec3(0.76, 0.79, 0.84), haze) * haze * 0.27;
  return air + lampGlow + milk;
}

vec3 landColor(vec3 direction) {
  float depth = -direction.z;
  return mix(u_zenith * 0.62, u_zenith * 0.44, smoothstep(0.0, 0.5, depth));
}

/** Light of the couple on the square: brighter near their feet. */
float poolOfLight(vec3 direction) {
  if (direction.z >= -0.01) {
    return 0.0;
  }
  vec3 ground = direction * (u_poolCenter.z / direction.z);
  float distance = length(ground.xy - u_poolCenter.xy);
  return (0.7 * exp(-distance * distance * 5.0) + 0.3 * exp(-distance * 1.6)) * u_poolAmount;
}

/** Breaks the bands an 8-bit screen would show in such slow gradients. */
float grain(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715)))) - 0.5;
}

void main() {
  vec2 offset = v_corner * u_screen * 0.5;
  vec3 direction = normalize(vec3(offset / u_focal, 1.0) * u_view);
  vec2 screenPoint = vec2(offset.x, -offset.y) + u_screen * 0.5;
  float land = landHeight(direction);
  float softness = mix(0.3, 0.0012, u_opening);
  float skyShare = smoothstep(land - softness, land + softness, direction.z);
  float quiet = quietFactor(screenPoint);
  vec3 open = mix(landColor(direction), skyColor(direction, quiet), skyShare);

  float pool = poolOfLight(direction);
  vec3 color = mix(u_zenith, open, u_opening);
  float opacity = max(0.0, 1.0 - (1.0 - u_night) * (1.0 + 0.3 * pool));
  vec3 poolColor = mix(u_horizon * 1.5, vec3(0.9, 0.86, 0.78), 0.35) * pool * 0.24;
  color += grain(gl_FragCoord.xy) / 255.0;
  fragColor = vec4(color * opacity + poolColor, opacity);
}
`;

/**
 * Creates the pass.
 * @param {WebGL2RenderingContext} gl
 * @param {{ palette: object, hazePixels: Uint8Array }} options
 */
export function createBackdropPass(gl, { palette, hazePixels }) {
  const { program, uniforms } = createProgram(gl, { vertex: VERTEX, fragment: FRAGMENT });
  const vertexArray = gl.createVertexArray();

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.R8,
    HAZE_MAP.width,
    HAZE_MAP.height,
    0,
    gl.RED,
    gl.UNSIGNED_BYTE,
    hazePixels,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.useProgram(program);
  gl.uniform3fv(uniforms.u_zenith, palette.zenith);
  gl.uniform3fv(uniforms.u_horizon, palette.horizon);
  gl.uniform3fv(uniforms.u_lamp, palette.accent);
  gl.uniform1f(uniforms.u_hazeLatitudeLimit, (HAZE_MAP.latitudeLimitDeg * Math.PI) / 180);

  return {
    /** Draws over the whole canvas, which it replaces. */
    draw(scene) {
      gl.useProgram(program);
      gl.bindVertexArray(vertexArray);
      gl.disable(gl.BLEND);
      sendSharedUniforms(gl, uniforms, scene);
      gl.uniformMatrix3fv(uniforms.u_toGalactic, true, scene.toGalactic);
      gl.uniform1f(uniforms.u_night, scene.night);
      gl.uniform1f(uniforms.u_opening, scene.opening);
      gl.uniform1f(uniforms.u_haze, scene.haze);
      gl.uniform1f(uniforms.u_poolAmount, scene.poolAmount);
      gl.uniform3fv(uniforms.u_poolCenter, scene.feetPosition);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
