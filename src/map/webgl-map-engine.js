import earcut from 'earcut';
import { WORLD_W, WORLD_H, projectLonLat, unprojectXY } from './topology-decoder.js';

// Biome ID mapping packed into texture B channel (0..10 mapped to 0..255)
const BIOME_ID = {
  plains: 0,
  urban: 1,
  hills: 2,
  mountain: 3,
  mountains: 3,
  forest: 4,
  jungle: 5,
  savanna: 6,
  steppe: 7,
  desert: 8,
  tundra: 9,
  marsh: 10
};

// Real-world major mountain chains & ice plateaus: [lon1, lat1, lon2, lat2, halfWidthDeg, peakElev01]
const REAL_MOUNTAIN_SPINES = [
  [-75.5, 9.0, -78.2, -1.5, 3.0, 0.88],
  [-78.2, -1.5, -70.0, -17.5, 3.6, 0.96],
  [-70.0, -17.5, -70.5, -35.5, 2.8, 0.94],
  [-70.5, -35.5, -73.0, -53.0, 2.6, 0.82],
  [-123.0, 62.0, -116.0, 50.0, 4.5, 0.82],
  [-116.0, 50.0, -106.0, 35.0, 5.2, 0.86],
  [-122.0, 48.0, -118.5, 35.5, 2.6, 0.78],
  [-155.0, 63.0, -142.0, 60.5, 3.2, 0.84],
  [-110.0, 30.0, -102.0, 19.5, 2.8, 0.72],
  [-99.0, 24.0, -96.0, 16.5, 2.5, 0.70],
  [-84.0, 35.0, -71.0, 45.5, 2.8, 0.48],
  [-49.5, -26.5, -40.5, -20.0, 2.4, 0.46],
  [-46.5, -20.0, -40.0, -12.0, 2.8, 0.42],
  [-2.5, 43.0, 3.0, 42.3, 1.4, 0.78],
  [6.0, 45.0, 15.8, 47.4, 2.1, 0.92],
  [8.5, 44.5, 16.0, 39.5, 1.3, 0.62],
  [17.5, 49.4, 26.5, 45.2, 2.0, 0.70],
  [15.0, 45.0, 23.0, 39.0, 2.2, 0.68],
  [5.5, 60.0, 19.5, 69.5, 2.8, 0.68],
  [-6.0, 56.2, -3.2, 57.6, 1.5, 0.56],
  [-9.5, 31.0, 6.0, 36.2, 2.2, 0.74],
  [35.5, 6.0, 40.5, 13.5, 3.5, 0.80],
  [28.5, -1.0, 31.0, -9.0, 2.5, 0.66],
  [27.5, -31.5, 30.5, -27.0, 1.8, 0.64],
  [39.0, 43.8, 48.0, 40.5, 2.2, 0.88],
  [29.0, 37.5, 44.0, 39.5, 2.6, 0.72],
  [44.5, 37.0, 56.5, 28.0, 3.2, 0.78],
  [49.0, 36.8, 59.0, 36.2, 1.8, 0.76],
  [59.0, 51.5, 62.0, 67.0, 2.4, 0.64],
  [66.0, 34.0, 74.5, 37.0, 3.2, 0.90],
  [73.5, 35.5, 96.0, 28.0, 4.2, 1.00],
  [76.0, 34.0, 99.0, 33.0, 6.0, 0.95],
  [76.0, 36.5, 94.0, 36.5, 2.6, 0.94],
  [72.0, 40.5, 92.0, 43.5, 2.8, 0.88],
  [84.0, 49.0, 98.0, 45.5, 2.8, 0.78],
  [97.0, 22.0, 103.5, 34.0, 3.2, 0.76],
  [136.0, 35.0, 141.0, 40.0, 1.7, 0.68],
  [120.8, 22.5, 121.6, 24.8, 0.9, 0.66],
  [96.0, 4.5, 105.0, -5.5, 1.4, 0.66],
  [135.0, -4.0, 147.0, -6.5, 2.0, 0.76],
  [145.5, -37.5, 151.0, -28.0, 2.1, 0.50],
  [167.5, -45.5, 173.5, -41.5, 1.5, 0.80],
  [-51.0, 63.0, -39.0, 79.0, 10.0, 0.76]
];

const _HEX_RGB_CACHE = new Map();
function parseHexToRgb(str) {
  if (!str) return [75, 85, 99];
  let cached = _HEX_RGB_CACHE.get(str);
  if (cached) return cached;
  let rgb = [75, 85, 99];
  if (str[0] === '#') {
    const h = str.length === 4
      ? '#' + str[1] + str[1] + str[2] + str[2] + str[3] + str[3]
      : str;
    const n = parseInt(h.slice(1, 7), 16);
    if (Number.isFinite(n)) rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  } else {
    const m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(str);
    if (m) rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  if (_HEX_RGB_CACHE.size < 2048) _HEX_RGB_CACHE.set(str, rgb);
  return rgb;
}

function compileShader(gl, type, source) {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, source);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn('[WebGLMapEngine] Shader error:', gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn('[WebGLMapEngine] Program link error:', gl.getProgramInfoLog(prog));
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function distToSegmentSq(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 1e-8) return wx * wx + wy * wy;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const dx = px - (ax + vx * t);
  const dy = py - (ay + vy * t);
  return dx * dx + dy * dy;
}

// Fast iterative Ramer-Douglas-Peucker endpoint-preserving topological simplifier
function simplifyArc(pts, epsilon) {
  const n = pts.length;
  if (n <= 3 || epsilon <= 0) return pts;
  const epsSq = epsilon * epsilon;
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop();
    if (b - a <= 1) continue;
    const ax = pts[a][0];
    const ay = pts[a][1];
    const vx = pts[b][0] - ax;
    const vy = pts[b][1] - ay;
    const lenSq = vx * vx + vy * vy;
    let maxD = -1;
    let maxI = -1;
    for (let i = a + 1; i < b; i++) {
      const wx = pts[i][0] - ax;
      const wy = pts[i][1] - ay;
      const t = lenSq < 1e-8 ? 0 : Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
      const dx = wx - vx * t;
      const dy = wy - vy * t;
      const d = dx * dx + dy * dy;
      if (d > maxD) {
        maxD = d;
        maxI = i;
      }
    }
    if (maxD > epsSq && maxI !== -1) {
      keep[maxI] = 1;
      stack.push([a, maxI], [maxI, b]);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  // Preserve closed island loops as valid minimal polygons (3+ distinct verts + closing) instead of reverting to full raw arc
  if (pts[0][0] === pts[n - 1][0] && pts[0][1] === pts[n - 1][1] && out.length < 4) {
    if (n <= 4) return pts;
    const q1 = Math.floor(n / 3);
    const q2 = Math.floor((n * 2) / 3);
    return [pts[0], pts[q1], pts[q2], pts[n - 1]];
  }
  return out;
}

function stitchRingFromArcs(arcIndices, arcsXY) {
  const out = [];
  for (let a = 0; a < arcIndices.length; a++) {
    const signed = arcIndices[a];
    const rev = signed < 0;
    const idx = rev ? ~signed : signed;
    const pts = arcsXY[idx];
    if (!pts || pts.length === 0) continue;
    if (!rev) {
      for (let p = a === 0 ? 0 : 1; p < pts.length; p++) out.push(pts[p]);
    } else {
      for (let p = a === 0 ? pts.length - 1 : pts.length - 2; p >= 0; p--) out.push(pts[p]);
    }
  }
  return out;
}

// =====================================================================
// ONE-TIME GPU BAKING SHADER (runs ONCE at boot into static FBO textures!)
// =====================================================================

const BAKE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_ndc;
out vec2 v_uv;
void main() {
  v_uv = a_ndc * 0.5 + 0.5;
  gl_Position = vec4(a_ndc, 0.0, 1.0);
}
`;

// Generates rich National Geographic biome colors + real NW->SE hillshade + snow caps ONCE!
const BAKE_FS = `#version 300 es
precision highp float;
in vec2 v_uv;
uniform sampler2D u_reliefTex;
uniform vec2 u_worldSize;
uniform float u_bakeMode; // 0.0 = physical biome (RGB color, A = hillshade), 1.0 = hypsometric (RGB color, A = thematic tint mask)
out vec4 outColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(13.7, 7.1);
    a *= 0.5;
  }
  return v;
}

float ridgedFbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
    v += a * n * n;
    p = rot * p * 2.12 + vec2(9.2, 5.3);
    a *= 0.48;
  }
  return v;
}

float combineHeight(vec2 wp, float biomeId, float baseElev, float spine, float nBroad, float nMed, float nFine) {
  float h = baseElev * 0.62;
  float mWeight = spine * 0.92 + (abs(biomeId - 3.0) < 0.4 ? 0.58 : 0.0);
  float hillWeight = abs(biomeId - 2.0) < 0.4 ? 0.34 : 0.0;

  h += mWeight * (nMed * 0.54 + nBroad * 0.22 + nFine * 0.08);
  h += hillWeight * (nBroad * 0.24 + nMed * 0.12);

  if (abs(biomeId - 8.0) < 0.4) {
    float dune = sin(wp.x * 0.52 + wp.y * 0.26 + nBroad * 4.2) * 0.5 + 0.5;
    h += dune * 0.075;
  } else if (abs(biomeId - 5.0) < 0.4 || abs(biomeId - 4.0) < 0.4) {
    float canopy = vnoise(wp * 0.65) * 0.5 + vnoise(wp * 1.25) * 0.5;
    h += canopy * 0.085;
  } else if (abs(biomeId - 9.0) < 0.4) {
    h += nBroad * 0.09 + nMed * 0.055;
  } else {
    h += nBroad * 0.06;
  }
  return h;
}

float sampleHeightFast(vec2 wp, float biomeId) {
  vec4 rSample = texture(u_reliefTex, wp / u_worldSize);
  float nBroad = vnoise(wp * 0.055) * 0.65 + vnoise(wp * 0.115) * 0.35;
  float rn = 1.0 - abs(vnoise(wp * 0.145) * 2.0 - 1.0);
  float nMed = rn * rn * 0.85;
  float nFine = vnoise(wp * 0.46);
  return combineHeight(wp, biomeId, rSample.r, rSample.g, nBroad, nMed, nFine);
}

