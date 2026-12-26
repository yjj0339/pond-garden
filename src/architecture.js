import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeTube, makeOctaLeaf, ensureOutward } from './geometry.js';
import { mulberry32, clamp, smoothstep, lerp } from './math.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function matAt(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.compose(V3(x, y, z), q, V3(sx, sy, sz));
  return m;
}

export function frameMat(origin, yaw = 0) {
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(origin);
}

export class GeoBucket {
  constructor() {
    this.parts = [];
  }

  add(geo, matrix = null, color = 0xffffff, jitter = 0) {
    let g = geo.clone();
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.uv1) g.deleteAttribute('uv1');
    if (!g.index) g = mergeVertices(g, 1e-4);
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const cols = new Float32Array(count * 3);
    const isFn = typeof color === 'function';
    const cObj = isFn ? null : color instanceof THREE.Color ? color : new THREE.Color(color);
    const tmp = new THREE.Color();
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2];
      if (isFn) {
        color(x, y, z, nx, ny, nz, tmp);
        col.copy(tmp);
      } else {
        const shade = (0.94 + 0.06 * Math.max(0, ny)) * (1 + jitter);
        col.setRGB(cObj.r * shade, cObj.g * shade, cObj.b * shade);
      }
      cols[i * 3] = col.r;
      cols[i * 3 + 1] = col.g;
      cols[i * 3 + 2] = col.b;
    }
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.parts.push(g);
    return this;
  }

  build() {
    if (!this.parts.length) return new THREE.BufferGeometry();
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    merged.computeBoundingSphere();
    return merged;
  }
}

function addBox(b, w, h, d, x, y, z, color, rx = 0, ry = 0, rz = 0, jitter = 0, parentM = null) {
  const g = new THREE.BoxGeometry(w, h, d);
  const m = matAt(x, y, z, rx, ry, rz);
  if (parentM) m.premultiply(parentM);
  b.add(g, m, color, jitter);
  g.dispose();
}

function addCyl(b, rt, rb, h, seg, x, y, z, color, rx = 0, ry = 0, rz = 0, parentM = null) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1);
  const m = matAt(x, y, z, rx, ry, rz);
  if (parentM) m.premultiply(parentM);
  b.add(g, m, color);
  g.dispose();
}

function addTube(b, pts, r0, r1, seg, tseg, color, parentM = null) {
  const g = makeTube(pts, r0, r1, seg, tseg);
  b.add(g, parentM, color);
  g.dispose();
}

function addFlatBar(b, x0, y0, x1, y1, zLocal, thickness, depth, color, parentM) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return;
  const ang = Math.atan2(dy, dx);
  addBox(b, len + thickness * 0.5, thickness, depth, (x0 + x1) * 0.5, (y0 + y1) * 0.5, zLocal, color, 0, 0, ang, 0, parentM);
}

const LATTICE_UNIT = [
  [-1, -0.42, -0.42, -0.42], [-0.42, -1, -0.42, -0.42],
  [1, -0.42, 0.42, -0.42], [0.42, -1, 0.42, -0.42],
  [-1, 0.42, -0.42, 0.42], [-0.42, 1, -0.42, 0.42],
  [1, 0.42, 0.42, 0.42], [0.42, 1, 0.42, 0.42],
  [-0.42, -0.42, -0.42, -0.16], [-0.42, -0.42, -0.16, -0.42],
  [0.42, -0.42, 0.42, -0.16], [0.42, -0.42, 0.16, -0.42],
  [-0.42, 0.42, -0.42, 0.16], [-0.42, 0.42, -0.16, 0.42],
  [0.42, 0.42, 0.42, 0.16], [0.42, 0.42, 0.16, 0.42],
  [-1, 0, -0.72, 0], [0.72, 0, 1, 0], [0, -1, 0, -0.72], [0, 0.72, 0, 1],
];

