// WebGL2 preview renderer. Draws the preview proxy into a canvas of the same size,
// one texel per pixel, so CSS zoom and pan never resample inside the pipeline.
// Sources are RGBA8 (JPEG, PNG, WebP), 16-bit camera RGB from a RAW decode, kept
// as an integer texture so no precision is lost before the shader develops it, or
// float camera RGB of a merged RAW HDR (RGB32F, read with texelFetch).
// Photos with Detail settings are rendered on the CPU (detailRenderer.mjs, the export
// engine) and drawn from that frame here; only the "before" side still runs the shader.
// The creative stage runs here; it needs the photo's native output size (grain scale) and,
// for bloom and halation, the glow map computed on the CPU (setCreative).
// Layers (compositeShader.mjs): with visible layers the photo is drawn into an RGBA8
// framebuffer, each layer is one pass between two such framebuffers (an adjustment layer is
// first run through this shader in direct mode), and the result is copied to the canvas.

import { CURVE_TABLE_SIZE } from './curves.mjs';
import { FRAGMENT_SHADER, VERTEX_SHADER } from './shader.mjs';
import { COMPOSITE_SHADER, COPY_SHADER } from './compositeShader.mjs';
import { FINE_SEED, grainScale } from './creative.mjs';
import { noiseCell } from './digital.mjs';

const UNIFORMS = ['uSource', 'uDirect', 'uWhiteBalanceActive', 'uWhiteBalance', 'uExposureGain', 'uToneActive', 'uContrast',
  'uHighlights', 'uShadows', 'uWhites', 'uBlacks', 'uVibrance', 'uSaturation', 'uNeutral',
  'uRaw', 'uRawSource', 'uRawGain', 'uRawMatrix', 'uRawWhite', 'uRolloffWhite', 'uRolloffKnee', 'uProfileActive', 'uProfileCurve', 'uProfileCamera', 'uShadowLift', 'uHdr', 'uHdrSource',
  'uBaseNeutral', 'uCurvesActive', 'uCurveActive', 'uCurves', 'uHslActive', 'uHslHue', 'uHslSat', 'uHslLum',
  'uLutActive', 'uLut', 'uLutSize', 'uLutDomainMin', 'uLutDomainMax', 'uLutIntensity',
  'uGeometry', 'uGeometryMatrix', 'uOutputSize', 'uCoverage', 'uCoverageScale', 'uSourceSize', 'uBackground', 'uOpaque',
  'uCreative', 'uBleach', 'uBleachParams', 'uFade', 'uFadeBlack', 'uFadeShoulder', 'uFadeWhite', 'uGrade', 'uGradeTint', 'uGradeLum',
  'uGradeBalance', 'uGradeExponent', 'uVignette', 'uVignetteParams', 'uVignetteExponent', 'uGrain', 'uGrainParams', 'uGrainSeed',
  'uGrainFineSeed', 'uBloom', 'uBloomAmount', 'uHalation', 'uHalationAmount', 'uHalationTint', 'uGlow',
  'uDiffusion', 'uDiffusionAmount', 'uDiffuse', 'uSensor', 'uSensorMatrix', 'uResponse', 'uResponseParams', 'uClip', 'uClipGain',
  'uQuantize', 'uQuantizeSteps', 'uNoise', 'uNoiseParams', 'uNoiseSeed'];
const BACKGROUND_CODES = { transparent: 0, white: 1, black: 2 };

function opaqueRgba({ kind, data }) {
  if (kind === 'raw' || kind === 'hdr') return true;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
  return true;
}

// Texture units: the photo, the curve table, the 3D LUT, a RAW photo, a merged HDR, the glow map, soft focus,
// and for layer passes the layer (or adjusted composite) and the composite so far.
const UNIT = { source: 0, curves: 1, lut: 2, raw: 3, hdr: 4, glow: 5, diffuse: 6, layer: 7, backdrop: 8, mask: 9 };
const COMPOSITE_UNIFORMS = ['uBackdrop', 'uLayer', 'uAdjust', 'uMatrix', 'uOutputSize', 'uScale', 'uOpaque', 'uOpacity', 'uMode', 'uMask', 'uMasked', 'uMerge', 'uClip'];

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// Frames kept between composites (the photo's own frame and one adjustment pass's output).
const FRAME_CACHE = 2;
// Pixels of a warm-up's first band: about 1/20 of a 4096 × 2731 preview, a small fraction of a
// second in SwiftShader and well under a millisecond on a phone GPU (later bands adapt).
const WARM_BAND_PIXELS = 1 << 19;

/** An RGB16UI texture; integer textures are only read with texelFetch, so NEAREST. */
function rawTexture(gl, width, height, data) {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + UNIT.raw);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16UI, width, height, 0, gl.RGB_INTEGER, gl.UNSIGNED_SHORT, data);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));
  return texture;
}

/** An RGB32F texture of merged HDR camera values (not filterable, so NEAREST and texelFetch). */
function hdrTexture(gl, width, height, data) {
  gl.activeTexture(gl.TEXTURE0 + UNIT.hdr);
  const texture = floatTexture(gl, gl.TEXTURE_2D);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB32F, width, height, 0, gl.RGB, gl.FLOAT, data);
  return texture;
}

/** A float texture read only with texelFetch: NEAREST, so no filtering extension is needed. */
function floatTexture(gl, target) {
  const texture = gl.createTexture();
  gl.bindTexture(target, texture);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(target, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, ...(target === gl.TEXTURE_3D ? [gl.TEXTURE_WRAP_R] : [])].forEach((name) => gl.texParameteri(target, name, gl.CLAMP_TO_EDGE));
  return texture;
}

function link(gl, fragmentSource) {
  return finishLink(gl, startLink(gl, fragmentSource));
}

/**
 * Compiles and links without asking for the result, so the driver can work in the background
 * (asking for a status waits for it); finishLink checks the result and throws its log.
 */
function startLink(gl, fragmentSource) {
  const program = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, VERTEX_SHADER], [gl.FRAGMENT_SHADER, fragmentSource]].map(([type, source]) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.bindAttribLocation(program, 0, 'aPosition');
  gl.linkProgram(program);
  return { program, shaders };
}

