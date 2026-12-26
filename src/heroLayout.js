import { terrainHeight, shoreRadius } from './math.js';
import { COURTYARD, PERGOLA, localToWorldXZ } from './layout.js';
import { sunDirectionAt } from './solar.js';

export function applyEulerYXZ(x, y, z, rx, ry, rz) {
  let x1 = x * Math.cos(rz) - y * Math.sin(rz);
  let y1 = x * Math.sin(rz) + y * Math.cos(rz);
  let z1 = z;
  let x2 = x1;
  let y2 = y1 * Math.cos(rx) - z1 * Math.sin(rx);
  let z2 = y1 * Math.sin(rx) + z1 * Math.cos(rx);
  let x3 = x2 * Math.cos(ry) + z2 * Math.sin(ry);
  let y3 = y2;
  let z3 = -x2 * Math.sin(ry) + z2 * Math.cos(ry);
  return [x3, y3, z3];
}

export function transformLocalPoint(item, local) {
  const s = item.scale ?? 1;
  const sx = s * (item.sx ?? 1);
  const sy = s * (item.sy ?? 1);
  const sz = s * (item.sx ?? 1);
  const v = applyEulerYXZ(local[0] * sx, local[1] * sy, local[2] * sz, item.tiltX ?? 0, item.rot ?? 0, item.tiltZ ?? 0);
  return [item.x + v[0], item.y + v[1], item.z + v[2]];
}

function landItem(deg, off, scale, rot, colorHex, tiltX = 0, tiltZ = 0) {
  const th = (deg * Math.PI) / 180;
  const r = shoreRadius(th) + off;
  const x = Math.cos(th) * r;
  const z = Math.sin(th) * r;
  return { x, y: terrainHeight(x, z) - 0.025, z, scale, rot, tiltX, tiltZ, colorHex };
}

export const HERO_ROSE_BLOOM_LOCAL = [0.025, 0.615, 0.015];
export const HERO_LOTUS_BLOOM_LOCAL = [0.02, 0.395, 0];
export const HERO_BUD_TOP_LOCAL = [0, 0.6, 0];

const roseMacroHour = 6.45;
const roseSun = sunDirectionAt(roseMacroHour);
const roseSunAz = Math.atan2(roseSun.z, roseSun.x);
const roseViewAz = roseSunAz - 0.47;
const roseFX = Math.cos(roseViewAz);
const roseFZ = Math.sin(roseViewAz);
const roseRX = -roseFZ;
const roseRZ = roseFX;

const mainRoseBase = landItem(177, 1.45, 1.22, 2.18, '#c9163a', -0.12, 0.18);
const mainRoseCenter = transformLocalPoint(mainRoseBase, HERO_ROSE_BLOOM_LOCAL);
const roseCamDist = 0.8;
const rosePitch = 0.17;
const roseCamPos = [
  mainRoseCenter[0] - roseFX * Math.cos(rosePitch) * roseCamDist,
  mainRoseCenter[1] + Math.sin(rosePitch) * roseCamDist,
  mainRoseCenter[2] - roseFZ * Math.cos(rosePitch) * roseCamDist,
];
export const ROSE_MACRO = {
  hour: roseMacroHour,
  center: mainRoseCenter,
  camPos: roseCamPos,
  forward: [roseFX, roseFZ],
  right: [roseRX, roseRZ],
};

function relRose(rOff, fOff, scale, colorHex, rot, tiltX = 0, tiltZ = 0) {
  const x = mainRoseBase.x + roseRX * rOff + roseFX * fOff;
  const z = mainRoseBase.z + roseRZ * rOff + roseFZ * fOff;
  return { x, y: terrainHeight(x, z) - 0.025, z, scale, rot, tiltX, tiltZ, colorHex };
}

