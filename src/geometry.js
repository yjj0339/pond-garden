import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

export function ensureOutward(geo) {
  const pos = geo.attributes.position.array;
  const idx = geo.index.array;
  let vol = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i] * 3;
    const i1 = idx[i + 1] * 3;
    const i2 = idx[i + 2] * 3;
    a.set(pos[i0], pos[i0 + 1], pos[i0 + 2]);
    b.set(pos[i1], pos[i1 + 1], pos[i1 + 2]);
    c.set(pos[i2], pos[i2 + 1], pos[i2 + 2]);
    vol += a.dot(b.cross(c));
  }
  if (vol < 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const tmp = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
  }
  geo.computeVertexNormals();
  return geo;
}

export function makeBlade(opts = {}) {
  const L = opts.length ?? 0.2;
  const W = opts.width ?? 0.09;
  const T = opts.thickness ?? 0.012;
  const arch = opts.arch ?? 0.03;
  const droop = opts.droop ?? 0.0;
  const cup = opts.cup ?? 0.18;
  const twist = opts.twist ?? 0.0;
  const sides = opts.sides ?? 4;
  const kind = opts.kind ?? 'petal';
  const uRings = opts.rings ?? [0.0, 0.24, 0.52, 0.78, 0.95];
  const ringCount = uRings.length;
  const positions = [];
  const indices = [];

  const centerAt = (u) => {
    const z = u * L;
    const y = arch * Math.sin(Math.PI * Math.pow(u, 0.85)) - droop * u * u;
    return [0, y, z];
  };
  const halfWidthAt = (u) => {
    let p;
    if (kind === 'leaf') {
      p = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.82)), 0.88) * (1 - 0.22 * u);
    } else if (kind === 'strap') {
      p = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.55)), 0.55) * (1 - 0.55 * u * u);
    } else {
      p = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.74)), 0.64);
    }
    return 0.5 * W * Math.max(p, 0.07);
  };

  for (let r = 0; r < ringCount; r++) {
    const u = uRings[r];
    const c = centerAt(u);
    const cPrev = centerAt(Math.max(0, u - 0.02));
    const cNext = centerAt(Math.min(1, u + 0.02));
    let tx = 0;
    let ty = cNext[1] - cPrev[1];
    let tz = cNext[2] - cPrev[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    ty /= tl;
    tz /= tl;
    const bx = 1;
    const by = 0;
    const bz = 0;
    const nx = 0;
    const ny = tz / (Math.hypot(tz, ty) || 1);
    const nz = -ty / (Math.hypot(tz, ty) || 1);
    const hw = halfWidthAt(u);
    const th = T * (1 - 0.55 * u * u) * (kind === 'leaf' ? 1 - 0.3 * u : 1);
    const tw = twist * (u - 0.5);
    const ct = Math.cos(tw);
    const st = Math.sin(tw);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2 + Math.PI / 2;
      const xLocal = Math.cos(a) * hw;
      const vFrac = Math.max(-1, Math.min(1, xLocal / (hw || 1)));
      const cupLift = cup * vFrac * vFrac * hw;
      let yLocal = Math.sin(a) * th * 0.5 + cupLift;
      let xr = xLocal * ct - yLocal * st;
      let yr = xLocal * st + yLocal * ct;
      const px = bx * xr + nx * yr;
      const py = c[1] + by * xr + ny * yr;
      const pz = c[2] + bz * xr + nz * yr;
      positions.push(px, py, pz);
    }
  }

  const tipIdx = positions.length / 3;
  const tipC = centerAt(1);
  positions.push(0, tipC[1], tipC[2]);
  const baseIdx = positions.length / 3;
  const baseC = centerAt(0);
  positions.push(0, baseC[1] - T * 0.15, baseC[2] - L * 0.03);

  for (let r = 0; r < ringCount - 1; r++) {
    const o0 = r * sides;
    const o1 = (r + 1) * sides;
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides;
      indices.push(o0 + s, o1 + s, o1 + s1);
      indices.push(o0 + s, o1 + s1, o0 + s1);
    }
  }
  const lastO = (ringCount - 1) * sides;
  for (let s = 0; s < sides; s++) {
    const s1 = (s + 1) % sides;
    indices.push(lastO + s, tipIdx, lastO + s1);
    indices.push(baseIdx, s, s1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutward(geo);
}

export function makeOctaLeaf(opts = {}) {
  const L = opts.length ?? 0.18;
  const W = opts.width ?? 0.085;
  const T = opts.thickness ?? 0.024;
  const bend = opts.bend ?? 0.02;
  const cup = opts.cup ?? 0.12;
  const zMid = L * 0.45;
  const yMid = bend * 0.35;
  const lift = cup * W * 0.5;
  const positions = [
    0, 0, 0,
    0, bend, L,
    0, yMid + T * 0.5, zMid,
    W * 0.5, yMid + lift, zMid,
    0, yMid - T * 0.5, zMid,
    -W * 0.5, yMid + lift, zMid,
  ];
  const indices = [];
  for (let i = 0; i < 4; i++) {
    const a = 2 + i;
    const b = 2 + ((i + 1) % 4);
    indices.push(0, a, b);
    indices.push(1, b, a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutward(geo);
}

export function makeTube(points, r0, r1, radialSegs = 7, tubularSegs = 10) {
  const curve = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3(points);
  const positions = [];
  const indices = [];
  const prevN = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i <= tubularSegs; i++) {
    const u = i / tubularSegs;
    const p = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    const n = prevN.clone().addScaledVector(t, -prevN.dot(t));
    if (n.lengthSq() < 1e-6) n.set(0, 0, 1).addScaledVector(t, -t.z);
    n.normalize();
    prevN.copy(n);
    const b = new THREE.Vector3().crossVectors(t, n).normalize();
    const r = r0 + (r1 - r0) * Math.pow(u, 0.85);
    for (let s = 0; s < radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      positions.push(p.x + (n.x * ca + b.x * sa) * r, p.y + (n.y * ca + b.y * sa) * r, p.z + (n.z * ca + b.z * sa) * r);
    }
  }
  for (let i = 0; i < tubularSegs; i++) {
    const o0 = i * radialSegs;
    const o1 = (i + 1) * radialSegs;
    for (let s = 0; s < radialSegs; s++) {
      const s1 = (s + 1) % radialSegs;
      indices.push(o0 + s, o1 + s, o1 + s1);
      indices.push(o0 + s, o1 + s1, o0 + s1);
    }
  }
  const topC = positions.length / 3;
  const endP = curve.getPointAt(1);
  positions.push(endP.x, endP.y, endP.z);
  const botC = positions.length / 3;
  const startP = curve.getPointAt(0);
  positions.push(startP.x, startP.y, startP.z);
  const lastO = tubularSegs * radialSegs;
  for (let s = 0; s < radialSegs; s++) {
    const s1 = (s + 1) % radialSegs;
    indices.push(lastO + s, topC, lastO + s1);
    indices.push(botC, s, s1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutward(geo);
}

export function makeStarFlower(opts = {}) {
  const petals = opts.petals ?? 5;
  const R = opts.radius ?? 0.05;
  const inner = opts.innerRatio ?? 0.44;
  const T = opts.thickness ?? 0.01;
  const cup = opts.cup ?? 0.28;
  const n = petals * 2;
  const positions = [];
  const indices = [];
  for (let i = 0; i < n; i++) {
    const isTip = i % 2 === 0;
    const a = (i / n) * Math.PI * 2;
    const r = isTip ? R : R * inner;
    const y = isTip ? cup * R * 0.25 : cup * R;
    positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
  }
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    positions.push(positions[i3], positions[i3 + 1] - T, positions[i3 + 2]);
  }
  const topC = positions.length / 3;
  positions.push(0, cup * R * 1.35, 0);
  const botC = positions.length / 3;
  positions.push(0, -T * 1.4, 0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    indices.push(i, j, topC);
    indices.push(n + j, n + i, botC);
    indices.push(i, n + i, n + j);
    indices.push(i, n + j, j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutward(geo);
}

export function makeEllipsoid(rx, ry, rz, wSeg = 8, hSeg = 5) {
  const geo = new THREE.SphereGeometry(1, wSeg, hSeg);
  geo.scale(rx, ry, rz);
  return geo;
}

export function makeThickGrid(samplePoint, nu, nv, thickness) {
  const positions = [];
  const indices = [];
  const rowSize = nu + 1;
  const layerSize = (nv + 1) * rowSize;
  for (let layer = 0; layer < 2; layer++) {
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const v = j / nv;
        const p = samplePoint(u, v);
        positions.push(p[0], p[1] - layer * thickness, p[2]);
      }
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * rowSize + i;
      const b = a + 1;
      const c = a + rowSize;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
      indices.push(layerSize + a, layerSize + b, layerSize + c, layerSize + b, layerSize + d, layerSize + c);
    }
  }
  const boundary = [];
  for (let i = 0; i < nu; i++) boundary.push(i);
  for (let j = 0; j < nv; j++) boundary.push(j * rowSize + nu);
  for (let i = nu; i > 0; i--) boundary.push(nv * rowSize + i);
  for (let j = nv; j > 0; j--) boundary.push(j * rowSize);
  for (let k = 0; k < boundary.length; k++) {
    const a = boundary[k];
    const b = boundary[(k + 1) % boundary.length];
    indices.push(a, layerSize + a, layerSize + b);
    indices.push(a, layerSize + b, b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  return ensureOutward(geo);
}

export function makeLilyPad(opts = {}) {
  const R = opts.radius ?? 0.34;
  const notch = opts.notch ?? 0.42;
  const T = opts.thickness ?? 0.018;
  const lift = opts.lift ?? 0.028;
  const startA = notch * 0.5;
  const spanA = Math.PI * 2 - notch;
  return makeThickGrid((u, v) => {
    const rf = 0.012 + 0.988 * u;
    const a = startA + v * spanA;
    const rr = R * rf * (1 + 0.035 * Math.sin(a * 3 + 0.7));
    return [Math.cos(a) * rr, lift * Math.pow(rf, 2.5), Math.sin(a) * rr];
  }, 3, 22, T);
}

export function matCompose(pos, rotEuler, scale = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(rotEuler instanceof THREE.Euler ? rotEuler : new THREE.Euler(rotEuler[0] || 0, rotEuler[1] || 0, rotEuler[2] || 0));
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
  m.compose(pos, q, s);
  return m;
}

export function frameMatrix(origin, dirForward, dirUp, scale = 1) {
  const zAxis = dirForward.clone().normalize();
  const xAxis = new THREE.Vector3().crossVectors(dirUp, zAxis).normalize();
  if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0);
  const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
  const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
  m.setPosition(origin);
  if (scale !== 1) {
    const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
    m.multiply(new THREE.Matrix4().makeScale(s.x, s.y, s.z));
  }
  return m;
}

export class PartCollector {
  constructor() {
    this.parts = [];
  }

  add(geo, matrix = null, color = 0xffffff, tint = 0, sway = 0) {
    let g = geo.index ? geo.clone() : mergeVertices(geo, 1e-4);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const count = g.attributes.position.count;
    const pos = g.attributes.position.array;
    const nor = g.attributes.normal.array;
    const cols = new Float32Array(count * 3);
    const tints = new Float32Array(count);
    const sways = new Float32Array(count);
    const cObj = color instanceof THREE.Color ? color : new THREE.Color(color);
    const tmp = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      const shade = 0.9 + 0.1 * Math.max(0, nor[i * 3 + 1]);
      if (typeof color === 'function') {
        const r = color(x, y, z, nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2], tmp);
        cols[i * 3] = r.r;
        cols[i * 3 + 1] = r.g;
        cols[i * 3 + 2] = r.b;
      } else {
        cols[i * 3] = cObj.r * shade;
        cols[i * 3 + 1] = cObj.g * shade;
        cols[i * 3 + 2] = cObj.b * shade;
      }
      tints[i] = typeof tint === 'function' ? tint(x, y, z) : tint;
      sways[i] = typeof sway === 'function' ? sway(x, y, z) : sway;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(tints, 1));
    g.setAttribute('sway', new THREE.BufferAttribute(sways, 1));
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.tangent) g.deleteAttribute('tangent');
    g.morphAttributes = {};
    this.parts.push(g);
    return this;
  }

  build() {
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    merged.computeBoundingSphere();
    return merged;
  }
}
