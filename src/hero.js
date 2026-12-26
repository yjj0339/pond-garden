import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeTube } from './geometry.js';
import { mulberry32, clamp, smoothstep } from './math.js';
import { COURTYARD, localToWorldXZ } from './layout.js';
import { applyHeroShader } from './environment.js';
import { HERO_LAYOUT, ROSE_MACRO, LOTUS_MACRO, WISTERIA_MACRO, BASIN_MACRO, BASIN_HERO_LOTUS, BASIN_HERO_LEAVES, BASIN_WATER_Y, transformLocalPoint } from './heroLayout.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const OUTLINE_LUT_CACHE = new Map();

export function makeCurvedPetal(opts = {}) {
  const L = opts.length ?? 0.1;
  const W = opts.width ?? 0.08;
  const T = opts.thickness ?? 0.0022;
  const arch = opts.arch ?? 0.012;
  const droop = opts.droop ?? 0.01;
  const cup = opts.cup ?? 0.28;
  const twist = opts.twist ?? 0;
  const ruffle = opts.ruffle ?? 0.5;
  const edgeRoll = opts.edgeRoll ?? 0;
  const phase = opts.phase ?? 0;
  const shape = opts.shape ?? 'rose';
  const serrate = opts.serrate ?? shape === 'leaf';
  const nr = opts.nr ?? 5;
  const na = opts.na ?? 28;
  const organVal = opts.organ ?? 1;
  const tintConst = opts.tint ?? 1;
  const tintAt = opts.tintAt || (() => tintConst);
  const colorAt = opts.colorAt || (() => [1, 1, 1]);
  const swayVal = opts.sway ?? 0;
  const zC = 0.46 * L;

  const bez = (t, p0, p1, p2, p3) => {
    const a = 1 - t;
    return a * a * a * p0 + 3 * a * a * t * p1 + 3 * a * t * t * p2 + t * t * t * p3;
  };
  const cacheKey = `${shape}_${L.toFixed(5)}_${W.toFixed(5)}_${serrate}`;
  let lut = OUTLINE_LUT_CACHE.get(cacheKey);
  if (!lut) {
    const bSpec = shape === 'lotus'
      ? [[0.26, 0.05], [0.46, 0.8], [0, 1]]
      : shape === 'bud'
        ? [[0.26, 0.06], [0.48, 0.84], [0, 1]]
        : shape === 'lance'
          ? [[0.34, 0.06], [0.46, 0.86], [0, 1]]
          : shape === 'butterfly'
            ? [[0.5, 0.04], [0.64, 0.98], [0, 1]]
            : [[0.34, 0.06], [0.6, 0.96], [0, 1]];
    const c1x = bSpec[0][0] * W, c1z = bSpec[0][1] * L;
    const c2x = bSpec[1][0] * W, c2z = bSpec[1][1] * L;
    const N = 480;
    const raw = [];
    for (let i = 0; i < N; i++) {
      const theta = (i / N) * Math.PI * 2;
      const u = i <= N / 2 ? i / (N / 2) : (N - i) / (N / 2);
      const ox = bez(u, 0, c1x, c2x, 0) * (i <= N / 2 ? 1 : -1);
      const oz = bez(u, 0, c1z, c2z, L);
      const tooth = serrate ? 1 + 0.032 * Math.sin(theta * 18) : 1;
      raw.push([ox * tooth, oz * (serrate ? 1 + 0.012 * Math.sin(theta * 18) : 1)]);
    }
    const cum = new Float64Array(N + 1);
    for (let i = 0; i < N; i++) {
      const a = raw[i], b = raw[(i + 1) % N];
      cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const total = cum[N] || 1;
    const M = 256;
    lut = new Float32Array(M * 2);
    let j = 0;
    for (let k = 0; k < M; k++) {
      const targetArc = (k / M) * total;
      while (j < N - 1 && cum[j + 1] < targetArc) j++;
      const seg = Math.max(cum[j + 1] - cum[j], 1e-9);
      const f = (targetArc - cum[j]) / seg;
      const a = raw[j], b = raw[(j + 1) % N];
      lut[k * 2] = a[0] + (b[0] - a[0]) * f;
      lut[k * 2 + 1] = a[1] + (b[1] - a[1]) * f;
    }
    OUTLINE_LUT_CACHE.set(cacheKey, lut);
  }

  const outlineAt = (theta) => {
    const twoPi = Math.PI * 2;
    const u = (((theta / twoPi) % 1) + 1) % 1;
    const x = u * 256;
    const i0 = Math.floor(x) % 256;
    const i1 = (i0 + 1) % 256;
    const f = x - Math.floor(x);
    return [
      lut[i0 * 2] + (lut[i1 * 2] - lut[i0 * 2]) * f,
      lut[i0 * 2 + 1] + (lut[i1 * 2 + 1] - lut[i0 * 2 + 1]) * f,
    ];
  };

  const centerPos = (rf, phi) => {
    const ob = outlineAt(phi);
    const x = rf * ob[0];
    const z = zC + rf * (ob[1] - zC);
    const sA = clamp(z / L, 0, 1);
    const cY = arch * Math.sin(Math.PI * Math.pow(Math.max(0, sA), 0.85)) - droop * sA * sA;
    const cupLift = cup * x * x / (0.36 * W);
    const ruf = ruffle * W * 0.042 * Math.sin(phi * 10 + phase) * Math.pow(Math.max(0, rf), 3) * smoothstep(0.2, 1.0, sA);
    const curl = -edgeRoll * W * 0.45 * Math.pow(Math.max(0, rf), 4) * smoothstep(0.25, 1.0, sA);
    const yc = cupLift + ruf + curl;
    const tw = twist * sA;
    const ct = Math.cos(tw), st = Math.sin(tw);
    return [x * ct - yc * st, cY + x * st + yc * ct, z];
  };

  const normalAt = (rfRaw, phi) => {
    const rf = clamp(rfRaw, 0.035, 0.97);
    const epsR = 0.006, epsP = 0.008;
    const pa = centerPos(Math.max(0.004, rf - epsR), phi), pb = centerPos(Math.min(0.995, rf + epsR), phi);
    const pc = centerPos(rf, phi - epsP), pd = centerPos(rf, phi + epsP);
    const ux = (pb[0] - pa[0]) / (2 * epsR), uy = (pb[1] - pa[1]) / (2 * epsR), uz = (pb[2] - pa[2]) / (2 * epsR);
    const vx = (pd[0] - pc[0]) / (2 * epsP), vy = (pd[1] - pc[1]) / (2 * epsP), vz = (pd[2] - pc[2]) / (2 * epsP);
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-9 || !Number.isFinite(len)) return [0, 1, 0];
    nx /= len; ny /= len; nz /= len;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    return [nx, ny, nz];
  };

  const positions = [], normals = [], uvs = [], cols = [], tints = [], sways = [], organs = [], indices = [];
  const localIdx = (i, j) => (i === 0 ? 0 : 1 + (i - 1) * na + ((j % na) + na) % na);
  const layerVerts = 1 + nr * na;
  const topPts = [];

  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i <= nr; i++) {
      const rf = i / nr;
      const nOff = normalAt(clamp(rf, 0.08, 0.92), 0);
      for (let j = 0; j < na; j++) {
        if (i === 0 && j > 0) continue;
        const phi = (j / na) * Math.PI * 2;
        const p = centerPos(rf, phi);
        const n = normalAt(rf, phi);
        const th = T * (1 - 0.45 * rf * rf);
        const sgn = layer === 0 ? 0.5 : -0.5;
        const px = p[0] + nOff[0] * th * sgn;
        const py = p[1] + nOff[1] * th * sgn;
        const pz = p[2] + nOff[2] * th * sgn;
        positions.push(px, py, pz);
        normals.push(layer === 0 ? n[0] : -n[0], layer === 0 ? n[1] : -n[1], layer === 0 ? n[2] : -n[2]);
        const sC = clamp(p[2] / L, 0, 1);
        const tC = clamp(p[0] / (0.5 * W), -1, 1);
        uvs.push(tC * 0.5 + 0.5, sC);
        const c = colorAt(sC, tC);
        const shade = layer === 0 ? 1 : 0.9;
        cols.push(c[0] * shade, c[1] * shade, c[2] * shade);
        tints.push(tintAt(sC, tC));
        sways.push(swayVal);
        organs.push(organVal);
        if (layer === 0) topPts.push([px, py, pz]);
      }
    }
  }

  for (let j = 0; j < na; j++) {
    const c = localIdx(1, j), d = localIdx(1, j + 1);
    indices.push(0, d, c);
    indices.push(layerVerts, layerVerts + c, layerVerts + d);
  }
  for (let i = 1; i < nr; i++) {
    for (let j = 0; j < na; j++) {
      const a = localIdx(i, j), b = localIdx(i, j + 1), c = localIdx(i + 1, j), d = localIdx(i + 1, j + 1);
      indices.push(a, b, c, b, d, c);
      indices.push(layerVerts + a, layerVerts + c, layerVerts + b, layerVerts + b, layerVerts + c, layerVerts + d);
    }
  }

  for (let j = 0; j < na; j++) {
    const ia = localIdx(nr, j + 1), ib = localIdx(nr, j);
    const tA = topPts[ia], tB = topPts[ib];
    const ex = tB[0] - tA[0], ey = tB[1] - tA[1], ez = tB[2] - tA[2];
    const bi = (layerVerts + ia) * 3;
    const bA = [positions[bi], positions[bi + 1], positions[bi + 2]];
    const bAx = bA[0] - tA[0], bAy = bA[1] - tA[1], bAz = bA[2] - tA[2];
    let rx = bAy * ez - bAz * ey, ry = bAz * ex - bAx * ez, rz = bAx * ey - bAy * ex;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const baseV = positions.length / 3;
    const bB = [tB[0] + bAx, tB[1] + bAy, tB[2] + bAz];
    const pts = [tA, bA, bB, tB];
    const quadUv = [[uvs[ia * 2], uvs[ia * 2 + 1]], [uvs[ia * 2], uvs[ia * 2 + 1]], [uvs[ib * 2], uvs[ib * 2 + 1]], [uvs[ib * 2], uvs[ib * 2 + 1]]];
    for (let q = 0; q < 4; q++) {
      positions.push(pts[q][0], pts[q][1], pts[q][2]);
      normals.push(rx, ry, rz);
      uvs.push(quadUv[q][0], quadUv[q][1]);
      cols.push(cols[ia * 3] * 0.96, cols[ia * 3 + 1] * 0.96, cols[ia * 3 + 2] * 0.96);
      tints.push(tints[ia]);
      sways.push(swayVal);
      organs.push(organVal);
    }
    indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aPetalUv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 1));
  geo.setAttribute('sway', new THREE.Float32BufferAttribute(sways, 1));
  geo.setAttribute('organ', new THREE.Float32BufferAttribute(organs, 1));
  geo.setIndex(indices);

  return {
    geo,
    samplePolar(rf, phi) {
      const p = centerPos(rf, phi);
      const n = normalAt(rf, phi);
      const nOff = normalAt(clamp(rf, 0.08, 0.92), 0);
      const th = T * (1 - 0.45 * rf * rf);
      return { p, top: [p[0] + nOff[0] * th * 0.5, p[1] + nOff[1] * th * 0.5, p[2] + nOff[2] * th * 0.5], n };
    },
  };
}

