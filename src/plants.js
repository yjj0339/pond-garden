import * as THREE from 'three';
import { makeBlade, makeOctaLeaf, makeTube, makeStarFlower, makeEllipsoid, makeLilyPad, PartCollector, frameMatrix } from './geometry.js';
import { mulberry32, clamp } from './math.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const EUL = (x, y, z, order = 'YXZ') => new THREE.Euler(x, y, z, order);

function localMat(pos, rx, ry, rz, scale = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(EUL(rx, ry, rz));
  const s = typeof scale === 'number' ? V3(scale, scale, scale) : V3(scale[0], scale[1], scale[2]);
  m.compose(pos, q, s);
  return m;
}

export function petalMat(center, az, el, scale = 1) {
  const ce = Math.cos(el);
  const se = Math.sin(el);
  const dirF = V3(Math.sin(az) * ce, se, Math.cos(az) * ce);
  const dirU = V3(-Math.sin(az) * se, ce, -Math.cos(az) * se);
  return frameMatrix(center, dirF, dirU, scale);
}

const GREEN_STEM = '#4b8736';
const GREEN_LEAF = '#4a8b35';
const GREEN_LEAF_DARK = '#34702b';
const GREEN_LEAF_LIGHT = '#62a444';
const GOLD = '#f2b428';

function tintShadeAt(L) {
  return (x, y, z, nx, ny, nz, tmp) => {
    const t = clamp(z / L, 0, 1);
    const k = 0.8 + 0.26 * Math.sin(t * Math.PI * 0.78);
    return tmp.setRGB(k, k, k);
  };
}

export function buildRose() {
  const c = new PartCollector();
  const rng = mulberry32(101);
  const H = 0.58;
  const top = V3(0.03, H, 0.02);
  c.add(makeTube([V3(0, 0, 0), V3(0.01, H * 0.45, 0.0), V3(0.02, H * 0.8, 0.015), top], 0.017, 0.011, 5, 5), null, GREEN_STEM, 0, (x, y) => 0.035 * Math.pow(clamp(y / H, 0, 1), 1.6));
  c.add(makeEllipsoid(0.036, 0.032, 0.036, 7, 4), localMat(top, 0, 0, 0), GREEN_LEAF_DARK, 0, 0.035);

  const layerSpecs = [
    { n: 5, el: 0.24, L: 0.185, W: 0.18, cup: 0.2, arch: 0.04, droop: 0.032, up: 0.0, off: 0.022, rings: [0, 0.32, 0.68, 0.95] },
    { n: 5, el: 0.6, L: 0.168, W: 0.164, cup: 0.3, arch: 0.032, droop: 0.01, up: 0.018, off: 0.014, rings: [0, 0.32, 0.68, 0.95] },
    { n: 5, el: 1.0, L: 0.132, W: 0.126, cup: 0.38, arch: 0.02, droop: -0.012, up: 0.032, off: 0.008, rings: [0, 0.44, 0.95] },
    { n: 4, el: 1.34, L: 0.09, W: 0.084, cup: 0.44, arch: 0.012, droop: -0.018, up: 0.042, off: 0.004, rings: [0, 0.44, 0.95] },
  ];
  layerSpecs.forEach((sp, li) => {
    const geo = makeBlade({ length: sp.L, width: sp.W, thickness: 0.015, arch: sp.arch, droop: sp.droop, cup: sp.cup, rings: sp.rings, sides: 6 });
    for (let i = 0; i < sp.n; i++) {
      const az = (i / sp.n) * Math.PI * 2 + li * 0.62 + rng() * 0.12;
      const m = petalMat(V3(top.x + Math.sin(az) * sp.off, top.y + sp.up, top.z + Math.cos(az) * sp.off), az, sp.el);
      c.add(geo, m, tintShadeAt(sp.L), 1, 0.035);
    }
  });
  c.add(makeEllipsoid(0.024, 0.022, 0.024, 7, 4), localMat(V3(top.x, top.y + 0.038, top.z), 0, 0, 0), GOLD, 0, 0.035);

  const lowLeaf = makeOctaLeaf({ length: 0.2, width: 0.11, thickness: 0.024, bend: 0.025, cup: 0.12 });
  for (let i = 0; i < 14; i++) {
    const az = i * 2.39996;
    const y = 0.06 + (i % 5) * 0.065;
    const p = V3(Math.sin(az) * 0.045, y, Math.cos(az) * 0.045);
    c.add(lowLeaf, petalMat(p, az, 0.32 - (i % 4) * 0.1, 0.9 + rng() * 0.25), i % 3 ? GREEN_LEAF : GREEN_LEAF_DARK, 0, 0.02 + 0.015 * (y / H));
  }
  return { geometry: c.build(), height: H + 0.12, radius: 0.32, castShadow: true, reflect: true };
}