function addLatticeGrid(woodB, cx, cy, w, h, fz, color, frameT = 0.045, barT = 0.021, parentM) {
  addBox(woodB, w, frameT, 0.065, cx, cy + h * 0.5 - frameT * 0.5, fz, color, 0, 0, 0, 0, parentM);
  addBox(woodB, w, frameT, 0.065, cx, cy - h * 0.5 + frameT * 0.5, fz, color, 0, 0, 0, 0, parentM);
  addBox(woodB, frameT, h - frameT * 2, 0.065, cx - w * 0.5 + frameT * 0.5, cy, fz, color, 0, 0, 0, 0, parentM);
  addBox(woodB, frameT, h - frameT * 2, 0.065, cx + w * 0.5 - frameT * 0.5, cy, fz, color, 0, 0, 0, 0, parentM);
  const insetW = w - frameT * 2.2;
  const insetH = h - frameT * 2.2;
  for (const s of LATTICE_UNIT) {
    addFlatBar(
      woodB,
      cx + s[0] * insetW * 0.5, cy + s[1] * insetH * 0.5,
      cx + s[2] * insetW * 0.5, cy + s[3] * insetH * 0.5,
      fz, barT, 0.045, '#5d3e2c', parentM,
    );
  }
}

export function addLatticeWindow(woodB, stoneB, paperB, centerM, w, h, opts = {}) {
  const frameCol = opts.frameColor || '#4e3325';
  const stoneCol = opts.stoneColor || '#8d897f';
  const zDepth = opts.depth || 0.2;
  const fz = opts.frameZ || 0;

  addBox(stoneB, w + 0.24, 0.12, zDepth + 0.12, 0, h * 0.5 + 0.05, 0, stoneCol, 0, 0, 0, 0, centerM);
  addBox(stoneB, w + 0.24, 0.12, zDepth + 0.12, 0, -h * 0.5 - 0.05, 0, stoneCol, 0, 0, 0, 0, centerM);
  addBox(stoneB, 0.12, h + 0.02, zDepth + 0.12, -w * 0.5 - 0.05, 0, 0, stoneCol, 0, 0, 0, 0, centerM);
  addBox(stoneB, 0.12, h + 0.02, zDepth + 0.12, w * 0.5 + 0.05, 0, 0, stoneCol, 0, 0, 0, 0, centerM);

  addLatticeGrid(woodB, 0, 0, w - 0.08, h - 0.08, fz, frameCol, 0.045, opts.barThickness || 0.021, centerM);

  if (paperB) {
    addBox(paperB, w - 0.08, h - 0.08, 0.025, 0, 0, fz - (opts.paperBack ?? 0.06), opts.paperColor || '#f5deb8', 0, 0, 0, 0, centerM);
  }
}

export function addDoorLeaf(woodB, paperB, centerM, w, h, withPaper = true) {
  const col = '#5a2e24';
  const frameT = 0.055;
  addBox(woodB, w, frameT, 0.07, 0, h * 0.5 - frameT * 0.5, 0, col, 0, 0, 0, 0, centerM);
  addBox(woodB, w, frameT, 0.07, 0, -h * 0.5 + frameT * 0.5, 0, col, 0, 0, 0, 0, centerM);
  addBox(woodB, frameT, h - frameT * 2, 0.07, -w * 0.5 + frameT * 0.5, 0, 0, col, 0, 0, 0, 0, centerM);
  addBox(woodB, frameT, h - frameT * 2, 0.07, w * 0.5 - frameT * 0.5, 0, 0, col, 0, 0, 0, 0, centerM);

  const yMin = -h * 0.5 + frameT;
  const yMax = h * 0.5 - frameT;
  const wIn = w - frameT * 2;
  const skirtH = h * 0.26;
  const skirtY = yMin + skirtH * 0.5;
  addBox(woodB, wIn, skirtH, 0.036, 0, skirtY, -0.004, '#6b3528', 0, 0, 0, 0, centerM);
  addBox(woodB, wIn * 0.78, skirtH * 0.64, 0.018, 0, skirtY, 0.023, '#7a3e2e', 0, 0, 0, 0, centerM);

  const railY = yMin + skirtH + 0.022;
  addBox(woodB, wIn, 0.044, 0.062, 0, railY, 0, col, 0, 0, 0, 0, centerM);
  const gBot = railY + 0.022;
  const gh = yMax - gBot;
  const gy = (yMax + gBot) * 0.5;
  const gw = wIn - 0.012;
  addLatticeGrid(woodB, 0, gy, gw, gh, 0, col, 0.034, 0.018, centerM);
  if (withPaper && paperB) {
    addBox(paperB, gw - 0.01, gh - 0.01, 0.022, 0, gy, -0.056, '#f7e2ba', 0, 0, 0, 0, centerM);
  }
}

