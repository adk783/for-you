/**
 * Every point of light: the couple, the stars, the planets, the grains of the Milky Way.
 * One program and one draw call, because each point of the couple is a star of that
 * night on its way. A second call draws the faint reflection of the couple on the ground.
 */
import { attachAttribute, createProgram } from './program.js';
import { CAMERA_GLSL, HORIZON_GLSL, QUIET_GLSL, sendSharedUniforms } from './shared-glsl.js';

const VERTEX = `
precision highp float;
in vec3 a_direction;   // of the star, at the meeting time
in vec3 a_light;       // colour times intensity of the star
in vec3 a_shape;       // core radius, halo radius, magnitude
in vec4 a_body;        // brightness (0: never part of the couple), figure, departure order, chance
in vec3 a_position;    // in the dance, metres

uniform mat3 u_skyTurn;
uniform vec3 u_feet;          // where the couple stands, from the camera
uniform vec3 u_groundRight;
uniform vec3 u_groundForward;
uniform float u_time;
uniform float u_bodyScale;     // size of the figures, 1 where the light of a point suits them best
uniform float u_gathering;
uniform float u_rise;
uniform float u_limitingMagnitude;
uniform float u_pixelRatio;
uniform float u_reflection;   // 1 when drawing the reflection on the ground
uniform int u_accentIndex;
uniform float u_accentAmount;
uniform vec3 u_accent;

out vec3 v_light;
out float v_radius;           // half size of the sprite, device pixels
out float v_core;             // device pixels
out float v_halo;             // device pixels, 0 without halo
${CAMERA_GLSL}
${HORIZON_GLSL}
${QUIET_GLSL}

const float TAU = 6.2831853;
const vec3 UP = vec3(0.0, 0.0, 1.0);
/** The paving is not a mirror: the reflection is short and dies above the knees. */
const float REFLECTION_LENGTH = 0.6;
const float REFLECTION_FADING = 3.2;
const vec3 HIS_LIGHT = vec3(0.74, 0.85, 1.0);
const vec3 HER_LIGHT = vec3(1.0, 0.9, 0.76);

float ease(float t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

/** From scattered on the square to their place in the figures, feet first. */
vec3 gatheredPosition(vec3 pose, float progress) {
  float turn = (1.0 - progress) * (1.1 + a_body.w * 1.3);
  float angle = fract(a_body.w * 17.31) * TAU;
  vec2 scattered = vec2(cos(angle), sin(angle)) * (0.5 + 2.6 * fract(a_body.w * 91.7));
  vec2 place = mix(scattered, pose.xz, progress);
  place = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * place;
  float height = mix(0.02 + 0.1 * fract(a_body.w * 43.1), pose.y, progress * progress);
  return vec3(place.x, height, place.y);
}

vec3 toWorld(vec3 position) {
  return u_feet + u_groundRight * position.x + UP * position.y - u_groundForward * position.z;
}

/** The flight: the point comes loose, floats up, then bends toward the place of its star. */
vec3 risingPosition(vec3 start, vec3 star, float progress) {
  float drift = progress * (1.0 - progress);
  float phase = a_body.w * TAU;
  vec3 floating = start + UP * progress * progress * 2.4;
  floating += drift * 0.9 * (u_groundRight * sin(phase + progress * 4.0)
    + u_groundForward * cos(phase * 1.7 + progress * 3.0));
  float homing = mix(ease(progress), smoothstep(0.0, 1.0, progress), 0.5);
  vec3 direction = mix(normalize(floating), star, homing);
  direction += UP * 0.5 * homing * (1.0 - homing);
  return normalize(direction) * mix(length(floating), 60.0, homing);
}

/** Now and then a point of the couple catches the light, briefly. */
float glint() {
  float isGlinting = step(0.86, fract(a_body.w * 57.3));
  float wave = sin(u_time * (0.7 + a_body.w) + a_body.w * 311.0);
  return isGlinting * pow(max(wave, 0.0), 30.0);
}

void main() {
  bool isBody = a_body.x > 0.0;
  vec3 star = u_skyTurn * a_direction;
  float clarity = airClarity(star.z) * smoothstep(0.0, 0.008, star.z - landHeight(star));

  vec3 position = star;
  vec3 light = a_light * clarity;
  float core = a_shape.x;
  float halo = a_shape.y;

  if (isBody) {
    float order = u_gathering * 1.75 - 0.5 * a_position.y / 1.8 - 0.25 * a_body.w;
    float gathered = ease(clamp(order, 0.0, 1.0));
    vec3 pose = gatheredPosition(a_position, gathered);
    pose.y *= mix(1.0, -REFLECTION_LENGTH, u_reflection);
    vec3 start = toWorld(pose);
    float flight = clamp((u_rise - 0.38 * a_body.z) / 0.62, 0.0, 1.0);
    position = risingPosition(start, star, flight);

    float nearness = length(u_feet) / length(position);
    float facing = 1.0 + 0.9 * a_position.z;
    float shine = glint() * (1.0 - flight);
    vec3 bodyLight = mix(HIS_LIGHT, HER_LIGHT, a_body.y) * a_body.x * facing * (0.8 + 2.2 * shine);
    // Closer points add up: in small figures each one shines less, or the faces burn white.
    bodyLight *= u_bodyScale * smoothstep(0.0, 0.3, order);
    float becoming = smoothstep(0.5, 1.0, flight);
    light = mix(bodyLight, light, becoming);
    core = mix((0.72 + 0.45 * shine) * sqrt(u_bodyScale) * clamp(nearness, 0.6, 2.0), core, becoming);
    halo = mix(9.0 * shine, halo, becoming);
    float glow = sin(flight * 3.14159);
    light *= 1.0 + 1.1 * glow;
    core *= 1.0 + 0.35 * glow;

    float fading = exp(-max(a_position.y, 0.0) * REFLECTION_FADING);
    light *= mix(1.0, 0.26 * fading * (1.0 - smoothstep(0.0, 0.25, u_rise)), u_reflection);
    core *= 1.0 + 0.9 * u_reflection;
  } else {
    light *= smoothstep(a_shape.z - 0.2, a_shape.z + 1.2, u_limitingMagnitude);
  }

  if (gl_VertexID == u_accentIndex) {
    float strength = max(light.r, max(light.g, light.b));
    light = mix(light, u_accent * strength * 1.15, u_accentAmount);
    halo *= 1.0 + 0.25 * u_accentAmount;
  }

  gl_Position = projectToClip(position);
  vec2 screenPoint = (gl_Position.xy / gl_Position.w * vec2(0.5, -0.5) + 0.5) * u_screen;
  v_light = light * quietFactor(screenPoint);
  v_core = core * u_pixelRatio;
  v_halo = halo * u_pixelRatio;
  v_radius = max(v_core * 2.7, v_halo) + 0.5;
  gl_PointSize = v_radius * 2.0;
}
`;