function petalMatrix(origin, az, el, scale = 1, roll = 0) {
  const ce = Math.cos(el), se = Math.sin(el);
  const zAxis = V3(Math.sin(az) * ce, se, Math.cos(az) * ce).normalize();
  const upHint = V3(-Math.sin(az) * se, ce, -Math.cos(az) * se).normalize();
  const xAxis = new THREE.Vector3().crossVectors(upHint, zAxis).normalize();
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll));
  if (scale !== 1) m.multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  m.setPosition(origin);
  return m;
}

class HeroCollector {
  constructor() { this.parts = []; }

  add(geo, matrix = null, color, tint, sway, organ) {
    let g = geo.index ? geo.clone() : mergeVertices(geo, 1e-5);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const n = g.attributes.position.count;
    const pos = g.attributes.position.array;
    if (!g.attributes.aPetalUv) {
      const arr = new Float32Array(n * 2);
      if (g.attributes.uv) {
        for (let i = 0; i < n; i++) { arr[i * 2] = g.attributes.uv.getX(i); arr[i * 2 + 1] = g.attributes.uv.getY(i); }
      } else arr.fill(0.5);
      g.setAttribute('aPetalUv', new THREE.BufferAttribute(arr, 2));
    }
    if (color !== undefined || !g.attributes.color) {
      const cols = new Float32Array(n * 3);
      const tmp = new THREE.Color();
      const cObj = (color !== undefined && typeof color !== 'function' && !(color instanceof THREE.Color) && !Array.isArray(color)) ? new THREE.Color(color) : color;
      for (let i = 0; i < n; i++) {
        let r, gr, b;
        if (typeof cObj === 'function') {
          const out = cObj(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], tmp);
          if (Array.isArray(out)) { r = out[0]; gr = out[1]; b = out[2]; } else { r = tmp.r; gr = tmp.g; b = tmp.b; }
        } else if (Array.isArray(cObj)) { r = cObj[0]; gr = cObj[1]; b = cObj[2]; }
        else if (cObj && cObj.isColor) { r = cObj.r; gr = cObj.g; b = cObj.b; }
        else { r = 1; gr = 1; b = 1; }
        cols[i * 3] = r; cols[i * 3 + 1] = gr; cols[i * 3 + 2] = b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    }
    const fillAttr = (name, val, def) => {
      if (val !== undefined || !g.attributes[name]) {
        const arr = new Float32Array(n);
        const v = val !== undefined ? val : def;
        for (let i = 0; i < n; i++) arr[i] = typeof v === 'function' ? v(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) : v;
        g.setAttribute(name, new THREE.BufferAttribute(arr, 1));
      }
    };
    fillAttr('tint', tint, 0);
    fillAttr('sway', sway, 0);
    fillAttr('organ', organ, 0);
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    g.morphAttributes = {};
    this.parts.push(g);
    return g;
  }

  build() {
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    merged.computeBoundingSphere();
    return merged;
  }
}

function transformPoint(m, p) {
  const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(m);
  return [v.x, v.y, v.z];
}

function transformNormal(m, n) {
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  const v = new THREE.Vector3(n[0], n[1], n[2]).applyMatrix3(nm).normalize();
  return [v.x, v.y, v.z];
}