export function buildGableRoof(opts) {
  const {
    halfWidthX, halfSpanZ, ridgeY, eaveY, thickness = 0.13,
    power = 1.62, flick = 0.12, cornerLift = 0.22, nu = 40, nv = 20,
    tileColor = '#343b46', ribColor = '#4c5564', ridgeColor = '#2c323b', zCenter = 0,
  } = opts;

  const surfY = (u) => ridgeY - (ridgeY - eaveY) * (1 - Math.pow(1 - Math.min(1, Math.abs(u)), power)) + flick * Math.pow(Math.abs(u), 6);
  const pointAt = (u, v) => {
    const x = (v * 2 - 1) * halfWidthX;
    const z = zCenter + u * halfSpanZ;
    const cu = Math.pow(Math.abs(x / halfWidthX), 6) * Math.pow(Math.abs(u), 4) * cornerLift;
    return [x, surfY(u) + cu, z];
  };

  const positions = [];
  const indices = [];
  const rowSize = nv + 1;
  const layerSize = (nu + 1) * rowSize;
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * 2 - 1;
      for (let j = 0; j <= nv; j++) {
        const p = pointAt(u, j / nv);
        positions.push(p[0], p[1] - layer * thickness, p[2]);
      }
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * rowSize + j;
      const b = a + 1;
      const c = a + rowSize;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
      indices.push(layerSize + a, layerSize + c, layerSize + b, layerSize + b, layerSize + c, layerSize + d);
    }
  }
  const boundary = [];
  for (let j = 0; j < nv; j++) boundary.push([0 * rowSize + j, 0 * rowSize + j + 1]);
  for (let i = 0; i < nu; i++) boundary.push([i * rowSize + nv, (i + 1) * rowSize + nv]);
  for (let j = nv; j > 0; j--) boundary.push([nu * rowSize + j, nu * rowSize + j - 1]);
  for (let i = nu; i > 0; i--) boundary.push([i * rowSize, (i - 1) * rowSize]);
  for (const [a, b] of boundary) {
    indices.push(a, layerSize + a, layerSize + b);
    indices.push(a, layerSize + b, b);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  ensureOutward(geo);

  const out = { slab: geo, ribs: [], ridge: [], colorBase: tileColor };
  for (let x = -halfWidthX + 0.15; x <= halfWidthX - 0.12; x += 0.255) {
    for (const side of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 8; k++) {
        const u = side * (k / 8);
        const t = Math.abs(u);
        const cu = Math.pow(Math.abs(x / halfWidthX), 6) * Math.pow(t, 4) * cornerLift;
        pts.push(V3(x, surfY(u) + cu + 0.032, zCenter + u * halfSpanZ));
      }
      out.ribs.push(makeTube(pts, 0.043, 0.05, 5, 8));
    }
  }

  const eaveFront = [];
  const eaveBack = [];
  for (let j = 0; j <= 24; j++) {
    const pf = pointAt(1, j / 24);
    const pb = pointAt(-1, j / 24);
    eaveFront.push(V3(pf[0], pf[1] - 0.02, pf[2]));
    eaveBack.push(V3(pb[0], pb[1] - 0.02, pb[2]));
  }
  out.ridge.push({ geo: makeTube(eaveFront, 0.055, 0.055, 6, 24), color: ribColor });
  out.ridge.push({ geo: makeTube(eaveBack, 0.055, 0.055, 6, 24), color: ribColor });
  out.ridge.push({ geo: makeTube([V3(-halfWidthX - 0.04, ridgeY + 0.07, zCenter), V3(halfWidthX + 0.04, ridgeY + 0.07, zCenter)], 0.13, 0.13, 8, 4), color: ridgeColor });

  for (const sign of [-1, 1]) {
    const ex = sign * (halfWidthX + 0.02);
    const pts = [
      V3(ex - sign * 0.12, ridgeY + 0.08, zCenter),
      V3(ex, ridgeY + 0.24, zCenter),
      V3(ex - sign * 0.02, ridgeY + 0.46, zCenter),
      V3(ex - sign * 0.15, ridgeY + 0.55, zCenter),
    ];
    out.ridge.push({ geo: makeTube(pts, 0.12, 0.045, 7, 8), color: ridgeColor });
  }
  return out;
}