export function buildTulip() {
  const c = new PartCollector();
  const H = 0.56;
  const top = V3(0.015, H, 0.01);
  c.add(makeTube([V3(0, 0, 0), V3(0.005, H * 0.5, 0.005), top], 0.013, 0.009, 5, 4), null, '#548f3e', 0, (x, y) => 0.05 * Math.pow(clamp(y / H, 0, 1), 1.5));

  const outerGeo = makeBlade({ length: 0.215, width: 0.152, thickness: 0.015, arch: 0.026, droop: -0.036, cup: 0.3, rings: [0, 0.3, 0.64, 0.95], sides: 6 });
  const innerGeo = makeBlade({ length: 0.2, width: 0.144, thickness: 0.015, arch: 0.022, droop: -0.04, cup: 0.32, rings: [0, 0.3, 0.64, 0.95], sides: 6 });
  for (let i = 0; i < 3; i++) c.add(outerGeo, petalMat(top, (i / 3) * Math.PI * 2, 0.98), tintShadeAt(0.215), 1, 0.05);
  for (let i = 0; i < 3; i++) c.add(innerGeo, petalMat(V3(top.x, top.y + 0.01, top.z), (i / 3) * Math.PI * 2 + Math.PI / 3, 1.2), tintShadeAt(0.2), 1, 0.05);
  c.add(makeEllipsoid(0.026, 0.02, 0.026, 6, 4), localMat(V3(top.x, top.y + 0.02, top.z), 0, 0, 0), '#5a3a1e', 0, 0.05);

  const leafGeo = makeBlade({ length: 0.38, width: 0.072, thickness: 0.01, arch: 0.07, droop: 0.11, cup: 0.22, kind: 'strap', rings: [0, 0.45, 0.92] });
  for (let i = 0; i < 5; i++) {
    const az = i * 1.28 + 0.4;
    const h = 0.01 + (i % 3) * 0.035;
    const sc = 0.88 + (i % 3) * 0.1;
    c.add(leafGeo, petalMat(V3(Math.sin(az) * 0.014, h, Math.cos(az) * 0.014), az, 1.12 + (i % 2) * 0.08, sc), (x, y, z, nx, ny, nz, tmp) => tmp.set('#63a05a').multiplyScalar(0.8 + 0.32 * clamp(y / 0.4, 0, 1)), 0, (x, y) => 0.02 + 0.03 * clamp(y / H, 0, 1));
  }
  return { geometry: c.build(), height: H + 0.2, radius: 0.19, castShadow: false, reflect: true };
}

export function buildCosmos() {
  const c = new PartCollector();
  const H = 0.5;
  const top = V3(-0.02, H, 0.025);
  c.add(makeTube([V3(0, 0, 0), V3(-0.008, H * 0.5, 0.01), top], 0.01, 0.007, 5, 4), null, '#4d8a3a', 0, (x, y) => 0.045 * Math.pow(clamp(y / H, 0, 1), 1.5));

  const rayGeo = makeBlade({ length: 0.125, width: 0.07, thickness: 0.011, arch: 0.016, droop: 0.005, cup: 0.16, rings: [0, 0.44, 0.93], sides: 6 });
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2;
    c.add(rayGeo, petalMat(top, az, 0.2 + (i % 2) * 0.05, 0.95 + (i % 3) * 0.05), tintShadeAt(0.125), 1, 0.045);
  }
  c.add(makeEllipsoid(0.038, 0.026, 0.038, 8, 4), localMat(V3(top.x, top.y + 0.006, top.z), 0, 0, 0), (x, y, z, nx, ny, nz, tmp) => {
    const rr = Math.hypot(x - top.x, z - top.z) / 0.038;
    return tmp.set(rr > 0.76 ? '#ffd23f' : '#d98a12');
  }, 0, 0.045);

  const leafGeo = makeOctaLeaf({ length: 0.12, width: 0.042, thickness: 0.012, bend: 0.02 });
  for (let k = 0; k < 2; k++) {
    const y0 = 0.14 + k * 0.13;
    const az0 = k * 2.8 + 0.7;
    for (let j = 0; j < 3; j++) c.add(leafGeo, petalMat(V3(0, y0, 0), az0 + (j - 1) * 0.55, 0.35, 1), GREEN_LEAF, 0, 0.025);
  }
  return { geometry: c.build(), height: H + 0.1, radius: 0.2, castShadow: false, reflect: true };
}