function hexRGB(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

export function buildHeroRoseProto() {
  const c = new HeroCollector();
  const rng = mulberry32(4242);
  const H = 0.56;
  const top = V3(0.025, H, 0.015);
  c.add(makeTube([V3(0, -0.02, 0), V3(0.008, H * 0.36, 0.004), V3(0.018, H * 0.72, 0.01), top], 0.0085, 0.006, 10, 12), null, '#3a732b', 0, 0, 0);

  for (let i = 0; i < 6; i++) {
    const y = 0.08 + i * 0.068;
    const az = i * 2.4 + 0.3;
    const m = new THREE.Matrix4().makeTranslation(Math.sin(az) * 0.007, y, Math.cos(az) * 0.007)
      .multiply(new THREE.Matrix4().makeRotationY(az))
      .multiply(new THREE.Matrix4().makeRotationZ(-0.95));
    c.add(new THREE.ConeGeometry(0.0036, 0.013, 6), m, '#6b5a34', 0, 0, 0);
  }

  const leafGeo = makeCurvedPetal({
    length: 0.07, width: 0.042, thickness: 0.0018, shape: 'leaf', arch: 0.01, droop: 0.012, cup: 0.09, organ: 2, tint: 0, nr: 4, na: 20,
    colorAt: (s) => {
      const a = hexRGB('#1f5222'), b = hexRGB('#417d32');
      const k = smoothstep(0.0, 0.9, s);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    },
  }).geo;

  const compoundSpecs = [[0.14, 0.3, 1.0], [0.24, 2.7, 1.05], [0.33, 4.9, 0.95], [0.41, 1.6, 0.85], [0.19, 5.4, 0.9]];
  for (const [ly, laz, ls] of compoundSpecs) {
    const baseP = V3(0.01 * (ly / H), ly, 0.006 * (ly / H));
    const dir = V3(Math.sin(laz), 0.38, Math.cos(laz)).normalize();
    const tipP = baseP.clone().addScaledVector(dir, 0.055 * ls);
    c.add(makeTube([baseP, tipP], 0.002, 0.0013, 5, 3), null, '#3b702c', 0, 0, 0);
    const perp = V3(Math.cos(laz), 0, -Math.sin(laz));
    const leafSpots = [
      { o: tipP, az: laz, el: 0.42, sc: ls },
      { o: baseP.clone().lerp(tipP, 0.58).addScaledVector(perp, 0.011), az: laz + 0.95, el: 0.32, sc: ls * 0.78 },
      { o: baseP.clone().lerp(tipP, 0.58).addScaledVector(perp, -0.011), az: laz - 0.95, el: 0.32, sc: ls * 0.78 },
    ];
    for (const lsp of leafSpots) c.add(leafGeo, petalMatrix(lsp.o, lsp.az, lsp.el, lsp.sc));
  }

  const sepalGeo = makeCurvedPetal({ length: 0.05, width: 0.016, thickness: 0.0018, shape: 'lance', arch: 0.006, droop: 0.012, cup: 0.2, organ: 2, tint: 0, nr: 3, na: 12, colorAt: () => hexRGB('#3a742d') }).geo;
  for (let i = 0; i < 5; i++) c.add(sepalGeo, petalMatrix(V3(top.x, top.y - 0.004, top.z), (i / 5) * Math.PI * 2 + 0.2, -0.25));
  c.add(new THREE.SphereGeometry(0.02, 12, 8).scale(1, 0.75, 1), new THREE.Matrix4().makeTranslation(top.x, top.y - 0.002, top.z), '#356628', 0, 0, 0);

  const layers = [
    { n: 6, el: 0.12, L: 0.104, W: 0.128, cup: 0.36, arch: 0.012, droop: 0.022, edgeRoll: 0.18, up: -0.006, off: 0.024, b: 0.52 },
    { n: 7, el: 0.34, L: 0.097, W: 0.118, cup: 0.44, arch: 0.012, droop: 0.01, edgeRoll: 0.08, up: 0.0, off: 0.019, b: 0.46 },
    { n: 7, el: 0.64, L: 0.085, W: 0.1, cup: 0.52, arch: 0.011, droop: 0.002, edgeRoll: 0, up: 0.006, off: 0.014, b: 0.42 },
    { n: 6, el: 0.96, L: 0.071, W: 0.082, cup: 0.6, arch: 0.01, droop: -0.002, edgeRoll: 0, up: 0.012, off: 0.009, b: 0.38 },
    { n: 5, el: 1.24, L: 0.055, W: 0.06, cup: 0.68, arch: 0.008, droop: -0.004, edgeRoll: 0, up: 0.018, off: 0.004, b: 0.34 },
    { n: 4, el: 1.42, L: 0.043, W: 0.044, cup: 0.72, arch: 0.006, droop: -0.003, edgeRoll: 0, up: 0.022, off: 0.001, b: 0.32 },
  ];

  const dewLocal = [];
  const perches = [];
  const bloomBox = new THREE.Box3();

  for (let li = 0; li < layers.length; li++) {
    const sp = layers[li];
    for (let i = 0; i < sp.n; i++) {
      const az = (i / sp.n) * Math.PI * 2 + li * 0.69 + (rng() - 0.5) * 0.07;
      const petal = makeCurvedPetal({
        length: sp.L, width: sp.W, thickness: 0.002, shape: 'rose', arch: sp.arch, droop: sp.droop, cup: sp.cup,
        ruffle: 0.45 + rng() * 0.4, edgeRoll: sp.edgeRoll, phase: rng() * 6.28, twist: (rng() - 0.5) * 0.12,
        nr: 4, na: 36, organ: 1, tint: 1,
        colorAt: (s) => {
          const k = sp.b + (1.02 - sp.b) * smoothstep(0.03, 0.78, s) + 0.02 * smoothstep(0.88, 1, s);
          return [k, k * 0.97, k * 0.98];
        },
      });
      const o = V3(top.x + Math.sin(az) * sp.off, top.y + sp.up, top.z + Math.cos(az) * sp.off);
      const m = petalMatrix(o, az, sp.el, 1, (rng() - 0.5) * 0.12);
      const gCloned = petal.geo.clone();
      gCloned.applyMatrix4(m);
      gCloned.computeBoundingBox();
      bloomBox.union(gCloned.boundingBox);
      gCloned.dispose();
      c.add(petal.geo, m);

      if (li <= 1 && perches.length < 14) {
        const sm2 = petal.samplePolar(0.68, (rng() - 0.5) * 0.8);
        perches.push({ p: transformPoint(m, sm2.top), n: transformNormal(m, sm2.n) });
      }
      if (li <= 2) {
        for (let t = 0; t < 6; t++) {
          const sm = petal.samplePolar(0.42 + rng() * 0.42, rng() * Math.PI * 2);
          const wn = transformNormal(m, sm.n);
          if (wn[1] > 0.48 && dewLocal.length < 26) {
            const big = rng() < 0.3;
            dewLocal.push({ p: transformPoint(m, sm.top), n: wn, r: big ? 0.0054 + rng() * 0.0012 : 0.0024 + rng() * 0.0014 });
            break;
          }
        }
      }
    }
  }

  return { geometry: c.build(), height: 0.78, radius: 0.2, dewLocal, perches, bloomLocal: bloomBox.getCenter(new THREE.Vector3()).toArray() };
}

function makeRadialLotusLeaf(R, nr, na, T, rimLift) {
  const positions = [], normals = [], uvs = [], cols = [], tints = [], sways = [], organs = [], indices = [];
  const row = na + 1;
  const layerSize = (nr + 1) * row;
  const cEdge = hexRGB('#285f2d'), cIn = hexRGB('#3f7e35');
  const pointAt = (rf, a) => {
    const rr = R * rf * (1 + 0.022 * Math.sin(a * 7) + 0.012 * Math.sin(a * 13 + 1));
    const y = rimLift * Math.pow(rf, 3) + 0.004 * rf * Math.sin(a * 5 + 0.7);
    return [Math.cos(a) * rr, y, Math.sin(a) * rr];
  };
  const nAt = (rf, a) => {
    const r0 = Math.max(0.01, rf - 0.02), r1 = Math.min(1, rf + 0.02);
    const p0 = pointAt(r0, a), p1 = pointAt(r1, a);
    const q0 = pointAt(rf, a - 0.02), q1 = pointAt(rf, a + 0.02);
    const dr = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const da = [q1[0] - q0[0], q1[1] - q0[1], q1[2] - q0[2]];
    let nx = da[1] * dr[2] - da[2] * dr[1];
    let ny = da[2] * dr[0] - da[0] * dr[2];
    let nz = da[0] * dr[1] - da[1] * dr[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    return [nx, ny, nz];
  };

  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i <= nr; i++) {
      const rf = 0.02 + 0.98 * (i / nr);
      for (let j = 0; j <= na; j++) {
        const a = (j / na) * Math.PI * 2;
        const p = pointAt(rf, a);
        const n = nAt(rf, a);
        const sgn = layer === 0 ? 0.5 : -0.5;
        positions.push(p[0] + n[0] * T * sgn, p[1] + n[1] * T * sgn, p[2] + n[2] * T * sgn);
        normals.push(n[0] * (layer === 0 ? 1 : -1), n[1] * (layer === 0 ? 1 : -1), n[2] * (layer === 0 ? 1 : -1));
        uvs.push(j / na, rf);
        const k = 0.3 + 0.7 * smoothstep(0.0, 0.85, rf);
        const col = [cIn[0] + (cEdge[0] - cIn[0]) * k, cIn[1] + (cEdge[1] - cIn[1]) * k, cIn[2] + (cEdge[2] - cIn[2]) * k];
        cols.push(col[0], col[1], col[2]);
        tints.push(0); sways.push(0); organs.push(3);
      }
    }
  }
  for (let i = 0; i < nr; i++) {
    for (let j = 0; j < na; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      indices.push(a, b, c, b, d, c);
      indices.push(layerSize + a, layerSize + c, layerSize + b, layerSize + b, layerSize + c, layerSize + d);
    }
  }
  for (let j = 0; j < na; j++) {
    const ia = nr * row + j + 1, ib = nr * row + j;
    const tA = [positions[ia * 3], positions[ia * 3 + 1], positions[ia * 3 + 2]];
    const tB = [positions[ib * 3], positions[ib * 3 + 1], positions[ib * 3 + 2]];
    const bA = [positions[(layerSize + ia) * 3], positions[(layerSize + ia) * 3 + 1], positions[(layerSize + ia) * 3 + 2]];
    const ex = tB[0] - tA[0], ey = tB[1] - tA[1], ez = tB[2] - tA[2];
    const dx = bA[0] - tA[0], dy = bA[1] - tA[1], dz = bA[2] - tA[2];
    let rx = dy * ez - dz * ey, ry = dz * ex - dx * ez, rz = dx * ey - dy * ex;
    const rl = Math.hypot(rx, ry, rz) || 1;
    rx /= rl; ry /= rl; rz /= rl;
    const bv = positions.length / 3;
    const pts = [tA, bA, [tB[0] + dx, tB[1] + dy, tB[2] + dz], tB];
    for (const p of pts) {
      positions.push(p[0], p[1], p[2]);
      normals.push(rx, ry, rz);
      uvs.push(0.5, 1); cols.push(cEdge[0], cEdge[1], cEdge[2]); tints.push(0); sways.push(0); organs.push(3);
    }
    indices.push(bv, bv + 1, bv + 2, bv, bv + 2, bv + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aPetalUv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setAttribute('tint', new THREE.Float32BufferAttribute(tints, 1));
  geo.setAttribute('sway', new THREE.Float32BufferAttribute(sways, 1));
  geo.setAttribute('organ', new THREE.Float32BufferAttribute(organs, 1));
  geo.setIndex(indices);
  return { geo, pointAt, nAt };
}

export function buildHeroLotusProto() {
  const c = new HeroCollector();
  const rng = mulberry32(7719);
  const H = 0.36;
  const top = V3(0.02, H, 0);
  c.add(makeTube([V3(0, -0.48, 0), V3(0.012, -0.04, 0.008), top], 0.0105, 0.0085, 10, 12), null, '#437438', 0, 0, 0);

  const layers = [
    { n: 8, el: 0.26, L: 0.13, W: 0.094, cup: 0.3, arch: 0.022, droop: 0.012, up: -0.004, off: 0.022, t0: 0.3 },
    { n: 8, el: 0.62, L: 0.116, W: 0.088, cup: 0.38, arch: 0.02, droop: 0.004, up: 0.006, off: 0.015, t0: 0.18 },
    { n: 6, el: 1.02, L: 0.094, W: 0.074, cup: 0.48, arch: 0.016, droop: 0.0, up: 0.012, off: 0.008, t0: 0.12 },
  ];
  const dewLocal = [];
  const bloomBox = new THREE.Box3();
  for (let li = 0; li < layers.length; li++) {
    const sp = layers[li];
    for (let i = 0; i < sp.n; i++) {
      const az = (i / sp.n) * Math.PI * 2 + li * 0.39 + (rng() - 0.5) * 0.06;
      const petal = makeCurvedPetal({
        length: sp.L, width: sp.W, thickness: 0.002, shape: 'lotus', arch: sp.arch, droop: sp.droop, cup: sp.cup,
        ruffle: 0.25, phase: rng() * 6, nr: 5, na: 28, organ: 1,
        tintAt: (s) => sp.t0 + (1 - sp.t0) * smoothstep(0.18, 0.92, s),
        colorAt: (s) => {
          const k = 0.9 + 0.08 * smoothstep(0.2, 1, s);
          return [k, k * 0.98, k * 0.96];
        },
      });
      const o = V3(top.x + Math.sin(az) * sp.off, top.y + sp.up, top.z + Math.cos(az) * sp.off);
      const m = petalMatrix(o, az, sp.el);
      const gc = petal.geo.clone();
      gc.applyMatrix4(m);
      gc.computeBoundingBox();
      bloomBox.union(gc.boundingBox);
      gc.dispose();
      c.add(petal.geo, m);
      for (let t = 0; t < 5; t++) {
        const sm = petal.samplePolar(0.45 + rng() * 0.38, rng() * Math.PI * 2);
        const wn = transformNormal(m, sm.n);
        if (wn[1] > 0.5 && dewLocal.length < 18) {
          dewLocal.push({ p: transformPoint(m, sm.top), n: wn, r: 0.003 + rng() * 0.003 });
          break;
        }
      }
    }
  }

  const podPts = [[0, 0], [0.012, 0], [0.021, 0.018], [0.026, 0.03], [0.027, 0.034], [0, 0.034]].map(([x, y]) => new THREE.Vector2(x, y));
  const podGeo = new THREE.LatheGeometry(podPts, 24);
  const podBaseY = top.y + 0.004;
  c.add(podGeo, new THREE.Matrix4().makeTranslation(top.x, podBaseY, top.z), (x, y) => (y - podBaseY) > 0.03 ? hexRGB('#bdd95c') : hexRGB('#98b544'), 0, 0, 0);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996;
    const rr = i === 0 ? 0 : 0.012 + 0.007 * Math.sqrt(i / 6);
    const sm = new THREE.SphereGeometry(0.0018, 7, 5);
    sm.scale(1, 0.45, 1);
    c.add(sm, new THREE.Matrix4().makeTranslation(top.x + Math.cos(a) * rr, podBaseY + 0.034, top.z + Math.sin(a) * rr), '#536b24', 0, 0, 0);
  }

  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + (rng() - 0.5) * 0.05;
    const r0 = 0.015, r1 = 0.034 + rng() * 0.012;
    const y0 = podBaseY + 0.006;
    const y1 = podBaseY + 0.02 + rng() * 0.018;
    const p0 = V3(top.x + Math.cos(a) * r0, y0, top.z + Math.sin(a) * r0);
    const p2 = V3(top.x + Math.cos(a) * r1, y1, top.z + Math.sin(a) * r1);
    const dir = p2.clone().sub(p0);
    const len = dir.length();
    dir.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir);
    c.add(new THREE.CylinderGeometry(0.0008, 0.00095, len, 5, 1), new THREE.Matrix4().compose(p0.clone().lerp(p2, 0.5), q, V3(1, 1, 1)), '#f7c928', 0, 0, 0);
    const an = new THREE.SphereGeometry(1, 6, 4);
    an.scale(0.0019, 0.0048, 0.0019);
    c.add(an, new THREE.Matrix4().compose(p2, q, V3(1, 1, 1)), i % 3 ? '#ffd84a' : '#f5b22a', 0, 0, 0);
  }

  return { geometry: c.build(), height: 0.56, radius: 0.2, dewLocal, bloomLocal: bloomBox.getCenter(new THREE.Vector3()).toArray() };
}

