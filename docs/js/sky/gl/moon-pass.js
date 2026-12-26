/**
 * The Moon, where it was: a small lit sphere with its real phase, its dark seas
 * and the glow it throws in the air.
 */
import { createProgram } from './program.js';
import { CAMERA_GLSL, HORIZON_GLSL, QUIET_GLSL, sendSharedUniforms } from './shared-glsl.js';

const VERTEX = `
precision highp float;
uniform vec3 u_moon;
uniform float u_pixelRatio;
uniform float u_opacity;
out float v_visibility;
${CAMERA_GLSL}
${HORIZON_GLSL}
${QUIET_GLSL}
void main() {
  gl_Position = projectToClip(u_moon);
  vec2 screenPoint = (gl_Position.xy / gl_Position.w * vec2(0.5, -0.5) + 0.5) * u_screen;
  v_visibility = u_opacity * airClarity(u_moon.z) * quietFactor(screenPoint)
    * smoothstep(0.0, 0.02, u_moon.z - landHeight(u_moon));
  gl_PointSize = 2.0 * 130.0 * u_pixelRatio;
}
`;

const FRAGMENT = `
precision highp float;
uniform vec3 u_sun;      // toward the Sun, seen from the disc: right, up, toward the viewer
uniform vec2 u_north;    // celestial north on the disc
uniform float u_pixelRatio;
in float v_visibility;
out vec4 fragColor;

const float HALF_SIZE = 130.0;
/** About three times larger than life: at its true size the disc is four pixels wide. */
const float DISC = 8.5;

float sea(vec2 point, vec2 center, float size) {
  vec2 offset = (point - center) / size;
  return exp(-dot(offset, offset) * 1.6);
}

float seas(vec2 p) {
  return sea(p, vec2(-0.25, 0.48), 0.32) + sea(p, vec2(0.24, 0.42), 0.2)
    + sea(p, vec2(0.42, 0.12), 0.24) + sea(p, vec2(0.76, 0.28), 0.11)
    + 0.8 * sea(p, vec2(-0.6, 0.12), 0.36) + 0.7 * sea(p, vec2(-0.2, -0.32), 0.26)
    + 0.6 * sea(p, vec2(0.62, -0.14), 0.17) + 0.6 * sea(p, vec2(-0.52, -0.42), 0.13);
}

void main() {
  vec2 offset = (gl_PointCoord - 0.5) * vec2(2.0, -2.0) * HALF_SIZE;
  float radius = length(offset);
  vec2 disc = offset / DISC;
  float edge = 0.5 / u_pixelRatio;
  float inside = 1.0 - smoothstep(DISC - edge, DISC + edge, radius);
  vec3 normal = vec3(disc, sqrt(max(0.0, 1.0 - dot(disc, disc))));
  float lit = smoothstep(-0.05, 0.3, dot(normal, u_sun));
  vec2 chart = vec2(dot(disc, vec2(u_north.y, -u_north.x)), dot(disc, u_north));
  float surface = 0.97 - 0.3 * min(1.0, seas(chart));
  vec3 face = vec3(1.0, 0.98, 0.93) * surface * (0.03 + 0.97 * lit);

  float phase = 0.5 + 0.5 * u_sun.z;
  float reach = max(0.0, 1.0 - radius / HALF_SIZE);
  float outside = max(radius - DISC, 0.0);
  float glow = phase * reach * reach * (0.3 * exp(-outside / 7.0) + 0.13 * exp(-outside / 38.0));
  vec3 color = face * inside + vec3(0.72, 0.83, 1.0) * glow * (1.0 - inside);
  fragColor = vec4(color * v_visibility, 0.0);
}
`;

function dot(first, second) {
  return first[0] * second[0] + first[1] * second[1] + first[2] * second[2];
}

function cross(first, second, output) {
  output[0] = first[1] * second[2] - first[2] * second[1];
  output[1] = first[2] * second[0] - first[0] * second[2];
  output[2] = first[0] * second[1] - first[1] * second[0];
}

function normalize(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  vector[0] /= length;
  vector[1] /= length;
  vector[2] /= length;
}

/**
 * Creates the pass.
 * @param {WebGL2RenderingContext} gl
 */
export function createMoonPass(gl) {
  const { program, uniforms } = createProgram(gl, { vertex: VERTEX, fragment: FRAGMENT });
  const vertexArray = gl.createVertexArray();
  const right = new Float32Array(3);
  const up = new Float32Array(3);

  return {
    /** Draws the Moon of the scene, `scene.moon`, when there is one. */
    draw(scene) {
      const { moon, camera } = scene;
      if (moon === null || scene.moonOpacity === 0) {
        return;
      }
      // Axes of the disc as the camera sees it.
      cross(moon.direction, camera.view.subarray(3, 6), right);
      normalize(right);
      cross(right, moon.direction, up);

      gl.useProgram(program);
      gl.bindVertexArray(vertexArray);
      gl.enable(gl.BLEND);
      sendSharedUniforms(gl, uniforms, scene);
      gl.uniform3fv(uniforms.u_moon, moon.direction);
      gl.uniform3f(
        uniforms.u_sun,
        dot(moon.sunDirection, right),
        dot(moon.sunDirection, up),
        -dot(moon.sunDirection, moon.direction),
      );
      const northRight = dot(scene.pole, right);
      const northUp = dot(scene.pole, up);
      const northLength = Math.hypot(northRight, northUp);
      gl.uniform2f(uniforms.u_north, northRight / northLength, northUp / northLength);
      gl.uniform1f(uniforms.u_pixelRatio, scene.pixelRatio);
      gl.uniform1f(uniforms.u_opacity, scene.moonOpacity);
      gl.drawArrays(gl.POINTS, 0, 1);
    },
  };
}