export function buildSpire() {
  const c = new PartCollector();
  const H = 1.1;
  c.add(makeTube([V3(0, 0, 0), V3(0.01, H * 0.5, 0), V3(0.02, H, 0.01)], 0.013, 0.003, 5, 5), null, '#477f37', 0, (x, y) => 0.055 * Math.pow(clamp(y / H, 0, 1), 1.6));

  const floret = makeStarFlower({ petals: 5, radius: 0.06, innerRatio: 0.46, thickness: 0.016, cup: 0.52 });
  const upAxis = V3(0, 1, 0);
  for (let i = 0; i < 16; i++) {
    const t = i / 16;
    const y = 0.38 + t * (H - 0.43);
    const az = i * 2.39996;
    const s = 1.08 - 0.5 * t;
    const rOut = 0.012 + 0.028 * (1 - t);
    const p = V3(Math.sin(az) * rOut, y, Math.cos(az) * rOut);
    const normalDir = V3(Math.sin(az), 0.5 + 0.5 * t, Math.cos(az)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(upAxis, normalDir);
    c.add(floret, new THREE.Matrix4().compose(p, q, V3(s, s, s)), tintShadeAt(0.06), 1, 0.055 * Math.pow(y / H, 1.4));
  }
  c.add(makeEllipsoid(0.018, 0.03, 0.018, 6, 4), localMat(V3(0.02, H + 0.01, 0.01), 0, 0, 0), (x, y, z, nx, ny, nz, tmp) => tmp.setRGB(1.05, 1.05, 1.05), 1, 0.055);

  const leafGeo = makeBlade({ length: 0.22, width: 0.048, thickness: 0.009, arch: 0.04, droop: 0.06, kind: 'leaf', rings: [0, 0.5] });
  for (let i = 0; i < 4; i++) {
    const az = i * 1.65 + 0.3;
    c.add(leafGeo, petalMat(V3(0, 0.04 + i * 0.08, 0), az, 0.98 - i * 0.1), GREEN_LEAF_DARK, 0, 0.015);
  }
  return { geometry: c.build(), height: H + 0.05, radius: 0.13, castShadow: true, reflect: true };
}

export function buildShrub(flowering = true) {
  const c = new PartCollector();
  const rng = mulberry32(flowering ? 311 : 313);
  const leafGeo = makeBlade({ length: 0.2, width: 0.108, thickness: 0.013, arch: 0.026, droop: 0.04, cup: 0.18, kind: 'leaf', rings: [0, 0.5] });
  for (let i = 0; i < 40; i++) {
    const shell = i < 14 ? 0 : 1;
    const idx = shell === 0 ? i : i - 14;
    const az = i * 2.39996 + shell * 0.6;
    const polar = shell === 0 ? 0.35 + 0.5 * (idx / 14) : 0.45 + 0.95 * (idx / 26);
    const rDir = Math.sin(polar);
    const yDir = Math.cos(polar);
    const rad = shell === 0 ? 0.24 : 0.35;
    const p = V3(Math.cos(az) * rad * rDir, 0.28 + 0.3 * yDir, Math.sin(az) * rad * rDir);
    const el = Math.asin(clamp(yDir, -0.85, 1)) * 0.65 - 0.05;
    const col = i % 4 === 0 ? GREEN_LEAF_LIGHT : i % 3 === 0 ? GREEN_LEAF_DARK : GREEN_LEAF;
    c.add(leafGeo, petalMat(p, Math.PI / 2 - az, el, 0.95 + rng() * 0.3), col, 0, 0.016);
  }

  if (flowering) {
    const floret = makeStarFlower({ petals: 4, radius: 0.075, innerRatio: 0.5, thickness: 0.014, cup: 0.3 });
    const upAxis = V3(0, 1, 0);
    const heads = [V3(0, 0.67, 0.03), V3(0.25, 0.55, 0.12), V3(-0.23, 0.56, -0.13), V3(0.05, 0.53, -0.25), V3(-0.15, 0.53, 0.24)];
    for (let h = 0; h < heads.length; h++) {
      const hc = heads[h];
      for (let k = 0; k < 9; k++) {
        let dir;
        if (k === 0) dir = V3(0, 1, 0);
        else if (k <= 5) {
          const az = ((k - 1) / 5) * Math.PI * 2 + h * 0.7;
          dir = V3(Math.cos(az) * 0.8, 0.6, Math.sin(az) * 0.8).normalize();
        } else {
          const az = ((k - 6) / 3) * Math.PI * 2 + h * 1.1 + 0.4;
          dir = V3(Math.cos(az) * 0.96, 0.28, Math.sin(az) * 0.96).normalize();
        }
        const p = hc.clone().add(dir.clone().multiplyScalar(0.072));
        const q = new THREE.Quaternion().setFromUnitVectors(upAxis, dir);
        c.add(floret, new THREE.Matrix4().compose(p, q, V3(1, 1, 1)), tintShadeAt(0.06), 1, 0.016);
      }
    }
  }
  return { geometry: c.build(), height: flowering ? 0.76 : 0.66, radius: 0.48, castShadow: true, reflect: true };
}

export function buildGrassTuft() {
  const c = new PartCollector();
  const rng = mulberry32(77);
  const blades = 6;
  for (let i = 0; i < blades; i++) {
    const L = 0.28 + rng() * 0.22;
    const g = makeBlade({ length: L, width: 0.026, thickness: 0.006, arch: 0.05, droop: 0.12 + rng() * 0.08, kind: 'strap', rings: [0, 0.55], sides: 3, cup: 0.1 });
    const az = (i / blades) * Math.PI * 2 + rng() * 0.5;
    c.add(g, petalMat(V3(Math.cos(az) * 0.025, 0, Math.sin(az) * 0.025), Math.PI / 2 - az, 1.05 - rng() * 0.25), (x, y, z, nx, ny, nz, tmp) => {
      const k = 0.62 + 0.48 * clamp(y / (L * 0.9), 0, 1);
      return tmp.set('#4f9237').multiplyScalar(k);
    }, 0, (x, y) => 0.075 * Math.pow(clamp(y / (L * 0.85), 0, 1.4), 1.4));
  }
  return { geometry: c.build(), height: 0.42, radius: 0.2, castShadow: false, reflect: false };
}

export function buildGroundcover() {
  const c = new PartCollector();
  const rng = mulberry32(612);
  const leafGeo = makeOctaLeaf({ length: 0.17, width: 0.105, thickness: 0.022, bend: 0.02, cup: 0.1 });
  for (let i = 0; i < 8; i++) {
    const az = (i / 8) * Math.PI * 2 + rng() * 0.3;
    c.add(leafGeo, petalMat(V3(Math.sin(az) * 0.03, 0.01, Math.cos(az) * 0.03), Math.PI / 2 - az, 0.28 + (i % 2) * 0.15, 0.85 + rng() * 0.35), i % 2 ? '#4d8c38' : '#3e7a2e', 0, 0.012);
  }
  return { geometry: c.build(), height: 0.13, radius: 0.18, castShadow: false, reflect: false };
}

export function buildLilyPadCluster() {
  const c = new PartCollector();
  const pad = makeLilyPad({ radius: 0.34, notch: 0.46, thickness: 0.018, lift: 0.024 });
  c.add(pad, localMat(V3(0, 0, 0), 0, 0, 0), (x, y, z, nx, ny, nz, tmp) => {
    if (ny < 0.2) return tmp.set('#2d5a27');
    const a = Math.atan2(z, x);
    const vein = Math.pow(Math.abs(Math.cos(a * 11)), 24) * 0.14;
    const rr = Math.hypot(x, z) / 0.34;
    return tmp.set('#3f8a3c').multiplyScalar(0.88 + vein - 0.12 * rr + 0.1 * (ny - 0.8));
  }, 0, 0);
  return { geometry: c.build(), height: 0.03, radius: 0.36, castShadow: false, reflect: true, padRadius: 0.34 };
}

export function buildLotus() {
  const c = new PartCollector();
  const H = 0.34;
  c.add(makeTube([V3(0, -0.5, 0), V3(0.01, -0.1, 0), V3(0, H, 0)], 0.015, 0.012, 6, 4), null, '#4c7d3a', 0, (x, y) => 0.02 * clamp((y + 0.2) / 0.5, 0, 1));
  const outer = makeBlade({ length: 0.162, width: 0.096, thickness: 0.014, arch: 0.026, droop: 0.012, cup: 0.36, kind: 'petal', rings: [0, 0.44, 0.94], sides: 6 });
  const inner = makeBlade({ length: 0.13, width: 0.076, thickness: 0.012, arch: 0.02, droop: -0.012, cup: 0.38, kind: 'petal', rings: [0, 0.44, 0.94], sides: 6 });
  const top = V3(0, H, 0);
  for (let i = 0; i < 8; i++) {
    c.add(outer, petalMat(top, (i / 8) * Math.PI * 2, 0.52), (x, y, z, nx, ny, nz, tmp) => {
      const t = clamp(z / 0.175, 0, 1);
      return tmp.setRGB(1.2 - 0.24 * (1 - t), 1.06 - 0.25 * t, 1.12 - 0.1 * t);
    }, 1, 0.02);
  }
  for (let i = 0; i < 8; i++) {
    c.add(outer, petalMat(V3(0, H + 0.012, 0), (i / 8) * Math.PI * 2 + 0.39, 0.92, 0.88), (x, y, z, nx, ny, nz, tmp) => tmp.setRGB(1.12, 0.96, 1.0), 1, 0.02);
  }
  for (let i = 0; i < 6; i++) {
    c.add(inner, petalMat(V3(0, H + 0.022, 0), (i / 6) * Math.PI * 2 + 0.2, 1.24), (x, y, z, nx, ny, nz, tmp) => tmp.setRGB(1.1, 1.0, 1.02), 1, 0.02);
  }
  const pod = new THREE.CylinderGeometry(0.036, 0.018, 0.045, 10);
  c.add(pod, localMat(V3(0, H + 0.034, 0), 0, 0, 0), '#b9c94b', 0, 0.02);
  const stamen = new THREE.SphereGeometry(0.006, 5, 4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    c.add(stamen, localMat(V3(Math.cos(a) * 0.042, H + 0.032, Math.sin(a) * 0.042), 0, 0, 0), GOLD, 0, 0.02);
  }
  return { geometry: c.build(), height: H + 0.2, radius: 0.19, castShadow: false, reflect: true };
}

export function buildLotusLeaf() {
  const c = new PartCollector();
  c.add(makeTube([V3(0, -0.6, 0), V3(0.03, -0.15, 0.01), V3(0.05, 0.3, 0)], 0.013, 0.01, 5, 4), null, '#527f3f', 0, (x, y) => 0.02 * clamp((y + 0.4) / 0.7, 0, 1));
  const pad = makeLilyPad({ radius: 0.28, notch: 0.06, thickness: 0.014, lift: 0.038 });
  c.add(pad, localMat(V3(0.05, 0.31, 0), 0.04, 0, -0.03), (x, y, z, nx, ny, nz, tmp) => {
    const a = Math.atan2(z, x);
    const vein = Math.pow(Math.abs(Math.cos(a * 13)), 20) * 0.16;
    return tmp.set('#558f44').multiplyScalar(0.95 + vein);
  }, 0, 0.02);
  return { geometry: c.build(), height: 0.34, radius: 0.3, castShadow: false, reflect: true };
}

export function buildLotusBud() {
  const c = new PartCollector();
  const H = 0.48;
  c.add(makeTube([V3(0, -0.5, 0), V3(-0.02, 0, 0), V3(0, H, 0)], 0.012, 0.009, 5, 4), null, '#4c7d3a', 0, 0.02);
  const bud = new THREE.SphereGeometry(1, 15, 10);
  const pos = bud.attributes.position.array;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i];
    const y = pos[i + 1];
    const z = pos[i + 2];
    const a = Math.atan2(z, x);
    const k = 1 + 0.07 * Math.cos(a * 5);
    pos[i] = x * 0.042 * k;
    pos[i + 1] = y * 0.082 + H + 0.065;
    pos[i + 2] = z * 0.042 * k;
  }
  bud.computeVertexNormals();
  c.add(bud, null, (x, y, z, nx, ny, nz, tmp) => {
    const t = clamp((y - H) / 0.16, 0, 1);
    return tmp.setRGB(0.85 + 0.2 * t, 0.9 + 0.1 * t, 0.95);
  }, 1, 0.025);
  return { geometry: c.build(), height: H + 0.15, radius: 0.06, castShadow: false, reflect: true };
}