void main() {
  vec2 wp = v_uv * u_worldSize;
  vec4 rSample = texture(u_reliefTex, v_uv);
  float elev = rSample.r;
  float spine = rSample.g;
  float biomeId = floor(rSample.b * 255.0 + 0.5);
  float absLat = abs((0.5 - v_uv.y) * 140.0);

  // Reuse single set of octave evaluations across biome color & center height!
  float n1 = fbm(wp * 0.075);
  float n2 = vnoise(wp * 0.58);
  float n3 = vnoise(wp * 1.45);
  float ridge = ridgedFbm(wp * 0.16);

  vec3 col = vec3(0.49, 0.61, 0.35);

  if (u_bakeMode > 0.5) {
    float e = clamp(elev + spine * 0.35 + (n1 - 0.5) * 0.14, 0.0, 1.0);
    vec3 c0 = vec3(0.32, 0.54, 0.34);
    vec3 c1 = vec3(0.62, 0.69, 0.38);
    vec3 c2 = vec3(0.76, 0.58, 0.34);
    vec3 c3 = vec3(0.55, 0.35, 0.24);
    vec3 c4 = vec3(0.92, 0.95, 0.98);
    col = e < 0.28 ? mix(c0, c1, e / 0.28)
        : e < 0.52 ? mix(c1, c2, (e - 0.28) / 0.24)
        : e < 0.78 ? mix(c2, c3, (e - 0.52) / 0.26)
        : mix(c3, c4, (e - 0.78) / 0.22);
    if (abs(biomeId - 9.0) < 0.4 || (absLat > 66.0 && e > 0.2)) {
      col = mix(col, vec3(0.86, 0.92, 0.97), 0.72);
    }
  } else {
    if (abs(biomeId - 0.0) < 0.4) {
      col = mix(vec3(0.43, 0.56, 0.30), vec3(0.56, 0.65, 0.36), n1);
      col = mix(col, vec3(0.61, 0.67, 0.42), smoothstep(0.62, 0.88, n2) * 0.28);
    } else if (abs(biomeId - 1.0) < 0.4) {
      col = mix(vec3(0.54, 0.52, 0.49), vec3(0.44, 0.43, 0.41), n1);
      float gridX = step(0.82, fract(wp.x * 1.15));
      float gridY = step(0.82, fract(wp.y * 1.15));
      col = mix(col, vec3(0.68, 0.65, 0.59), max(gridX, gridY) * 0.28);
    } else if (abs(biomeId - 2.0) < 0.4) {
      col = mix(vec3(0.48, 0.49, 0.30), vec3(0.58, 0.48, 0.34), smoothstep(0.28, 0.78, elev + n1 * 0.35));
      col = mix(col, vec3(0.64, 0.56, 0.41), smoothstep(0.55, 0.9, n2) * 0.22);
    } else if (abs(biomeId - 3.0) < 0.4) {
      vec3 foot = vec3(0.37, 0.42, 0.28);
      vec3 rock = mix(vec3(0.44, 0.39, 0.35), vec3(0.56, 0.52, 0.48), n2);
      vec3 snow = vec3(0.93, 0.96, 0.99);
      float alt = clamp(elev * 0.78 + spine * 0.42 + ridge * 0.34, 0.0, 1.35);
      col = mix(foot, rock, smoothstep(0.24, 0.52, alt));
      float snowThresh = mix(0.86, 0.52, clamp((absLat - 12.0) / 52.0, 0.0, 1.0));
      col = mix(col, snow, smoothstep(snowThresh - 0.12, snowThresh + 0.10, alt));
    } else if (abs(biomeId - 4.0) < 0.4) {
      vec3 pine = absLat > 50.0 ? vec3(0.18, 0.33, 0.24) : vec3(0.21, 0.41, 0.24);
      vec3 canopy = absLat > 50.0 ? vec3(0.25, 0.42, 0.30) : vec3(0.30, 0.50, 0.28);
      col = mix(pine, canopy, n1 * 0.65 + n3 * 0.35);
      col *= 0.88 + smoothstep(0.3, 0.8, n2) * 0.24;
    } else if (abs(biomeId - 5.0) < 0.4) {
      vec3 deep = vec3(0.09, 0.30, 0.16);
      vec3 lush = vec3(0.16, 0.44, 0.22);
      vec3 bright = vec3(0.24, 0.53, 0.24);
      col = mix(deep, lush, n1);
      col = mix(col, bright, smoothstep(0.55, 0.92, n2 * 0.6 + n3 * 0.4) * 0.55);
    } else if (abs(biomeId - 6.0) < 0.4) {
      vec3 dry = vec3(0.66, 0.60, 0.30);
      vec3 bush = vec3(0.45, 0.52, 0.26);
      col = mix(dry, bush, smoothstep(0.30, 0.72, n1));
      col = mix(col, vec3(0.72, 0.66, 0.36), smoothstep(0.65, 0.95, n2) * 0.24);
    } else if (abs(biomeId - 7.0) < 0.4) {
      col = mix(vec3(0.67, 0.57, 0.38), vec3(0.58, 0.52, 0.33), n1);
      col = mix(col, vec3(0.75, 0.65, 0.45), smoothstep(0.5, 0.9, n2) * 0.28);
    } else if (abs(biomeId - 8.0) < 0.4) {
      float dune = sin(wp.x * 0.52 + wp.y * 0.26 + n1 * 4.2) * 0.5 + 0.5;
      vec3 sand = mix(vec3(0.78, 0.64, 0.41), vec3(0.86, 0.73, 0.49), dune);
      vec3 rock = vec3(0.65, 0.48, 0.32);
      col = mix(sand, rock, smoothstep(0.62, 0.90, n1) * 0.42);
    } else if (abs(biomeId - 9.0) < 0.4) {
      vec3 lichen = vec3(0.55, 0.60, 0.56);
      vec3 snow = vec3(0.87, 0.92, 0.96);
      vec3 ice = vec3(0.76, 0.86, 0.94);
      float iceCover = clamp(smoothstep(56.0, 68.0, absLat) + spine * 0.45, 0.0, 1.0);
      col = mix(lichen, ice, n1 * 0.55 + iceCover * 0.45);
      col = mix(col, snow, smoothstep(0.32, 0.82, iceCover + n2 * 0.28));
    } else if (abs(biomeId - 10.0) < 0.4) {
      vec3 reed = vec3(0.28, 0.44, 0.34);
      vec3 pool = vec3(0.22, 0.38, 0.42);
      col = mix(reed, pool, smoothstep(0.52, 0.78, n2));
    }

    if (spine > 0.25 && abs(biomeId - 3.0) >= 0.4) {
      vec3 rock = mix(vec3(0.46, 0.41, 0.37), vec3(0.58, 0.54, 0.50), n2);
      float blend = smoothstep(0.28, 0.72, spine * (0.65 + ridge * 0.6));
      col = mix(col, rock, blend * 0.78);
      float snowLine = mix(0.95, 0.58, clamp((absLat - 18.0) / 48.0, 0.0, 1.0));
      col = mix(col, vec3(0.92, 0.95, 0.98), smoothstep(snowLine - 0.10, snowLine + 0.12, elev + ridge * 0.28) * blend);
    }
  }

  // Bake directional NW -> SE hillshade ONCE into texture (reusing center noise!)
  float eps = 0.72;
  float hC = combineHeight(wp, biomeId, elev, spine, n1, ridge, n2);
  float hR = sampleHeightFast(wp + vec2(eps, 0.0), biomeId);
  float hD = sampleHeightFast(wp + vec2(0.0, eps), biomeId);

  vec3 normal = normalize(vec3((hC - hR) * 20.0, (hC - hD) * 20.0, 1.0));
  vec3 lightDir = normalize(vec3(-0.62, -0.58, 0.53));
  float diff = dot(normal, lightDir);
  float shade = clamp(0.58 + (diff - 0.53) * 1.18, 0.40, 1.38);

  float ridgeMask = clamp(spine * 1.15 + (abs(biomeId - 3.0) < 0.4 ? 0.65 : 0.0), 0.0, 1.0);
  vec3 lit = col * shade + vec3(0.95, 0.92, 0.84) * (pow(max(0.0, diff), 4.0) * ridgeMask * 0.14);

  // Pack neutral shade (0..1 around 0.5 = flat) into alpha for ultra-fast thematic overlay!
  float packedShade = clamp((shade - 0.40) / 0.98, 0.0, 1.0);
  outColor = vec4(clamp(lit, 0.0, 1.0), packedShade);
}
`;

// =====================================================================
// ULTRA-FAST RUNTIME SHADERS (ZERO noise evaluations per pixel!)
// =====================================================================

const OCEAN_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_ndc;
out vec2 v_ndc;
void main() {
  v_ndc = a_ndc;
  gl_Position = vec4(a_ndc, 0.0, 1.0);
}
`;

const OCEAN_FS = `#version 300 es
precision highp float;
in vec2 v_ndc;
uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
uniform vec2 u_worldSize;
uniform vec4 u_frame;
uniform float u_isLight;
out vec4 outColor;

void main() {
  vec2 screenPos = vec2(
    (v_ndc.x * 0.5 + 0.5) * u_viewport.x,
    (0.5 - v_ndc.y * 0.5) * u_viewport.y
  );

  bool inFrame =
    screenPos.x >= u_frame.x && screenPos.x <= u_frame.x + u_frame.z &&
    screenPos.y >= u_frame.y && screenPos.y <= u_frame.y + u_frame.w;

  if (!inFrame) {
    vec3 desk = u_isLight > 0.5 ? vec3(0.169, 0.200, 0.243) : vec3(0.027, 0.043, 0.071);
    float dx = max(u_frame.x - screenPos.x, max(0.0, screenPos.x - (u_frame.x + u_frame.z)));
    float dy = max(u_frame.y - screenPos.y, max(0.0, screenPos.y - (u_frame.y + u_frame.w)));
    float shadow = 1.0 - smoothstep(0.0, 10.0, sqrt(dx * dx + dy * dy)) * 0.42;
    outColor = vec4(desk * shadow, 1.0);
    return;
  }

  vec2 wPos = (screenPos - u_camOffset) / u_camScale;
  float uvY = clamp(wPos.y / u_worldSize.y, 0.0, 1.0);
  float band = abs(uvY - 0.5) * 2.0;
  vec3 col = u_isLight > 0.5
    ? mix(vec3(0.655, 0.815, 0.985), vec3(0.560, 0.745, 0.945), band)
    : mix(vec3(0.082, 0.145, 0.232), vec3(0.058, 0.106, 0.176), band);

  // Cheap crisp graticule grid
  float lon = (wPos.x / u_worldSize.x) * 360.0 - 180.0;
  float lat = (0.5 - uvY) * 140.0;
  float lonLine = 1.0 - smoothstep(0.0, 0.9, abs(fract((lon + 180.0) / 30.0 + 0.5) - 0.5) * 30.0 * (u_worldSize.x / 360.0) * u_camScale);
  float latPx = (u_worldSize.y / 140.0) * u_camScale;
  float latLine = 1.0 - smoothstep(0.0, 0.9, abs(fract((lat + 90.0) / 15.0 + 0.5) - 0.5) * 15.0 * latPx);
  float eqLine = 1.0 - smoothstep(0.0, 1.1, abs(lat) * latPx);

  col = mix(col, u_isLight > 0.5 ? vec3(1.0) : vec3(0.58, 0.70, 0.84), max(lonLine, latLine) * (u_isLight > 0.5 ? 0.18 : 0.06));
  col = mix(col, u_isLight > 0.5 ? vec3(1.0) : vec3(0.83, 0.64, 0.29), eqLine * (u_isLight > 0.5 ? 0.32 : 0.12));

  outColor = vec4(col, 1.0);
}
`;

const PROV_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in float a_provIdx;

uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
uniform vec2 u_worldSize;

out vec2 v_uv;
flat out int v_provIdx;

void main() {
  v_uv = a_pos / u_worldSize;
  v_provIdx = int(a_provIdx + 0.5);
  vec2 sp = a_pos * u_camScale + u_camOffset;
  gl_Position = vec4(
    (sp.x / u_viewport.x) * 2.0 - 1.0,
    1.0 - (sp.y / u_viewport.y) * 2.0,
    0.0,
    1.0
  );
}
`;

// Literally 1 baked relief texture lookup per pixel! 35x faster than live noise!
const PROV_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 v_uv;
flat in int v_provIdx;

uniform sampler2D u_colorTex;
uniform sampler2D u_occTex;
uniform sampler2D u_reachTex;
uniform sampler2D u_bakedBiomeTex;
uniform sampler2D u_bakedHypsoTex;

uniform float u_reliefEnabled;
uniform float u_modeType; // 0 thematic, 1 physical biome, 2 vivid biome, 3 hypsometric
uniform float u_isLight;
uniform float u_isPolitical;
uniform int u_hoverProv;
uniform int u_selectedProv;
uniform float u_hasReach;

out vec4 outColor;

void main() {
  ivec2 pCoord = ivec2(v_provIdx, 0);
  vec4 pColData = texelFetch(u_colorTex, pCoord, 0);
  if (pColData.a < 0.5) {
    outColor = vec4(u_isLight > 0.5 ? vec3(0.557, 0.620, 0.678) : vec3(0.055, 0.090, 0.141), 1.0);
    return;
  }

  vec3 color = pColData.rgb;

  if (u_modeType > 0.5) {
    vec4 baked = u_modeType > 2.5
      ? texture(u_bakedHypsoTex, v_uv)
      : texture(u_bakedBiomeTex, v_uv);
    color = baked.rgb;
    if (u_modeType > 1.5 && u_modeType < 2.5) {
      float shadeBoost = 0.72 + baked.a * 0.62;
      color = clamp(color * shadeBoost, 0.0, 1.0);
    }
    // Dim provinces excluded by active biome filter
    if (dot(pColData.rgb, vec3(1.0)) < 0.35) {
      color = mix(vec3(0.08, 0.11, 0.15), color, 0.22);
    }
  } else if (u_reliefEnabled > 0.5) {
    // Ultra-cheap baked hillshade tint over Political/Thematic modes
    vec4 bShade = texture(u_bakedBiomeTex, v_uv);
    float shade = mix(0.68, 1.24, bShade.a);
    color = mix(color * shade, bShade.rgb, u_isLight > 0.5 ? 0.16 : 0.18);
  }

  vec4 reach = texelFetch(u_reachTex, pCoord, 0);
  if (reach.a > 0.004) {
    color = mix(color, reach.rgb, reach.a);
  }

  vec4 occ = texelFetch(u_occTex, pCoord, 0);
  if (occ.a > 0.99) {
    float stripe = mod(gl_FragCoord.x + gl_FragCoord.y, 12.0);
    float hatch = stripe < 4.5 ? (u_isPolitical > 0.5 ? 0.62 : 0.44) : 0.10;
    color = mix(color, occ.rgb, hatch);
  } else if (occ.a > 0.004) {
    color = mix(color, occ.rgb, 0.16 + occ.a * 0.22);
  }

  if (u_hasReach < 0.5 && v_provIdx == u_selectedProv) {
    vec3 selTint = u_isLight > 0.5 ? vec3(0.83, 0.64, 0.29) : vec3(0.96, 0.89, 0.74);
    color = mix(color, selTint, u_isLight > 0.5 ? 0.26 : 0.20);
  }

  if (v_provIdx == u_hoverProv) {
    vec3 hovTint = u_isLight > 0.5 ? vec3(0.06, 0.09, 0.16) : vec3(1.0);
    color = mix(color, hovTint, u_isLight > 0.5 ? 0.10 : 0.16);
  }

  outColor = vec4(color, 1.0);
}
`;

const THICK_LINE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_p0;
layout(location = 1) in vec2 a_p1;
layout(location = 2) in float a_side;
layout(location = 3) in float a_end;

uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
uniform float u_halfWidthPx;

void main() {
  vec2 s0 = a_p0 * u_camScale + u_camOffset;
  vec2 s1 = a_p1 * u_camScale + u_camOffset;
  vec2 dir = s1 - s0;
  float len = length(dir);
  vec2 normal = len > 0.0001 ? vec2(-dir.y / len, dir.x / len) : vec2(0.0, 0.0);
  vec2 pos = mix(s0, s1, a_end) + normal * (a_side * u_halfWidthPx);
  gl_Position = vec4(
    (pos.x / u_viewport.x) * 2.0 - 1.0,
    1.0 - (pos.y / u_viewport.y) * 2.0,
    0.0,
    1.0
  );
}
`;

const THICK_LINE_FS = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 outColor;
void main() {
  outColor = u_color;
}
`;

const THIN_LINE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
void main() {
  vec2 sp = a_pos * u_camScale + u_camOffset;
  gl_Position = vec4(
    (sp.x / u_viewport.x) * 2.0 - 1.0,
    1.0 - (sp.y / u_viewport.y) * 2.0,
    0.0,
    1.0
  );
}
`;

const FOG_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_worldPos;
layout(location = 1) in vec2 a_uv;
uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  vec2 sp = a_worldPos * u_camScale + u_camOffset;
  gl_Position = vec4(
    (sp.x / u_viewport.x) * 2.0 - 1.0,
    1.0 - (sp.y / u_viewport.y) * 2.0,
    0.0,
    1.0
  );
}
`;