const roses = [
  mainRoseBase,
  relRose(-0.42, 0.56, 1.1, '#f26b8a', 1.2, 0.05, -0.08),
  relRose(0.46, 0.64, 1.14, '#ff8c5a', 2.6, -0.04, 0.08),
  relRose(-0.82, 0.95, 1.02, '#e6355b', 0.4, 0.04, -0.06),
  relRose(0.86, 1.05, 1.06, '#ffd6c2', 3.4, -0.04, 0.06),
  relRose(-0.14, 0.98, 1.08, '#d81f4b', 4.1, 0.02, 0.04),
  relRose(-0.68, 0.14, 0.92, '#ffb49a', 5.0, 0.04, -0.08),
  relRose(0.72, 0.2, 0.96, '#ff6f91', 0.9, -0.04, 0.08),
  relRose(-0.52, 1.38, 0.98, '#fff0dc', 2.2, 0, 0.05),
];

const cyRoseLocals = [
  [-3.2, 11.5], [-3.8, 10.4], [-2.7, 9.8], [-4.3, 12.3], [-2.4, 12.6],
  [3.4, 11.2], [3.0, 9.7], [4.1, 12.0], [4.4, 10.3], [2.6, 12.7],
  [-5.6, 8.4], [5.8, 8.6], [-4.8, 13.6], [4.9, 13.5],
];
const cyRoseCols = ['#e01b44', '#ff6f91', '#ffb08e', '#fff0e2', '#c91c48'];
cyRoseLocals.forEach(([lx, lz], i) => {
  const w = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, lx, lz);
  roses.push({
    x: w.x, y: terrainHeight(w.x, w.z) - 0.025, z: w.z,
    scale: 1.0 + (i % 4) * 0.08, rot: i * 2.17, tiltX: ((i % 3) - 1) * 0.08, tiltZ: ((i % 5) - 2) * 0.04,
    colorHex: cyRoseCols[i % cyRoseCols.length],
  });
});

for (let i = 0; i < 12; i++) {
  const deg = 142 + i * 1.85;
  roses.push(landItem(deg, 1.25 + (i % 3) * 0.55, 1.0 + (i % 4) * 0.08, i * 1.9, cyRoseCols[(i + 2) % cyRoseCols.length], (i % 3 - 1) * 0.07, 0.05));
}

const lotusMacroHour = 7.25;
const lotusTh = (173.5 * Math.PI) / 180;
const lotusR = shoreRadius(lotusTh) - 0.95;
const mainLotusBase = {
  x: Math.cos(lotusTh) * lotusR, y: 0, z: Math.sin(lotusTh) * lotusR,
  scale: 1.38, rot: 0.7, tiltX: -0.06, tiltZ: 0.09, colorHex: '#f45b92',
};
const mainLotusCenter = transformLocalPoint(mainLotusBase, HERO_LOTUS_BLOOM_LOCAL);
const lotusSun = sunDirectionAt(lotusMacroHour);
const lotusSunAz = Math.atan2(lotusSun.z, lotusSun.x);
const lotusViewAz = lotusSunAz - 0.46;
const lotusFX = Math.cos(lotusViewAz);
const lotusFZ = Math.sin(lotusViewAz);
const lotusRX = -lotusFZ;
const lotusRZ = lotusFX;
const lotusCamDist = 1.05;
const lotusCamPos = [
  mainLotusCenter[0] - lotusFX * lotusCamDist,
  mainLotusCenter[1] + 0.34,
  mainLotusCenter[2] - lotusFZ * lotusCamDist,
];

const budOffsetR = -0.28;
const budOffsetF = 0.03;
const macroBud = {
  x: mainLotusBase.x + lotusRX * budOffsetR + lotusFX * budOffsetF,
  y: 0,
  z: mainLotusBase.z + lotusRZ * budOffsetR + lotusFZ * budOffsetF,
  scale: 1.18, rot: 0.4, tiltX: 0.04, tiltZ: -0.05, colorHex: '#e83e7c',
};