export function buildReed() {
  const c = new PartCollector();
  const leafGeo = makeBlade({ length: 1.35, width: 0.044, thickness: 0.008, arch: 0.1, droop: 0.32, kind: 'strap', rings: [0, 0.34, 0.94] });
  for (let i = 0; i < 6; i++) {
    const az = (i / 6) * Math.PI * 2 + 0.3;
    c.add(leafGeo, petalMat(V3(Math.cos(az) * 0.04, 0, Math.sin(az) * 0.04), Math.PI / 2 - az, 1.18 - (i % 3) * 0.12, 0.85 + (i % 3) * 0.12), (x, y, z, nx, ny, nz, tmp) => tmp.set('#59893e').multiplyScalar(0.85 + 0.2 * clamp(y, 0, 1)), 0, (x, y) => 0.075 * Math.pow(clamp(y / 1.3, 0, 1), 1.4));
  }
  const stalks = [[0.02, 0.02, 1.55], [-0.09, 0.08, 1.32]];
  for (const [sx, sz, h] of stalks) {
    c.add(makeTube([V3(sx, 0, sz), V3(sx * 1.4, h * 0.6, sz * 1.4), V3(sx * 1.8, h, sz * 1.8)], 0.011, 0.006, 5, 4), null, '#5a843b', 0, (x, y) => 0.06 * Math.pow(clamp(y / h, 0, 1), 1.5));
    const tipX = sx * 1.7;
    const tipZ = sz * 1.7;
    const cyl = new THREE.CylinderGeometry(0.021, 0.021, 0.23, 7, 2);
    c.add(cyl, localMat(V3(tipX, h - 0.12, tipZ), 0.04, 0, -0.03), '#6e4629', 0, 0.055);
    c.add(makeTube([V3(tipX, h + 0.01, tipZ), V3(tipX, h + 0.09, tipZ)], 0.004, 0.001, 4, 2), null, '#8b7446', 0, 0.06);
  }
  return { geometry: c.build(), height: 1.6, radius: 0.4, castShadow: true, reflect: true };
}