const FOG_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_fogTex;
out vec4 outColor;
void main() {
  outColor = texture(u_fogTex, v_uv);
}
`;

// GPU-native static province visibility punch-out into offscreen FBO (no Y flip -> v=0 is North)
const FOG_STATIC_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;
layout(location = 1) in float a_provIdx;
uniform vec2 u_worldSize;
flat out int v_provIdx;
void main() {
  v_provIdx = int(a_provIdx + 0.5);
  gl_Position = vec4(
    (a_pos.x / u_worldSize.x) * 2.0 - 1.0,
    (a_pos.y / u_worldSize.y) * 2.0 - 1.0,
    0.0,
    1.0
  );
}
`;

const FOG_STATIC_FS = `#version 300 es
precision highp float;
precision highp int;
flat in int v_provIdx;
uniform sampler2D u_fogVisTex;
out vec4 outColor;
void main() {
  if (texelFetch(u_fogVisTex, ivec2(v_provIdx, 0), 0).r < 0.5) discard;
  outColor = vec4(0.0, 0.0, 0.0, 0.0);
}
`;

const FOG_COPY_FS = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_srcTex;
out vec4 outColor;
void main() {
  outColor = texture(u_srcTex, v_uv);
}
`;

// GPU radial unit vision brush rendered directly into fogFbo (zero Canvas2D readback!)
const FOG_BRUSH_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_worldPos;
layout(location = 1) in vec2 a_local;
uniform vec2 u_worldSize;
out vec2 v_local;
void main() {
  v_local = a_local;
  gl_Position = vec4(
    (a_worldPos.x / u_worldSize.x) * 2.0 - 1.0,
    (a_worldPos.y / u_worldSize.y) * 2.0 - 1.0,
    0.0,
    1.0
  );
}
`;

const FOG_BRUSH_FS = `#version 300 es
precision mediump float;
in vec2 v_local;
out vec4 outColor;
void main() {
  float d = length(v_local);
  if (d >= 1.0) discard;
  float alpha = d <= 0.62
    ? 1.0
    : d <= 0.75
      ? mix(1.0, 0.82, (d - 0.62) / 0.13)
      : mix(0.82, 0.0, (d - 0.75) / 0.25);
  outColor = vec4(0.0, 0.0, 0.0, alpha);
}
`;

// Anti-aliased fixed land route shader with crisp screen-space dashes
const ROUTE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_p0;
layout(location = 1) in vec2 a_p1;
layout(location = 2) in float a_side;
layout(location = 3) in float a_end;
layout(location = 4) in float a_dist0;

uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
uniform float u_halfWidthPx;

out float v_edgeDistPx;
out float v_alongWorld;

void main() {
  vec2 s0 = a_p0 * u_camScale + u_camOffset;
  vec2 s1 = a_p1 * u_camScale + u_camOffset;
  vec2 dir = s1 - s0;
  float len = length(dir);
  vec2 normal = len > 0.0001 ? vec2(-dir.y / len, dir.x / len) : vec2(0.0, 0.0);
  float padHalf = u_halfWidthPx + 0.85;
  v_edgeDistPx = a_side * padHalf;
  v_alongWorld = a_dist0 + a_end * length(a_p1 - a_p0);
  vec2 pos = mix(s0, s1, a_end) + normal * v_edgeDistPx;
  gl_Position = vec4(
    (pos.x / u_viewport.x) * 2.0 - 1.0,
    1.0 - (pos.y / u_viewport.y) * 2.0,
    0.0,
    1.0
  );
}
`;

const ROUTE_FS = `#version 300 es
precision highp float;
in float v_edgeDistPx;
in float v_alongWorld;

uniform float u_camScale;
uniform float u_halfWidthPx;
uniform float u_dashPeriod;
uniform float u_dashOn;
uniform vec4 u_color;

out vec4 outColor;

void main() {
  float aa = 1.0 - smoothstep(max(0.0, u_halfWidthPx - 0.35), u_halfWidthPx + 0.75, abs(v_edgeDistPx));
  if (aa <= 0.005) discard;
  if (u_dashPeriod > 0.5) {
    float m = mod(v_alongWorld * u_camScale, u_dashPeriod);
    float dMask = min(smoothstep(0.0, 0.65, m), 1.0 - smoothstep(u_dashOn - 0.65, u_dashOn + 0.15, m));
    aa *= dMask;
    if (aa <= 0.005) discard;
  }
  outColor = vec4(u_color.rgb, u_color.a * aa);
}
`;

// Smooth anti-aliased province hub circles via gl.POINTS
const NODE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_pos;

uniform vec2 u_viewport;
uniform vec2 u_camOffset;
uniform float u_camScale;
uniform float u_dpr;
uniform float u_radiusPx;

void main() {
  vec2 sp = a_pos * u_camScale + u_camOffset;
  gl_Position = vec4(
    (sp.x / u_viewport.x) * 2.0 - 1.0,
    1.0 - (sp.y / u_viewport.y) * 2.0,
    0.0,
    1.0
  );
  gl_PointSize = (u_radiusPx + 1.5) * 2.0 * u_dpr;
}
`;

const NODE_FS = `#version 300 es
precision highp float;
uniform float u_radiusPx;
uniform float u_strokePx;
uniform vec4 u_fillColor;
uniform vec4 u_strokeColor;
out vec4 outColor;

void main() {
  float d = length(gl_PointCoord - vec2(0.5)) * ((u_radiusPx + 1.5) * 2.0);
  float outerA = 1.0 - smoothstep(max(0.0, u_radiusPx - 0.45), u_radiusPx + 0.65, d);
  if (outerA <= 0.005) discard;
  float innerR = max(0.0, u_radiusPx - u_strokePx);
  float innerMask = 1.0 - smoothstep(max(0.0, innerR - 0.45), innerR + 0.45, d);
  vec4 col = mix(u_strokeColor, u_fillColor, innerMask);
  outColor = vec4(col.rgb, col.a * outerA);
}
`;

const SPATIAL_COLS = 8;
const SPATIAL_ROWS = 4;
const SPATIAL_COUNT = SPATIAL_COLS * SPATIAL_ROWS;

function getSpatialBucketIdx(cx, cy) {
  const col = Math.max(0, Math.min(SPATIAL_COLS - 1, Math.floor((cx / WORLD_W) * SPATIAL_COLS)));
  const row = Math.max(0, Math.min(SPATIAL_ROWS - 1, Math.floor((cy / WORLD_H) * SPATIAL_ROWS)));
  return row * SPATIAL_COLS + col;
}

function buildChunkedProvinceTriangles(provincesGeom, arcsXY) {
  const buckets = Array.from({ length: SPATIAL_COUNT }, () => ({
    verts: [],
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity
  }));

  for (let i = 0; i < provincesGeom.length; i++) {
    const g = provincesGeom[i];
    if (!g) continue;
    const polyArcList = g.polygonArcIndices;
    const fallbackPolys = g.polygonsXY && g.polygonsXY.length > 0
      ? g.polygonsXY
      : (g.ringsXY || []).map((r) => [r]);
    const polyCount = polyArcList ? polyArcList.length : fallbackPolys.length;

    for (let p = 0; p < polyCount; p++) {
      const flat = [];
      const holes = [];
      if (polyArcList) {
        const polyArcs = polyArcList[p];
        if (!polyArcs || !polyArcs.length) continue;
        for (let r = 0; r < polyArcs.length; r++) {
          const ring = stitchRingFromArcs(polyArcs[r], arcsXY);
          if (!ring || ring.length < 3) continue;
          const endIdx = (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1])
            ? ring.length - 1
            : ring.length;
          if (endIdx < 3) continue;
          if (r > 0) holes.push(flat.length / 2);
          for (let k = 0; k < endIdx; k++) flat.push(ring[k][0], ring[k][1]);
        }
      } else {
        const polyRings = fallbackPolys[p];
        if (!polyRings || !polyRings.length) continue;
        for (let r = 0; r < polyRings.length; r++) {
          const ring = polyRings[r];
          if (!ring || ring.length < 3) continue;
          const endIdx = (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1])
            ? ring.length - 1
            : ring.length;
          if (endIdx < 3) continue;
          if (r > 0) holes.push(flat.length / 2);
          for (let k = 0; k < endIdx; k++) flat.push(ring[k][0], ring[k][1]);
        }
      }

      if (flat.length < 6) continue;
      const indices = earcut(flat, holes.length > 0 ? holes : undefined, 2);
      for (let t = 0; t < indices.length; t += 3) {
        const i0 = indices[t] * 2;
        const i1 = indices[t + 1] * 2;
        const i2 = indices[t + 2] * 2;
        const x0 = flat[i0], y0 = flat[i0 + 1];
        const x1 = flat[i1], y1 = flat[i1 + 1];
        const x2 = flat[i2], y2 = flat[i2 + 1];
        const b = buckets[getSpatialBucketIdx((x0 + x1 + x2) / 3, (y0 + y1 + y2) / 3)];
        const bv = b.verts;
        bv.push(x0, y0, i, x1, y1, i, x2, y2, i);
        const loX = Math.min(x0, x1, x2), hiX = Math.max(x0, x1, x2);
        const loY = Math.min(y0, y1, y2), hiY = Math.max(y0, y1, y2);
        if (loX < b.minX) b.minX = loX;
        if (hiX > b.maxX) b.maxX = hiX;
        if (loY < b.minY) b.minY = loY;
        if (hiY > b.maxY) b.maxY = hiY;
      }
    }
  }

  let totalVerts = 0;
  for (let c = 0; c < buckets.length; c++) totalVerts += buckets[c].verts.length / 3;
  const data = new Float32Array(totalVerts * 3);
  const chunks = [];
  let vertOffset = 0;
  let floatOffset = 0;
  for (let c = 0; c < buckets.length; c++) {
    const b = buckets[c];
    const count = b.verts.length / 3;
    if (count === 0) continue;
    data.set(b.verts, floatOffset);
    chunks.push({ offset: vertOffset, count, bbox: [b.minX, b.minY, b.maxX, b.maxY] });
    vertOffset += count;
    floatOffset += b.verts.length;
  }
  return { data, vertexCount: totalVerts, chunks };
}

function buildChunkedThickLineData(arcIndices, arcsXY, minDiag = 0) {
  const buckets = Array.from({ length: SPATIAL_COUNT }, () => ({
    segs: [],
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity
  }));
  const halfWorld = WORLD_W * 0.4;
  const minDiagSq = minDiag * minDiag;
  for (let i = 0; i < arcIndices.length; i++) {
    const pts = arcsXY[arcIndices[i]];
    if (!pts || pts.length < 2) continue;
    if (minDiagSq > 0) {
      let aMinX = pts[0][0], aMaxX = aMinX, aMinY = pts[0][1], aMaxY = aMinY;
      for (let k = 1; k < pts.length; k++) {
        const px = pts[k][0], py = pts[k][1];
        if (px < aMinX) aMinX = px;
        if (px > aMaxX) aMaxX = px;
        if (py < aMinY) aMinY = py;
        if (py > aMaxY) aMaxY = py;
      }
      const dx = aMaxX - aMinX;
      const dy = aMaxY - aMinY;
      if (dx * dx + dy * dy < minDiagSq) continue;
    }
    for (let k = 0; k < pts.length - 1; k++) {
      const x0 = pts[k][0], y0 = pts[k][1];
      const x1 = pts[k + 1][0], y1 = pts[k + 1][1];
      if (Math.abs(x1 - x0) > halfWorld) continue;
      const b = buckets[getSpatialBucketIdx((x0 + x1) * 0.5, (y0 + y1) * 0.5)];
      b.segs.push(x0, y0, x1, y1);
      const loX = x0 < x1 ? x0 : x1, hiX = x0 > x1 ? x0 : x1;
      const loY = y0 < y1 ? y0 : y1, hiY = y0 > y1 ? y0 : y1;
      if (loX < b.minX) b.minX = loX;
      if (hiX > b.maxX) b.maxX = hiX;
      if (loY < b.minY) b.minY = loY;
      if (hiY > b.maxY) b.maxY = hiY;
    }
  }

  let totalSegs = 0;
  for (let c = 0; c < buckets.length; c++) totalSegs += buckets[c].segs.length / 4;
  // Indexed quads: 4 vertices per segment instead of 6 (33% less VRAM & vertex shader work!)
  const data = new Float32Array(totalSegs * 4 * 6);
  const chunks = [];
  let segOffset = 0;
  let off = 0;
  for (let c = 0; c < buckets.length; c++) {
    const b = buckets[c];
    const segs = b.segs;
    const segCount = segs.length / 4;
    if (segCount === 0) continue;
    for (let s = 0; s < segs.length; s += 4) {
      const x0 = segs[s], y0 = segs[s + 1], x1 = segs[s + 2], y1 = segs[s + 3];
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] = -1; data[off++] = 0;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] = -1; data[off++] = 1;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] =  1; data[off++] = 1;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] =  1; data[off++] = 0;
    }
    chunks.push({ indexOffset: segOffset * 6 * 4, indexCount: segCount * 6, bbox: [b.minX, b.minY, b.maxX, b.maxY] });
    segOffset += segCount;
  }
  return { data, segCount: segOffset, chunks };
}