export function gableSegmentWallGeometry(zMin, zMax, yBase, yAtFn, thickness, steps = 20) {
  const shape = new THREE.Shape();
  const zMid = (zMin + zMax) * 0.5;
  shape.moveTo(-(zMin - zMid), yBase);
  for (let i = 0; i <= steps; i++) {
    const z = zMin + ((zMax - zMin) * i) / steps;
    shape.lineTo(-(z - zMid), yAtFn(z));
  }
  shape.lineTo(-(zMax - zMid), yBase);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -thickness * 0.5);
  g.rotateY(Math.PI / 2);
  g.translate(0, 0, zMid);
  return g;
}

export function buildPolyRoof(opts) {
  const {
    sides = 4, R = 2.8, rHub = 0.24, yTop, eaveY, thickness = 0.11,
    rotationOffset = 0, power = 1.55, flick = 0.16, cornerLift = 0.34, cornerFlare = 0.06,
    nu = 12, nv = 48,
  } = opts;

  const sector = (Math.PI * 2) / sides;
  const halfSec = sector * 0.5;

  const evalPoint = (u, a) => {
    let rel = ((a - rotationOffset) % sector + sector) % sector;
    const b = rel - halfSec;
    const bNorm = Math.abs(b) / halfSec;
    const polyR = R * Math.cos(halfSec) / Math.cos(b);
    const flare = 1 + cornerFlare * Math.pow(u, 3) * Math.pow(bNorm, 2.4);
    const rr = lerp(rHub, polyR * flare, u);
    const y = yTop - (yTop - eaveY) * (1 - Math.pow(1 - u, power)) + flick * Math.pow(u, 6) + cornerLift * Math.pow(u, 4.5) * Math.pow(bNorm, 2.6);
    return [Math.cos(a) * rr, y, Math.sin(a) * rr];
  };

  const positions = [];
  const indices = [];
  const rowSize = nv;
  const layerSize = (nu + 1) * rowSize;
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      for (let j = 0; j < nv; j++) {
        const a = rotationOffset + (j / nv) * Math.PI * 2;
        const p = evalPoint(u, a);
        positions.push(p[0], p[1] - layer * thickness, p[2]);
      }
    }
  }
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const j1 = (j + 1) % nv;
      const a = i * rowSize + j;
      const b = i * rowSize + j1;
      const c = (i + 1) * rowSize + j;
      const d = (i + 1) * rowSize + j1;
      indices.push(a, b, c, b, d, c);
      indices.push(layerSize + a, layerSize + c, layerSize + b, layerSize + b, layerSize + c, layerSize + d);
    }
  }
  for (let j = 0; j < nv; j++) {
    const j1 = (j + 1) % nv;
    const ia = j, ib = j1;
    indices.push(ia, layerSize + ib, ib, ia, layerSize + ia, layerSize + ib);
    const oa = nu * rowSize + j, ob = nu * rowSize + j1;
    indices.push(oa, ob, layerSize + ob, oa, layerSize + ob, layerSize + oa);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  ensureOutward(geo);

  const ribs = [];
  const eaveTrim = [];
  const ribsPerSide = Math.max(4, Math.round((R * sector) / 0.28));
  for (let s = 0; s < sides; s++) {
    const a0 = rotationOffset + s * sector;
    for (let k = 0; k <= ribsPerSide; k++) {
      const isCorner = k === 0;
      if (!isCorner && k % 2 === 1 && sides === 6) continue;
      const a = a0 + (k / ribsPerSide) * sector;
      const pts = [];
      for (let m = 0; m <= 9; m++) {
        const u = (m / 9);
        const p = evalPoint(u, a);
        pts.push(V3(p[0], p[1] + 0.03, p[2]));
      }
      ribs.push(makeTube(pts, isCorner ? 0.075 : 0.042, isCorner ? 0.07 : 0.05, 5, 9));
      if (isCorner) {
        const pEnd = pts[pts.length - 1];
        const tipPts = [
          pts[6].clone(),
          pEnd.clone(),
          V3(pEnd.x * 1.1, pEnd.y + 0.13, pEnd.z * 1.1),
          V3(pEnd.x * 1.14, pEnd.y + 0.28, pEnd.z * 1.14),
        ];
        eaveTrim.push({ geo: makeTube(tipPts, 0.06, 0.026, 6, 8), color: '#2b3038' });
      }
    }
  }

  const hubPts = [];
  for (let j = 0; j <= 32; j++) {
    const a = rotationOffset + (j / 32) * Math.PI * 2;
    const p = evalPoint(0.99, a);
    hubPts.push(V3(p[0], p[1] - 0.01, p[2]));
  }
  for (let j = 0; j < 32; j++) {
    eaveTrim.push({ geo: makeTube([hubPts[j], hubPts[j + 1]], 0.05, 0.05, 5, 1), color: '#47505d' });
  }

  return { slab: geo, ribs, trim: eaveTrim };
}