const FRAGMENT = `
precision highp float;
in vec3 v_light;
in float v_radius;
in float v_core;
in float v_halo;
out vec4 fragColor;

void main() {
  float distance = length(gl_PointCoord - 0.5) * 2.0 * v_radius;
  float core = exp(-0.5 * (distance * distance) / (v_core * v_core) * 1.6);
  float halo = 0.0;
  if (v_halo > 0.5) {
    float reach = max(0.0, 1.0 - distance / v_halo);
    float spread = distance / (v_core * 2.2);
    halo = reach * reach * 0.36 / (1.0 + spread * spread);
  }
  fragColor = vec4(v_light * (core + halo), 0.0);
}
`;

/**
 * Creates the pass.
 * @param {WebGL2RenderingContext} gl
 * @param {{ field: object, palette: object }} options Point field and design token colours.
 */
export function createPointsPass(gl, { field, palette }) {
  const { program, uniforms } = createProgram(gl, { vertex: VERTEX, fragment: FRAGMENT });
  const vertexArray = gl.createVertexArray();
  gl.bindVertexArray(vertexArray);
  attachAttribute(gl, { program, name: 'a_direction', size: 3, data: field.directions });
  attachAttribute(gl, { program, name: 'a_light', size: 3, data: field.lights });
  attachAttribute(gl, { program, name: 'a_shape', size: 3, data: field.shapes });
  attachAttribute(gl, { program, name: 'a_body', size: 4, data: field.bodies });
  const positionBuffer = attachAttribute(gl, {
    program,
    name: 'a_position',
    size: 3,
    data: new Float32Array(field.count * 3),
    usage: gl.DYNAMIC_DRAW,
  });
  gl.useProgram(program);
  gl.uniform3fv(uniforms.u_accent, palette.accent);

  return {
    /** Draws the points, added to what is already there. */
    draw(scene) {
      gl.useProgram(program);
      gl.bindVertexArray(vertexArray);
      gl.enable(gl.BLEND);
      sendSharedUniforms(gl, uniforms, scene);
      if (scene.rise < 1) {
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, scene.posePositions);
      }
      gl.uniformMatrix3fv(uniforms.u_skyTurn, true, scene.skyTurn);
      gl.uniform3fv(uniforms.u_feet, scene.feetPosition);
      gl.uniform3fv(uniforms.u_groundRight, scene.groundRight);
      gl.uniform3fv(uniforms.u_groundForward, scene.groundForward);
      gl.uniform1f(uniforms.u_time, scene.timeSeconds);
      gl.uniform1f(uniforms.u_bodyScale, scene.bodyScale);
      gl.uniform1f(uniforms.u_gathering, scene.gathering);
      gl.uniform1f(uniforms.u_rise, scene.rise);
      gl.uniform1f(uniforms.u_limitingMagnitude, scene.limitingMagnitude);
      gl.uniform1f(uniforms.u_pixelRatio, scene.pixelRatio);
      gl.uniform1i(uniforms.u_accentIndex, scene.accentIndex);
      gl.uniform1f(uniforms.u_accentAmount, scene.accentAmount);
      if (scene.poolAmount > 0) {
        gl.uniform1f(uniforms.u_reflection, 1);
        gl.drawArrays(gl.POINTS, 0, field.bodyCount);
      }
      gl.uniform1f(uniforms.u_reflection, 0);
      gl.drawArrays(gl.POINTS, 0, field.count);
    },
  };
}