function finishLink(gl, { program, shaders }) {
  const linked = gl.getProgramParameter(program, gl.LINK_STATUS);
  const logs = linked ? '' : shaders.map((shader) => (gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(shader))).join(' ');
  shaders.forEach((shader) => gl.deleteShader(shader));
  if (!linked) {
    const message = logs.trim() ? `Shader compile failed: ${logs.trim()}` : `Shader link failed: ${gl.getProgramInfoLog(program)}`;
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

/** An RGBA8 texture read with texelFetch (NEAREST, clamped), optionally filled with straight RGBA8 rows. */
function rgbaTexture(gl, width, height, data = null) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  const pixels = data && (data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));
  return texture;
}

/** A single-channel 8-bit texture (mask coverage codes), sampled with texelFetch. */
function r8Texture(gl, width, height, data) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));
  return texture;
}

/** Uploads the box { x0, y0, x1, y1 } of a full-size R8 raster into its texture. */
function uploadR8Box(gl, texture, { width, data }, { x0, y0, x1, y1 }) {
  if (x1 <= x0 || y1 <= y0) return;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RED, gl.UNSIGNED_BYTE, bytes);
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
}

/**
 * Tries to create a WebGL2 context suitable for the editor.
 * :returns: { gl, reason } where gl is null and reason says why when it is unsuitable.
 *   A canvas that returned a context (even an unsuitable one) cannot be reused for 2D.
 */
export function probeEditorContext(canvas) {
  try {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return { gl: null, reason: 'WebGL2 is not available in this browser.' };
    const format = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    // highp float with a 23-bit mantissa is what the parity tolerances assume.
    if (!format || format.precision < 23) return { gl: null, reason: `The GPU's high-precision float has ${format?.precision ?? 0} bits; 23 are needed.` };
    return { gl, reason: null };
  } catch (error) {
    return { gl: null, reason: `WebGL2 failed to start: ${error.message}` };
  }
}

/** Returns a WebGL2 context suitable for the editor, or null. */
export const createEditorContext = (canvas) => probeEditorContext(canvas).gl;