export function latheMesh(profile, seg = 20) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
}

export function buildScholarRockCluster(seed = 51, scale = 1) {
  const rng = mulberry32(seed);
  const bucket = new GeoBucket();
  const cBase = new THREE.Color('#b9b4a8');
  const cLight = new THREE.Color('#d8d3c7');
  const cDark = new THREE.Color('#64645e');
  const cMoss = new THREE.Color('#6b7a49');

  const blobs = [
    { x: 0, y: 0.95, z: 0, sx: 0.72, sy: 1.15, sz: 0.6, s: seed * 1.3 },
    { x: 0.14, y: 1.92, z: -0.06, sx: 0.52, sy: 0.85, sz: 0.46, s: seed * 2.1 },
    { x: -0.62, y: 0.55, z: 0.24, sx: 0.62, sy: 0.66, sz: 0.55, s: seed * 3.7 },
    { x: 0.68, y: 0.48, z: -0.22, sx: 0.55, sy: 0.58, sz: 0.52, s: seed * 4.9 },
  ];

  for (const b of blobs) {
    const g = new THREE.IcosahedronGeometry(1, 12);
    const pos = g.attributes.position.array;
    const pits = [];
    for (let k = 0; k < 7; k++) {
      const az = rng() * Math.PI * 2;
      const el = (rng() - 0.5) * 2.2;
      pits.push(new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize());
    }
    for (let i = 0; i < pos.length / 3; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      const nx = x, ny = y, nz = z;
      const wx = x + 0.28 * Math.sin(y * 2.9 + b.s) + 0.16 * Math.cos(z * 4.3 - b.s);
      const wy = y + 0.24 * Math.sin(z * 3.1 + b.s * 0.7);
      const wz = z + 0.28 * Math.cos(x * 2.7 - b.s) + 0.15 * Math.sin(y * 4.1);
      let f = 1 + 0.24 * Math.sin(wx * 2.4 + b.s) * Math.cos(wz * 2.2) + 0.15 * Math.sin(wy * 5.1 + wx * 3.3) + 0.08 * Math.cos(wz * 9.5 - wx * 7.1);
      f += 0.09 * Math.abs(Math.sin(Math.atan2(z, x) * 6 + y * 4.5));
      for (const p of pits) {
        const d = nx * p.x + ny * p.y + nz * p.z;
        const q = (d - 0.92) / 0.14;
        if (q > -4 && q < 4) f -= 0.34 * Math.exp(-q * q);
      }
      const waist = 0.82 + 0.24 * Math.pow(Math.sin((ny + 1) * 2.1), 2);
      const k = f * waist;
      pos[i * 3] = x * k * b.sx + b.x;
      pos[i * 3 + 1] = y * k * b.sy + b.y;
      pos[i * 3 + 2] = z * k * b.sz + b.z;
    }
    g.deleteAttribute('normal');
    if (g.attributes.uv) g.deleteAttribute('uv');
    const welded = mergeVertices(g, 1e-4);
    welded.computeVertexNormals();
    const baseMat = new THREE.Matrix4().makeScale(scale, scale, scale);
    bucket.add(welded, baseMat, (lx, ly, lz, n0, ny, n2, out) => {
      const h = ly / scale;
      const shadeNoise = 0.5 + 0.36 * Math.sin(lx * 2.3 + lz * 2.1 + b.s) * Math.cos(ly * 1.9) + 0.14 * Math.sin(lx * 6.3 - lz * 5.7);
      const ao = clamp(0.7 + 0.26 * shadeNoise + 0.16 * ny, 0.36, 1.12);
      out.copy(cBase).multiplyScalar(ao);
      out.lerp(cLight, clamp(ny * 0.28 + (ao - 0.82) * 0.6, 0, 0.36));
      out.lerp(cDark, clamp((0.84 - ao) * 0.55, 0, 0.42));
      if (ny > 0.28) out.lerp(cMoss, smoothstep(0.28, 0.85, ny) * 0.28 * (1 - smoothstep(1.8, 2.8, h)));
      return out;
    });
    welded.dispose();
    g.dispose();
  }
  return bucket;
}

