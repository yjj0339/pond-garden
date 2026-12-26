import { terrainHeight, shoreRadius } from './math.js';
import { localToWorldXZ, COURTYARD, PERGOLA } from './layout.js';
import { sunDirectionAt, moonDirectionAt } from './solar.js';
import { ROSE_MACRO, LOTUS_MACRO, WISTERIA_MACRO, BASIN_MACRO, MOON_GATE_VIEW } from './heroLayout.js';

export function aimDirectionPose(cam, dirVec, sx, sy, fov, aspect = 16 / 9, dist = 24) {
  const l = Math.hypot(dirVec[0], dirVec[1], dirVec[2]) || 1;
  const d = [dirVec[0] / l, dirVec[1] / l, dirVec[2] / l];
  const saz = Math.atan2(d[2], d[0]);
  const se = Math.asin(Math.max(-1, Math.min(1, d[1])));
  const t = Math.tan((fov * Math.PI) / 360);
  const ht = t * aspect;
  let va = saz, p = se;
  for (let k = 0; k < 30; k++) {
    const ndc = (va0, p0) => {
      const f = [Math.cos(va0) * Math.cos(p0), Math.sin(p0), Math.sin(va0) * Math.cos(p0)];
      const r = [-Math.sin(va0), 0, Math.cos(va0)];
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      return [(d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / z / ht, (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / z / t];
    };
    const [x0, y0] = ndc(va, p);
    const ex = x0 - sx, ey = y0 - sy;
    if (Math.abs(ex) + Math.abs(ey) < 1e-8) break;
    const e = 1e-5;
    const [xa, ya] = ndc(va + e, p);
    const [xb, yb] = ndc(va, p + e);
    const a11 = (xa - x0) / e, a21 = (ya - y0) / e, a12 = (xb - x0) / e, a22 = (yb - y0) / e;
    const det = a11 * a22 - a12 * a21;
    if (Math.abs(det) < 1e-10) break;
    va -= (a22 * ex - a12 * ey) / det;
    p -= (a11 * ey - a21 * ex) / det;
  }
  return [cam[0] + Math.cos(va) * Math.cos(p) * dist, cam[1] + Math.sin(p) * dist, cam[2] + Math.sin(va) * Math.cos(p) * dist];
}

const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const cyWorld = (lx, lz) => localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, lx, lz);

function groundCamY(x, z, above = 1.6) {
  return Math.max(terrainHeight(x, z) + above, 0.5);
}

const dawnPos = [-12.8, 2.9, 0.8];
const dawnDir = sunDirectionAt(6.35);
const dawnTarget = aimDirectionPose(dawnPos, [dawnDir.x, dawnDir.y, dawnDir.z], 0.36, 0.56, 44, 16 / 9, 24);

const duskPos = [14.8, 3.45, -4.4];
const duskDir = sunDirectionAt(17.78);
const duskTarget = aimDirectionPose(duskPos, [duskDir.x, duskDir.y, duskDir.z], 0.34, 0.46, 46, 16 / 9, 26);

const moonPos = [2.26, groundCamY(2.26, 16.37, 2.05), 16.37];
const moonDir21 = moonDirectionAt(21.35);
const moonTarget = aimDirectionPose(moonPos, [moonDir21.x, moonDir21.y, moonDir21.z], -0.2, 0.56, 46, 16 / 9, 28);

const cInP = cyWorld(1.2, 5.8);
const cInT = cyWorld(-0.6, -5.0);
const courtInPos = [cInP.x, COURTYARD.floorY + 1.62, cInP.z];
const courtInTarget = [cInT.x, COURTYARD.floorY + 1.52, cInT.z];

const roseFocusPt = [
  ROSE_MACRO.center[0] - ROSE_MACRO.forward[0] * 0.03 + ROSE_MACRO.right[0] * 0.025,
  ROSE_MACRO.center[1] + 0.01,
  ROSE_MACRO.center[2] - ROSE_MACRO.forward[2] * 0.03 + ROSE_MACRO.right[1] * 0.025,
];
const roseMacroTarget = [
  ROSE_MACRO.center[0] + ROSE_MACRO.right[0] * 0.032,
  ROSE_MACRO.center[1] + 0.012,
  ROSE_MACRO.center[2] + ROSE_MACRO.right[1] * 0.032,
];

const lotusMacroTarget = [
  LOTUS_MACRO.center[0] + LOTUS_MACRO.right[0] * 0.085 + 0.008,
  LOTUS_MACRO.center[1] + 0.03,
  LOTUS_MACRO.center[2] + LOTUS_MACRO.right[1] * 0.085,
];

const lanternTh = (56 * Math.PI) / 180;
const lanternR = shoreRadius(lanternTh) + 3.85;
const lanternX = Math.cos(lanternTh) * lanternR;
const lanternZ = Math.sin(lanternTh) * lanternR;
const lanternBase = terrainHeight(lanternX, lanternZ) - 0.04;
const lanternCore = [lanternX, lanternBase + 0.9, lanternZ];
const toPondLen = Math.hypot(lanternX, lanternZ) || 1;
const lanternOutX = lanternX / toPondLen, lanternOutZ = lanternZ / toPondLen;
const lanternCam = [lanternX + lanternOutX * 1.5, lanternCore[1] + 0.16, lanternZ + lanternOutZ * 1.5];

export const PHOTO_SHOTS = [
  {
    id: 'dawn-gold-pond', name: '晨曦金池', tag: '全景 · 日出', group: 0,
    file: '01_全景_晨曦金池.png', desc: '朝阳越过山坳与花桥，晨雾浮在睡莲池上',
    pos: dawnPos, target: dawnTarget, fov: 44, hour: 6.35, aspect: 16 / 9, res: [2560, 1440],
    focus: dist3(dawnPos, [6, 1.5, 0]), cocScale: 9, maxCoC: 4,
    godRays: 0.32, ao: 0.48, exposure: 1.02, contrast: 0.15, saturation: 0.1,
    shadowTint: '#273b66', highTint: '#ffe2b8', bloomBoost: 1.0, mist: 0.95, shaftBoost: 1.35,
    guard: { camClear: 3.2, rayDist: 26, macro: false },
  },
  {
    id: 'noon-jade-reflection', name: '晴空碧影', tag: '全景 · 正午', group: 0,
    file: '02_全景_晴空碧影.png', desc: '正午清透蓝天、睡莲倒影与水榭飞檐的锐利高光',
    pos: [-14.2, 4.4, 9.2], target: [3.2, 3.0, -2.2], fov: 46, hour: 11.15, aspect: 16 / 9, res: [2560, 1440],
    focus: 22, cocScale: 5, maxCoC: 2.5,
    godRays: 0.0, ao: 0.52, exposure: 1.02, contrast: 0.17, saturation: 0.14,
    shadowTint: '#1d3557', highTint: '#fff7e8', bloomBoost: 0.95, mist: 0.12, shaftBoost: 0.7,
    guard: { camClear: 3.4, rayDist: 28, macro: false },
  },
  {
    id: 'sunset-molten-gold', name: '夕照流金', tag: '全景 · 落日', group: 0,
    file: '03_全景_夕照流金.png', desc: '落日沉入西山口，熔金水道穿过莲叶与初亮灯火',
    pos: duskPos, target: duskTarget, fov: 46, hour: 17.78, aspect: 16 / 9, res: [2560, 1440],
    focus: dist3(duskPos, [0, 1.5, -4]), cocScale: 7, maxCoC: 3.5,
    godRays: 0.28, ao: 0.5, exposure: 1.0, contrast: 0.17, saturation: 0.05,
    shadowTint: '#232c58', highTint: '#ffca8a', bloomBoost: 1.0, mist: 0.7, shaftBoost: 1.35,
    guard: { camClear: 3.0, rayDist: 26, macro: false },
  },
  {
    id: 'moongate-bamboo-shadow', name: '月门斜照', tag: '全景 · 庭院', group: 0,
    file: '04_全景_月门斜照.png', desc: '斜阳把竹影印在粉墙上，前景玫瑰虚化成色块',
    pos: MOON_GATE_VIEW.pos, target: MOON_GATE_VIEW.target, fov: MOON_GATE_VIEW.fov, hour: MOON_GATE_VIEW.hour, aspect: 16 / 9, res: [2560, 1440],
    focus: dist3(MOON_GATE_VIEW.pos, MOON_GATE_VIEW.target), cocScale: 5, maxCoC: 3.2,
    godRays: 0.12, ao: 0.56, exposure: 1.03, contrast: 0.16, saturation: 0.1,
    shadowTint: '#34365e', highTint: '#ffe0b5', bloomBoost: 1.05, mist: 0.25, shaftBoost: 1.1,
    guard: { camClear: 1.4, rayDist: 16, macro: false },
  },
  {
    id: 'courtyard-maple-shade', name: '庭院疏影', tag: '全景 · 庭院深秀', group: 0,
    file: '05_全景_庭院疏影.png', desc: '晨光斜切过红枫与太湖石，青砖庭院拉出长影',
    pos: courtInPos, target: courtInTarget, fov: 52, hour: 9.85, aspect: 16 / 9, res: [2560, 1440],
    focus: dist3(courtInPos, courtInTarget), cocScale: 7, maxCoC: 5.5,
    godRays: 0.16, ao: 0.58, exposure: 1.06, contrast: 0.17, saturation: 0.1,
    shadowTint: '#293a5c', highTint: '#ffe6c4', bloomBoost: 1.0, mist: 0.1, shaftBoost: 1.25,
    guard: { camClear: 1.2, rayDist: 14, macro: false },
  },
  {
    id: 'moonlit-lantern-pond', name: '月下灯影', tag: '全景 · 月光', group: 0,
    file: '06_全景_月下灯影.png', desc: '冷蓝月光铺满水面，暖灯与萤火在水榭与月门边亮起',
    pos: moonPos, target: moonTarget, fov: 46, hour: 21.35, aspect: 16 / 9, res: [2560, 1440],
    focus: dist3(moonPos, [0.8, 1.5, -10.5]), cocScale: 3, maxCoC: 2,
    godRays: 0.14, ao: 0.52, exposure: 1.12, contrast: 0.18, saturation: 0.12,
    shadowTint: '#101c3c', highTint: '#b8d4ff', bloomBoost: 1.25, mist: 0.85, shaftBoost: 0.9,
    guard: { camClear: 3.4, rayDist: 28, macro: false },
  },
  {
    id: 'backlit-rose-butterfly', name: '逆光玫瑰与蝶', tag: '细节 · 微距', group: 1,
    file: '07_细节_逆光玫瑰与蝶.png', desc: '薄瓣透出琥珀光，露珠、花瓣上的蝴蝶与金色水波散景',
    pos: ROSE_MACRO.camPos, target: roseMacroTarget, fov: 32, hour: ROSE_MACRO.hour, aspect: 3 / 2, res: [2400, 1600],
    focus: dist3(ROSE_MACRO.camPos, roseFocusPt), cocScale: 30, maxCoC: 24,
    godRays: 0.08, ao: 0.42, exposure: 1.0, contrast: 0.15, saturation: 0.07,
    shadowTint: '#2a2638', highTint: '#ffe6c8', bloomBoost: 1.15, mist: 0.6, shaftBoost: 1.1,
    guard: { camClear: 0.52, rayDist: 5.5, macro: true },
  },
  {
    id: 'dew-lotus-dragonfly', name: '晨露睡莲与蜻蜓', tag: '细节 · 微距', group: 1,
    file: '08_细节_晨露睡莲与蜻蜓.png', desc: '象牙色到绯红的渐变花瓣、金色花蕊与停在花苞上的蜻蜓',
    pos: LOTUS_MACRO.camPos, target: lotusMacroTarget, fov: 34, hour: LOTUS_MACRO.hour, aspect: 3 / 2, res: [2400, 1600],
    focus: dist3(LOTUS_MACRO.camPos, LOTUS_MACRO.center) - 0.03, cocScale: 26, maxCoC: 24,
    godRays: 0.06, ao: 0.44, exposure: 1.0, contrast: 0.16, saturation: 0.08,
    shadowTint: '#183442', highTint: '#ffe9c8', bloomBoost: 1.2, mist: 0.45, shaftBoost: 1.0,
    guard: { camClear: 0.5, rayDist: 6, macro: true },
  },
  {
    id: 'wisteria-cascade-light', name: '紫藤流霞', tag: '细节 · 竖幅', group: 1,
    file: '09_细节_紫藤流霞.png', desc: '成串蝶形花穗垂落，晨光从叶隙穿过紫雾般的花序',
    pos: WISTERIA_MACRO.camPos, target: WISTERIA_MACRO.center, fov: 36, hour: WISTERIA_MACRO.hour, aspect: 2 / 3, res: [1800, 2700],
    focus: dist3(WISTERIA_MACRO.camPos, WISTERIA_MACRO.center) - 0.05, cocScale: 24, maxCoC: 20,
    godRays: 0.14, ao: 0.4, exposure: 1.0, contrast: 0.16, saturation: 0.1,
    shadowTint: '#252042', highTint: '#ffe5c2', bloomBoost: 1.1, mist: 0.2, shaftBoost: 1.45,
    guard: { camClear: 0.55, rayDist: 5, macro: true },
  },
  {
    id: 'basin-lotus-lacquer', name: '莲缸映窗', tag: '细节 · 庭院', group: 1,
    file: '10_细节_莲缸映窗.png', desc: '石砌莲缸深色水镜映着朱漆门扇与漏窗暖光',
    pos: BASIN_MACRO.camPos, target: BASIN_MACRO.bloom, fov: 34, hour: 9.35, aspect: 3 / 2, res: [2400, 1600],
    focus: dist3(BASIN_MACRO.camPos, BASIN_MACRO.bloom) - 0.02, cocScale: 15, maxCoC: 14,
    godRays: 0.08, ao: 0.5, exposure: 1.06, contrast: 0.18, saturation: 0.12,
    shadowTint: '#2b2530', highTint: '#ffe3bd', bloomBoost: 1.05, mist: 0.0, shaftBoost: 1.1,
    guard: { camClear: 0.55, rayDist: 5, macro: true },
  },
  {
    id: 'stone-lantern-blue-hour', name: '石灯暖蓝', tag: '细节 · 夜景', group: 1,
    file: '11_细节_石灯暖蓝.png', desc: '苔石灯笼的暖橙光晕与远处冷蓝月色湖光形成冷暖对撞',
    pos: lanternCam, target: lanternCore, fov: 40, hour: 20.35, aspect: 3 / 2, res: [2400, 1600],
    focus: dist3(lanternCam, lanternCore) - 0.14, cocScale: 18, maxCoC: 15,
    godRays: 0.0, ao: 0.48, exposure: 1.0, contrast: 0.16, saturation: 0.08,
    shadowTint: '#142242', highTint: '#ffd39c', bloomBoost: 0.85, mist: 0.4, shaftBoost: 0.8,
    guard: { camClear: 0.65, rayDist: 8, macro: true },
  },
  {
    id: 'wisteria-pergola-sun', name: '紫廊晨光', tag: '细节 · 花廊', group: 1,
    file: '12_细节_紫廊晨光.png', desc: '沿花廊纵深望去，紫藤花穗在斜照里层层发亮，花桥隐现尽头',
    pos: [0, 0, 0], target: [0, 0, 0], fov: 42, hour: 7.55, aspect: 3 / 2, res: [2400, 1600],
    focus: 4.2, cocScale: 12, maxCoC: 8,
    godRays: 0.26, ao: 0.45, exposure: 1.05, contrast: 0.17, saturation: 0.13,
    shadowTint: '#28264a', highTint: '#ffe2ba', bloomBoost: 1.12, mist: 0.25, shaftBoost: 1.35,
    guard: { camClear: 0.9, rayDist: 14, macro: false },
  },
];

{
  const p12 = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, -3.4, -0.32);
  const t12 = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, 7.8, 0.05);
  const f12 = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, 1.6, -0.1);
  const s = PHOTO_SHOTS[11];
  s.pos = [p12.x, PERGOLA.floorY + 1.46, p12.z];
  s.target = [t12.x, PERGOLA.floorY + 1.12, t12.z];
  s.focus = dist3(s.pos, [f12.x, PERGOLA.floorY + 1.5, f12.z]);
}

export const PHOTO_GUARDS = PHOTO_SHOTS.map((s) => ({ pos: { x: s.pos[0], y: s.pos[1], z: s.pos[2] }, target: { x: s.target[0], y: s.target[1], z: s.target[2] }, macro: s.guard.macro, camClear: s.guard.camClear, rayDist: s.guard.rayDist }));