export const LOTUS_MACRO = {
  hour: lotusMacroHour,
  center: mainLotusCenter,
  camPos: lotusCamPos,
  forward: [lotusFX, lotusFZ],
  right: [lotusRX, lotusRZ],
  budTop: transformLocalPoint(macroBud, HERO_BUD_TOP_LOCAL),
};

const lotus = [
  mainLotusBase,
  { x: mainLotusBase.x + lotusRX * -0.46 + lotusFX * 0.38, y: 0, z: mainLotusBase.z + lotusRZ * -0.46 + lotusFZ * 0.38, scale: 1.15, rot: 2.2, tiltX: 0.05, tiltZ: 0.04, colorHex: '#ffd9e6' },
  { x: mainLotusBase.x + lotusRX * 0.58 + lotusFX * 0.55, y: 0, z: mainLotusBase.z + lotusRZ * 0.58 + lotusFZ * 0.55, scale: 1.08, rot: 4.1, tiltX: -0.04, tiltZ: 0.06, colorHex: '#ff7aa8' },
  { x: 0.8, y: 0, z: 5.0, scale: 1.2, rot: 0.4, tiltX: 0.04, tiltZ: -0.03, colorHex: '#ff6fa5' },
  { x: 1.55, y: 0, z: 5.55, scale: 1.08, rot: 1.8, tiltX: -0.05, tiltZ: 0.02, colorHex: '#fff0d8' },
  { x: -0.2, y: 0, z: 5.8, scale: 1.12, rot: 3.1, tiltX: 0.03, tiltZ: 0.05, colorHex: '#e83e7c' },
  { x: -3.4, y: 0, z: 3.6, scale: 1.22, rot: 0.9, tiltX: -0.05, tiltZ: 0.03, colorHex: '#ffd9e6' },
  { x: -2.6, y: 0, z: 4.35, scale: 1.05, rot: 2.7, tiltX: 0.04, tiltZ: -0.04, colorHex: '#ff5d92' },
  { x: 4.5, y: 0, z: 3.2, scale: 1.2, rot: 1.1, tiltX: 0.06, tiltZ: 0.02, colorHex: '#ff6fa5' },
  { x: 5.3, y: 0, z: 3.85, scale: 1.06, rot: 4.4, tiltX: -0.03, tiltZ: -0.05, colorHex: '#fff0d8' },
  { x: -5.7, y: 0, z: -2.3, scale: 1.24, rot: 2.0, tiltX: -0.04, tiltZ: 0.06, colorHex: '#e83e7c' },
  { x: -4.8, y: 0, z: -1.7, scale: 1.1, rot: 0.2, tiltX: 0.05, tiltZ: 0, colorHex: '#ffd9e6' },
  { x: 5.4, y: 0, z: -3.1, scale: 1.18, rot: 3.7, tiltX: 0.02, tiltZ: -0.04, colorHex: '#ff7aa8' },
  { x: -1.4, y: 0, z: -6.0, scale: 1.25, rot: 1.4, tiltX: -0.05, tiltZ: 0.04, colorHex: '#ff6fa5' },
  { x: -0.4, y: 0, z: -6.6, scale: 1.08, rot: 5.1, tiltX: 0.04, tiltZ: 0.03, colorHex: '#fff0d8' },
  { x: 7.6, y: 0, z: 6.6, scale: 1.2, rot: 2.9, tiltX: -0.02, tiltZ: -0.05, colorHex: '#f45b92' },
  { x: -7.2, y: 0, z: 4.3, scale: 1.16, rot: 0.8, tiltX: 0.04, tiltZ: 0.04, colorHex: '#ffd9e6' },
];