export function buildFlowerSpray(flowerCount = 5) {
  const c = new PartCollector();
  const rng = mulberry32(911);
  const leafGeo = makeOctaLeaf({ length: 0.24, width: 0.11, thickness: 0.026, bend: 0.028, cup: 0.12 });
  const floretGeo = makeStarFlower({ petals: 5, radius: 0.128, innerRatio: 0.5, thickness: 0.016, cup: 0.3 });
  const greens = ['#3d7a30', '#4b8a38', '#326b2b'];
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * Math.PI * 2 + rng() * 0.4;
    const el = -0.3 + rng() * 1.4;
    const rOff = 0.05 + rng() * 0.12;
    const p = V3(Math.cos(az) * rOff, (rng() - 0.5) * 0.18, Math.sin(az) * rOff);
    c.add(leafGeo, petalMat(p, Math.PI / 2 - az, el, 0.9 + rng() * 0.3), greens[i % 3], 0, 0.022);
  }
  for (let f = 0; f < flowerCount; f++) {
    const az = f * 2.39996 + rng() * 0.5;
    const rr = f === 0 ? 0.04 : 0.16 + rng() * 0.08;
    const p = V3(Math.cos(az) * rr, 0.08 + rng() * 0.12 - rr * 0.2, Math.sin(az) * rr);
    c.add(floretGeo, localMat(p, (rng() - 0.5) * 0.9, rng() * Math.PI * 2, (rng() - 0.5) * 0.9, 0.92 + rng() * 0.28), (x, y, z, nx, ny, nz, tmp) => tmp.setRGB(1.05, 1.05, 1.05), 1, 0.022);
  }
  return c.build();
}

export function buildLeafSpray() {
  const c = new PartCollector();
  const rng = mulberry32(927);
  const leafGeo = makeOctaLeaf({ length: 0.28, width: 0.135, thickness: 0.032, bend: 0.035, cup: 0.14 });
  const greens = ['#3d7c31', '#4c8d3a', '#336d2c', '#579a40'];
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2 + rng() * 0.4;
    const el = -0.35 + (i / 12) * 1.6 + (rng() - 0.5) * 0.3;
    const rOff = 0.06 + rng() * 0.14;
    const p = V3(Math.cos(az) * rOff, (rng() - 0.5) * 0.2, Math.sin(az) * rOff);
    c.add(leafGeo, petalMat(p, Math.PI / 2 - az, el, 0.95 + rng() * 0.3), greens[i % 4], 0, 0.022);
  }
  return c.build();
}

export function buildMapleSpray() {
  const c = new PartCollector();
  const rng = mulberry32(933);
  const leafGeo = makeOctaLeaf({ length: 0.25, width: 0.17, thickness: 0.026, bend: 0.03, cup: 0.12 });
  const reds = ['#c93228', '#d94829', '#e05b2c', '#b82831', '#d13a2f'];
  for (let i = 0; i < 13; i++) {
    const az = (i / 13) * Math.PI * 2 + rng() * 0.4;
    const el = -0.35 + rng() * 1.45;
    const rOff = 0.05 + rng() * 0.14;
    const p = V3(Math.cos(az) * rOff, (rng() - 0.5) * 0.2, Math.sin(az) * rOff);
    c.add(leafGeo, petalMat(p, Math.PI / 2 - az, el, 0.95 + rng() * 0.35), reds[i % reds.length], 0, 0.022);
  }
  return c.build();
}