export function buildHeroLotusLeafProto() {
  const c = new HeroCollector();
  const disc = makeRadialLotusLeaf(0.255, 10, 48, 0.002, 0.024);
  const m = new THREE.Matrix4().makeTranslation(0.018, 0.062, 0);
  c.add(disc.geo, m);
  c.add(makeTube([V3(0, -0.42, 0), V3(0.01, -0.1, 0.005), V3(0.018, 0.06, 0)], 0.0075, 0.006, 8, 8), null, '#437338', 0, 0, 0);
  const rng = mulberry32(9331);
  const dewLocal = [];
  for (let i = 0; i < 5; i++) {
    const rf = 0.24 + rng() * 0.56;
    const a = rng() * Math.PI * 2;
    const p = disc.pointAt(rf, a);
    const n = disc.nAt(rf, a);
    const r = 0.003 + rng() * 0.004;
    dewLocal.push({ p: transformPoint(m, [p[0] + n[0] * r * 0.45, p[1] + n[1] * r * 0.45, p[2] + n[2] * r * 0.45]), n, r });
  }
  return { geometry: c.build(), height: 0.14, radius: 0.3, dewLocal };
}

export function buildHeroBudProto() {
  const c = new HeroCollector();
  const topY = 0.46;
  c.add(makeTube([V3(0, -0.46, 0), V3(-0.008, 0.12, 0.006), V3(0, topY, 0)], 0.008, 0.0065, 9, 10), null, '#437438', 0, 0, 0);
  const specs = [
    { n: 5, el: 1.24, L: 0.132, W: 0.062, off: 0.019, y: 0.008 },
    { n: 4, el: 1.38, L: 0.13, W: 0.058, off: 0.011, y: 0.016 },
  ];
  specs.forEach((sp, li) => {
    for (let i = 0; i < sp.n; i++) {
      const az = (i / sp.n) * Math.PI * 2 + li * 0.62;
      const petal = makeCurvedPetal({
        length: sp.L, width: sp.W, thickness: 0.002, shape: 'bud', arch: 0.012, droop: 0.004, cup: 0.58,
        ruffle: 0.12, nr: 4, na: 22, organ: 1,
        tintAt: (s) => 0.35 + 0.65 * smoothstep(0.1, 0.9, s),
        colorAt: (s) => [1.0 - 0.06 * s, 0.95 - 0.04 * s, 0.95 - 0.04 * s],
      });
      const m = petalMatrix(V3(Math.sin(az) * sp.off, topY + sp.y, Math.cos(az) * sp.off), az, sp.el);
      c.add(petal.geo, m);
    }
  });
  const sepal = makeCurvedPetal({ length: 0.048, width: 0.016, shape: 'lance', arch: 0.006, droop: 0.01, organ: 2, tint: 0, nr: 3, na: 12, colorAt: () => hexRGB('#437a34') }).geo;
  for (let i = 0; i < 4; i++) c.add(sepal, petalMatrix(V3(0, topY + 0.005, 0), (i / 4) * Math.PI * 2 + 0.3, 0.95, 1));
  const geometry = c.build();
  const pos = geometry.attributes.position.array;
  let bestY = -Infinity, topLocal = [0, 0.6, 0];
  for (let i = 0; i < pos.length; i += 3) {
    if (pos[i + 1] > bestY) { bestY = pos[i + 1]; topLocal = [pos[i], pos[i + 1], pos[i + 2]]; }
  }
  return { geometry, height: bestY, topLocal, radius: 0.06 };
}