const lotusLeaves = [];
for (let i = 0; i < lotus.length; i++) {
  const l = lotus[i];
  for (let k = 0; k < 2; k++) {
    const a = l.rot + k * 2.6 + 0.8;
    const d = 0.38 + k * 0.22 + (i % 3) * 0.05;
    lotusLeaves.push({
      x: l.x + Math.cos(a) * d, y: 0.032 + (k % 2) * 0.008, z: l.z + Math.sin(a) * d,
      scale: 0.95 + ((i + k) % 4) * 0.12, rot: a, tiltX: (k - 0.5) * 0.06, tiltZ: 0.04,
    });
  }
}
lotusLeaves.push(
  { x: mainLotusBase.x + lotusRX * -0.42 + lotusFX * -0.12, y: 0.045, z: mainLotusBase.z + lotusRZ * -0.42 + lotusFZ * -0.12, scale: 1.28, rot: 1.3, tiltX: 0.04, tiltZ: -0.03, dewHero: true },
  { x: mainLotusBase.x + lotusRX * 0.38 + lotusFX * -0.22, y: 0.042, z: mainLotusBase.z + lotusRZ * 0.38 + lotusFZ * -0.22, scale: 1.18, rot: 3.9, tiltX: -0.03, tiltZ: 0.05, dewHero: true },
);

const lotusBuds = [
  macroBud,
  { x: mainLotusBase.x + lotusRX * -0.24 + lotusFX * 0.42, y: 0, z: mainLotusBase.z + lotusRZ * -0.24 + lotusFZ * 0.42, scale: 0.95, rot: 1.5, tiltX: 0.06, tiltZ: 0.05, colorHex: '#ff8fb3' },
  { x: 0.1, y: 0, z: 4.6, scale: 1.05, rot: 0.3, tiltX: -0.05, tiltZ: 0.06, colorHex: '#f45b92' },
  { x: -3.9, y: 0, z: 3.1, scale: 1.0, rot: 2.2, tiltX: 0.04, tiltZ: -0.06, colorHex: '#ffd9e6' },
  { x: 4.9, y: 0, z: 2.7, scale: 1.08, rot: 4.0, tiltX: -0.03, tiltZ: 0.05, colorHex: '#e83e7c' },
  { x: -5.2, y: 0, z: -2.9, scale: 1.05, rot: 1.9, tiltX: 0.05, tiltZ: 0.04, colorHex: '#ff6fa5' },
];

const wisteria = [];
const wPal = ['#6a44b8', '#7b58c8', '#5932a3', '#8f6fd4', '#4f288e', '#7350b8'];
for (let i = 0; i < 16; i++) {
  const ls = -5.55 + i * 0.58;
  const lt = -1.52 + ((i % 3) - 1) * 0.09;
  const wp = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, ls, lt);
  wisteria.push({
    x: wp.x, y: PERGOLA.floorY + 2.76, z: wp.z,
    scale: 1.02 + (i % 4) * 0.07, rot: i * 1.37, tiltX: 0, tiltZ: 0,
    colorHex: wPal[i % wPal.length],
  });
}
const heroWMain = wisteria[1];
const wRacemeCenter = [heroWMain.x, heroWMain.y - 0.31 * heroWMain.scale, heroWMain.z];
const wCamLocal = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, -5.55 + 0.58 - 0.78, -1.52 - 0.42);
const wCamPos = [wCamLocal.x, heroWMain.y - 0.68, wCamLocal.z];

export const WISTERIA_MACRO = {
  hour: 7.35,
  center: wRacemeCenter,
  camPos: wCamPos,
};

const clearings = [];
for (const r of roses) clearings.push({ x: r.x, z: r.z, r: 0.2 * r.scale, kind: 'low' });
for (const l of lotus) clearings.push({ x: l.x, z: l.z, r: 0.4 * l.scale, kind: 'water' });
for (const l of lotusLeaves) clearings.push({ x: l.x, z: l.z, r: 0.25 * l.scale, kind: 'pad' });
for (const b of lotusBuds) clearings.push({ x: b.x, z: b.z, r: 0.14, kind: 'water' });

