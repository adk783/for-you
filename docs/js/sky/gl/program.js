/**
 * Thin WebGL2 helpers: programs, buffers, uniforms.
 */

const GLSL_VERSION = '#version 300 es\n';

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, GLSL_VERSION + source);
  gl.compileShader(shader);
  return shader;
}

/**
 * Links a program and looks its uniforms up.
 * @param {WebGL2RenderingContext} gl
 * @param {{ vertex: string, fragment: string }} sources GLSL without the version line.
 * @returns {{ program: WebGLProgram, uniforms: Record<string, WebGLUniformLocation> }}
 * @throws {Error} When the shaders do not compile.
 */
export function createProgram(gl, { vertex, fragment }) {
  const program = gl.createProgram();
  const shaders = [
    compileShader(gl, gl.VERTEX_SHADER, vertex),
    compileShader(gl, gl.FRAGMENT_SHADER, fragment),
  ];
  shaders.forEach((shader) => gl.attachShader(program, shader));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const logs = shaders.map((shader) => gl.getShaderInfoLog(shader)).join('\n');
    throw new Error(`Shader program failed: ${gl.getProgramInfoLog(program)}\n${logs}`);
  }
  shaders.forEach((shader) => gl.deleteShader(shader));

  const uniforms = {};
  const uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let index = 0; index < uniformCount; index += 1) {
    const { name } = gl.getActiveUniform(program, index);
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  return { program, uniforms };
}

/**
 * Creates a buffer and binds it to a float attribute of the current vertex array.
 * @param {WebGL2RenderingContext} gl
 * @param {Object} options
 * @param {WebGLProgram} options.program
 * @param {string} options.name Attribute name.
 * @param {number} options.size Components per vertex.
 * @param {Float32Array} options.data
 * @param {number} [options.usage]
 * @returns {WebGLBuffer}
 */
export function attachAttribute(gl, { program, name, size, data, usage = gl.STATIC_DRAW }) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  const location = gl.getAttribLocation(program, name);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
  return buffer;
}
