/**
 * Constellation lines: thin quads with soft edges that stop short of the stars,
 * as on a printed chart, and draw themselves one figure after the other.
 */
import { attachAttribute, createProgram } from './program.js';
import { CAMERA_GLSL, HORIZON_GLSL, QUIET_GLSL, sendSharedUniforms } from './shared-glsl.js';

const VERTICES_PER_SEGMENT = 6;
/** Two triangles: end of the segment (0 or 1) and side of the line (-1 or 1). */
const CORNERS = [
  [0, -1],
  [1, -1],
  [0, 1],
  [0, 1],
  [1, -1],
  [1, 1],
];

const VERTEX = `
precision highp float;
in vec3 a_start;
in vec3 a_end;
in vec3 a_corner;      // end, side, turn of the figure from 0 to 1
uniform mat3 u_skyTurn;
uniform float u_progress;
out float v_side;
out float v_visibility;
${CAMERA_GLSL}
${HORIZON_GLSL}
${QUIET_GLSL}

const float GAP = 6.0;
const float HALF_WIDTH = 1.1;
const float NEAREST_DEPTH = 0.12;

vec2 toScreen(vec4 clip) {
  return (clip.xy / clip.w * vec2(0.5, -0.5) + 0.5) * u_screen;
}

void main() {
  vec3 startDirection = u_skyTurn * a_start;
  vec3 endDirection = u_skyTurn * a_end;
  vec4 startClip = projectToClip(startDirection);
  vec4 endClip = projectToClip(endDirection);
  if (min(startClip.w, endClip.w) < NEAREST_DEPTH) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  vec2 start = toScreen(startClip);
  vec2 end = toScreen(endClip);
  float span = length(end - start);
  vec2 along = (end - start) / max(span, 0.001);
  float drawn = smoothstep(0.0, 1.0, clamp(u_progress * 2.0 - a_corner.z, 0.0, 1.0));
  float reach = max(0.0, span - 2.0 * GAP);
  vec2 point = start + along * (GAP + reach * a_corner.x * drawn);
  point += vec2(-along.y, along.x) * a_corner.y * HALF_WIDTH;
  gl_Position = vec4((point / u_screen - 0.5) * vec2(2.0, -2.0), 0.0, 1.0);
  v_side = a_corner.y;
  float altitude = mix(startDirection.z, endDirection.z, a_corner.x);
  v_visibility = airClarity(altitude) * quietFactor(point) * step(0.001, drawn);
}
`;

const FRAGMENT = `
precision highp float;
uniform vec3 u_paper;
uniform float u_opacity;
in float v_side;
in float v_visibility;
out vec4 fragColor;
void main() {
  float softness = 1.0 - smoothstep(0.25, 1.0, abs(v_side));
  fragColor = vec4(u_paper * softness * v_visibility * u_opacity * 0.3, 0.0);
}
`;

function buildGeometry(constellations) {
  const starts = [];
  const ends = [];
  const corners = [];
  constellations.forEach(({ segments }, figure) => {
    const turn = figure / Math.max(1, constellations.length - 1);
    for (let index = 0; index < segments.length; index += VERTICES_PER_SEGMENT) {
      for (const [end, side] of CORNERS) {
        starts.push(...segments.subarray(index, index + 3));
        ends.push(...segments.subarray(index + 3, index + 6));
        corners.push(end, side, turn);
      }
    }
  });
  return [starts, ends, corners].map((values) => Float32Array.from(values));
}

/**
 * Creates the pass.
 * @param {WebGL2RenderingContext} gl
 * @param {{ constellations: Array<{ segments: Float32Array }>, palette: object }} options
 *   Constellations in the order they appear.
 */
export function createLinesPass(gl, { constellations, palette }) {
  const { program, uniforms } = createProgram(gl, { vertex: VERTEX, fragment: FRAGMENT });
  const [starts, ends, corners] = buildGeometry(constellations);
  const vertexCount = starts.length / 3;
  const vertexArray = gl.createVertexArray();
  gl.bindVertexArray(vertexArray);
  attachAttribute(gl, { program, name: 'a_start', size: 3, data: starts });
  attachAttribute(gl, { program, name: 'a_end', size: 3, data: ends });
  attachAttribute(gl, { program, name: 'a_corner', size: 3, data: corners });
  gl.useProgram(program);
  gl.uniform3fv(uniforms.u_paper, palette.paper);

  return {
    draw(scene) {
      if (scene.lineOpacity === 0 || vertexCount === 0) {
        return;
      }
      gl.useProgram(program);
      gl.bindVertexArray(vertexArray);
      gl.enable(gl.BLEND);
      sendSharedUniforms(gl, uniforms, scene);
      gl.uniformMatrix3fv(uniforms.u_skyTurn, true, scene.skyTurn);
      gl.uniform1f(uniforms.u_progress, scene.lineProgress);
      gl.uniform1f(uniforms.u_opacity, scene.lineOpacity);
      gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
    },
  };
}