const camGuards = [
  { x: roseCamPos[0], z: roseCamPos[2], r: 0.42 },
  { x: lotusCamPos[0], z: lotusCamPos[2], r: 0.32 },
  { x: wCamPos[0], z: wCamPos[2], r: 0.38 },
];
for (const g of camGuards) clearings.push({ x: g.x, z: g.z, r: g.r, kind: 'low' });

export const HERO_CLEARINGS = clearings;

function distToSeg2(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  let t = ((px - ax) * vx + (pz - az) * vz) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

export const HERO_SIGHT_SEGMENTS = [
  { ax: roseCamPos[0], az: roseCamPos[2], bx: mainRoseCenter[0], bz: mainRoseCenter[2], r: 0.13 },
  { ax: lotusCamPos[0], az: lotusCamPos[2], bx: mainLotusCenter[0], bz: mainLotusCenter[2], r: 0.12 },
  { ax: wCamPos[0], az: wCamPos[2], bx: wRacemeCenter[0], bz: wRacemeCenter[2], r: 0.14 },
];

export function inHeroClearing(x, z, kind = 'low', pad = 0) {
  for (const c of clearings) {
    if (c.kind !== kind && !(kind === 'low' && c.kind === 'pad')) continue;
    if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true;
  }
  return false;
}

export function inHeroSightSegment(x, z, extra = 0) {
  for (const s of HERO_SIGHT_SEGMENTS) {
    if (distToSeg2(x, z, s.ax, s.az, s.bx, s.bz) < s.r + extra) return true;
  }
  return false;
}

export const HERO_LAYOUT = {
  roses,
  lotus,
  lotusLeaves,
  lotusBuds,
  wisteria,
};

export const BASIN_WATER_Y = COURTYARD.floorY + 0.28;

const basinCenterLocal = { x: -4.3, z: -2.6 };
function basinSpot(lx, lz, scale, rot, colorHex, tiltX = 0, tiltZ = 0) {
  const w = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, basinCenterLocal.x + lx, basinCenterLocal.z + lz);
  return { x: w.x, y: BASIN_WATER_Y, z: w.z, scale, rot, tiltX, tiltZ, colorHex };
}

export const BASIN_HERO_LOTUS = [
  basinSpot(-0.5, 0.32, 0.78, 0.8, '#f45b92', 0.04, -0.05),
  basinSpot(0.56, 0.26, 0.72, 2.4, '#ffd9e6', -0.05, 0.03),
  basinSpot(0.04, -0.36, 0.7, 4.1, '#e83e7c', 0.03, 0.05),
];

export const BASIN_HERO_LEAVES = [
  basinSpot(-0.2, 0.02, 0.52, 1.2, '#ffffff', 0.04, 0.03),
  basinSpot(0.62, -0.32, 0.48, 3.8, '#ffffff', -0.03, -0.04),
  basinSpot(-0.64, -0.34, 0.46, 5.1, '#ffffff', 0.02, 0.04),
];

export const BASIN_MACRO = (() => {
  const bloom = transformLocalPoint(BASIN_HERO_LOTUS[0], HERO_LOTUS_BLOOM_LOCAL);
  const hallPt = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, -2.6, -5.6);
  const dx = bloom[0] - hallPt.x, dz = bloom[2] - hallPt.z;
  const l = Math.hypot(dx, dz) || 1;
  const fx = dx / l, fz = dz / l;
  const dist = 1.05;
  const camPos = [bloom[0] + fx * dist, bloom[1] + 0.22, bloom[2] + fz * dist];
  return { hour: 10.1, bloom, camPos, focusPoint: bloom };
})();