export function buildHeroWisteriaProto() {
  const c = new HeroCollector();
  const rng = mulberry32(6612);
  c.add(makeTube([V3(0, 0, 0), V3(0.006, -0.3, 0.003), V3(0.01, -0.6, 0.006)], 0.00095, 0.0004, 5, 10), null, '#5d4670', 0, 0, 0);

  const banner = makeCurvedPetal({
    length: 0.036, width: 0.04, thickness: 0.0012, shape: 'rose', arch: 0.008, droop: 0.005, cup: 0.24, ruffle: 0.2,
    nr: 3, na: 16, organ: 1,
    tintAt: (s, t) => (Math.abs(t) < 0.32 && s < 0.24 ? 0.15 : 1),
    colorAt: (s, t) => {
      const eye = Math.abs(t) < 0.32 && s < 0.24;
      if (eye) return [1.05, 1.0, 0.68];
      const k = 0.86 + 0.16 * smoothstep(0.3, 1, s);
      return [k, k * 0.97, k * 1.02];
    },
  }).geo;
  const wing = makeCurvedPetal({
    length: 0.023, width: 0.02, thickness: 0.001, shape: 'rose', arch: 0.005, droop: 0.003, cup: 0.26, ruffle: 0.15,
    nr: 2, na: 12, organ: 1, tint: 1, colorAt: (s) => [0.8 + 0.14 * s, 0.8 + 0.14 * s, 0.92],
  }).geo;
  const calyx = new THREE.ConeGeometry(0.002, 0.0045, 5);
  calyx.rotateX(Math.PI);

  const nodes = 26;
  for (let n = 0; n < nodes; n++) {
    const u = 0.04 + 0.94 * (n / (nodes - 1));
    const y = -0.6 * u;
    const taper = u < 0.72 ? 0.82 + 0.28 * Math.sin((u / 0.72) * Math.PI * 0.65) : 1.1 - 0.62 * ((u - 0.72) / 0.28);
    for (let k = 0; k < 3; k++) {
      const az = n * 0.83 + k * (Math.PI * 2 / 3) + (rng() - 0.5) * 0.08;
      const cx = 0.008 * u;
      const cz = 0.005 * u;
      const sc = taper * (0.95 + rng() * 0.1);
      const el = -0.86 - 0.34 * u;
      c.add(calyx, new THREE.Matrix4().makeTranslation(cx, y, cz), '#6b5280', 0, 0, 0);
      const bo = V3(cx + Math.sin(az) * 0.0032, y, cz + Math.cos(az) * 0.0032);
      c.add(banner, petalMatrix(bo, az, el, sc, (rng() - 0.5) * 0.14));
      c.add(wing, petalMatrix(V3(bo.x, bo.y - 0.001, bo.z), az + 0.26, el - 0.08, sc * 0.92));
      c.add(wing, petalMatrix(V3(bo.x, bo.y - 0.001, bo.z), az - 0.26, el - 0.08, sc * 0.92));
    }
  }
  return { geometry: c.build(), height: 0.64, radius: 0.1 };
}