export function buildTreeStructure(seed = 501, heightScale = 1) {
  const rng = mulberry32(seed);
  const H = 3.6 * heightScale;
  const spread = 2.35 * heightScale;
  const bark = '#5a4537';
  const c = new PartCollector();

  const leanX = (rng() - 0.5) * 0.4;
  const leanZ = (rng() - 0.5) * 0.4;
  const trunkMid = V3(leanX * 0.5, H * 0.32, leanZ * 0.5);
  const trunkTop = V3(leanX * 1.2, H * 0.72, leanZ * 1.2);
  c.add(makeTube([V3(0, -0.25, 0), trunkMid, trunkTop], 0.2, 0.065, 7, 7), null, bark, 0, 0);

  const crownCenter = V3(leanX * 0.8, H * 0.88, leanZ * 0.8);
  const rx = spread * 1.32;
  const ry = H * 0.4;
  const tips = [];
  const boughs = 6;
  for (let b = 0; b < boughs; b++) {
    const az = (b / boughs) * Math.PI * 2 + rng() * 0.4;
    const startY = H * (0.36 + (b % 3) * 0.09);
    const tFrac = (startY / H - 0.32) * 2;
    const bStart = V3(leanX * clamp(tFrac, 0.3, 1.2), startY, leanZ * clamp(tFrac, 0.3, 1.2));
    const reach = spread * (0.88 + rng() * 0.18);
    const mid = V3(Math.cos(az) * reach * 0.5, startY + H * 0.2, Math.sin(az) * reach * 0.5);
    const end = V3(Math.cos(az) * reach, H * (0.86 + rng() * 0.14) - reach * 0.03, Math.sin(az) * reach);
    c.add(makeTube([bStart, mid, end], 0.08, 0.024, 6, 6), null, bark, 0, 0.008);
    tips.push(mid.clone().lerp(end, 0.5), end);
    for (let s = 0; s < 2; s++) {
      const sa = az + (s === 0 ? -0.65 : 0.65) + (rng() - 0.5) * 0.3;
      const sEnd = end.clone().add(V3(Math.cos(sa) * spread * 0.26, 0.15 + rng() * 0.25, Math.sin(sa) * spread * 0.26));
      sEnd.y = Math.min(sEnd.y, H * 1.04);
      c.add(makeTube([mid.clone().lerp(end, 0.65), sEnd], 0.026, 0.01, 4, 3), null, bark, 0, 0.01);
      tips.push(sEnd);
    }
  }

  const crownSprays = [];
  const leafSprays = [];
  for (const tp of tips) {
    for (let k = 0; k < 2; k++) {
      const p = tp.clone().add(V3((rng() - 0.5) * 0.5, 0.12 + rng() * 0.38, (rng() - 0.5) * 0.5));
      const item = { pos: p, scale: 1.45 + rng() * 0.4, rot: rng() * 6.28, tilt: (rng() - 0.5) * 0.6 };
      if (rng() < 0.72) crownSprays.push(item);
      else leafSprays.push(item);
    }
  }

  const total = 105;
  for (let i = 0; i < total; i++) {
    const u = (i + 0.5) / total;
    const phi = Math.acos(Math.max(-1, 1 - 1.65 * u));
    const theta = i * 2.399963;
    const rad = 0.42 + 0.58 * Math.pow((i % 5) / 4, 0.5);
    const sx = Math.sin(phi) * Math.cos(theta);
    const sy = Math.cos(phi);
    const sz = Math.sin(phi) * Math.sin(theta);
    const p = V3(crownCenter.x + sx * rx * rad, crownCenter.y + sy * ry * rad, crownCenter.z + sz * rx * rad);
    p.y = Math.max(H * 0.52, p.y);
    const item = { pos: p, scale: 1.35 + rng() * 0.45, rot: rng() * 6.28, tilt: (rng() - 0.5) * 0.7 };
    if (rng() < 0.75) crownSprays.push(item);
    else leafSprays.push(item);
  }

  return { woodGeometry: c.build(), crownSprays, leafSprays };
}

export function buildWillow() {
  const c = new PartCollector();
  const rng = mulberry32(808);
  const bark = '#63503f';
  const topH = 4.1;
  c.add(makeTube([V3(0, -0.2, 0), V3(0.18, 1.6, 0.08), V3(-0.08, 3.0, 0.16), V3(0.05, topH * 0.88, 0)], 0.25, 0.1, 8, 7), null, bark, 0, 0);

  const strandLeaf = makeOctaLeaf({ length: 0.22, width: 0.056, thickness: 0.016, bend: 0.02 });
  const limbs = 10;
  const addFrond = (start, dropLen, az) => {
    const end = V3(start.x + Math.cos(az) * 0.28, Math.max(0.65, start.y - dropLen), start.z + Math.sin(az) * 0.28);
    c.add(makeTube([start, start.clone().lerp(end, 0.5).add(V3(Math.cos(az) * 0.1, 0.1, Math.sin(az) * 0.1)), end], 0.006, 0.002, 4, 3), null, '#56843a', 0, (x, y) => 0.08 * clamp((start.y - y) / dropLen, 0, 1));
    const pairs = 9;
    for (let p = 0; p < pairs; p++) {
      const u = (p + 0.5) / pairs;
      const py = start.y + (end.y - start.y) * u;
      const px = start.x + (end.x - start.x) * u + Math.cos(az) * 0.06 * Math.sin(u * Math.PI);
      const pz = start.z + (end.z - start.z) * u + Math.sin(az) * 0.06 * Math.sin(u * Math.PI);
      const swayAmt = 0.085 * clamp((start.y - py) / dropLen, 0, 1);
      c.add(strandLeaf, petalMat(V3(px, py, pz), az + 1.05 + (p % 2) * 2.5, -1.05 + (p % 3) * 0.14, 0.95 + rng() * 0.3), p % 2 ? '#6dab4c' : '#58953f', 0, swayAmt);
      c.add(strandLeaf, petalMat(V3(px, py - 0.03, pz), az - 1.05 - (p % 2) * 2.5, -1.05, 0.95 + rng() * 0.3), '#64a446', 0, swayAmt);
    }
  };

  for (let l = 0; l < limbs; l++) {
    const az = (l / limbs) * Math.PI * 2 + rng() * 0.35;
    const limbMid = V3(Math.cos(az) * 1.15, topH * 0.95, Math.sin(az) * 1.15);
    const limbEnd = V3(Math.cos(az) * 2.25, topH * 0.82 + rng() * 0.15, Math.sin(az) * 2.25);
    c.add(makeTube([V3(0.05, topH * 0.62, 0), limbMid, limbEnd], 0.075, 0.018, 6, 5), null, bark, 0, 0.01);

    for (let f = 0; f < 13; f++) {
      const t = 0.16 + 0.84 * (f / 12);
      const rSpread = 0.35 + (2.4 - 0.35) * t;
      const start = V3(Math.cos(az) * rSpread + (rng() - 0.5) * 0.65, topH * 1.04 - t * 0.55 + rng() * 0.3, Math.sin(az) * rSpread + (rng() - 0.5) * 0.65);
      addFrond(start, 2.2 + rng() * 1.5, az);
    }
  }

  for (let f = 0; f < 28; f++) {
    const az = f * 2.39996;
    const rr = 0.2 + 1.35 * Math.sqrt((f + 0.5) / 28);
    const start = V3(Math.cos(az) * rr, topH * 1.08 - rr * 0.12 + rng() * 0.25, Math.sin(az) * rr);
    addFrond(start, 1.4 + rng() * 0.8, az);
  }

  return { geometry: c.build(), height: topH + 0.8, radius: 2.7, castShadow: true, reflect: true };
}