export function placeBloomAtNdc(camPos, targetPos, fovDeg, aspect, ndcX, ndcY, scale, colorHex, rot = 1) {
  let fx = targetPos[0] - camPos[0], fy = targetPos[1] - camPos[1], fz = targetPos[2] - camPos[2];
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl; fy /= fl; fz /= fl;
  const zx = -fx, zy = -fy, zz = -fz;
  let xx = zz, xz = -zx;
  const xl = Math.hypot(xx, xz) || 1;
  xx /= xl; xz /= xl;
  const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const ox = camPos[0], oy = camPos[1], oz = camPos[2];
  const dirX0 = fx + xx * (ndcX * tanV * aspect) + yx * (ndcY * tanV);
  const dirY0 = fy + yy * (ndcY * tanV);
  const dirZ0 = fz + xz * (ndcX * tanV * aspect) + yz * (ndcY * tanV);
  const tiltX = -0.05, tiltZ = 0.05;
  const centerLocalScaled = (() => {
    const v = applyEulerYXZ(HERO_ROSE_BLOOM_LOCAL[0] * scale, HERO_ROSE_BLOOM_LOCAL[1] * scale, HERO_ROSE_BLOOM_LOCAL[2] * scale, tiltX, rot, tiltZ);
    return v;
  })();
  const offY = centerLocalScaled[1];
  const evalG = (t) => {
    const px = ox + (dirX0 / Math.hypot(dirX0, dirY0, dirZ0)) * t;
    const py = oy + (dirY0 / Math.hypot(dirX0, dirY0, dirZ0)) * t;
    const pz = oz + (dirZ0 / Math.hypot(dirX0, dirY0, dirZ0)) * t;
    return py - offY - terrainHeight(px, pz);
  };
  let prevT = 0.7;
  let prevG = evalG(prevT);
  for (let t = 0.85; t <= 20; t += 0.12) {
    const g = evalG(t);
    if (prevG > 0 && g <= 0) {
      let a = prevT, b = t;
      for (let k = 0; k < 22; k++) {
        const m = (a + b) * 0.5;
        if (evalG(m) > 0) a = m; else b = m;
      }
      const tt = (a + b) * 0.5;
      const dl = Math.hypot(dirX0, dirY0, dirZ0);
      const rx = ox + (dirX0 / dl) * tt, rz = oz + (dirZ0 / dl) * tt;
      const gy = terrainHeight(rx, rz);
      if (gy < 0.16) return null;
      return { x: rx, y: gy - 0.025, z: rz, scale, rot, tiltX, tiltZ, colorHex };
    }
    prevT = t; prevG = g;
  }
  return null;
}

export const MOON_GATE_VIEW = (() => {
  const p = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 4.9, 10.6);
  const t = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 1.15, 5.5);
  const pos = [p.x, 2.28, p.z];
  const target = [t.x, 2.82, t.z];
  const specs = [
    [-0.84, -0.7, 1.12, '#e01b44', 1.2],
    [-0.6, -0.88, 1.0, '#ff8fa8', 2.8],
    [0.82, -0.7, 1.14, '#ff7c5c', 0.5],
    [0.58, -0.9, 1.02, '#fff0dc', 3.9],
    [-0.95, -0.38, 1.0, '#ffb08e', 4.4],
    [0.95, -0.4, 1.05, '#d91e4b', 2.1],
  ];
  const fg = [];
  for (const [nx, ny, sc, col, rot] of specs) {
    const it = placeBloomAtNdc(pos, target, 45, 16 / 9, nx, ny, sc, col, rot);
    if (it) fg.push(it);
  }
  return { pos, target, fov: 45, hour: 16.9, fgRoses: fg };
})();

for (const r of MOON_GATE_VIEW.fgRoses) HERO_LAYOUT.roses.push(r);

const basinExtraBuds = [
  basinSpot(-0.64, -0.3, 0.72, 1.3, '#e83e7c', 0.05, 0.06),
  basinSpot(0.62, 0.34, 0.68, 3.1, '#ff8fb3', -0.04, -0.05),
];
for (const b of basinExtraBuds) HERO_LAYOUT.lotusBuds.push(b);