export class GlRenderer {
  constructor(canvas, gl = createEditorContext(canvas)) {
    if (!gl) throw new Error('WebGL2 is not available.');
    this.canvas = canvas;
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const program = link(gl, FRAGMENT_SHADER);
    this.program = program;
    this.uniforms = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.texture = null;
    this.width = 0;
    this.height = 0;
    // Curve table and LUT start as tiny placeholders so every sampler is always complete.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0 + UNIT.curves);
    this.curveTexture = floatTexture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
    this.curveTable = null;
    gl.activeTexture(gl.TEXTURE0 + UNIT.lut);
    this.lutTexture = floatTexture(gl, gl.TEXTURE_3D);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB32F, 1, 1, 1, 0, gl.RGB, gl.FLOAT, new Float32Array(3));
    this.lutData = null;
    // Placeholders keep both photo samplers complete whichever kind of source is shown.
    this.rawPlaceholder = rawTexture(gl, 1, 1, new Uint16Array(3));
    this.hdrPlaceholder = hdrTexture(gl, 1, 1, new Float32Array(3));
    gl.activeTexture(gl.TEXTURE0);
    this.sourcePlaceholder = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.sourcePlaceholder);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.activeTexture(gl.TEXTURE0 + UNIT.glow);
    this.glowTexture = floatTexture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
    this.glowData = null;
    gl.activeTexture(gl.TEXTURE0 + UNIT.diffuse);
    this.diffuseTexture = floatTexture(gl, gl.TEXTURE_2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1, 1, 0, gl.RGBA, gl.FLOAT, new Float32Array(4));
    this.diffuseData = null;
    this.creative = { nativeWidth: 0, nativeHeight: 0, glow: null };
    gl.activeTexture(gl.TEXTURE0);
    this.raw = false;
    this.hdr = false;
    this.renderedTexture = null;
    this.geometry = null;
    // Layer compositing, created when a photo first shows layers.
    this.compositor = null;
    this.targets = [];
    this.layerTextures = new Map();
    // Mask coverage (R8) of masked passes, by the pass's mask key.
    this.maskTextures = new Map();
    // Mask texture uploads since creation: whole textures and dirty boxes (browser checks read it).
    this.maskUploads = { full: 0, partial: 0 };
  }

  /**
   * Context of the creative stage: the photo's output size at full resolution (grain is
   * scaled as a downscale of it) and the glow map ({ width, height, data } RGBA float,
   * creative.packGlow, with `diffuse` for soft focus), or null while it is not computed
   * (bloom, halation and soft focus are left out).
   */
  setCreative({ nativeWidth = 0, nativeHeight = 0, glow = null } = {}) {
    this.creative = { nativeWidth, nativeHeight, glow };
    if (!glow) return;
    const { gl } = this;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (glow.data !== this.glowData) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.glow);
      gl.bindTexture(gl.TEXTURE_2D, this.glowTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, glow.width, glow.height, 0, gl.RGBA, gl.FLOAT, glow.data);
      this.glowData = glow.data;
    }
    if (glow.diffuse && glow.diffuse !== this.diffuseData) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.diffuse);
      gl.bindTexture(gl.TEXTURE_2D, this.diffuseTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, glow.width, glow.height, 0, gl.RGBA, gl.FLOAT, glow.diffuse);
      this.diffuseData = glow.diffuse;
    }
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Output size: the geometry's when one is set, else the source's. */
  get outWidth() { return this.geometry?.width ?? this.width; }

  get outHeight() { return this.geometry?.height ?? this.height; }

  /**
   * Sets the preview geometry (warp.mjs warpSpec for the current source), or null. The
   * canvas takes the output size.
   */
  setGeometry(spec) {
    this.geometry = spec ?? null;
    if (this.geometry && this.opaque === undefined) this.opaque = Boolean(this.uploaded?.data) && opaqueRgba(this.uploaded);
    if (this.canvas.width !== this.outWidth) this.canvas.width = this.outWidth;
    if (this.canvas.height !== this.outHeight) this.canvas.height = this.outHeight;
  }

  /** Uploads the curve table when it changed (tables are cached per curve set). */
  setCurves(table) {
    if (table === this.curveTable) return;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNIT.curves);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, CURVE_TABLE_SIZE, 1, 0, gl.RGBA, gl.FLOAT, table);
    this.curveTable = table;
  }

  /** Uploads a LUT's grid (red along x, green along y, blue along z) when it changed. */
  setLut(lut) {
    if (lut.data === this.lutData) return;
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + UNIT.lut);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB32F, lut.size, lut.size, lut.size, 0, gl.RGB, gl.FLOAT, lut.data);
    this.lutData = lut.data;
  }

  get lost() {
    return this.gl.isContextLost();
  }

  /**
   * Uploads the source pixels: an ImageBitmap (decoded with premultiplyAlpha 'none'),
   * { width, height, data } RGBA8, { kind: 'raw', width, height, data } RGB16, or
   * { kind: 'hdr', width, height, data } float RGB.
   */
  setSource(source) {
    const { gl } = this;
    this.releaseSource();
    const { width, height } = source;
    if (width > this.maxTextureSize || height > this.maxTextureSize) {
      throw new Error(`Preview ${width}×${height} exceeds this GPU's ${this.maxTextureSize}px texture limit.`);
    }
    this.raw = source.kind === 'raw';
    this.hdr = source.kind === 'hdr';
    this.geometry = null;
    // The warp interpolates opaque sources without premultiplying, as warpRows() does;
    // checked when a geometry first needs it.
    this.opaque = undefined;
    this.uploaded = source;
    if (this.raw || this.hdr) {
      this.texture = this.raw ? rawTexture(gl, width, height, source.data) : hdrTexture(gl, width, height, source.data);
      this.width = width;
      this.height = height;
      this.canvas.width = width;
      this.canvas.height = height;
      return;
    }
    this.texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (source.data) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, source.data);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;
  }

  /**
   * Retouched source pixels (pipeline/retouch.mjs): the same kind and size as the source,
   * drawn by every processed pass while the untouched source stays for "before". `dirty`
   * ({ x0, y0, x1, y1 }) updates only that box of an existing retouched texture; null clears it.
   */
  setRetouched(image, dirty = null) {
    const { gl } = this;
    // Clearing what is not there changes no frame; the viewer does it on every brush move, and
    // a new version would discard the kept frames each time (Interval 22.9).
    if (!image && !this.retouched) return;
    this.retouchVersion = (this.retouchVersion ?? 0) + 1;
    if (!image || !this.texture) {
      if (this.retouched) gl.deleteTexture(this.retouched);
      this.retouched = null;
      return;
    }
    const { width, height } = image;
    if (this.retouched && dirty && width === this.width && height === this.height) {
      const unit = this.raw ? UNIT.raw : this.hdr ? UNIT.hdr : 0;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.retouched);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, dirty.x0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, dirty.y0);
      const [format, type] = this.raw ? [gl.RGB_INTEGER, gl.UNSIGNED_SHORT] : this.hdr ? [gl.RGB, gl.FLOAT] : [gl.RGBA, gl.UNSIGNED_BYTE];
      const data = this.raw || this.hdr ? image.data : (image.data instanceof Uint8Array ? image.data : new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength));
      gl.texSubImage2D(gl.TEXTURE_2D, 0, dirty.x0, dirty.y0, dirty.x1 - dirty.x0, dirty.y1 - dirty.y0, format, type, data);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      return;
    }
    if (this.retouched) gl.deleteTexture(this.retouched);
    if (this.raw) this.retouched = rawTexture(gl, width, height, image.data);
    else if (this.hdr) this.retouched = hdrTexture(gl, width, height, image.data);
    else {
      this.retouched = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.retouched);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, image.data instanceof Uint8Array ? image.data : new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength));
      [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST));
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((name) => gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE));
    }
  }

  /**
   * Draws the source through the pipeline.
   * :param params: deriveParams() result
   * :param options: { split, before } `split` is the fraction of the width (from the
   *   left) drawn with `before` instead: the untouched source by default, which a RAW
   *   photo does not have, so it passes its neutral development (deriveParams of neutral
   *   settings with the same RAW info); `rendered` is a CPU-rendered RGBA8 frame
   *   { width, height, data } (the Detail preview) drawn instead of the pipeline, scaled
   *   to the canvas when it is smaller
   */
  render(params, { split = 0, before = null, rendered = null, layers = null, renderedDirty = null, baseKey = null, keepFrames = false } = {}) {
    const { gl } = this;
    if (!this.texture) return;
    this.last = [params, { split, before, rendered, layers, baseKey }];
    const width = this.outWidth;
    const height = this.outHeight;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    if (layers?.length) {
      this.composite(params, rendered, layers, baseKey);
    } else {
      // `keepFrames`: frames warmed for a stroke about to start (warmStep) stay. Targets a
      // warm-up made for a stroke that never came are freed with them.
      if (!keepFrames) {
        if (this.warmedTargets) this.releaseTargets();
        else this.releaseFrames();
      }
      gl.viewport(0, 0, width, height);
      if (rendered) this.draw({ ...params, neutral: true }, this.uploadRendered(rendered, renderedDirty));
      else this.draw(params);
    }
    // Pixel x is "before" when its centre lies left of the split, (x + 0.5) / width < split.
    const columns = Math.min(width, Math.max(0, Math.ceil(split * width - 0.5)));
    if (columns > 0) {
      gl.useProgram(this.program);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, columns, height);
      this.draw(before ?? { ...params, neutral: true }, null, false, true);
      gl.disable(gl.SCISSOR_TEST);
    }
  }

  /**
   * Draws the photo into a framebuffer, applies each layer pass (composite.mjs raster passes
   * with a `key`, adjustment passes with derived `params`) and copies the result to the canvas.
   * With a `baseKey` (the caller's key for everything the photo's own frame depends on), the
   * photo's frame and the first adjustment pass's output are kept between frames (at most
   * FRAME_CACHE targets): while a brush paints a local adjustment only its mask changes, so each
   * move then costs the mask composite and the copy instead of two full pipeline draws.
   */
  composite(params, rendered, layers, baseKey = null) {
    const { gl } = this;
    const width = this.outWidth;
    const height = this.outHeight;
    const c = this.ensureCompositor();
    // A stroke started before a warm-up finished: its frames are drawn here, whole.
    this.abandonWarm();
    this.warmedTargets = false;
    // Groups (composite.mjs 'begin'/'end'): each open group holds a target, besides the ping-pong
    // pair and the adjustment scratch (targets[2]).
    let depth = 0;
    let deepest = 0;
    for (const { kind } of layers) {
      if (kind === 'begin') deepest = Math.max(deepest, (depth += 1));
      if (kind === 'end') depth -= 1;
    }
    const targets = this.ensureTargets(width, height, deepest ? 3 + deepest : layers.some(({ kind }) => kind === 'adjust') ? 3 : 2);
    gl.viewport(0, 0, width, height);
    // Keys of cacheable frames; null once a frame depends on something not keyed.
    let key = baseKey && !rendered ? `${this.stateKey()}|${baseKey}` : null;
    const pinned = new Set();
    let current;
    if (key) {
      current = this.cachedFrame(key, pinned, () => this.draw(params));
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].framebuffer);
      gl.useProgram(this.program);
      if (rendered) this.draw({ ...params, neutral: true }, this.uploadRendered(rendered));
      else this.draw(params);
      current = targets[0];
    }
    // A free target: never the one being read, the adjustment scratch or one an open group holds.
    const stack = [];
    const writable = () => targets.find((target, i) => i !== 2 && target !== current && !stack.some((entry) => entry.target === target || entry.from === target));
    const used = new Set();
    const usedMasks = new Set();
    for (const pass of layers) {
      let layerTexture;
      let backdrop = current;
      let merge = 0;
      if (pass.kind === 'begin') {
        // Kept frames depend only on the photo and the first adjustment over it.
        key = null;
        if (!pass.isolate) { stack.push({ from: current, target: current }); continue; } // eslint-disable-line no-continue
        stack.push({ target: current, from: null });
        current = writable();
        gl.bindFramebuffer(gl.FRAMEBUFFER, current.framebuffer);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        continue; // eslint-disable-line no-continue
      }
      if (pass.kind === 'end') {
        const entry = stack.pop();
        // Isolated: the group's target over the one below; pass-through: the drawn result faded back toward its start.
        layerTexture = current.texture;
        backdrop = entry.from ?? entry.target;
        merge = entry.from ? 2 : 1;
      } else if (pass.kind === 'adjust') {
        const adjustKey = key && pass.adjustments ? `${key}>${JSON.stringify(pass.adjustments)}|${pass.lut?.sha256 ?? ''}` : null;
        const input = current;
        const drawPass = () => this.draw(pass.params, input.texture, true);
        if (adjustKey) {
          layerTexture = this.cachedFrame(adjustKey, pinned, drawPass)?.texture;
        }
        if (!layerTexture) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, targets[2].framebuffer);
          gl.useProgram(this.program);
          drawPass();
          layerTexture = targets[2].texture;
        }
      } else {
        layerTexture = this.layerTexture(pass);
        used.add(pass.key);
      }
      // After a pop, the group's own target is free again, but it is read by this draw.
      const next = targets.find((target, i) => i !== 2 && target !== current && target !== backdrop && !stack.some((entry) => entry.target === target || entry.from === target));
      // Painting one local adjustment over kept frames: the target still holds the last frame,
      // which differs only where the mask changed since then, so only that box is composited
      // (each pixel reads its own texels: the result equals a full draw). Interval 22.9.
      const change = pass.mask?.raster.change;
      const inputs = layers.length === 1 && pass.kind === 'adjust' && key && change && pass.mask.raster.width === width && pass.mask.raster.height === height
        ? `${key}>${JSON.stringify(pass.adjustments)}|${pass.lut?.sha256 ?? ''}|${pass.opacity}|${pass.mode}` : null;
      const held = this.partialComposite;
      const follows = inputs && held?.target === next && held.inputs === inputs && held.key === change.key && change.from !== null && change.from === held.version;
      this.partialComposite = inputs ? { target: next, inputs, key: change.key, version: change.version } : null;
      // A composite depends on the mask, which changes while painting: not cached.
      key = null;
      // Nothing changed since the held frame: it is the result.
      const unchanged = follows && !change.dirty;
      gl.bindFramebuffer(gl.FRAMEBUFFER, next.framebuffer);
      if (follows && !unchanged) {
        const { x0, y0, x1, y1 } = change.dirty;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, height - y1, x1 - x0, y1 - y0);
        this.compositeBoxes = (this.compositeBoxes ?? 0) + 1;
      }
      gl.useProgram(c.program);
      const u = c.uniforms;
      gl.activeTexture(gl.TEXTURE0 + UNIT.backdrop);
      gl.bindTexture(gl.TEXTURE_2D, backdrop.texture);
      gl.uniform1i(u.uBackdrop, UNIT.backdrop);
      gl.activeTexture(gl.TEXTURE0 + UNIT.layer);
      gl.bindTexture(gl.TEXTURE_2D, layerTexture);
      gl.uniform1i(u.uLayer, UNIT.layer);
      gl.uniform1i(u.uAdjust, pass.kind === 'adjust' ? 1 : 0);
      gl.uniform1i(u.uMerge, merge);
      gl.uniform1i(u.uClip, pass.clip ? 1 : 0);
      gl.uniformMatrix3fv(u.uMatrix, true, new Float32Array(pass.matrix ?? IDENTITY));
      gl.uniform2f(u.uOutputSize, width, height);
      gl.uniform1f(u.uScale, pass.scale ?? 1);
      gl.uniform1i(u.uOpaque, pass.opaque ? 1 : 0);
      gl.uniform1f(u.uOpacity, pass.opacity);
      gl.uniform1i(u.uMode, pass.mode);
      gl.activeTexture(gl.TEXTURE0 + UNIT.mask);
      gl.bindTexture(gl.TEXTURE_2D, pass.mask ? this.maskTexture(pass.mask) : this.maskPlaceholder());
      gl.uniform1i(u.uMask, UNIT.mask);
      gl.uniform1i(u.uMasked, pass.mask ? 1 : 0);
      if (pass.mask) usedMasks.add(pass.mask.key);
      if (!unchanged) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (follows) gl.disable(gl.SCISSOR_TEST);
      current = next;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(c.copy);
    gl.activeTexture(gl.TEXTURE0 + UNIT.backdrop);
    gl.bindTexture(gl.TEXTURE_2D, current.texture);
    gl.uniform1i(c.frame, UNIT.backdrop);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
    // Rasters of layers no longer shown are released.
    for (const [key, entry] of this.layerTextures) {
      if (!used.has(key)) { gl.deleteTexture(entry.texture); this.layerTextures.delete(key); }
    }
    for (const [key, entry] of this.maskTextures) {
      if (!usedMasks.has(key)) { gl.deleteTexture(entry.texture); this.maskTextures.delete(key); }
    }
  }

  /**
   * The R8 coverage texture of a pass's mask ({ key, raster }), uploaded once per raster. While the
   * brush paints, every new point is a new mask (a new key) whose raster says which box changed
   * since an earlier version (mask.mjs `change`): when this renderer holds that version, only the
   * box is uploaded into the same texture. Allocating and uploading a whole full-size texture on
   * every pointer move was the brush's GPU stall (Interval 22.8).
   */
  maskTexture({ key, raster }) {
    const cached = this.maskTextures.get(key);
    if (cached?.raster === raster) return cached.texture;
    const { gl } = this;
    const change = raster.change;
    if (!cached && change && change.from !== null) {
      for (const [heldKey, held] of this.maskTextures) {
        const was = held.raster;
        if (was.width !== raster.width || was.height !== raster.height || was.change?.key !== change.key || was.change.version !== change.from) continue; // eslint-disable-line no-continue
        if (change.dirty) uploadR8Box(gl, held.texture, raster, change.dirty);
        this.maskTextures.delete(heldKey);
        this.maskTextures.set(key, { texture: held.texture, raster });
        this.maskUploads.partial += 1;
        return held.texture;
      }
    }
    if (cached) gl.deleteTexture(cached.texture);
    const texture = r8Texture(gl, raster.width, raster.height, raster.data);
    this.maskTextures.set(key, { texture, raster });
    this.maskUploads.full += 1;
    return texture;
  }

  /**
   * Identity of the renderer state a frame depends on besides the caller's key: source, retouch,
   * geometry, creative (glow) inputs and the output size. A new object means a new frame.
   */
  stateKey() {
    const ids = (this.objectIds ??= new WeakMap());
    const id = (object) => {
      if (!object || typeof object !== 'object') return 0;
      if (!ids.has(object)) ids.set(object, (this.nextObjectId = (this.nextObjectId ?? 0) + 1));
      return ids.get(object);
    };
    const { nativeWidth = 0, nativeHeight = 0, glow = null } = this.creative ?? {};
    return `${id(this.uploaded)}.${id(this.texture)}.${this.retouchVersion ?? 0}.${id(this.geometry)}.${nativeWidth}x${nativeHeight}.${id(glow?.data)}.${id(glow?.diffuse)}.${this.outWidth}x${this.outHeight}`;
  }

  /**
   * A kept frame for `key`, drawn by `draw` into a free target when missing. `pinned` holds the
   * frames this composite still reads, which are never reused for another key. Null when every
   * target is pinned (the caller draws uncached).
   */
  cachedFrame(key, pinned, draw) {
    const { gl } = this;
    this.frames ??= new Map();
    const hit = this.frames.get(key);
    if (hit) {
      this.frames.delete(key);
      this.frames.set(key, hit);
      pinned.add(hit);
      this.frameHits = (this.frameHits ?? 0) + 1;
      return hit;
    }
    const target = this.frameTarget(pinned);
    if (!target) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, this.outWidth, this.outHeight);
    gl.useProgram(this.program);
    draw();
    this.frames.set(key, target);
    pinned.add(target);
    this.frameMisses = (this.frameMisses ?? 0) + 1;
    return target;
  }

  /**
   * A target for a frame about to be drawn: a new one while fewer than FRAME_CACHE are kept (a
   * warm-up's unfinished frame counts), else the least recently used frame that is not pinned.
   */
  frameTarget(pinned) {
    const { gl } = this;
    this.frames ??= new Map();
    if (this.frames.size + (this.warmJob?.target ? 1 : 0) < FRAME_CACHE) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.layer);
      const texture = rgbaTexture(gl, this.outWidth, this.outHeight);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { texture, framebuffer, width: this.outWidth, height: this.outHeight };
    }
    const [oldKey, oldest] = [...this.frames].find(([, frame]) => !pinned.has(frame)) ?? [];
    if (!oldest) return null;
    this.frames.delete(oldKey);
    return oldest;
  }

  /**
   * One step of drawing ahead of a stroke the kept frames its first point reads: the photo's
   * frame and, when `pass` (the first layer pass) is an adjustment, its output, under the keys
   * composite() uses for the same `params` and `baseKey`. Until then nothing is composited, so the
   * first point would allocate the targets and draw both through the whole pipeline (Interval
   * 22.10). Each step draws one band of rows (from WARM_BAND_PIXELS) and flushes it, and the next waits
   * until a fence says the GPU has finished it: commands already submitted cannot be withdrawn,
   * so a stroke starting meanwhile shares the GPU (and, with a software GPU, the CPU) with one
   * band at most, not two whole frames (Interval 22.11). A frame is kept once its last band is
   * drawn; a stroke (composite) drops an unfinished one. Each pixel is drawn exactly as a whole
   * frame would draw it, so a warmed frame equals an uncached one.
   * :returns: true while steps remain (call again later), false when done or impossible
   */
  warmStep(params, baseKey, pass = null) {
    const { gl } = this;
    if (!this.texture || this.lost || !baseKey) { this.abandonWarm(); return false; }
    const key = `${this.stateKey()}|${baseKey}`;
    const adjustKey = pass?.kind === 'adjust' && pass.adjustments ? `${key}>${JSON.stringify(pass.adjustments)}|${pass.lut?.sha256 ?? ''}` : null;
    let job = this.warmJob;
    if (job && (job.key !== key || job.adjustKey !== adjustKey)) { this.abandonWarm(); job = null; }
    if (job?.fence) {
      if (gl.getSyncParameter(job.fence, gl.SYNC_STATUS) !== gl.SIGNALED) { job.waits += 1; return true; }
      gl.deleteSync(job.fence);
      job.fence = null;
      // The band size follows the GPU: doubled while each band is done by the next step, halved
      // when one took several (a phone GPU warms in a few steps, a software one in small bands).
      // Timing bands instead warmed the WebKit iPhone emulation 3× slower (Interval 22.11).
      if (!job.waits) job.rows *= 2;
      else if (job.waits > 2) job.rows = Math.max(job.minRows, Math.floor(job.rows / 2));
      job.waits = 0;
    }
    this.frames ??= new Map();
    if (!job) {
      if (this.frames.has(key) && (!adjustKey || this.frames.has(adjustKey))) return false;
      this.ensureCompositor();
      const made = this.targets[0]?.width !== this.outWidth || this.targets[0]?.height !== this.outHeight;
      this.ensureTargets(this.outWidth, this.outHeight, adjustKey ? 3 : 2);
      if (made) this.warmedTargets = true;
      const rows = Math.max(1, Math.floor(WARM_BAND_PIXELS / this.outWidth));
      job = this.warmJob = { key, adjustKey, target: null, frameKey: null, row: 0, rows, minRows: Math.max(1, rows >> 2), waits: 0 };
    }
    if (!job.target) {
      // The next frame to draw: the photo's, then the adjustment pass's over it.
      job.frameKey = this.frames.has(key) ? adjustKey : key;
      if (!job.frameKey || this.frames.has(job.frameKey)) { this.warmJob = null; return false; }
      const base = this.frames.get(key);
      job.target = this.frameTarget(new Set(base ? [base] : []));
      if (!job.target) { this.warmJob = null; return false; }
      job.row = 0;
    }
    const width = this.outWidth;
    const height = this.outHeight;
    const rows = Math.min(job.rows, height - job.row);
    const base = job.frameKey === key ? null : this.frames.get(key);
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, job.target.framebuffer);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.program);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, job.row, width, rows);
    if (base) this.draw(pass.params, base.texture, true);
    else this.draw(params);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    this.warmBands = (this.warmBands ?? 0) + 1;
    job.row += rows;
    if (job.row >= height) {
      this.frames.set(job.frameKey, job.target);
      job.target = null;
      this.framesWarmed = (this.framesWarmed ?? 0) + 1;
    }
    job.fence = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) ?? null;
    // Queued commands run at the next flush: without one they wait for the stroke's first frame.
    gl.flush();
    return true;
  }

  /** Drops a warm-up in progress and the frame it had not finished. */
  abandonWarm() {
    const job = this.warmJob;
    if (!job) return;
    const { gl } = this;
    this.warmJob = null;
    if (job.fence) gl.deleteSync(job.fence);
    if (job.target) { gl.deleteFramebuffer(job.target.framebuffer); gl.deleteTexture(job.target.texture); }
  }

  /** Frees the kept frames (no layers shown, a new size, a lost or disposed context). */
  releaseFrames() {
    this.abandonWarm();
    if (!this.frames?.size) return;
    const { gl } = this;
    this.frames.forEach(({ texture, framebuffer }) => { gl.deleteFramebuffer(framebuffer); gl.deleteTexture(texture); });
    this.frames.clear();
  }

  /** A 1 × 1 texture bound to the mask unit by unmasked passes. */
  maskPlaceholder() {
    this.emptyMask ??= r8Texture(this.gl, 1, 1, new Uint8Array([255]));
    return this.emptyMask;
  }

  /**
   * Starts compiling the layer and mask programs before they are first needed (a masked pass, a
   * layer): linking takes hundreds of milliseconds on some drivers, and with
   * KHR_parallel_shader_compile it runs without blocking. Cheap to call more than once.
   * :returns: true once the programs are ready (or were never started), false while linking
   */
  prepareCompositor() {
    if (this.compositor || this.lost) return true;
    const { gl } = this;
    if (!this.pendingCompositor) {
      this.parallelCompile ??= gl.getExtension('KHR_parallel_shader_compile');
      this.pendingCompositor = { program: startLink(gl, COMPOSITE_SHADER), copy: startLink(gl, COPY_SHADER) };
    }
    const done = this.parallelCompile?.COMPLETION_STATUS_KHR;
    return !done || [this.pendingCompositor.program, this.pendingCompositor.copy].every(({ program }) => gl.getProgramParameter(program, done));
  }

  ensureCompositor() {
    if (this.compositor) return this.compositor;
    const { gl } = this;
    const pending = this.pendingCompositor ?? { program: startLink(gl, COMPOSITE_SHADER), copy: startLink(gl, COPY_SHADER) };
    this.pendingCompositor = null;
    const program = finishLink(gl, pending.program);
    const copy = finishLink(gl, pending.copy);
    this.compositor = {
      program,
      uniforms: Object.fromEntries(COMPOSITE_UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])),
      copy,
      frame: gl.getUniformLocation(copy, 'uFrame'),
    };
    return this.compositor;
  }

  /** `count` RGBA8 framebuffers of the output size (made or resized as needed). */
  ensureTargets(width, height, count) {
    const { gl } = this;
    if (this.targets.length && (this.targets[0].width !== width || this.targets[0].height !== height)) this.releaseTargets();
    // Group targets (beyond the ping-pong pair and the scratch) are freed once no group needs them.
    if (this.targets.length > Math.max(3, count)) {
      this.partialComposite = null;
      this.warmedTargets = false;
      this.targets.splice(Math.max(3, count)).forEach(({ texture, framebuffer }) => { gl.deleteFramebuffer(framebuffer); gl.deleteTexture(texture); });
    }
    while (this.targets.length < count) {
      gl.activeTexture(gl.TEXTURE0 + UNIT.layer);
      const texture = rgbaTexture(gl, width, height);
      const framebuffer = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('This GPU cannot render layers into a framebuffer.');
      this.targets.push({ texture, framebuffer, width, height });
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.targets;
  }

  releaseTargets() {
    const { gl } = this;
    this.partialComposite = null;
    this.warmedTargets = false;
    this.releaseFrames();
    this.targets.forEach(({ texture, framebuffer }) => { gl.deleteFramebuffer(framebuffer); gl.deleteTexture(texture); });
    this.targets = [];
  }

  /** The texture of a raster pass, uploaded once per raster. */
  layerTexture({ key, raster }) {
    const cached = this.layerTextures.get(key);
    if (cached?.raster === raster) return cached.texture;
    const { gl } = this;
    if (cached) gl.deleteTexture(cached.texture);
    if (raster.width > this.maxTextureSize || raster.height > this.maxTextureSize) throw new Error(`A layer of ${raster.width}×${raster.height} exceeds this GPU's ${this.maxTextureSize}px texture limit.`);
    gl.activeTexture(gl.TEXTURE0 + UNIT.layer);
    const texture = rgbaTexture(gl, raster.width, raster.height, raster.data);
    this.layerTextures.set(key, { texture, raster });
    return texture;
  }

  /** Frees the layer framebuffers and rasters (while no layer is shown). */
  releaseLayers() {
    this.releaseTargets();
    this.layerTextures.forEach(({ texture }) => this.gl.deleteTexture(texture));
    this.layerTextures.clear();
    this.maskTextures.forEach(({ texture }) => this.gl.deleteTexture(texture));
    this.maskTextures.clear();
  }

  /** Uploads a CPU-rendered RGBA8 frame into its own texture (linear filtering for scaling). */
  uploadRendered({ width, height, data }, dirty = null) {
    const { gl } = this;
    if (!this.renderedTexture) this.renderedTexture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.renderedTexture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // The same frame buffer changed only in `dirty` (a brush move over local Detail): upload that box.
    const uploaded = this.renderedUpload;
    if (dirty && uploaded?.data === data && uploaded.width === width && uploaded.height === height) {
      if (dirty.x1 > dirty.x0 && dirty.y1 > dirty.y0) {
        const bytes = data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, dirty.x0, dirty.y0, dirty.x1 - dirty.x0, dirty.y1 - dirty.y0, gl.RGBA, gl.UNSIGNED_BYTE, bytes.subarray((dirty.y0 * width + dirty.x0) * 4));
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      }
      return this.renderedTexture;
    }
    this.renderedUpload = { data, width, height };
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data instanceof Uint8Array ? data : new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return this.renderedTexture;
  }

  /**
   * :param frame: a texture drawn as is (neutral) instead of the photo's source, or with
   *   `direct` the composite an adjustment layer's `params` apply to
   */
  draw(params, frame = null, direct = false, original = false) {
    const { gl, uniforms: u } = this;
    const raw = this.raw && !frame;
    const hdr = this.hdr && !frame;
    // "Before" (original) reads the untouched source; every processed pass the retouched one.
    const source = original ? this.texture : (this.retouched ?? this.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, frame ?? (raw || hdr ? this.sourcePlaceholder : source));
    gl.uniform1i(u.uSource, 0);
    gl.uniform1i(u.uDirect, direct ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + UNIT.raw);
    gl.bindTexture(gl.TEXTURE_2D, raw ? source : this.rawPlaceholder);
    gl.uniform1i(u.uRawSource, UNIT.raw);
    gl.uniform1i(u.uRaw, raw ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + UNIT.hdr);
    gl.bindTexture(gl.TEXTURE_2D, hdr ? source : this.hdrPlaceholder);
    gl.uniform1i(u.uHdrSource, UNIT.hdr);
    gl.uniform1i(u.uHdr, hdr ? 1 : 0);
    // A CPU-rendered frame is already in output coordinates.
    const geometry = frame ? null : this.geometry;
    gl.uniform1i(u.uGeometry, geometry ? 1 : 0);
    gl.uniformMatrix3fv(u.uGeometryMatrix, true, new Float32Array(geometry?.matrix ?? IDENTITY));
    gl.uniform2f(u.uOutputSize, this.outWidth, this.outHeight);
    gl.uniform1i(u.uCoverage, geometry?.coverage ? 1 : 0);
    gl.uniform1f(u.uCoverageScale, geometry?.scale ?? 1);
    gl.uniform2f(u.uSourceSize, geometry?.src.width ?? this.width, geometry?.src.height ?? this.height);
    gl.uniform1i(u.uBackground, BACKGROUND_CODES[geometry?.background] ?? 0);
    gl.uniform1i(u.uOpaque, this.opaque ? 1 : 0);
    gl.uniform3fv(u.uRawGain, params.raw?.gain ?? [1, 1, 1]);
    gl.uniformMatrix3fv(u.uRawMatrix, true, new Float32Array(params.raw?.matrix ?? IDENTITY));
    gl.uniform1f(u.uRawWhite, params.raw?.white ?? 1);
    gl.uniform1f(u.uRolloffWhite, params.rolloffWhite ?? 0);
    gl.uniform1f(u.uRolloffKnee, params.rolloffKnee ?? 0.5);
    const curve = params.profileCurve;
    gl.uniform1i(u.uProfileActive, curve ? 1 : 0);
    gl.uniform4f(u.uProfileCurve, curve?.contrast ?? 1, curve?.pivot ?? 0.18, curve?.shoulder ?? 1, params.profileWhite || 1);
    const camera = params.profileCamera;
    gl.uniform3f(u.uProfileCamera, camera?.curve.contrast ?? 0, camera?.night ?? 0, camera?.greenMix ?? 0);
    gl.uniform1f(u.uShadowLift, params.shadowLift ?? 0);
    gl.uniform1i(u.uNeutral, params.neutral ? 1 : 0);
    gl.uniform1i(u.uWhiteBalanceActive, params.whiteBalanceActive ? 1 : 0);
    // GLSL matrices are column-major; ours are row-major.
    gl.uniformMatrix3fv(u.uWhiteBalance, true, new Float32Array(params.whiteBalance));
    gl.uniform1f(u.uExposureGain, params.exposureGain);
    gl.uniform1i(u.uToneActive, params.toneActive ? 1 : 0);
    gl.uniform1f(u.uContrast, params.tone.contrast);
    gl.uniform1f(u.uHighlights, params.tone.highlights);
    gl.uniform1f(u.uShadows, params.tone.shadows);
    gl.uniform1f(u.uWhites, params.tone.whites);
    gl.uniform1f(u.uBlacks, params.tone.blacks);
    gl.uniform1f(u.uVibrance, params.vibrance);
    gl.uniform1f(u.uSaturation, params.saturation);
    gl.uniform1i(u.uBaseNeutral, params.baseNeutral ? 1 : 0);
    gl.uniform1i(u.uCurvesActive, params.curvesActive ? 1 : 0);
    if (params.curvesActive) this.setCurves(params.curves.table);
    gl.uniform4i(u.uCurveActive, ...params.curves.active.map(Number));
    gl.uniform1i(u.uHslActive, params.hslActive ? 1 : 0);
    gl.uniform1fv(u.uHslHue, params.hsl.hue);
    gl.uniform1fv(u.uHslSat, params.hsl.saturation);
    gl.uniform1fv(u.uHslLum, params.hsl.luminance);
    gl.uniform1i(u.uLutActive, params.lutActive ? 1 : 0);
    if (params.lutActive) {
      this.setLut(params.lut);
      gl.uniform1i(u.uLutSize, params.lut.size);
      gl.uniform3fv(u.uLutDomainMin, params.lut.domainMin);
      gl.uniform3fv(u.uLutDomainMax, params.lut.domainMax);
      gl.uniform1f(u.uLutIntensity, params.lutIntensity);
    }
    gl.activeTexture(gl.TEXTURE0 + UNIT.curves);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTexture);
    gl.uniform1i(u.uCurves, UNIT.curves);
    gl.activeTexture(gl.TEXTURE0 + UNIT.lut);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    gl.uniform1i(u.uLut, UNIT.lut);
    this.setCreativeUniforms(frame && !direct ? null : params.creative);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  setCreativeUniforms(c) {
    const { gl, uniforms: u } = this;
    const active = Boolean(c?.active);
    gl.uniform1i(u.uCreative, active ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0 + UNIT.glow);
    gl.bindTexture(gl.TEXTURE_2D, this.glowTexture);
    gl.uniform1i(u.uGlow, UNIT.glow);
    gl.activeTexture(gl.TEXTURE0 + UNIT.diffuse);
    gl.bindTexture(gl.TEXTURE_2D, this.diffuseTexture);
    gl.uniform1i(u.uDiffuse, UNIT.diffuse);
    gl.activeTexture(gl.TEXTURE0);
    if (!active) return;
    const { bleach, fade, grading, vignette, grain, bloom, halation, diffusion, sensor, response, clip, quantize, noise } = c;
    gl.uniform1i(u.uSensor, sensor ? 1 : 0);
    if (sensor) gl.uniformMatrix3fv(u.uSensorMatrix, true, new Float32Array(sensor));
    gl.uniform1i(u.uResponse, response ? 1 : 0);
    if (response) gl.uniform2f(u.uResponseParams, response.exponent, response.saturation);
    gl.uniform1i(u.uClip, clip ? 1 : 0);
    if (clip) gl.uniform1f(u.uClipGain, clip);
    gl.uniform1i(u.uQuantize, quantize ? 1 : 0);
    if (quantize) gl.uniform1f(u.uQuantizeSteps, quantize.levels - 1);
    gl.uniform1i(u.uBleach, bleach ? 1 : 0);
    if (bleach) gl.uniform4f(u.uBleachParams, bleach.amount, bleach.contrast, bleach.desaturation, bleach.protect);
    gl.uniform1i(u.uFade, fade ? 1 : 0);
    if (fade) {
      gl.uniform3fv(u.uFadeBlack, fade.black);
      gl.uniform1f(u.uFadeShoulder, fade.shoulder);
      gl.uniform3fv(u.uFadeWhite, fade.white);
    }
    gl.uniform1i(u.uGrade, grading ? 1 : 0);
    if (grading) {
      gl.uniform3fv(u.uGradeTint, grading.tints.flat());
      gl.uniform4fv(u.uGradeLum, grading.luminance);
      gl.uniform1f(u.uGradeBalance, grading.balance);
      gl.uniform1f(u.uGradeExponent, grading.exponent);
    }
    gl.uniform1i(u.uVignette, vignette ? 1 : 0);
    if (vignette) {
      gl.uniform4f(u.uVignetteParams, vignette.amount, vignette.start, vignette.width, vignette.round);
      gl.uniform1f(u.uVignetteExponent, vignette.exponent);
    }
    // Grain is scaled as a downscale of the full-resolution output (detailRenderer's `scale`).
    const { nativeWidth, nativeHeight, glow } = this.creative;
    const scale = Math.min(1, Math.max(this.outWidth, this.outHeight) / Math.max(nativeWidth || this.outWidth, nativeHeight || this.outHeight));
    gl.uniform1i(u.uGrain, grain ? 1 : 0);
    if (grain) {
      gl.uniform4f(u.uGrainParams, grain.amount * grainScale(grain.spacing, scale), grain.spacing, grain.roughness, scale);
      gl.uniform1ui(u.uGrainSeed, grain.seed);
      gl.uniform1ui(u.uGrainFineSeed, FINE_SEED(grain.seed));
    }
    gl.uniform1i(u.uBloom, bloom && glow ? 1 : 0);
    if (bloom) gl.uniform1f(u.uBloomAmount, bloom.amount);
    gl.uniform1i(u.uDiffusion, diffusion && glow?.diffuse ? 1 : 0);
    if (diffusion) gl.uniform1f(u.uDiffusionAmount, diffusion.amount);
    gl.uniform1i(u.uNoise, noise ? 1 : 0);
    if (noise) {
      const unit = scale * (noise.cell || noiseCell(Math.max(nativeWidth || this.outWidth, nativeHeight || this.outHeight)));
      gl.uniform3f(u.uNoiseParams, noise.amount * Math.min(1, unit), noise.chroma, unit);
      gl.uniform1ui(u.uNoiseSeed, noise.seed);
    }
    gl.uniform1i(u.uHalation, halation && glow ? 1 : 0);
    if (halation) {
      gl.uniform1f(u.uHalationAmount, halation.amount);
      gl.uniform3fv(u.uHalationTint, halation.tint);
    }
  }

  /** Renders and reads back RGBA8 rows top to bottom (tests and parity checks). */
  readPixels(params, options) {
    const { gl } = this;
    this.render(params, options);
    const [width, height] = [this.outWidth, this.outHeight];
    const out = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
    // The default framebuffer's row 0 is the bottom; flip to image order.
    const row = width * 4;
    const flipped = new Uint8Array(out.length);
    for (let y = 0; y < height; y += 1) flipped.set(out.subarray(y * row, (y + 1) * row), (height - 1 - y) * row);
    return flipped;
  }

  /** The frame last drawn, drawn again and read back (browser checks; never sent anywhere). */
  snapshot() {
    return this.last && this.texture ? { width: this.outWidth, height: this.outHeight, data: this.readPixels(...this.last) } : null;
  }

  releaseSource() {
    this.releaseFrames();
    this.uploaded = null;
    if (this.retouched) this.gl.deleteTexture(this.retouched);
    this.retouched = null;
    if (this.texture) this.gl.deleteTexture(this.texture);
    if (this.renderedTexture) this.gl.deleteTexture(this.renderedTexture);
    this.texture = null;
    this.renderedTexture = null;
    this.renderedUpload = null;
    this.raw = false;
    this.hdr = false;
  }

  /** Frees the texture and shrinks the drawing buffer while no photo is shown. */
  clear() {
    this.releaseSource();
    this.releaseLayers();
    this.geometry = null;
    this.canvas.width = 1;
    this.canvas.height = 1;
  }

  dispose() {
    const { gl } = this;
    this.releaseSource();
    this.releaseLayers();
    if (this.compositor) { gl.deleteProgram(this.compositor.program); gl.deleteProgram(this.compositor.copy); }
    if (this.pendingCompositor) [this.pendingCompositor.program, this.pendingCompositor.copy].forEach(({ program, shaders }) => { shaders.forEach((shader) => gl.deleteShader(shader)); gl.deleteProgram(program); });
    gl.deleteTexture(this.curveTexture);
    gl.deleteTexture(this.lutTexture);
    gl.deleteTexture(this.glowTexture);
    gl.deleteTexture(this.diffuseTexture);
    gl.deleteTexture(this.rawPlaceholder);
    gl.deleteTexture(this.hdrPlaceholder);
    gl.deleteTexture(this.sourcePlaceholder);
    if (this.emptyMask) gl.deleteTexture(this.emptyMask);
    gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