function basisFromUpAndForward(upVec, forwardVec, pos, scale = 1) {
  const y = upVec.clone().normalize();
  const z = forwardVec.clone().addScaledVector(y, -forwardVec.dot(y)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  m.setPosition(pos);
  if (scale !== 1) m.multiply(new THREE.Matrix4().makeScale(scale, scale, scale));
  return m;
}

function buildButterflyProto(openAngle = 0.62) {
  const c = new HeroCollector();
  const thorax = new THREE.SphereGeometry(1, 10, 7);
  thorax.scale(0.0058, 0.0055, 0.011);
  c.add(thorax, new THREE.Matrix4().makeTranslation(0, 0.004, 0.004), '#2b201b', 0, 0, 0);
  const abd = new THREE.SphereGeometry(1, 10, 7);
  abd.scale(0.0042, 0.0042, 0.017);
  c.add(abd, new THREE.Matrix4().makeTranslation(0, 0.003, -0.016), '#332620', 0, 0, 0);
  c.add(new THREE.SphereGeometry(0.0052, 10, 7), new THREE.Matrix4().makeTranslation(0, 0.005, 0.017), '#261c18', 0, 0, 0);

  for (const side of [-1, 1]) {
    c.add(makeTube([V3(side * 0.002, 0.008, 0.019), V3(side * 0.008, 0.015, 0.03), V3(side * 0.012, 0.017, 0.036)], 0.0007, 0.0011, 5, 6), null, '#2a1f1a', 0, 0, 0);
    for (let k = 0; k < 3; k++) {
      const z0 = 0.009 - k * 0.007;
      c.add(makeTube([V3(side * 0.004, 0.001, z0), V3(side * 0.011, -0.01, z0 + (k - 1) * 0.006), V3(side * 0.013, -0.022, z0 + (k - 1) * 0.01)], 0.0008, 0.0005, 4, 4), null, '#2b201b', 0, 0, 0);
    }
    const wings = [
      { L: 0.052, W: 0.045, sw: 0.26, z: 0.008, x: 0.004, lift: 0.003 },
      { L: 0.042, W: 0.04, sw: -0.32, z: -0.006, x: 0.0035, lift: 0.002 },
    ];
    for (const ws of wings) {
      const wg = makeCurvedPetal({
        length: ws.L, width: ws.W, thickness: 0.0012, shape: 'butterfly', arch: 0.004, droop: 0.002, cup: 0.05,
        ruffle: 0.2, nr: 5, na: 24, organ: 4, tint: 0, colorAt: () => [1, 1, 1],
      }).geo;
      const D = V3(side * Math.cos(ws.sw), 0, Math.sin(ws.sw)).normalize();
      const X = new THREE.Vector3().crossVectors(V3(0, 1, 0), D).normalize();
      const Y = new THREE.Vector3().crossVectors(D, X).normalize();
      const m = new THREE.Matrix4().makeBasis(X, Y, D);
      m.setPosition(side * ws.x, ws.lift, ws.z);
      const root = V3(side * ws.x, ws.lift, ws.z);
      const rot = new THREE.Matrix4().makeTranslation(root.x, root.y, root.z)
        .multiply(new THREE.Matrix4().makeRotationZ(side * openAngle))
        .multiply(new THREE.Matrix4().makeTranslation(-root.x, -root.y, -root.z));
      m.premultiply(rot);
      c.add(wg, m);
    }
  }
  return c.build();
}

function buildDragonflyProtos() {
  const bc = new HeroCollector();
  bc.add(new THREE.SphereGeometry(1, 12, 8).scale(0.011, 0.012, 0.022), new THREE.Matrix4().makeTranslation(0, 0.008, 0.008), '#1b7d6a', 0, 0, 0);
  bc.add(new THREE.SphereGeometry(0.009, 12, 8), new THREE.Matrix4().makeTranslation(0, 0.012, 0.032), '#1a6a5f', 0, 0, 0);
  for (const s of [-1, 1]) bc.add(new THREE.SphereGeometry(1, 10, 8).scale(0.0065, 0.0068, 0.0068), new THREE.Matrix4().makeTranslation(s * 0.006, 0.014, 0.034), '#23967e', 0, 0, 0);
  for (let i = 0; i < 10; i++) {
    const t = i / 10;
    const r0 = 0.0055 * (1 - 0.45 * t);
    const r1 = 0.0055 * (1 - 0.45 * (t + 0.1));
    const z0 = -0.012 - i * 0.014;
    const g = new THREE.CylinderGeometry(r1, r0, 0.0145, 8, 1);
    g.rotateX(Math.PI / 2);
    bc.add(g, new THREE.Matrix4().makeTranslation(0, 0.007 - t * 0.004, z0), i % 2 ? '#123735' : '#209c88', 0, 0, 0);
  }
  bc.add(new THREE.SphereGeometry(0.0032, 8, 6), new THREE.Matrix4().makeTranslation(0, 0.003, -0.156), '#153a38', 0, 0, 0);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const z0 = 0.02 - k * 0.011;
      bc.add(makeTube([V3(s * 0.007, 0.003, z0), V3(s * 0.016, -0.008, z0 + 0.004), V3(s * 0.019, -0.02, z0 + 0.007)], 0.001, 0.0007, 5, 4), null, '#182a28', 0, 0, 0);
    }
  }
  const bodyGeo = bc.build();

  const wingParts = [];
  const wSpecs = [
    { side: 1, z: 0.017, sw: -0.1, L: 0.15, W: 0.034 },
    { side: -1, z: 0.017, sw: -0.1, L: 0.15, W: 0.034 },
    { side: 1, z: 0.0, sw: 0.22, L: 0.14, W: 0.037 },
    { side: -1, z: 0.0, sw: 0.22, L: 0.14, W: 0.037 },
  ];
  for (const ws of wSpecs) {
    const wg = makeCurvedPetal({ length: ws.L, width: ws.W, thickness: 0.0005, shape: 'lance', arch: 0.004, droop: 0.002, cup: 0.03, ruffle: 0.08, nr: 5, na: 20, organ: 0 }).geo;
    wg.deleteAttribute('color');
    wg.deleteAttribute('tint');
    wg.deleteAttribute('sway');
    wg.deleteAttribute('organ');
    const D = V3(ws.side * Math.cos(ws.sw), 0.3, Math.sin(ws.sw)).normalize();
    const X = new THREE.Vector3().crossVectors(V3(0, 1, 0), D).normalize();
    const Y = new THREE.Vector3().crossVectors(D, X).normalize();
    const m = new THREE.Matrix4().makeBasis(X, Y, D);
    m.setPosition(ws.side * 0.008, 0.018, ws.z);
    wg.applyMatrix4(m);
    wingParts.push(wg);
  }
  const wingGeo = mergeGeometries(wingParts, false);
  for (const g of wingParts) g.dispose();
  return { bodyGeo, wingGeo };
}