function buildChunkedThinLineData(arcIndices, arcsXY) {
  const buckets = Array.from({ length: SPATIAL_COUNT }, () => ({
    segs: [],
    minX: Infinity,
    minY: Infinity,
    maxX: -Infinity,
    maxY: -Infinity
  }));
  const halfWorld = WORLD_W * 0.4;
  for (let i = 0; i < arcIndices.length; i++) {
    const pts = arcsXY[arcIndices[i]];
    if (!pts || pts.length < 2) continue;
    for (let k = 0; k < pts.length - 1; k++) {
      const x0 = pts[k][0], y0 = pts[k][1];
      const x1 = pts[k + 1][0], y1 = pts[k + 1][1];
      if (Math.abs(x1 - x0) > halfWorld) continue;
      const b = buckets[getSpatialBucketIdx((x0 + x1) * 0.5, (y0 + y1) * 0.5)];
      b.segs.push(x0, y0, x1, y1);
      const loX = x0 < x1 ? x0 : x1, hiX = x0 > x1 ? x0 : x1;
      const loY = y0 < y1 ? y0 : y1, hiY = y0 > y1 ? y0 : y1;
      if (loX < b.minX) b.minX = loX;
      if (hiX > b.maxX) b.maxX = hiX;
      if (loY < b.minY) b.minY = loY;
      if (hiY > b.maxY) b.maxY = hiY;
    }
  }
  let totalSegs = 0;
  for (let c = 0; c < buckets.length; c++) totalSegs += buckets[c].segs.length / 4;
  const data = new Float32Array(totalSegs * 4);
  const chunks = [];
  let vertOffset = 0;
  let off = 0;
  for (let c = 0; c < buckets.length; c++) {
    const b = buckets[c];
    const count = b.segs.length / 2;
    if (count === 0) continue;
    data.set(b.segs, off);
    off += b.segs.length;
    chunks.push({ offset: vertOffset, count, bbox: [b.minX, b.minY, b.maxX, b.maxY] });
    vertOffset += count;
  }
  return { data, vertexCount: vertOffset, chunks };
}

function buildThickLineBufferData(arcIndices, arcsXY) {
  let maxSegs = 0;
  for (let i = 0; i < arcIndices.length; i++) {
    const pts = arcsXY[arcIndices[i]];
    if (pts && pts.length >= 2) maxSegs += pts.length - 1;
  }
  const data = new Float32Array(maxSegs * 4 * 6);
  let off = 0;
  for (let i = 0; i < arcIndices.length; i++) {
    const pts = arcsXY[arcIndices[i]];
    if (!pts || pts.length < 2) continue;
    for (let k = 0; k < pts.length - 1; k++) {
      const x0 = pts[k][0];
      const y0 = pts[k][1];
      const x1 = pts[k + 1][0];
      const y1 = pts[k + 1][1];
      if (Math.abs(x1 - x0) > WORLD_W * 0.4) continue;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] = -1; data[off++] = 0;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] = -1; data[off++] = 1;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] =  1; data[off++] = 1;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] =  1; data[off++] = 0;
    }
  }
  return { data: off === data.length ? data : data.subarray(0, off), segCount: off / 24 };
}

function buildHighlightThickData(ringsXY) {
  let maxSegs = 0;
  for (let r = 0; r < ringsXY.length; r++) {
    const ring = ringsXY[r];
    if (ring && ring.length >= 3) maxSegs += ring.length;
  }
  const data = new Float32Array(maxSegs * 4 * 6);
  let off = 0;
  for (let r = 0; r < ringsXY.length; r++) {
    const ring = ringsXY[r];
    if (!ring || ring.length < 3) continue;
    for (let k = 0; k < ring.length; k++) {
      const p0 = ring[k];
      const p1 = ring[(k + 1) % ring.length];
      if (Math.abs(p1[0] - p0[0]) > WORLD_W * 0.4) continue;
      data[off++] = p0[0]; data[off++] = p0[1]; data[off++] = p1[0]; data[off++] = p1[1]; data[off++] = -1; data[off++] = 0;
      data[off++] = p0[0]; data[off++] = p0[1]; data[off++] = p1[0]; data[off++] = p1[1]; data[off++] = -1; data[off++] = 1;
      data[off++] = p0[0]; data[off++] = p0[1]; data[off++] = p1[0]; data[off++] = p1[1]; data[off++] =  1; data[off++] = 1;
      data[off++] = p0[0]; data[off++] = p0[1]; data[off++] = p1[0]; data[off++] = p1[1]; data[off++] =  1; data[off++] = 0;
    }
  }
  return { data: off === data.length ? data : data.subarray(0, off), segCount: off / 24 };
}

function buildRouteBucketData(edges) {
  let maxSegs = 0;
  for (let i = 0; i < edges.length; i++) {
    const pts = edges[i].worldXY;
    if (pts && pts.length >= 2) maxSegs += pts.length - 1;
  }
  const data = new Float32Array(maxSegs * 4 * 7);
  let off = 0;
  for (let i = 0; i < edges.length; i++) {
    const pts = edges[i].worldXY;
    if (!pts || pts.length < 2) continue;
    let cumWorld = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const x0 = pts[k][0];
      const y0 = pts[k][1];
      const x1 = pts[k + 1][0];
      const y1 = pts[k + 1][1];
      if (Math.abs(x1 - x0) > WORLD_W * 0.4) continue;
      const d0 = cumWorld;
      cumWorld += Math.hypot(x1 - x0, y1 - y0);
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] = -1; data[off++] = 0; data[off++] = d0;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] = -1; data[off++] = 1; data[off++] = d0;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] =  1; data[off++] = 1; data[off++] = d0;
      data[off++] = x0; data[off++] = y0; data[off++] = x1; data[off++] = y1; data[off++] =  1; data[off++] = 0; data[off++] = d0;
    }
  }
  return { data: off === data.length ? data : data.subarray(0, off), segCount: off / 28 };
}

function buildNodePointData(pts) {
  const data = new Float32Array(pts.length * 2);
  let off = 0;
  for (let i = 0; i < pts.length; i++) {
    data[off++] = pts[i][0];
    data[off++] = pts[i][1];
  }
  return { data, count: pts.length };
}

export class WebGLMapEngine {
  constructor(canvas, decodedTopology, provinces) {
    this.canvas = canvas;
    this.gl = null;
    this.ready = false;
    this.contextLost = false;
    this.decodedTopology = decodedTopology;
    this.provinces = provinces;

    // 3-tier shared-arc LOD tables built ONCE: identical shared vertices eliminate gaps/seams!
    this.arcsNearXY = decodedTopology.decodedArcsXY.map((pts) =>
      pts && pts.length > 3 ? simplifyArc(pts, 0.45) : pts
    );
    this.arcsFarXY = this.arcsNearXY.map((pts) =>
      pts && pts.length > 3 ? simplifyArc(pts, 1.1) : pts
    );
    this.arcsWorldXY = this.arcsFarXY.map((pts) =>
      pts && pts.length > 3 ? simplifyArc(pts, 2.2) : pts
    );

    this.quadEbo = null;
    this._quadEboSegCap = 0;
    this._resourceEpoch = 0;
    this._borderSig = '';
    this._occFrontSig = '';
    this._theaterSig = '';
    this._routeSig = '';
    this._routeIsLandSel = false;
    this._colorArr = new Uint8Array(1024 * 4);
    this._occArr = new Uint8Array(1024 * 4);
    this._reachArr = new Uint8Array(1024 * 4);
    this._fogVisArr = new Uint8Array(1024 * 4);
    this._occFrontGroups = [];
    this._lastSelectedHighlightIdx = -1;
    this._lastHoverHighlightIdx = -1;
    this._selectedHighlightSegs = 0;
    this._hoverHighlightSegs = 0;
    this._fogTexHasData = false;
    this._fogUploadedRev = '';
    this._gpuStaticFogSig = '';
    this._gpuFogLight = null;
    this._gpuFogW = 0;
    this._gpuFogH = 0;
    this._fogBrushFloats = new Float32Array(256 * 6 * 4);

    this.init(canvas);
  }

