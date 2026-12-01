// Opt-in pigment pass for decoded wetland textures. The scene and all
// depth/coverage passes continue to composite the resulting sprites in 2D.
const vertexSource = `
attribute vec2 corner;
varying mediump vec2 uv;
void main() {
  uv = corner * .5 + .5;
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const fragmentSource = `
precision mediump float;
uniform sampler2D pigment;
uniform vec2 texel;
varying mediump vec2 uv;

float luminance(vec3 rgb) {
  return dot(rgb, vec3(.213, .715, .072));
}
void main() {
  vec4 leaf = texture2D(pigment, uv);
  vec4 left = texture2D(pigment, uv - vec2(2.0 * texel.x, texel.y));
  float green = smoothstep(.01, .13, leaf.g - max(leaf.r, leaf.b));
  float value = luminance(leaf.rgb);
  float edge = smoothstep(.025, .18, max(value - luminance(left.rgb), leaf.a - left.a));
  float dapple = .5 + .25 * sin(uv.y * 31.0 + sin(uv.x * 19.0) * 1.7)
                     + .25 * sin(uv.x * 35.0 + uv.y * 16.0);
  float shadow = green * smoothstep(.46, .94, uv.y) * (1.0 - smoothstep(.49, .71, value));
  float lit = edge * green * smoothstep(.26, .63, value) * smoothstep(.31, .86, dapple);
  vec3 rgb = leaf.rgb - shadow * vec3(.038, .067, .041) + lit * vec3(.14, .17, .066);
  gl_FragColor = vec4(rgb, leaf.a);
}`;

let state;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not allocate wetland shader');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
  return shader;
}

function makeState() {
  const gl = document.createElement('canvas').getContext('webgl', {
    alpha: true, antialias: false, depth: false, premultipliedAlpha: false,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = compile(gl, type, source);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.disable(gl.DITHER);
  gl.uniform1i(gl.getUniformLocation(program, 'pigment'), 0);
  return { gl, texel: gl.getUniformLocation(program, 'texel') };
}

export function bakeWetlandPigment(source) {
  if (state === undefined) {
    try { state = makeState(); } catch { state = null; }
  }
  if (!state || state.gl.isContextLost()) return null;

  const { gl, texel } = state;
  const { width, height } = source;
  gl.canvas.width = width;
  gl.canvas.height = height;
  gl.viewport(0, 0, width, height);
  gl.uniform2f(texel, 1 / width, 1 / height);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const ctx = output.getContext('2d');
  const pixels = ctx.createImageData(width, height);
  // UV row zero uses the first source row. The readback starts at that row.
  // One readback per decoded sprite keeps WebGL off the animation path.
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.data.buffer));
  if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return null;
  ctx.putImageData(pixels, 0, 0);
  performance.mark('drift-wetland-shader-bake');
  return output;
}