export function addStoneTableSet(stoneB, cx, cy, cz) {
  const tableProfile = [
    [0.0, 0.0], [0.33, 0.0], [0.35, 0.04], [0.29, 0.09], [0.2, 0.16],
    [0.15, 0.3], [0.15, 0.52], [0.21, 0.62], [0.4, 0.68], [0.53, 0.72],
    [0.56, 0.75], [0.56, 0.79], [0.53, 0.81], [0.0, 0.81],
  ];
  const tg = latheMesh(tableProfile, 28);
  stoneB.add(tg, matAt(cx, cy, cz), '#b9b4a7');
  tg.dispose();

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4 + 0.25;
    const sx = cx + Math.cos(a) * 0.95;
    const sz = cz + Math.sin(a) * 0.95;
    const stoolProfile = [
      [0.0, 0.0], [0.17, 0.0], [0.19, 0.035], [0.16, 0.07], [0.21, 0.17],
      [0.23, 0.26], [0.22, 0.35], [0.16, 0.43], [0.19, 0.45], [0.19, 0.48], [0.0, 0.48],
    ];
    const sg = latheMesh(stoolProfile, 20);
    stoneB.add(sg, matAt(sx, cy, sz, 0, a, 0), '#b2ada0');
    sg.dispose();
  }
}