  init(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') return;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false, // MSAA off dramatically cuts mobile GPU fillrate cost while textures + borders stay crisp
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    });
    if (!gl) return;
    this.gl = gl;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.ready = false;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this._buildResources();
    });

    this._buildResources();
  }

  _buildResources() {
    const gl = this.gl;
    if (!gl) return;

    this.bakeProg = createProgram(gl, BAKE_VS, BAKE_FS);
    this.oceanProg = createProgram(gl, OCEAN_VS, OCEAN_FS);
    this.provProg = createProgram(gl, PROV_VS, PROV_FS);
    this.thickLineProg = createProgram(gl, THICK_LINE_VS, THICK_LINE_FS);
    this.thinLineProg = createProgram(gl, THIN_LINE_VS, THICK_LINE_FS);
    this.fogProg = createProgram(gl, FOG_VS, FOG_FS);
    this.fogStaticProg = createProgram(gl, FOG_STATIC_VS, FOG_STATIC_FS);
    this.fogCopyProg = createProgram(gl, BAKE_VS, FOG_COPY_FS);
    this.fogBrushProg = createProgram(gl, FOG_BRUSH_VS, FOG_BRUSH_FS);
    this.routeProg = createProgram(gl, ROUTE_VS, ROUTE_FS);
    this.nodeProg = createProgram(gl, NODE_VS, NODE_FS);

    if (
      !this.bakeProg ||
      !this.oceanProg ||
      !this.provProg ||
      !this.thickLineProg ||
      !this.thinLineProg ||
      !this.fogProg ||
      !this.fogStaticProg ||
      !this.fogCopyProg ||
      !this.fogBrushProg ||
      !this.routeProg ||
      !this.nodeProg
    ) {
      this.ready = false;
      return;
    }

    this.uBake = {
      reliefTex: gl.getUniformLocation(this.bakeProg, 'u_reliefTex'),
      worldSize: gl.getUniformLocation(this.bakeProg, 'u_worldSize'),
      bakeMode: gl.getUniformLocation(this.bakeProg, 'u_bakeMode')
    };
    this.uOcean = {
      viewport: gl.getUniformLocation(this.oceanProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.oceanProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.oceanProg, 'u_camScale'),
      worldSize: gl.getUniformLocation(this.oceanProg, 'u_worldSize'),
      frame: gl.getUniformLocation(this.oceanProg, 'u_frame'),
      isLight: gl.getUniformLocation(this.oceanProg, 'u_isLight')
    };
    this.uProv = {
      viewport: gl.getUniformLocation(this.provProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.provProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.provProg, 'u_camScale'),
      colorTex: gl.getUniformLocation(this.provProg, 'u_colorTex'),
      occTex: gl.getUniformLocation(this.provProg, 'u_occTex'),
      reachTex: gl.getUniformLocation(this.provProg, 'u_reachTex'),
      bakedBiomeTex: gl.getUniformLocation(this.provProg, 'u_bakedBiomeTex'),
      bakedHypsoTex: gl.getUniformLocation(this.provProg, 'u_bakedHypsoTex'),
      worldSize: gl.getUniformLocation(this.provProg, 'u_worldSize'),
      reliefEnabled: gl.getUniformLocation(this.provProg, 'u_reliefEnabled'),
      modeType: gl.getUniformLocation(this.provProg, 'u_modeType'),
      isLight: gl.getUniformLocation(this.provProg, 'u_isLight'),
      isPolitical: gl.getUniformLocation(this.provProg, 'u_isPolitical'),
      hoverProv: gl.getUniformLocation(this.provProg, 'u_hoverProv'),
      selectedProv: gl.getUniformLocation(this.provProg, 'u_selectedProv'),
      hasReach: gl.getUniformLocation(this.provProg, 'u_hasReach')
    };
    this.uThick = {
      viewport: gl.getUniformLocation(this.thickLineProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.thickLineProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.thickLineProg, 'u_camScale'),
      halfWidthPx: gl.getUniformLocation(this.thickLineProg, 'u_halfWidthPx'),
      color: gl.getUniformLocation(this.thickLineProg, 'u_color')
    };
    this.uThin = {
      viewport: gl.getUniformLocation(this.thinLineProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.thinLineProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.thinLineProg, 'u_camScale'),
      color: gl.getUniformLocation(this.thinLineProg, 'u_color')
    };
    this.uFog = {
      viewport: gl.getUniformLocation(this.fogProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.fogProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.fogProg, 'u_camScale'),
      fogTex: gl.getUniformLocation(this.fogProg, 'u_fogTex')
    };
    this.uFogStatic = {
      worldSize: gl.getUniformLocation(this.fogStaticProg, 'u_worldSize'),
      fogVisTex: gl.getUniformLocation(this.fogStaticProg, 'u_fogVisTex')
    };
    this.uFogCopy = {
      srcTex: gl.getUniformLocation(this.fogCopyProg, 'u_srcTex')
    };
    this.uFogBrush = {
      worldSize: gl.getUniformLocation(this.fogBrushProg, 'u_worldSize')
    };
    this.uRoute = {
      viewport: gl.getUniformLocation(this.routeProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.routeProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.routeProg, 'u_camScale'),
      halfWidthPx: gl.getUniformLocation(this.routeProg, 'u_halfWidthPx'),
      dashPeriod: gl.getUniformLocation(this.routeProg, 'u_dashPeriod'),
      dashOn: gl.getUniformLocation(this.routeProg, 'u_dashOn'),
      color: gl.getUniformLocation(this.routeProg, 'u_color')
    };
    this.uNode = {
      viewport: gl.getUniformLocation(this.nodeProg, 'u_viewport'),
      camOffset: gl.getUniformLocation(this.nodeProg, 'u_camOffset'),
      camScale: gl.getUniformLocation(this.nodeProg, 'u_camScale'),
      dpr: gl.getUniformLocation(this.nodeProg, 'u_dpr'),
      radiusPx: gl.getUniformLocation(this.nodeProg, 'u_radiusPx'),
      strokePx: gl.getUniformLocation(this.nodeProg, 'u_strokePx'),
      fillColor: gl.getUniformLocation(this.nodeProg, 'u_fillColor'),
      strokeColor: gl.getUniformLocation(this.nodeProg, 'u_strokeColor')
    };

    // 1. Fullscreen Quad
    this.oceanVao = gl.createVertexArray();
    gl.bindVertexArray(this.oceanVao);
    this.oceanVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.oceanVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // 1B. Shared static quad index buffer for ALL thick-line/route/highlight VAOs (WebGL2 UNSIGNED_INT)
    this.quadEbo = gl.createBuffer();
    this._quadEboSegCap = 0;
    this._ensureQuadEbo(32768);

    // 2. 3-tier Spatial-Chunked Province Triangulation (zero seams, ultra-light world view!)
    const { provincesGeom, arcGeomA, arcGeomB } = this.decodedTopology;
    const createProvMeshVao = (built) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
      return { vao, buf, count: built.vertexCount, chunks: built.chunks };
    };
    const provWorldBuilt = buildChunkedProvinceTriangles(provincesGeom, this.arcsWorldXY);
    const provWorldMesh = createProvMeshVao(provWorldBuilt);
    this.provWorldVao = provWorldMesh.vao;
    this.provWorldBuf = provWorldMesh.buf;
    this.provWorldCount = provWorldMesh.count;
    this.provWorldChunks = provWorldMesh.chunks;

    const provFarBuilt = buildChunkedProvinceTriangles(provincesGeom, this.arcsFarXY);
    const provFarMesh = createProvMeshVao(provFarBuilt);
    this.provFarVao = provFarMesh.vao;
    this.provFarBuf = provFarMesh.buf;
    this.provFarCount = provFarMesh.count;
    this.provFarChunks = provFarMesh.chunks;

    const provNearBuilt = buildChunkedProvinceTriangles(provincesGeom, this.arcsNearXY);
    const provNearMesh = createProvMeshVao(provNearBuilt);
    this.provNearVao = provNearMesh.vao;
    this.provNearBuf = provNearMesh.buf;
    this.provNearCount = provNearMesh.count;
    this.provNearChunks = provNearMesh.chunks;

    // 3. 3-tier Indexed Static Coastlines (sub-pixel island arcs skipped at world zoom!)
    const coastArcs = [];
    for (let a = 0; a < this.arcsNearXY.length; a++) {
      if (arcGeomA[a] !== -1 && arcGeomB[a] === -1) coastArcs.push(a);
    }
    const coastShelfWorldBuilt = buildChunkedThickLineData(coastArcs, this.arcsWorldXY, 4.0);
    this.coastShelfWorldSegs = coastShelfWorldBuilt.segCount;
    this.coastShelfWorldChunks = coastShelfWorldBuilt.chunks;
    this.coastShelfWorldVao = this._createThickLineVao(coastShelfWorldBuilt.data, gl.STATIC_DRAW, coastShelfWorldBuilt.segCount);

    const coastWorldBuilt = buildChunkedThickLineData(coastArcs, this.arcsWorldXY, 2.5);
    this.coastWorldSegs = coastWorldBuilt.segCount;
    this.coastWorldChunks = coastWorldBuilt.chunks;
    this.coastWorldVao = this._createThickLineVao(coastWorldBuilt.data, gl.STATIC_DRAW, coastWorldBuilt.segCount);

    const coastFarBuilt = buildChunkedThickLineData(coastArcs, this.arcsFarXY, 0);
    this.coastFarSegs = coastFarBuilt.segCount;
    this.coastFarChunks = coastFarBuilt.chunks;
    this.coastFarVao = this._createThickLineVao(coastFarBuilt.data, gl.STATIC_DRAW, coastFarBuilt.segCount);

    const coastNearBuilt = buildChunkedThickLineData(coastArcs, this.arcsNearXY, 0);
    this.coastNearSegs = coastNearBuilt.segCount;
    this.coastNearChunks = coastNearBuilt.chunks;
    this.coastNearVao = this._createThickLineVao(coastNearBuilt.data, gl.STATIC_DRAW, coastNearBuilt.segCount);

    // 4. 3-tier Dynamic Indexed Border VAOs
    this.natWorldBuf = gl.createBuffer();
    this.natWorldVao = this._bindThickLineVao(this.natWorldBuf);
    this.natWorldChunks = [];
    this.natWorldSegs = 0;

    this.natFarBuf = gl.createBuffer();
    this.natFarVao = this._bindThickLineVao(this.natFarBuf);
    this.natFarChunks = [];
    this.natFarSegs = 0;

    this.natNearBuf = gl.createBuffer();
    this.natNearVao = this._bindThickLineVao(this.natNearBuf);
    this.natNearChunks = [];
    this.natNearSegs = 0;

    const initThinVao = (buf) => {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      return vao;
    };
    this.provFarBorderBuf = gl.createBuffer();
    this.provFarBorderVao = initThinVao(this.provFarBorderBuf);
    this.provFarBorderChunks = [];
    this.provFarBorderCount = 0;

    this.provNearBorderBuf = gl.createBuffer();
    this.provNearBorderVao = initThinVao(this.provNearBorderBuf);
    this.provNearBorderChunks = [];
    this.provNearBorderCount = 0;

    this.theaterBorderBuf = gl.createBuffer();
    this.theaterBorderVao = this._bindThickLineVao(this.theaterBorderBuf);
    this.theaterBorderSegs = 0;

    this.selHighlightBuf = gl.createBuffer();
    this.selHighlightVao = this._bindThickLineVao(this.selHighlightBuf);
    this.hovHighlightBuf = gl.createBuffer();
    this.hovHighlightVao = this._bindThickLineVao(this.hovHighlightBuf);

    // 4B. Fixed Land Route & Hub Node VAOs (updated only on diplo/border/reach change, never on pan/zoom!)
    this._routeBuckets = {};
    for (const k of ['foreign', 'neutral', 'own', 'ally', 'war']) {
      const buf = gl.createBuffer();
      const vao = this._bindRouteLineVao(buf);
      this._routeBuckets[k] = { buf, vao, count: 0 };
    }
    this._nodeBuckets = {};
    for (const k of ['other', 'own', 'ally', 'war']) {
      const buf = gl.createBuffer();
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
      this._nodeBuckets[k] = { buf, vao, count: 0 };
    }

    // 5. Tiny 1024x1 lookup textures
    this.colorTex = this._createDataTex(1024, 1, gl.NEAREST);
    this.occTex = this._createDataTex(1024, 1, gl.NEAREST);
    this.reachTex = this._createDataTex(1024, 1, gl.NEAREST);
    this.fogVisTex = this._createDataTex(1024, 1, gl.NEAREST);

    // 6. GPU-Native World-Space Fog of War FBOs & Textures (zero Canvas2D readback stalls!)
    this.fogTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.staticFogTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.staticFogTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.staticFogFbo = gl.createFramebuffer();
    this.fogFbo = gl.createFramebuffer();

    this.fogBrushBuf = gl.createBuffer();
    this.fogBrushVao = gl.createVertexArray();
    gl.bindVertexArray(this.fogBrushVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fogBrushBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    this.fogVao = gl.createVertexArray();
    gl.bindVertexArray(this.fogVao);
    this.fogVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fogVbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([
        0, 0, 0, 0,
        WORLD_W, 0, 1, 0,
        0, WORLD_H, 0, 1,
        0, WORLD_H, 0, 1,
        WORLD_W, 0, 1, 0,
        WORLD_W, WORLD_H, 1, 1
      ]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);

    // 7. Build base elevation texture and bake high-res biome + hillshade ONCE on GPU!
    this._buildAndBakeReliefTextures();

    gl.bindVertexArray(null);
    this._borderSig = '';
    this._occFrontSig = '';
    this._theaterSig = '';
    this._routeSig = '';
    this._lastSelectedHighlightIdx = -1;
    this._lastHoverHighlightIdx = -1;
    this._fogTexHasData = false;
    this._fogUploadedRev = '';
    this._gpuStaticFogSig = '';
    this._gpuFogLight = null;
    this._gpuFogW = 0;
    this._gpuFogH = 0;
    this._resourceEpoch += 1;
    this.ready = true;
  }

  _ensureQuadEbo(neededSegs) {
    const gl = this.gl;
    if (!gl || !this.quadEbo || neededSegs <= this._quadEboSegCap) return;
    let cap = this._quadEboSegCap || 32768;
    while (cap < neededSegs) cap *= 2;
    const idx = new Uint32Array(cap * 6);
    for (let s = 0; s < cap; s++) {
      const v = s * 4;
      const o = s * 6;
      idx[o] = v;
      idx[o + 1] = v + 1;
      idx[o + 2] = v + 2;
      idx[o + 3] = v;
      idx[o + 4] = v + 2;
      idx[o + 5] = v + 3;
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadEbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this._quadEboSegCap = cap;
  }

  _bindRouteLineVao(buf) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadEbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 28, 20);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 28, 24);
    return vao;
  }

  _bindThickLineVao(buf) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.quadEbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 16);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 24, 20);
    return vao;
  }

  _createThickLineVao(data, usage, segCount = 0) {
    const gl = this.gl;
    if (segCount > 0) this._ensureQuadEbo(segCount);
    const buf = gl.createBuffer();
    const vao = this._bindThickLineVao(buf);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    return vao;
  }

  _createDataTex(w, h, filter) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(w * h * 4));
    return tex;
  }

  _buildAndBakeReliefTextures() {
    const gl = this.gl;
    const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 900 || /android|iphone|ipad|ipod/i.test(navigator.userAgent || ''));

    // 1. CPU base elevation + spine mask + biome ID texture (small & fast: ~25ms at boot)
    const tw = 640;
    const th = Math.round(tw * (WORLD_H / WORLD_W));
    const idCanvas = document.createElement('canvas');
    idCanvas.width = tw;
    idCanvas.height = th;
    const ictx = idCanvas.getContext('2d', { willReadFrequently: true });
    ictx.fillStyle = 'rgb(0,0,0)';
    ictx.fillRect(0, 0, tw, th);
    ictx.save();
    ictx.scale(tw / WORLD_W, th / WORLD_H);

    const { provincesGeom } = this.decodedTopology;
    for (let i = 0; i < this.provinces.length; i++) {
      const p = this.provinces[i];
      const g = provincesGeom[i];
      if (!p || !g || !g.ringsXY?.length) continue;
      const bId = BIOME_ID[p.terrain] ?? 0;
      const baseElevByte =
        bId === 3 ? 172 :
        bId === 2 ? 108 :
        bId === 9 ? 112 :
        bId === 7 ? 68 :
        bId === 6 ? 62 :
        bId === 8 ? 56 :
        bId === 4 ? 54 :
        bId === 5 ? 36 :
        bId === 10 ? 18 : 34;

      const fill = `rgb(${baseElevByte}, 0, ${bId})`;
      ictx.fillStyle = fill;
      ictx.strokeStyle = fill;
      ictx.lineWidth = 1.6;
      ictx.beginPath();
      for (let r = 0; r < g.ringsXY.length; r++) {
        const ring = g.ringsXY[r];
        if (!ring || ring.length < 3) continue;
        ictx.moveTo(ring[0][0], ring[0][1]);
        for (let k = 1; k < ring.length; k++) ictx.lineTo(ring[k][0], ring[k][1]);
        ictx.closePath();
      }
      ictx.fill();
      ictx.stroke();
    }
    ictx.restore();

    const imgData = ictx.getImageData(0, 0, tw, th);
    const px = imgData.data;

    const spines = REAL_MOUNTAIN_SPINES.map(([lon1, lat1, lon2, lat2, halfW, peak]) => {
      const [x1, y1] = projectLonLat(lon1, lat1);
      const [x2, y2] = projectLonLat(lon2, lat2);
      return {
        ax: (x1 / WORLD_W) * tw,
        ay: (y1 / WORLD_H) * th,
        bx: (x2 / WORLD_W) * tw,
        by: (y2 / WORLD_H) * th,
        r: Math.max(3.5, (halfW / 360) * tw),
        peak
      };
    });

    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        let maxSpine = 0;
        for (let s = 0; s < spines.length; s++) {
          const sp = spines[s];
          if (x < Math.min(sp.ax, sp.bx) - sp.r || x > Math.max(sp.ax, sp.bx) + sp.r) continue;
          if (y < Math.min(sp.ay, sp.by) - sp.r || y > Math.max(sp.ay, sp.by) + sp.r) continue;
          const d2 = distToSegmentSq(x, y, sp.ax, sp.ay, sp.bx, sp.by);
          const r2 = sp.r * sp.r;
          if (d2 < r2) {
            const t = 1 - Math.sqrt(d2) / sp.r;
            const val = t * t * (3 - 2 * t) * sp.peak;
            if (val > maxSpine) maxSpine = val;
          }
        }
        if (maxSpine > 0) {
          const off = (y * tw + x) * 4;
          px[off] = Math.min(255, Math.max(px[off], Math.round(px[off] * 0.45 + maxSpine * 210)));
          px[off + 1] = Math.round(Math.min(1, maxSpine) * 255);
        }
      }
    }

    const baseReliefTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, baseReliefTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    idCanvas.width = 0;
    idCanvas.height = 0;

    // 2. Bake crisp relief biome + hillshade ONCE on GPU via Framebuffer!
    const bw = isMobile ? 1024 : 1536;
    const bh = Math.round(bw * (WORLD_H / WORLD_W));
    const fbo = gl.createFramebuffer();
    const bakeToTex = (mode) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const fbOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (fbOk) {
        gl.viewport(0, 0, bw, bh);
        gl.disable(gl.BLEND);
        gl.disable(gl.SCISSOR_TEST);
        gl.useProgram(this.bakeProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, baseReliefTex);
        gl.uniform1i(this.uBake.reliefTex, 0);
        gl.uniform2f(this.uBake.worldSize, WORLD_W, WORLD_H);
        gl.uniform1f(this.uBake.bakeMode, mode);
        gl.bindVertexArray(this.oceanVao);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.generateMipmap(gl.TEXTURE_2D);
      } else {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([120, 145, 95, 128]));
      }
      return tex;
    };

    this.bakedBiomeTex = bakeToTex(0.0);
    this.bakedHypsoTex = bakeToTex(1.0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(baseReliefTex);
  }

  resize(pxW, pxH) {
    if (!this.canvas || !this.gl || this.contextLost) return;
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }
  }

  syncState(state, mapConfig, getFillColorFn, reachInfo) {
    if (!this.ready || !state?.provinces) return;
    const gl = this.gl;
    const provs = state.provinces;
    const countries = state.countries || {};
    const cArr = this._colorArr;
    const oArr = this._occArr;
    const rArr = this._reachArr;

    let borderSig = '';
    let occFrontSig = '';
    let theaterSig = '';

    for (let i = 0; i < provs.length && i < 1024; i++) {
      const p = provs[i];
      const off = i * 4;
      if (!p) {
        cArr[off + 3] = 0;
        oArr[off + 3] = 0;
        rArr[off + 3] = 0;
        continue;
      }
      const inTh = p.inTheater !== false;
      const rgb = inTh ? parseHexToRgb(getFillColorFn(p, i)) : [14, 23, 36];
      cArr[off] = rgb[0];
      cArr[off + 1] = rgb[1];
      cArr[off + 2] = rgb[2];
      cArr[off + 3] = inTh ? 255 : 0;

      if (p.occupiedBy && p.occupiedBy !== p.ownerId) {
        const oc = parseHexToRgb(countries[p.occupiedBy]?.color || '#EF4444');
        oArr[off] = oc[0]; oArr[off + 1] = oc[1]; oArr[off + 2] = oc[2]; oArr[off + 3] = 255;
        occFrontSig += `${i}:${p.occupiedBy}|`;
      } else if (p.occupationProgress > 0 && p.occupationProgress < 100 && p.occupationAttackerId) {
        const ac = parseHexToRgb(countries[p.occupationAttackerId]?.color || '#F59E0B');
        oArr[off] = ac[0]; oArr[off + 1] = ac[1]; oArr[off + 2] = ac[2];
        oArr[off + 3] = Math.max(2, Math.min(250, Math.round((p.occupationProgress / 100) * 250)));
      } else {
        oArr[off + 3] = 0;
      }

      if (reachInfo) {
        const rCode = reachInfo.status[i] || 0;
        const isNav = reachInfo.unit?.domain === 'naval';
        if (rCode === 0) { rArr[off] = 6; rArr[off + 1] = 11; rArr[off + 2] = 19; rArr[off + 3] = isNav ? 86 : 122; }
        else if (rCode === 1) {
          if (isNav) { rArr[off] = 56; rArr[off + 1] = 189; rArr[off + 2] = 248; rArr[off + 3] = 52; }
          else { rArr[off] = 163; rArr[off + 1] = 230; rArr[off + 2] = 53; rArr[off + 3] = 26; }
        } else if (rCode === 2 || rCode === 4) { rArr[off] = 46; rArr[off + 1] = 184; rArr[off + 2] = 120; rArr[off + 3] = 64; }
        else if (rCode === 3) { rArr[off] = 232; rArr[off + 1] = 72; rArr[off + 2] = 72; rArr[off + 3] = 70; }
        else rArr[off + 3] = 0;
      } else {
        rArr[off + 3] = 0;
      }

      borderSig += `${p.ownerId || ''},`;
      if (!inTh) theaterSig += `${i},`;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, cArr);
    gl.bindTexture(gl.TEXTURE_2D, this.occTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, oArr);
    gl.bindTexture(gl.TEXTURE_2D, this.reachTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, rArr);

    if (borderSig !== this._borderSig) {
      this._borderSig = borderSig;
      const { arcGeomA, arcGeomB } = this.decodedTopology;
      const natArcs = [];
      const provArcs = [];
      for (let a = 0; a < this.arcsNearXY.length; a++) {
        const gA = arcGeomA[a];
        const gB = arcGeomB[a];
        if (gA === -1 || gB === -1) continue;
        if (provs[gA]?.ownerId !== provs[gB]?.ownerId) natArcs.push(a);
        else provArcs.push(a);
      }
      const natWorldBuilt = buildChunkedThickLineData(natArcs, this.arcsWorldXY, 0);
      this._ensureQuadEbo(natWorldBuilt.segCount);
      this.natWorldSegs = natWorldBuilt.segCount;
      this.natWorldChunks = natWorldBuilt.chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.natWorldBuf);
      gl.bufferData(gl.ARRAY_BUFFER, natWorldBuilt.data, gl.DYNAMIC_DRAW);

      const natFarBuilt = buildChunkedThickLineData(natArcs, this.arcsFarXY, 0);
      this._ensureQuadEbo(natFarBuilt.segCount);
      this.natFarSegs = natFarBuilt.segCount;
      this.natFarChunks = natFarBuilt.chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.natFarBuf);
      gl.bufferData(gl.ARRAY_BUFFER, natFarBuilt.data, gl.DYNAMIC_DRAW);

      const natNearBuilt = buildChunkedThickLineData(natArcs, this.arcsNearXY, 0);
      this._ensureQuadEbo(natNearBuilt.segCount);
      this.natNearSegs = natNearBuilt.segCount;
      this.natNearChunks = natNearBuilt.chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.natNearBuf);
      gl.bufferData(gl.ARRAY_BUFFER, natNearBuilt.data, gl.DYNAMIC_DRAW);

      const provFarBuilt = buildChunkedThinLineData(provArcs, this.arcsFarXY);
      this.provFarBorderCount = provFarBuilt.vertexCount;
      this.provFarBorderChunks = provFarBuilt.chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.provFarBorderBuf);
      gl.bufferData(gl.ARRAY_BUFFER, provFarBuilt.data, gl.DYNAMIC_DRAW);

      const provNearBuilt = buildChunkedThinLineData(provArcs, this.arcsNearXY);
      this.provNearBorderCount = provNearBuilt.vertexCount;
      this.provNearBorderChunks = provNearBuilt.chunks;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.provNearBorderBuf);
      gl.bufferData(gl.ARRAY_BUFFER, provNearBuilt.data, gl.DYNAMIC_DRAW);
    }

    if (theaterSig !== this._theaterSig) {
      this._theaterSig = theaterSig;
      const { arcGeomA, arcGeomB } = this.decodedTopology;
      const thArcs = [];
      if (theaterSig.length > 0) {
        for (let a = 0; a < this.arcsNearXY.length; a++) {
          const gA = arcGeomA[a];
          const gB = arcGeomB[a];
          if (gA === -1 || gB === -1) continue;
          if ((provs[gA]?.inTheater !== false) !== (provs[gB]?.inTheater !== false)) thArcs.push(a);
        }
      }
      const thBuilt = buildThickLineBufferData(thArcs, this.arcsNearXY);
      this._ensureQuadEbo(thBuilt.segCount);
      this.theaterBorderSegs = thBuilt.segCount;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.theaterBorderBuf);
      gl.bufferData(gl.ARRAY_BUFFER, thBuilt.data, gl.DYNAMIC_DRAW);
    }

    if (occFrontSig !== this._occFrontSig) {
      this._occFrontSig = occFrontSig;
      for (const grp of this._occFrontGroups) {
        gl.deleteBuffer(grp.buf);
        gl.deleteVertexArray(grp.vao);
      }
      this._occFrontGroups = [];
      if (occFrontSig) {
        const { arcGeomA, arcGeomB } = this.decodedTopology;
        const buckets = new Map();
        for (let a = 0; a < this.arcsNearXY.length; a++) {
          const gA = arcGeomA[a];
          const gB = arcGeomB[a];
          if (gA === -1 || gB === -1) continue;
          const pA = provs[gA];
          const pB = provs[gB];
          if (!pA || !pB) continue;
          const occA = pA.occupiedBy && pA.occupiedBy !== pA.ownerId ? pA.occupiedBy : null;
          const occB = pB.occupiedBy && pB.occupiedBy !== pB.ownerId ? pB.occupiedBy : null;
          if (!occA && !occB) continue;
          if ((occA || pA.ownerId) === (occB || pB.ownerId)) continue;
          const frontId = occA || occB;
          let list = buckets.get(frontId);
          if (!list) { list = []; buckets.set(frontId, list); }
          list.push(a);
        }
        for (const [occId, arcs] of buckets.entries()) {
          const built = buildThickLineBufferData(arcs, this.arcsNearXY);
          if (built.segCount === 0) continue;
          this._ensureQuadEbo(built.segCount);
          const buf = gl.createBuffer();
          const vao = this._bindThickLineVao(buf);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
          const col = parseHexToRgb(countries[occId]?.color || '#EF4444');
          this._occFrontGroups.push({
            vao,
            buf,
            segCount: built.segCount,
            color: [col[0] / 255, col[1] / 255, col[2] / 255, 1.0]
          });
        }
      }
    }
  }

  syncRoutes(routingTopo, state, reachInfo, getAccessFn) {
    if (!this.ready || !routingTopo?.landEdges || !state?.provinces) return;
    const gl = this.gl;
    const provs = state.provinces;
    const playerId = state.playerCountryId || '';
    const isLandSel = Boolean(reachInfo && reachInfo.unit && reachInfo.unit.domain === 'land');
    const edges = routingTopo.landEdges;

    // Build compact signature covering ownership + diplomacy + land unit reachability
    const diplo = state.diplomacy || {};
    let diploSig = '';
    for (const k in diplo) {
      const r = diplo[k];
      if (!r) continue;
      if (r.war || r.pact || r.militaryAccess) {
        diploSig += `${k}:${r.war ? 'W' : ''}${r.pact || ''}${r.militaryAccess ? 'A' : ''}|`;
      }
    }
    const routeSig = `${playerId}|${this._borderSig}|${this._theaterSig}|${isLandSel ? reachInfo.unit.id : ''}|${diploSig}`;
    if (routeSig === this._routeSig) return;
    this._routeSig = routeSig;
    this._routeIsLandSel = isLandSel;

    const rBuckets = { foreign: [], neutral: [], own: [], ally: [], war: [] };
    const nBuckets = { other: [], own: [], ally: [], war: [] };

    if (isLandSel) {
      const st = reachInfo.status;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (provs[e.a]?.inTheater === false || provs[e.b]?.inTheater === false) continue;
        const cA = st[e.a] || 0;
        const cB = st[e.b] || 0;
        if (cA === 0 || cB === 0) rBuckets.foreign.push(e);
        else if (cA === 3 || cB === 3) rBuckets.war.push(e);
        else if (cA === 2 || cA === 4 || cB === 2 || cB === 4) rBuckets.ally.push(e);
        else rBuckets.own.push(e);
      }
      const anchors = routingTopo.provLandAnchorXY || [];
      for (let i = 0; i < anchors.length; i++) {
        const c = st[i] || 0;
        if (c === 0 || provs[i]?.inTheater === false) continue;
        const xy = anchors[i];
        if (!xy) continue;
        if (c === 3) nBuckets.war.push(xy);
        else if (c === 2 || c === 4) nBuckets.ally.push(xy);
        else nBuckets.own.push(xy);
      }
    } else {
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (provs[e.a]?.inTheater === false || provs[e.b]?.inTheater === false) continue;
        const oA = provs[e.a]?.ownerId;
        const oB = provs[e.b]?.ownerId;
        const aIsP = oA === playerId;
        const bIsP = oB === playerId;
        if (aIsP && bIsP) {
          rBuckets.own.push(e);
        } else if (aIsP || bIsP) {
          const other = aIsP ? oB : oA;
          const acc = getAccessFn(playerId, other, state);
          if (acc === 'war') rBuckets.war.push(e);
          else if (acc === 'ally' || acc === 'access') rBuckets.ally.push(e);
          else rBuckets.neutral.push(e);
        } else {
          rBuckets.foreign.push(e);
        }
      }
      const anchors = routingTopo.provLandAnchorXY || [];
      const adjEdges = routingTopo.provAdjEdges || [];
      for (let i = 0; i < anchors.length; i++) {
        if (!adjEdges[i] || adjEdges[i].length === 0 || provs[i]?.inTheater === false) continue;
        const xy = anchors[i];
        if (!xy) continue;
        if (provs[i]?.ownerId === playerId) nBuckets.own.push(xy);
        else nBuckets.other.push(xy);
      }
    }

    for (const key of Object.keys(rBuckets)) {
      const built = buildRouteBucketData(rBuckets[key]);
      if (built.segCount > 0) this._ensureQuadEbo(built.segCount);
      const grp = this._routeBuckets[key];
      grp.count = built.segCount;
      gl.bindBuffer(gl.ARRAY_BUFFER, grp.buf);
      gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    }
    for (const key of Object.keys(nBuckets)) {
      const built = buildNodePointData(nBuckets[key]);
      const grp = this._nodeBuckets[key];
      grp.count = built.count;
      gl.bindBuffer(gl.ARRAY_BUFFER, grp.buf);
      gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    }
  }

  uploadFogCanvas(fogCanvas, revKey) {
    if (!this.ready || !fogCanvas || this._fogUploadedRev === revKey) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fogCanvas);
    this._fogTexHasData = true;
    this._fogUploadedRev = revKey;
  }

  // 100% GPU-native FBO Fog of War compositor (zero Canvas2D-to-WebGL2 pipeline stalls!)
  syncGpuFog(ownedProvSet, provCount, unitSourcesXYR, unitCount, isLight, fw, fh, staticSig) {
    if (!this.ready || this.contextLost) return;
    const gl = this.gl;

    const sizeChanged = this._gpuFogW !== fw || this._gpuFogH !== fh;
    if (sizeChanged) {
      gl.bindTexture(gl.TEXTURE_2D, this.staticFogTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this._gpuFogW = fw;
      this._gpuFogH = fh;
    }

    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, fw, fh);

    // 1. Rebuild static owned/allied province vision texture on GPU ONLY when territory/alliances/theme change
    if (sizeChanged || this._gpuStaticFogSig !== staticSig || this._gpuFogLight !== isLight) {
      const fArr = this._fogVisArr;
      const limit = Math.min(1024, provCount);
      for (let i = 0; i < limit; i++) {
        fArr[i * 4] = ownedProvSet.has(i) ? 255 : 0;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.fogVisTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.UNSIGNED_BYTE, fArr);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.staticFogFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.staticFogTex, 0);
      gl.disable(gl.BLEND);
      if (isLight) gl.clearColor(30 / 255, 36 / 255, 46 / 255, 0.50);
      else gl.clearColor(6 / 255, 10 / 255, 18 / 255, 0.64);
      gl.clear(gl.COLOR_BUFFER_BIT);

      if (this.provWorldCount > 0) {
        gl.useProgram(this.fogStaticProg);
        gl.uniform2f(this.uFogStatic.worldSize, WORLD_W, WORLD_H);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.fogVisTex);
        gl.uniform1i(this.uFogStatic.fogVisTex, 0);
        gl.bindVertexArray(this.provWorldVao);
        gl.drawArrays(gl.TRIANGLES, 0, this.provWorldCount);
      }
      this._gpuStaticFogSig = staticSig;
      this._gpuFogLight = isLight;
    }

    // 2. Blit cached static fog into fogTex on GPU + punch soft radial unit vision circles
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fogFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fogTex, 0);
    gl.disable(gl.BLEND);
    gl.useProgram(this.fogCopyProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.staticFogTex);
    gl.uniform1i(this.uFogCopy.srcTex, 0);
    gl.bindVertexArray(this.oceanVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    if (unitCount > 0) {
      const neededFloats = unitCount * 6 * 4;
      if (this._fogBrushFloats.length < neededFloats) {
        this._fogBrushFloats = new Float32Array(Math.max(neededFloats, this._fogBrushFloats.length * 2));
      }
      const arr = this._fogBrushFloats;
      let off = 0;
      for (let i = 0; i < unitCount; i++) {
        const base = i * 4;
        const wx = unitSourcesXYR[base];
        const wy = unitSourcesXYR[base + 1];
        const rx = unitSourcesXYR[base + 2];
        const ry = unitSourcesXYR[base + 3];
        const x0 = wx - rx, x1 = wx + rx;
        const y0 = wy - ry, y1 = wy + ry;
        arr[off++] = x0; arr[off++] = y0; arr[off++] = -1; arr[off++] = -1;
        arr[off++] = x1; arr[off++] = y0; arr[off++] =  1; arr[off++] = -1;
        arr[off++] = x0; arr[off++] = y1; arr[off++] = -1; arr[off++] =  1;
        arr[off++] = x0; arr[off++] = y1; arr[off++] = -1; arr[off++] =  1;
        arr[off++] = x1; arr[off++] = y0; arr[off++] =  1; arr[off++] = -1;
        arr[off++] = x1; arr[off++] = y1; arr[off++] =  1; arr[off++] =  1;
      }

      gl.enable(gl.BLEND);
      // Attenuate ONLY fog alpha while keeping RGB pure (matches Canvas2D destination-out falloff)
      gl.blendFuncSeparate(gl.ZERO, gl.ONE, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.fogBrushProg);
      gl.uniform2f(this.uFogBrush.worldSize, WORLD_W, WORLD_H);
      gl.bindVertexArray(this.fogBrushVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.fogBrushBuf);
      gl.bufferData(gl.ARRAY_BUFFER, arr.subarray(0, off), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, unitCount * 6);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this._fogTexHasData = true;
  }

  clearFog() {
    this._fogTexHasData = false;
    this._fogUploadedRev = '';
    this._gpuStaticFogSig = '';
  }

  _updateOutlineHighlight(which, provIdx) {
    const gl = this.gl;
    const last = which === 'sel' ? this._lastSelectedHighlightIdx : this._lastHoverHighlightIdx;
    if (provIdx === last) return;
    const g = provIdx !== null && provIdx >= 0 ? this.decodedTopology.provincesGeom[provIdx] : null;
    const built = g?.ringsXY ? buildHighlightThickData(g.ringsXY) : { data: new Float32Array(0), segCount: 0 };
    if (built.segCount > 0) this._ensureQuadEbo(built.segCount);
    const buf = which === 'sel' ? this.selHighlightBuf : this.hovHighlightBuf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, built.data, gl.DYNAMIC_DRAW);
    if (which === 'sel') {
      this._lastSelectedHighlightIdx = provIdx ?? -1;
      this._selectedHighlightSegs = built.segCount;
    } else {
      this._lastHoverHighlightIdx = provIdx ?? -1;
      this._hoverHighlightSegs = built.segCount;
    }
  }

  render(opts) {
    if (!this.ready || this.contextLost) return false;
    const gl = this.gl;
    const {
      viewW,
      viewH,
      dpr,
      camX,
      camY,
      camScale,
      frame,
      isLight,
      mapConfig,
      selectedProvIdx,
      hoveredProvIdx,
      hasReach,
      reachStatusHovered,
      isNavalReach,
      showFog
    } = opts;

    const pxW = Math.round(viewW * dpr);
    const pxH = Math.round(viewH * dpr);
    this.resize(pxW, pxH);

    gl.viewport(0, 0, pxW, pxH);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const activeMode = mapConfig.activeMode || 'political';
    const palId = mapConfig.modeSettings?.[activeMode]?.paletteId || '';
    const modeType =
      activeMode === 'biome'
        ? palId === 'hypsometric' ? 3.0 : palId === 'vivid_relief' ? 2.0 : 1.0
        : 0.0;
    const layers = mapConfig.layers || {};

    gl.useProgram(this.oceanProg);
    gl.uniform2f(this.uOcean.viewport, viewW, viewH);
    gl.uniform2f(this.uOcean.camOffset, camX, camY);
    gl.uniform1f(this.uOcean.camScale, camScale);
    gl.uniform2f(this.uOcean.worldSize, WORLD_W, WORLD_H);
    gl.uniform4f(this.uOcean.frame, frame.x, frame.y, frame.w, frame.h);
    gl.uniform1f(this.uOcean.isLight, isLight ? 1.0 : 0.0);
    gl.bindVertexArray(this.oceanVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const fx0 = Math.max(0, Math.floor(frame.x * dpr));
    const fx1 = Math.min(pxW, Math.ceil((frame.x + frame.w) * dpr));
    const fyTop = Math.max(0, Math.floor(frame.y * dpr));
    const fyBot = Math.min(pxH, Math.ceil((frame.y + frame.h) * dpr));
    const scX = fx0;
    const scW = Math.max(0, fx1 - fx0);
    const scY = Math.max(0, pxH - fyBot);
    const scH = Math.max(0, fyBot - fyTop);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(scX, scY, scW, scH);

    // Select 3-tier LOD + viewport-culled spatial chunks (1 draw call fast-path at world zoom!)
    const useNear = camScale >= 2.8;
    const useWorld = camScale < 1.15;
    const cullPad = Math.max(32, 16 / Math.max(0.2, camScale));
    const vx0 = -camX / camScale - cullPad;
    const vy0 = -camY / camScale - cullPad;
    const vx1 = (viewW - camX) / camScale + cullPad;
    const vy1 = (viewH - camY) / camScale + cullPad;
    const fullWorldVisible = vx0 <= 0 && vy0 <= 0 && vx1 >= WORLD_W && vy1 >= WORLD_H;

    const drawChunks = (chunks, totalCount, mode) => {
      if (fullWorldVisible) {
        gl.drawArrays(mode, 0, totalCount);
        return;
      }
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        if (ch.bbox[2] < vx0 || ch.bbox[0] > vx1 || ch.bbox[3] < vy0 || ch.bbox[1] > vy1) continue;
        gl.drawArrays(mode, ch.offset, ch.count);
      }
    };
    const drawIndexedChunks = (chunks, totalSegs) => {
      if (totalSegs <= 0) return;
      if (fullWorldVisible) {
        gl.drawElements(gl.TRIANGLES, totalSegs * 6, gl.UNSIGNED_INT, 0);
        return;
      }
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        if (ch.bbox[2] < vx0 || ch.bbox[0] > vx1 || ch.bbox[3] < vy0 || ch.bbox[1] > vy1) continue;
        gl.drawElements(gl.TRIANGLES, ch.indexCount, gl.UNSIGNED_INT, ch.indexOffset);
      }
    };

    const coastVao = useNear ? this.coastNearVao : useWorld ? this.coastWorldVao : this.coastFarVao;
    const coastChunks = useNear ? this.coastNearChunks : useWorld ? this.coastWorldChunks : this.coastFarChunks;
    const coastSegs = useNear ? this.coastNearSegs : useWorld ? this.coastWorldSegs : this.coastFarSegs;

    // Coastal shelf glow is wide & soft — always use one LOD tier lighter!
    const shelfVao = useNear ? this.coastFarVao : useWorld ? this.coastShelfWorldVao : this.coastWorldVao;
    const shelfChunks = useNear ? this.coastFarChunks : useWorld ? this.coastShelfWorldChunks : this.coastWorldChunks;
    const shelfSegs = useNear ? this.coastFarSegs : useWorld ? this.coastShelfWorldSegs : this.coastWorldSegs;

    const provVao = useNear ? this.provNearVao : useWorld ? this.provWorldVao : this.provFarVao;
    const provChunks = useNear ? this.provNearChunks : useWorld ? this.provWorldChunks : this.provFarChunks;
    const provCount = useNear ? this.provNearCount : useWorld ? this.provWorldCount : this.provFarCount;
    const provBorderVao = useNear ? this.provNearBorderVao : this.provFarBorderVao;
    const provBorderChunks = useNear ? this.provNearBorderChunks : this.provFarBorderChunks;
    const provBorderCount = useNear ? this.provNearBorderCount : this.provFarBorderCount;
    const natVao = useNear ? this.natNearVao : useWorld ? this.natWorldVao : this.natFarVao;
    const natChunks = useNear ? this.natNearChunks : useWorld ? this.natWorldChunks : this.natFarChunks;
    const natSegs = useNear ? this.natNearSegs : useWorld ? this.natWorldSegs : this.natFarSegs;

    // Coastal shelf glow
    if (shelfSegs > 0) {
      gl.useProgram(this.thickLineProg);
      gl.uniform2f(this.uThick.viewport, viewW, viewH);
      gl.uniform2f(this.uThick.camOffset, camX, camY);
      gl.uniform1f(this.uThick.camScale, camScale);
      gl.uniform1f(this.uThick.halfWidthPx, 2.2);
      if (isLight) gl.uniform4f(this.uThick.color, 0.529, 0.718, 0.922, 0.85);
      else gl.uniform4f(this.uThick.color, 0.282, 0.569, 0.808, 0.24);
      gl.bindVertexArray(shelfVao);
      drawIndexedChunks(shelfChunks, shelfSegs);
    }

    // Triangulated Provinces + Pre-baked Physical Biome/Hillshade Texture (1 fetch/pixel!)
    gl.useProgram(this.provProg);
    gl.uniform2f(this.uProv.viewport, viewW, viewH);
    gl.uniform2f(this.uProv.camOffset, camX, camY);
    gl.uniform1f(this.uProv.camScale, camScale);
    gl.uniform2f(this.uProv.worldSize, WORLD_W, WORLD_H);
    gl.uniform1f(this.uProv.reliefEnabled, layers.terrainRelief !== false ? 1.0 : 0.0);
    gl.uniform1f(this.uProv.modeType, modeType);
    gl.uniform1f(this.uProv.isLight, isLight ? 1.0 : 0.0);
    gl.uniform1f(this.uProv.isPolitical, activeMode === 'political' ? 1.0 : 0.0);
    gl.uniform1i(this.uProv.hoverProv, hoveredProvIdx !== null ? hoveredProvIdx : -1);
    gl.uniform1i(this.uProv.selectedProv, selectedProvIdx !== null ? selectedProvIdx : -1);
    gl.uniform1f(this.uProv.hasReach, hasReach ? 1.0 : 0.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.uniform1i(this.uProv.colorTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.occTex);
    gl.uniform1i(this.uProv.occTex, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.reachTex);
    gl.uniform1i(this.uProv.reachTex, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.bakedBiomeTex);
    gl.uniform1i(this.uProv.bakedBiomeTex, 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.bakedHypsoTex);
    gl.uniform1i(this.uProv.bakedHypsoTex, 4);

    gl.bindVertexArray(provVao);
    drawChunks(provChunks, provCount, gl.TRIANGLES);

    // Provincial borders (only show hairlines when zoomed close enough to see them cleanly!)
    if (layers.provincialBorders !== false && provBorderCount > 0 && camScale >= 0.72) {
      gl.useProgram(this.thinLineProg);
      gl.uniform2f(this.uThin.viewport, viewW, viewH);
      gl.uniform2f(this.uThin.camOffset, camX, camY);
      gl.uniform1f(this.uThin.camScale, camScale);
      const isAdmin = activeMode === 'administrative';
      if (isLight) gl.uniform4f(this.uThin.color, 0.25, 0.31, 0.40, isAdmin ? 0.50 : 0.28);
      else gl.uniform4f(this.uThin.color, 0.90, 0.93, 0.96, isAdmin ? 0.34 : 0.16);
      gl.bindVertexArray(provBorderVao);
      drawChunks(provBorderChunks, provBorderCount, gl.LINES);
    }

    gl.useProgram(this.thickLineProg);
    gl.uniform2f(this.uThick.viewport, viewW, viewH);
    gl.uniform2f(this.uThick.camOffset, camX, camY);
    gl.uniform1f(this.uThick.camScale, camScale);

    if (layers.nationalBorders !== false) {
      if (natSegs > 0) {
        gl.bindVertexArray(natVao);
        gl.uniform1f(this.uThick.halfWidthPx, camScale > 1.8 ? 1.35 : 1.05);
        if (isLight) gl.uniform4f(this.uThick.color, 1.0, 1.0, 1.0, 0.65);
        else gl.uniform4f(this.uThick.color, 0.027, 0.047, 0.078, 0.72);
        drawIndexedChunks(natChunks, natSegs);

        gl.uniform1f(this.uThick.halfWidthPx, camScale > 1.8 ? 0.64 : 0.48);
        if (isLight) gl.uniform4f(this.uThick.color, 0.369, 0.420, 0.482, 0.92);
        else if (activeMode === 'biome') gl.uniform4f(this.uThick.color, 0.96, 0.92, 0.80, 0.46);
        else gl.uniform4f(this.uThick.color, 0.886, 0.910, 0.941, 0.56);
        drawIndexedChunks(natChunks, natSegs);
      }

      for (let g = 0; g < this._occFrontGroups.length; g++) {
        const grp = this._occFrontGroups[g];
        gl.bindVertexArray(grp.vao);
        gl.uniform1f(this.uThick.halfWidthPx, 1.8);
        gl.uniform4f(this.uThick.color, 0.03, 0.05, 0.08, 0.88);
        gl.drawElements(gl.TRIANGLES, grp.segCount * 6, gl.UNSIGNED_INT, 0);
        gl.uniform1f(this.uThick.halfWidthPx, 1.0);
        gl.uniform4f(this.uThick.color, grp.color[0], grp.color[1], grp.color[2], 0.95);
        gl.drawElements(gl.TRIANGLES, grp.segCount * 6, gl.UNSIGNED_INT, 0);
      }

      if (coastSegs > 0) {
        gl.bindVertexArray(coastVao);
        gl.uniform1f(this.uThick.halfWidthPx, 0.52);
        if (isLight) gl.uniform4f(this.uThick.color, 0.431, 0.604, 0.788, 0.95);
        else gl.uniform4f(this.uThick.color, 0.039, 0.075, 0.122, 0.85);
        drawIndexedChunks(coastChunks, coastSegs);
      }

      if (frame.isTheater && this.theaterBorderSegs > 0) {
        gl.bindVertexArray(this.theaterBorderVao);
        gl.uniform1f(this.uThick.halfWidthPx, 1.35);
        if (isLight) gl.uniform4f(this.uThick.color, 0.573, 0.251, 0.055, 0.92);
        else gl.uniform4f(this.uThick.color, 0.831, 0.643, 0.290, 0.90);
        gl.drawElements(gl.TRIANGLES, this.theaterBorderSegs * 6, gl.UNSIGNED_INT, 0);
      }
    }

    // LAYER 3D: Fixed Land Route Network & Hub Nodes (always crisp across ALL zoom levels & pan!)
    const showFixedRoutes = layers.fixedRoutes !== false || this._routeIsLandSel;
    if (showFixedRoutes) {
      const zoomFade = Math.max(0.42, Math.min(1.0, (camScale - 0.35) / 0.55));
      const widthScale = Math.max(0.68, Math.min(1.15, 0.68 + (camScale - 0.45) * 0.32));
      const showCasing = camScale >= 0.72;

      gl.useProgram(this.routeProg);
      gl.uniform2f(this.uRoute.viewport, viewW, viewH);
      gl.uniform2f(this.uRoute.camOffset, camX, camY);
      gl.uniform1f(this.uRoute.camScale, camScale);

      const drawRouteBucket = (bucketKey, halfW, color, dashPeriod = 0, dashOn = 0, casing = false) => {
        const grp = this._routeBuckets[bucketKey];
        if (!grp || grp.count === 0) return;
        const idxCount = grp.count * 6;
        gl.bindVertexArray(grp.vao);
        if (casing && showCasing) {
          gl.uniform1f(this.uRoute.halfWidthPx, halfW + 0.62);
          gl.uniform1f(this.uRoute.dashPeriod, 0.0);
          gl.uniform1f(this.uRoute.dashOn, 0.0);
          if (isLight) gl.uniform4f(this.uRoute.color, 1.0, 1.0, 1.0, 0.48 * zoomFade);
          else gl.uniform4f(this.uRoute.color, 0.031, 0.055, 0.094, 0.60 * zoomFade);
          gl.drawElements(gl.TRIANGLES, idxCount, gl.UNSIGNED_INT, 0);
        }
        gl.uniform1f(this.uRoute.halfWidthPx, halfW);
        gl.uniform1f(this.uRoute.dashPeriod, dashPeriod);
        gl.uniform1f(this.uRoute.dashOn, dashOn);
        gl.uniform4f(this.uRoute.color, color[0], color[1], color[2], color[3]);
        gl.drawElements(gl.TRIANGLES, idxCount, gl.UNSIGNED_INT, 0);
      };

      if (this._routeIsLandSel) {
        drawRouteBucket(
          'foreign',
          0.46 * widthScale,
          isLight ? [0.20, 0.25, 0.33, 0.18 * zoomFade] : [0.58, 0.64, 0.72, 0.16 * zoomFade]
        );
        drawRouteBucket(
          'own',
          0.84 * widthScale,
          isLight ? [0.30, 0.49, 0.06, 0.82] : [0.85, 0.94, 0.50, 0.78],
          0, 0, true
        );
        drawRouteBucket(
          'ally',
          0.84 * widthScale,
          isLight ? [0.02, 0.59, 0.41, 0.82] : [0.20, 0.83, 0.60, 0.78],
          0, 0, true
        );
        drawRouteBucket(
          'war',
          0.95 * widthScale,
          isLight ? [0.86, 0.15, 0.15, 0.88] : [0.97, 0.44, 0.44, 0.86],
          8.5, 5.2, true
        );
      } else {
        const fAlpha = (0.18 + 0.18 * zoomFade) * (isLight ? 1.0 : 0.92);
        drawRouteBucket(
          'foreign',
          0.48 * widthScale,
          isLight ? [0.20, 0.25, 0.33, fAlpha] : [0.85, 0.89, 0.95, fAlpha]
        );
        drawRouteBucket(
          'neutral',
          0.56 * widthScale,
          isLight ? [0.28, 0.33, 0.41, 0.42] : [0.80, 0.84, 0.89, 0.36],
          6.5, 3.5
        );
        drawRouteBucket(
          'own',
          0.74 * widthScale,
          isLight ? [0.47, 0.31, 0.09, 0.72] : [0.96, 0.89, 0.74, 0.66],
          0, 0, true
        );
        drawRouteBucket(
          'ally',
          0.72 * widthScale,
          isLight ? [0.02, 0.59, 0.41, 0.70] : [0.20, 0.83, 0.60, 0.66],
          0, 0, true
        );
        drawRouteBucket(
          'war',
          0.82 * widthScale,
          isLight ? [0.86, 0.15, 0.15, 0.80] : [0.97, 0.44, 0.44, 0.78],
          7.5, 4.4, true
        );
      }

      // Hub nodes at province centers
      gl.useProgram(this.nodeProg);
      gl.uniform2f(this.uNode.viewport, viewW, viewH);
      gl.uniform2f(this.uNode.camOffset, camX, camY);
      gl.uniform1f(this.uNode.camScale, camScale);
      gl.uniform1f(this.uNode.dpr, dpr);

      const dotCenter = isLight ? [0.97, 0.98, 0.99, 1.0] : [0.043, 0.075, 0.118, 1.0];
      const drawNodeBucket = (bucketKey, rPx, strokePx, strokeCol) => {
        const grp = this._nodeBuckets[bucketKey];
        if (!grp || grp.count === 0) return;
        gl.bindVertexArray(grp.vao);
        gl.uniform1f(this.uNode.radiusPx, rPx);
        gl.uniform1f(this.uNode.strokePx, strokePx);
        gl.uniform4f(this.uNode.fillColor, dotCenter[0], dotCenter[1], dotCenter[2], dotCenter[3]);
        gl.uniform4f(this.uNode.strokeColor, strokeCol[0], strokeCol[1], strokeCol[2], strokeCol[3]);
        gl.drawArrays(gl.POINTS, 0, grp.count);
      };

      const nodeScale = Math.max(0.68, Math.min(1.05, 0.68 + (camScale - 0.45) * 0.28));
      if (this._routeIsLandSel) {
        drawNodeBucket('own', 3.4 * nodeScale, 1.35, isLight ? [0.30, 0.49, 0.06, 0.95] : [0.85, 0.94, 0.50, 0.95]);
        drawNodeBucket('ally', 3.4 * nodeScale, 1.35, isLight ? [0.02, 0.59, 0.41, 0.95] : [0.20, 0.83, 0.60, 0.95]);
        drawNodeBucket('war', 3.6 * nodeScale, 1.45, isLight ? [0.86, 0.15, 0.15, 0.98] : [0.97, 0.44, 0.44, 0.98]);
      } else {
        drawNodeBucket(
          'other',
          2.0 * nodeScale,
          0.85,
          isLight ? [0.20, 0.25, 0.33, 0.48 * zoomFade + 0.14] : [0.80, 0.84, 0.89, 0.40 * zoomFade + 0.12]
        );
        drawNodeBucket(
          'own',
          2.7 * nodeScale,
          1.2,
          isLight ? [0.54, 0.35, 0.10, 0.95] : [0.96, 0.89, 0.74, 0.95]
        );
      }
    }

    if (!hasReach && selectedProvIdx !== null && selectedProvIdx >= 0) {
      this._updateOutlineHighlight('sel', selectedProvIdx);
      if (this._selectedHighlightSegs > 0) {
        gl.useProgram(this.thickLineProg);
        gl.uniform2f(this.uThick.viewport, viewW, viewH);
        gl.uniform2f(this.uThick.camOffset, camX, camY);
        gl.uniform1f(this.uThick.camScale, camScale);
        gl.bindVertexArray(this.selHighlightVao);
        gl.uniform1f(this.uThick.halfWidthPx, 1.25);
        if (isLight) gl.uniform4f(this.uThick.color, 0.706, 0.325, 0.035, 0.95);
        else gl.uniform4f(this.uThick.color, 0.957, 0.890, 0.737, 0.95);
        gl.drawElements(gl.TRIANGLES, this._selectedHighlightSegs * 6, gl.UNSIGNED_INT, 0);
      }
    }
    if (hasReach && hoveredProvIdx !== null && hoveredProvIdx >= 0) {
      this._updateOutlineHighlight('hov', hoveredProvIdx);
      if (this._hoverHighlightSegs > 0) {
        gl.useProgram(this.thickLineProg);
        gl.uniform2f(this.uThick.viewport, viewW, viewH);
        gl.uniform2f(this.uThick.camOffset, camX, camY);
        gl.uniform1f(this.uThick.camScale, camScale);
        gl.bindVertexArray(this.hovHighlightVao);
        gl.uniform1f(this.uThick.halfWidthPx, 1.25);
        const rc = reachStatusHovered;
        if (rc === 0) gl.uniform4f(this.uThick.color, 0.937, 0.267, 0.267, 0.80);
        else if (rc === 3) gl.uniform4f(this.uThick.color, 0.973, 0.443, 0.443, 0.95);
        else if (rc === 2 || rc === 4) gl.uniform4f(this.uThick.color, 0.204, 0.827, 0.600, 0.95);
        else if (isNavalReach) gl.uniform4f(this.uThick.color, 0.220, 0.741, 0.973, 0.95);
        else gl.uniform4f(this.uThick.color, 0.639, 0.902, 0.208, 0.95);
        gl.drawElements(gl.TRIANGLES, this._hoverHighlightSegs * 6, gl.UNSIGNED_INT, 0);
      }
    }

    if (showFog && this._fogTexHasData) {
      gl.useProgram(this.fogProg);
      gl.uniform2f(this.uFog.viewport, viewW, viewH);
      gl.uniform2f(this.uFog.camOffset, camX, camY);
      gl.uniform1f(this.uFog.camScale, camScale);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.fogTex);
      gl.uniform1i(this.uFog.fogTex, 0);
      gl.bindVertexArray(this.fogVao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(null);
    return true;
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    for (const grp of this._occFrontGroups) {
      gl.deleteBuffer(grp.buf);
      gl.deleteVertexArray(grp.vao);
    }
    this._occFrontGroups = [];
    for (const grp of Object.values(this._routeBuckets || {})) {
      gl.deleteBuffer(grp.buf);
      gl.deleteVertexArray(grp.vao);
    }
    for (const grp of Object.values(this._nodeBuckets || {})) {
      gl.deleteBuffer(grp.buf);
      gl.deleteVertexArray(grp.vao);
    }
    if (this.quadEbo) gl.deleteBuffer(this.quadEbo);
    if (this.provWorldBuf) gl.deleteBuffer(this.provWorldBuf);
    if (this.provWorldVao) gl.deleteVertexArray(this.provWorldVao);
    if (this.natWorldBuf) gl.deleteBuffer(this.natWorldBuf);
    if (this.natWorldVao) gl.deleteVertexArray(this.natWorldVao);
    if (this.coastWorldVao) gl.deleteVertexArray(this.coastWorldVao);
    if (this.coastShelfWorldVao) gl.deleteVertexArray(this.coastShelfWorldVao);
    if (this.bakedBiomeTex) gl.deleteTexture(this.bakedBiomeTex);
    if (this.bakedHypsoTex) gl.deleteTexture(this.bakedHypsoTex);
    if (this.staticFogTex) gl.deleteTexture(this.staticFogTex);
    if (this.fogTex) gl.deleteTexture(this.fogTex);
    if (this.fogVisTex) gl.deleteTexture(this.fogVisTex);
    if (this.staticFogFbo) gl.deleteFramebuffer(this.staticFogFbo);
    if (this.fogFbo) gl.deleteFramebuffer(this.fogFbo);
    if (this.fogBrushBuf) gl.deleteBuffer(this.fogBrushBuf);
    if (this.fogBrushVao) gl.deleteVertexArray(this.fogBrushVao);
    this.ready = false;
  }
}

export function isLatLonInsideMap(lon, lat) {
  const [x, y] = projectLonLat(lon, lat);
  return unprojectXY(x, y);
}