function lerpY(a, b, t) {
  return a + (b - a) * t;
}

export function buildBamboo() {
  const H = 6.0;
  const internodes = 13;
  const segH = H / internodes;
  const r0 = 0.043;
  const r1 = 0.015;
  const bendX = 0.28;
  const bendZ = -0.16;

  const bendAt = (y) => {
    const t = clamp(y / H, 0, 1);
    return [bendX * t * t, bendZ * t * t];
  };

  const profile = [];
  profile.push([0, -0.06], [r0 * 1.02, -0.06]);
  for (let i = 0; i < internodes; i++) {
    const rb = r0 + (r1 - r0) * (i / internodes);
    const yb = i * segH;
    profile.push(
      [rb * 1.15, yb + 0.008],
      [rb * 0.98, yb + segH * 0.24],
      [rb * 0.96, yb + segH * 0.76],
      [rb * 1.13, yb + segH - 0.008],
    );
  }
  profile.push([0.004, H]);

  const culmGeo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 8);
  const cpos = culmGeo.attributes.position.array;
  for (let i = 0; i < cpos.length / 3; i++) {
    const y = cpos[i * 3 + 1];
    const b = bendAt(Math.max(0, y));
    cpos[i * 3] += b[0];
    cpos[i * 3 + 2] += b[1];
  }
  culmGeo.computeVertexNormals();

  const c = new PartCollector();
  const cBase = new THREE.Color('#3f7c33');
  const cTop = new THREE.Color('#78ad46');
  const cNode = new THREE.Color('#2d5b28');
  const cRing = new THREE.Color('#9eb868');
  c.add(culmGeo, null, (x, y, z, nx, ny, nz, out) => {
    const yy = Math.max(0, y);
    const f = (yy % segH) / segH;
    const t = clamp(yy / H, 0, 1);
    out.copy(cBase).lerp(cTop, Math.pow(t, 1.3));
    const stripe = 0.94 + 0.09 * Math.sin(Math.atan2(z - bendAt(yy)[1], x - bendAt(yy)[0]) * 8);
    out.multiplyScalar(stripe);
    if (f < 0.045 || f > 0.968) out.lerp(cNode, 0.65);
    else if (f < 0.095 || f > 0.935) out.lerp(cRing, 0.32);
    return out;
  }, 0, (x, y) => 0.13 * Math.pow(clamp(y / H, 0, 1), 2.1));
  culmGeo.dispose();

  const rng = mulberry32(1207);
  const leafGeo = makeOctaLeaf({ length: 0.21, width: 0.036, thickness: 0.007, bend: 0.026, cup: 0.04 });
  const leafCols = ['#4c8c37', '#5da143', '#3f7b2f', '#6cad4b', '#548f3c'].map((h) => new THREE.Color(h));

  for (let node = 4; node < internodes; node++) {
    const yb = (node + 0.92) * segH;
    const b0 = bendAt(yb);
    const nBr = node % 3 === 0 ? 3 : 2;
    for (let br = 0; br < nBr; br++) {
      const az = node * 2.39996 + br * (Math.PI * 2 / nBr) + (rng() - 0.5) * 0.3;
      const dirX = Math.cos(az);
      const dirZ = Math.sin(az);
      const bl = (0.52 + rng() * 0.5) * (1 - 0.045 * (internodes - node));
      const start = V3(b0[0] + dirX * 0.025, yb, b0[1] + dirZ * 0.025);
      const mid = V3(start.x + dirX * bl * 0.5, yb + bl * 0.34, start.z + dirZ * bl * 0.5);
      const end = V3(start.x + dirX * bl, yb + bl * 0.38 - bl * 0.16, start.z + dirZ * bl);
      const swayBase = 0.13 * Math.pow(clamp(yb / H, 0, 1), 2.1) + 0.012;
      c.add(makeTube([start, mid, end], 0.0075, 0.0025, 4, 3), null, '#4f8237', 0, (x, y) => swayBase + 0.012 * clamp((y - yb) / Math.max(0.1, bl * 0.4), 0, 1));

      for (let cl = 0; cl < 3; cl++) {
        const u = 0.38 + cl * 0.31;
        const cp = V3(
          start.x + (end.x - start.x) * u,
          start.y + (end.y - start.y) * u + 0.06 * Math.sin(u * Math.PI),
          start.z + (end.z - start.z) * u,
        );
        for (let lf = 0; lf < 4; lf++) {
          const side = lf % 2 === 0 ? 1 : -1;
          const la = az + side * (0.42 + lf * 0.24) + (rng() - 0.5) * 0.3;
          const sc = (0.88 + rng() * 0.38) * (cl === 2 ? 1.08 : 1.0);
          const el = -0.32 - lf * 0.1 - rng() * 0.18;
          c.add(
            leafGeo,
            petalMat(V3(cp.x, cp.y + (lf - 1.5) * 0.012, cp.z), Math.PI / 2 - la, el, sc),
            leafCols[(lf + node + cl) % leafCols.length],
            0,
            swayBase + 0.03,
          );
        }
      }
    }
  }
  leafGeo.dispose();
  return { geometry: c.build(), height: H, radius: 1.2, castShadow: true, reflect: true };
}