export function addPalaceLantern(woodB, glowB, topPos, size = 1, cordLen = 0.35) {
  const m0 = new THREE.Matrix4().makeTranslation(topPos.x, topPos.y, topPos.z);
  const s = size;
  addCyl(woodB, 0.008 * s, 0.008 * s, cordLen, 5, 0, -cordLen * 0.5, 0, '#3d281e', 0, 0, 0, m0);

  const topY = -cordLen;
  const capProfile = [[0.0, 0.05 * s], [0.11 * s, 0.05 * s], [0.17 * s, 0.015 * s], [0.17 * s, -0.02 * s], [0.13 * s, -0.035 * s], [0.0, -0.035 * s]];
  const capG = latheMesh(capProfile, 16);
  woodB.add(capG, matAt(0, topY, 0, 0, 0, 0).premultiply(new THREE.Matrix4().makeTranslation(topPos.x, topPos.y, topPos.z)), '#3b2520');
  capG.dispose();

  const bodyY = topY - 0.195 * s;
  const bodyProfile = [];
  const bodyPt = (t) => {
    const r = (0.112 + 0.054 * Math.sin(Math.PI * t)) * s;
    const y = (t - 0.5) * 0.32 * s;
    return [r, y];
  };
  bodyProfile.push([0.0, -0.16 * s]);
  for (let i = 0; i <= 12; i++) bodyProfile.push(bodyPt(i / 12));
  bodyProfile.push([0.0, 0.16 * s]);
  const bodyG = latheMesh(bodyProfile, 24);
  const bodyM = new THREE.Matrix4().makeTranslation(topPos.x, topPos.y + bodyY, topPos.z);
  glowB.add(bodyG, bodyM, '#ff5b34');
  bodyG.dispose();

  for (let r = 0; r < 10; r++) {
    const az = (r / 10) * Math.PI * 2;
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const [rr, yy] = bodyPt(k / 10);
      pts.push(V3(Math.cos(az) * (rr + 0.004 * s), bodyY + yy, Math.sin(az) * (rr + 0.004 * s)));
    }
    addTube(woodB, pts, 0.0055 * s, 0.0055 * s, 4, 10, '#6a231c', m0);
  }

  const botY = topY - 0.38 * s;
  const botProfile = [[0.0, 0.025 * s], [0.12 * s, 0.025 * s], [0.12 * s, -0.015 * s], [0.05 * s, -0.04 * s], [0.0, -0.04 * s]];
  const botG = latheMesh(botProfile, 14);
  woodB.add(botG, matAt(0, botY, 0).premultiply(new THREE.Matrix4().makeTranslation(topPos.x, topPos.y, topPos.z)), '#3b2520');
  botG.dispose();

  addCyl(woodB, 0.024 * s, 0.018 * s, 0.05 * s, 8, 0, botY - 0.06 * s, 0, '#c9973f', 0, 0, 0, m0);
  for (let t = 0; t < 8; t++) {
    const az = (t / 8) * Math.PI * 2;
    const tx = Math.cos(az) * 0.012 * s;
    const tz = Math.sin(az) * 0.012 * s;
    addTube(woodB, [V3(tx, botY - 0.08 * s, tz), V3(tx * 1.3, botY - 0.34 * s, tz * 1.3)], 0.006 * s, 0.004 * s, 4, 2, t % 2 ? '#b83224' : '#d9a441', m0);
  }
}

export function addBambooFence(bambooB, ax, az, bx, bz, groundFn, seed = 1) {
  const rng = mulberry32(seed);
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.4) return;
  const n = Math.max(3, Math.floor(len / 0.17));
  const cols = ['#a79d5b', '#b7ab68', '#958f52', '#c2b573'];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = lerp(ax, bx, t);
    const z = lerp(az, bz, t);
    const g = groundFn(x, z);
    const h = 0.82 + rng() * 0.16;
    const tiltX = (rng() - 0.5) * 0.07;
    const tiltZ = (rng() - 0.5) * 0.07;
    addCyl(bambooB, 0.021, 0.026, h, 6, x, g + h * 0.5 - 0.06, z, cols[i % cols.length], tiltX, 0, tiltZ);
    for (const ny of [0.3, 0.62]) {
      addCyl(bambooB, 0.027, 0.027, 0.018, 6, x, g + h * ny - 0.06, z, '#7e7842');
    }
  }
  const dx = (bx - ax) / len;
  const dz = (bz - az) / len;
  const nx = -dz * 0.035;
  const nz = dx * 0.035;
  for (const hh of [0.24, 0.56, 0.76]) {
    const p0 = V3(ax + nx, groundFn(ax, az) + hh, az + nz);
    const p1 = V3(bx + nx, groundFn(bx, bz) + hh, bz + nz);
    addTube(bambooB, [p0, p1], 0.023, 0.023, 6, 4, '#9b9153');
  }
}

export function addFernRosette(plantB, x, y, z, scale, rot) {
  const leaf = makeOctaLeaf({ length: 0.36, width: 0.09, thickness: 0.016, bend: 0.08, cup: 0.16 });
  for (let i = 0; i < 7; i++) {
    const az = rot + (i / 7) * Math.PI * 2;
    const el = -0.25 + (i % 3) * 0.12;
    const m = matAt(x, y, z, 0, az, 0).multiply(matAt(0, 0, 0, el, 0, 0, scale, scale, scale));
    plantB.add(leaf, m, i % 2 ? '#4f8a38' : '#3f762f');
  }
  leaf.dispose();
}