function makeDragonflyWingMaterial(skyU) {
  return new THREE.ShaderMaterial({
    name: 'DragonflyGossamer',
    uniforms: {
      uSunDir: skyU.uSunDir,
      uSunColor: skyU.uSunColor,
      uMoonStrength: skyU.uMoonStrength,
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `
      attribute vec2 aPetalUv;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vN;
      void main() {
        vUv = aPetalUv;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uMoonStrength;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vN;
      void main() {
        vec3 N = normalize(vN);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(cameraPosition - vWPos);
        float fres = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 2.0);
        vec2 fw = fwidth(vUv);
        float vf = 1.0 - smoothstep(0.014, 0.05, max(fw.x, fw.y));
        float longV = pow(0.5 + 0.5 * cos(vUv.x * 37.699 + sin(vUv.y * 6.0) * 0.35), 12.0);
        float crossV = pow(0.5 + 0.5 * cos(vUv.y * 210.0 + sin(vUv.x * 16.0) * 2.0), 16.0);
        float edge = smoothstep(0.84, 1.0, abs(vUv.x * 2.0 - 1.0));
        float stigma = step(0.85, vUv.y) * step(vUv.y, 0.92) * step(0.58, vUv.x) * step(vUv.x, 0.92);
        float vein = clamp(max(max(longV, crossV * 0.7) * vf, edge) + stigma, 0.0, 1.0);
        vec3 iri = mix(vec3(0.42, 0.82, 0.95), vec3(0.95, 0.65, 0.85), 0.5 + 0.5 * sin(fres * 7.0 + vUv.y * 3.0));
        float spec = pow(max(dot(N, normalize(uSunDir + V)), 0.0), 70.0) * 2.2;
        float dayK = clamp(max(uSunDir.y * 3.5, uMoonStrength * 0.25), 0.14, 1.0);
        vec3 membrane = (iri * (0.65 + fres * 1.1) + uSunColor * spec * 1.6) * dayK;
        vec3 col = mix(membrane, vec3(0.03, 0.025, 0.02) * dayK, clamp(vein * 0.85, 0.0, 0.94));
        float alpha = clamp(0.32 + fres * 0.28 + vein * 0.62, 0.0, 0.95) * smoothstep(0.0, 0.04, vUv.y);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

function toCamBDir(a, b) { return b.clone().sub(a).normalize(); }

function itemMatrix(it) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(it.tiltX ?? 0, it.rot ?? 0, it.tiltZ ?? 0, 'YXZ'));
  const s = it.scale ?? 1;
  return new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), q, new THREE.Vector3(s, s, s));
}

export function createHeroWorld(parent, shared, skyU) {
  const group = new THREE.Group();
  group.name = 'HeroBotanicalDetails';
  parent.add(group);

  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depthMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float sway;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sway;');
  };

  function makeInstanced(geo, mat, items, opts = {}) {
    const mesh = new THREE.InstancedMesh(geo.clone(), mat, items.length);
    for (let i = 0; i < items.length; i++) mesh.setMatrixAt(i, (items[i].matrix || itemMatrix(items[i])).clone());
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    mesh.frustumCulled = false;
    mesh.layers.enable(1);
    if (opts.customDepth !== false) mesh.customDepthMaterial = depthMat;
    group.add(mesh);
    return mesh;
  }

  const roseProto = buildHeroRoseProto();
  const lotusProto = buildHeroLotusProto();
  const leafProto = buildHeroLotusLeafProto();
  const budProto = buildHeroBudProto();
  const wistProto = buildHeroWisteriaProto();

  const petalMat = (trans, rough, sheenColor, clearcoat = 0.1, baseRough = 0.5, sheen = 0.22) => {
    const m = new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: baseRough, metalness: 0,
      sheen, sheenRoughness: 0.65, sheenColor: new THREE.Color(sheenColor),
      clearcoat, clearcoatRoughness: 0.42,
    });
    return applyHeroShader(m, shared, trans, rough);
  };

  const roseMat = petalMat(0.85, 0.44, '#ffeef2', 0.1, 0.5, 0.24);
  const lotusMat = petalMat(0.95, 0.4, '#fff5f8', 0.14, 0.46, 0.2);
  const budMat = petalMat(0.8, 0.44, '#fff2f6', 0.1, 0.48, 0.2);
  const leafMat = petalMat(0.55, 0.4, '#e8ffe2', 0.42, 0.38, 0.14);
  const wistMat = petalMat(0.65, 0.66, '#efe6ff', 0.03, 0.66, 0.08);

  const basinCenterW = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, -4.3, -2.6);
  const basinHeroLotus = BASIN_HERO_LOTUS;
  const basinHeroLeaves = BASIN_HERO_LEAVES;
  const basinWaterY = BASIN_WATER_Y;

  const allLotusItems = [...HERO_LAYOUT.lotus, ...basinHeroLotus];
  const allLeafItems = [...HERO_LAYOUT.lotusLeaves, ...basinHeroLeaves];

  const meshes = {
    heroRose: makeInstanced(roseProto.geometry, roseMat, HERO_LAYOUT.roses, { castShadow: true }),
    heroLotus: makeInstanced(lotusProto.geometry, lotusMat, allLotusItems, { castShadow: true }),
    heroLotusLeaf: makeInstanced(leafProto.geometry, leafMat, allLeafItems, { castShadow: true }),
    heroLotusBud: makeInstanced(budProto.geometry, budMat, HERO_LAYOUT.lotusBuds, { castShadow: true }),
    heroWisteria: makeInstanced(wistProto.geometry, wistMat, HERO_LAYOUT.wisteria, { castShadow: true, receiveShadow: false }),
  };
  for (const [k, m] of Object.entries(meshes)) m.name = k;
  meshes.heroRose.layers.disable(1);
  meshes.heroWisteria.layers.disable(1);

  const attachTint = (mesh, items) => {
    const arr = new Float32Array(items.length * 3);
    for (let i = 0; i < items.length; i++) {
      const c = new THREE.Color(items[i].colorHex || '#ffffff');
      arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
    }
    mesh.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(arr, 3));
  };
  attachTint(meshes.heroRose, HERO_LAYOUT.roses);
  attachTint(meshes.heroLotus, allLotusItems);
  attachTint(meshes.heroLotusLeaf, allLeafItems);
  attachTint(meshes.heroLotusBud, HERO_LAYOUT.lotusBuds);
  attachTint(meshes.heroWisteria, HERO_LAYOUT.wisteria);

  const dewXforms = [];
  const dewCols = [];
  const collectDew = (proto, items, isLeaf = false) => {
    for (const it of items) {
      const im = itemMatrix(it);
      const baseCol = new THREE.Color(isLeaf ? '#2f6f35' : it.colorHex || '#ffffff');
      for (const d of proto.dewLocal) {
        const wp = new THREE.Vector3(d.p[0], d.p[1], d.p[2]).applyMatrix4(im);
        const wn = new THREE.Vector3(d.n[0], d.n[1], d.n[2]).transformDirection(im);
        const r = d.r * Math.pow(it.scale ?? 1, 0.3);
        const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), wn);
        const pos = wp.addScaledVector(wn, r * 0.1);
        dewXforms.push(new THREE.Matrix4().compose(pos, q, V3(r, r * 0.85, r)));
        dewCols.push(baseCol.r, baseCol.g, baseCol.b);
      }
    }
  };
  collectDew(roseProto, HERO_LAYOUT.roses);
  collectDew(lotusProto, allLotusItems);
  collectDew(leafProto, allLeafItems, true);

  const dewGeo = new THREE.SphereGeometry(1, 12, 8);
  const dewMat = new THREE.MeshPhysicalMaterial({
    color: '#1b262b', roughness: 0.05, metalness: 0.0, transparent: true, opacity: 0.36,
    clearcoat: 1.0, clearcoatRoughness: 0.03, specularIntensity: 2.2, ior: 1.333, envMapIntensity: 3.0, depthWrite: false,
  });
  dewMat.userData.envIntensity = 3.0;
  const dewMesh = new THREE.InstancedMesh(dewGeo, dewMat, dewXforms.length);
  for (let i = 0; i < dewXforms.length; i++) dewMesh.setMatrixAt(i, dewXforms[i]);
  dewMesh.instanceMatrix.needsUpdate = true;
  dewMesh.castShadow = false;
  dewMesh.receiveShadow = false;
  dewMesh.frustumCulled = false;
  dewMesh.renderOrder = 8;
  dewMesh.userData.noOcclusion = true;
  dewMesh.name = 'HeroDewDrops';
  group.add(dewMesh);

  const mainRoseM = itemMatrix(HERO_LAYOUT.roses[0]);
  const roseBloomExactV = new THREE.Vector3(...roseProto.bloomLocal).applyMatrix4(mainRoseM);
  const roseDelta = roseBloomExactV.clone().sub(new THREE.Vector3(...ROSE_MACRO.center));
  const roseCamExact = new THREE.Vector3(...ROSE_MACRO.camPos).add(roseDelta);
  const camRight = new THREE.Vector3(ROSE_MACRO.right[0], 0, ROSE_MACRO.right[1]).normalize();
  const camFwd = new THREE.Vector3(ROSE_MACRO.forward[0], 0, ROSE_MACRO.forward[1]).normalize();

  let bestPerch = null;
  let bestScore = -Infinity;
  const toCamHoriz = roseCamExact.clone().sub(roseBloomExactV).setY(0).normalize();
  for (const p of roseProto.perches) {
    const wp = new THREE.Vector3(...p.p).applyMatrix4(mainRoseM);
    const rel = wp.clone().sub(roseBloomExactV);
    const score = (rel.x * camRight.x + rel.z * camRight.z) + (rel.x * toCamHoriz.x + rel.z * toCamHoriz.z) * 0.85 - Math.abs(rel.y) * 0.3;
    if (score > bestScore) {
      bestScore = score;
      bestPerch = { wp, wn: new THREE.Vector3(...p.n).transformDirection(mainRoseM).normalize() };
    }
  }
  const bfForward1 = camFwd.clone().negate().applyAxisAngle(V3(0, 1, 0), -0.38).normalize();
  const bfUp1 = bestPerch.wn.clone().lerp(V3(0, 1, 0), 0.6).normalize();
  const bfScale = 1.34;
  const bfOrigin1 = bestPerch.wp.clone().addScaledVector(bfUp1, 0.022 * bfScale);
  const flyingPos = roseBloomExactV.clone().addScaledVector(camRight, -0.16).add(V3(0, 0.145, 0)).addScaledVector(camFwd, 0.02);

  const bPerchedGeo = buildButterflyProto(0.96);
  const bFlyingGeo = buildButterflyProto(0.48);
  const bMat = petalMat(0.85, 0.55, '#fff2dc', 0.04, 0.56, 0.15);
  bMat.side = THREE.DoubleSide;

  const bf1 = makeInstanced(bPerchedGeo, bMat, [{ matrix: basisFromUpAndForward(bfUp1, bfForward1, bfOrigin1, bfScale) }], { castShadow: true });
  const flyUp = V3(0, 1, 0).lerp(roseCamExact.clone().sub(flyingPos).normalize(), 0.5).normalize();
  const bfFly = makeInstanced(bFlyingGeo, bMat, [{ matrix: basisFromUpAndForward(flyUp, camRight.clone().multiplyScalar(0.7).addScaledVector(camFwd, -0.7), flyingPos, 1.25) }], { castShadow: false });

  const rose2M = itemMatrix(HERO_LAYOUT.roses[1]);
  const p2 = roseProto.perches[Math.floor(roseProto.perches.length / 2)];
  const wp2 = new THREE.Vector3(...p2.p).applyMatrix4(rose2M);
  const wn2 = new THREE.Vector3(...p2.n).transformDirection(rose2M).normalize();
  const bf2Pos = wp2.clone().addScaledVector(wn2, 0.022);
  const bf2 = makeInstanced(bPerchedGeo, bMat, [{ matrix: basisFromUpAndForward(wn2, new THREE.Vector3(-0.4, 0, 0.9), bf2Pos, 1.05) }], { castShadow: true });

  for (const m of [bf1, bfFly, bf2]) {
    const arr = new Float32Array(m.count * 3).fill(1);
    m.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(arr, 3));
  }

  const roseTargetExact = roseBloomExactV.clone().lerp(bfOrigin1, 0.22).toArray();
  const roseFocusPt = roseBloomExactV.clone().lerp(bestPerch.wp, 0.35);
  const roseFocusDist = roseCamExact.distanceTo(roseFocusPt);

  const mainLotusM = itemMatrix(HERO_LAYOUT.lotus[0]);
  const lotusBloomExactV = new THREE.Vector3(...lotusProto.bloomLocal).applyMatrix4(mainLotusM);
  const lotusDelta = lotusBloomExactV.clone().sub(new THREE.Vector3(...LOTUS_MACRO.center));
  const lotusCamExact = new THREE.Vector3(...LOTUS_MACRO.camPos).add(lotusDelta);

  const dfProtos = buildDragonflyProtos();
  const dfBodyMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.36, clearcoat: 1, clearcoatRoughness: 0.12 });
  const dfWingMat = makeDragonflyWingMaterial(skyU);

  const bud0 = HERO_LAYOUT.lotusBuds[0];
  const bud0M = itemMatrix(bud0);
  const budTopP = new THREE.Vector3(...budProto.topLocal).applyMatrix4(bud0M);
  const budUp = V3(0, 1, 0).transformDirection(bud0M);
  const lotusFwd = new THREE.Vector3(lotusCamExact.x - lotusBloomExactV.x, 0, lotusCamExact.z - lotusBloomExactV.z).normalize();
  const dfScale = 0.8;
  const dfM1 = new THREE.Matrix4().fromArray([0.28988621, 0.00000000, -0.74563129, 0.00000000, 0.14813407, 0.78405329, 0.05759150, 0.00000000, 0.73076831, -0.15893547, 0.28410779, 0.00000000, -9.95154660, 0.72135959, 0.89946345, 1.00000000]);
  const dfOrigin1 = new THREE.Vector3(dfM1.elements[12], dfM1.elements[13], dfM1.elements[14]);
  const dfOthers = [dfM1];
  for (let k = 1; k < Math.min(4, HERO_LAYOUT.lotusBuds.length); k++) {
    const bi = HERO_LAYOUT.lotusBuds[k];
    const bm = itemMatrix(bi);
    const tp = new THREE.Vector3(...budProto.topLocal).applyMatrix4(bm);
    const bu = V3(0, 1, 0).transformDirection(bm);
    const fwd = new THREE.Vector3(Math.cos(k * 2.1), 0, Math.sin(k * 2.1));
    dfOthers.push(basisFromUpAndForward(bu, fwd, tp.clone().addScaledVector(bu, 0.02 * 0.64), 0.64));
  }
  const dfItems = dfOthers.map((m) => ({ matrix: m }));
  makeInstanced(dfProtos.bodyGeo, dfBodyMat, dfItems, { castShadow: true });
  const dfWingMesh = new THREE.InstancedMesh(dfProtos.wingGeo, dfWingMat, dfItems.length);
  dfItems.forEach((it, i) => dfWingMesh.setMatrixAt(i, it.matrix));
  dfWingMesh.instanceMatrix.needsUpdate = true;
  dfWingMesh.castShadow = false;
  dfWingMesh.receiveShadow = false;
  dfWingMesh.frustumCulled = false;
  dfWingMesh.renderOrder = 9;
  dfWingMesh.userData.noOcclusion = true;
  dfWingMesh.name = 'HeroDragonflyWings';
  group.add(dfWingMesh);

  const lotusTargetExact = lotusBloomExactV.clone().lerp(dfOrigin1, 0.24).toArray();
  const lotusFocusPt = lotusBloomExactV.clone().lerp(budTopP, 0.35);
  const lotusFocusDist = lotusCamExact.distanceTo(lotusFocusPt);

  const wistMainM = itemMatrix(HERO_LAYOUT.wisteria[1]);
  wistProto.geometry.computeBoundingBox();
  const wistCenterExactV = wistProto.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(wistMainM);
  const wistDelta = wistCenterExactV.clone().sub(new THREE.Vector3(...WISTERIA_MACRO.center));
  const wistCamExact = new THREE.Vector3(...WISTERIA_MACRO.camPos).add(wistDelta);

  const basinLotus0M = itemMatrix(basinHeroLotus[0]);
  const basinBloomExactV = new THREE.Vector3(...lotusProto.bloomLocal).applyMatrix4(basinLotus0M);
  const basinDelta = basinBloomExactV.clone().sub(new THREE.Vector3(...BASIN_MACRO.bloom));
  const basinCamExact = new THREE.Vector3(...BASIN_MACRO.camPos).add(basinDelta);
  const basinFocusDist = basinCamExact.distanceTo(basinBloomExactV) - 0.03;

  return {
    group,
    meshes,
    dewMesh,
    counts: {
      heroRose: HERO_LAYOUT.roses.length,
      heroLotus: allLotusItems.length,
      heroLotusLeaf: allLeafItems.length,
      heroLotusBud: HERO_LAYOUT.lotusBuds.length,
      heroWisteria: HERO_LAYOUT.wisteria.length,
      dewDrops: dewXforms.length,
      butterflies: 3,
      dragonflies: dfItems.length,
    },
    anchors: {
      roseCamExact: roseCamExact.toArray(),
      roseTargetExact,
      roseFocusDist,
      butterflyPos: bfOrigin1.toArray(),
      flyingButterflyPos: flyingPos.toArray(),
      lotusCamExact: lotusCamExact.toArray(),
      lotusTargetExact,
      lotusFocusDist,
      dragonflyPos: dfOrigin1.toArray(),
      wisteriaCamExact: wistCamExact.toArray(),
      wisteriaTargetExact: wistCenterExactV.toArray(),
      basinCamExact: basinCamExact.toArray(),
      basinTargetExact: basinBloomExactV.toArray(),
      basinFocusDist,
      basinCenter: [basinCenterW.x, basinWaterY, basinCenterW.z],
      basinWaterY,
    },
  };
}