export function buildWisteriaRaceme() {
  const L = 0.64;
  const c = new PartCollector();
  c.add(makeTube([V3(0, 0, 0), V3(0.005, -L * 0.5, 0.004), V3(0, -L, 0)], 0.0045, 0.0014, 4, 5), null, '#6b7d43', 0, (x, y) => 0.04 * Math.pow(clamp(-y / L, 0, 1), 1.3));

  const petalGeo = makeOctaLeaf({ length: 0.04, width: 0.027, thickness: 0.01, bend: 0.008, cup: 0.12 });
  const keelGeo = makeOctaLeaf({ length: 0.028, width: 0.018, thickness: 0.011, bend: 0.005, cup: 0.05 });
  const rng = mulberry32(1313);
  const nodes = 17;

  for (let i = 0; i < nodes; i++) {
    const u = (i + 0.4) / nodes;
    const y = -u * L;
    const taper = 1.05 - 0.55 * u * u;
    const count = u < 0.72 ? 3 : 2;
    for (let k = 0; k < count; k++) {
      const az = i * 2.39996 + (k / count) * Math.PI * 2 + (rng() - 0.5) * 0.3;
      const sc = taper * (0.9 + rng() * 0.25);
      const off = 0.012 * sc;
      const px = Math.cos(az) * off;
      const pz = Math.sin(az) * off;
      const orientAz = Math.PI / 2 - az;
      const sway = (x2, y2) => 0.04 * Math.pow(clamp(-y2 / L, 0, 1), 1.3);
      const grad = (x2, y2, z2, nx, ny, nz, out) => {
        const t = clamp(-y2 / L, 0, 1);
        const k = lerpY(1.12, 0.74, t) * (0.94 + 0.12 * clamp(ny, -1, 1) * 0.4);
        return out.setRGB(k, k, k);
      };
      c.add(petalGeo, petalMat(V3(px, y, pz), orientAz, -0.55 + (rng() - 0.5) * 0.25, sc), grad, 1, sway);
      c.add(keelGeo, petalMat(V3(px * 1.25, y - 0.012 * sc, pz * 1.25), orientAz, -1.15, sc), grad, 1, sway);
    }
  }
  petalGeo.dispose();
  keelGeo.dispose();
  return { geometry: c.build(), height: L, radius: 0.12, castShadow: true, reflect: true };
}

export function buildWisteriaLeaf() {
  const c = new PartCollector();
  const leaf = makeOctaLeaf({ length: 0.115, width: 0.052, thickness: 0.012, bend: 0.018, cup: 0.1 });
  const greens = ['#437e33', '#4f8d3b', '#3a702d', '#5b9943'];
  for (let r = 0; r < 3; r++) {
    const az = r * 2.094 + 0.4;
    const dx = Math.cos(az), dz = Math.sin(az);
    const L = 0.34;
    c.add(makeTube([V3(0, 0, 0), V3(dx * L * 0.5, 0.035, dz * L * 0.5), V3(dx * L, 0.015, dz * L)], 0.004, 0.002, 4, 3), null, '#527d3a', 0, 0.025);
    for (let p = 0; p < 5; p++) {
      const u = (p + 0.8) / 5.5;
      const px = dx * L * u;
      const pz = dz * L * u;
      const py = 0.035 * Math.sin(u * Math.PI);
      for (const side of [-1, 1]) {
        const la = az + side * 1.15;
        c.add(leaf, petalMat(V3(px, py, pz), Math.PI / 2 - la, 0.12 + p * 0.03, 0.9 + 0.2 * Math.sin(u * Math.PI)), greens[(p + r) % 4], 0, 0.03);
      }
    }
    c.add(leaf, petalMat(V3(dx * L, 0.015, dz * L), Math.PI / 2 - az, 0.08, 1.05), greens[r % 4], 0, 0.03);
  }
  leaf.dispose();
  return { geometry: c.build(), height: 0.25, radius: 0.36, castShadow: true, reflect: true };
}

export const PALETTES = {
  rose: ['#ff6f91', '#ffb3c6', '#ffe9d6', '#e63963', '#ff9b6a', '#f7cadf'].map((h) => new THREE.Color(h)),
  tulip: ['#ffe14d', '#ff3b30', '#ff5ca8', '#fff8ea', '#8b5cf6', '#ff8f2e'].map((h) => new THREE.Color(h)),
  cosmos: ['#ffffff', '#ffa6c9', '#e85fb0', '#ffca2e', '#ffd9e8'].map((h) => new THREE.Color(h)),
  spire: ['#4b74e8', '#6fa8ff', '#8256d8', '#9b7ede', '#5b5ce2'].map((h) => new THREE.Color(h)),
  hydrangea: ['#6b8cff', '#8ba4ff', '#ff8fb8', '#b58ce8', '#eef2ff', '#5d7ef0'].map((h) => new THREE.Color(h)),
  lotus: ['#ff6fa5', '#ffd9e6', '#e83e7c', '#fff0d8'].map((h) => new THREE.Color(h)),
  wildflower: ['#fff8e8', '#ffe36e', '#ffffff', '#ffc4d8'].map((h) => new THREE.Color(h)),
  blossomPink: new THREE.Color('#ffabc8'),
  blossomWhite: new THREE.Color('#fff1f0'),
  blossomCoral: new THREE.Color('#ff958c'),
};
