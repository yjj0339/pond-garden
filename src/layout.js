export function pondRadius(theta) {
  return 11.2 + 1.5 * Math.sin(2 * theta + 0.6) + 1.1 * Math.cos(3 * theta - 0.4) + 0.65 * Math.sin(4 * theta + 1.3);
}

let dZero = -0.37;
(function solveShoreD() {
  let t = 0.65;
  for (let i = 0; i < 20; i++) {
    const f = t * t * (3 - 2 * t) - 1.95 / 2.55;
    const df = 6 * t * (1 - t);
    t -= f / df;
  }
  dZero = -3.8 + 5.0 * t;
})();

export function shoreOffset() {
  return dZero;
}

export function shoreRadius(theta) {
  return pondRadius(theta) + dZero;
}

export function localToWorldXZ(cx, cz, yaw, lx, lz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { x: cx + c * lx + s * lz, z: cz - s * lx + c * lz };
}

export function worldToLocalXZ(cx, cz, yaw, wx, wz) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const dx = wx - cx;
  const dz = wz - cz;
  return { x: c * dx - s * dz, z: s * dx + c * dz };
}

export const COURTYARD = (() => {
  const x = 16.4;
  const z = -18.2;
  const yaw = Math.atan2(-x, -z);
  return {
    x, z, yaw,
    soilY: 1.32,
    floorY: 1.56,
    wallX: 7.6,
    frontZ: 6.8,
    courtBackZ: -5.4,
    hallBackZ: -10.6,
    sideBackZ: -10.8,
    gateRadius: 1.16,
    gateCenterY: 1.28,
  };
})();

export const PERGOLA = (() => {
  const x = -13.4;
  const z = 17.6;
  const dirX = 0.82;
  const dirZ = -0.57;
  const yaw = Math.atan2(-dirZ, dirX);
  return { x, z, yaw, soilY: 1.18, floorY: 1.3, halfL: 6.75, halfW: 1.6, height: 2.65 };
})();

export const BAMBOO_PAV = (() => {
  const x = -21.5;
  const z = -16.5;
  const yaw = Math.atan2(4.1, 4.3);
  return { x, z, yaw, soilY: 1.32, floorY: 1.58, radius: 2.55 };
})();

export const WATER_PAV = (() => {
  const th = (-86 * Math.PI) / 180;
  const r = pondRadius(th) - 1.05;
  const x = r * Math.cos(th);
  const z = r * Math.sin(th);
  const yaw = Math.atan2(-x, -z);
  return { x, z, yaw, deckY: 0.98, halfW: 1.85, halfD: 1.65, soilY: 0.62 };
})();

function shorePt(deg, off) {
  const th = (deg * Math.PI) / 180;
  const r = shoreRadius(th) + off;
  return [r * Math.cos(th), r * Math.sin(th)];
}

function cyWorld(lx, lz) {
  const p = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, lx, lz);
  return [p.x, p.z];
}

function pgWorld(s, t = 0) {
  const p = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, s, t);
  return [p.x, p.z];
}

export const COURTYARD_APPROACH_PTS = (() => {
  const j = shorePt(-47.6, 2.55);
  return [j, cyWorld(0.25, 10.4), cyWorld(0.1, 9.0), cyWorld(0, 7.65), cyWorld(0, 6.85)];
})();

export const BAMBOO_PATH_PTS = (() => {
  const j = shorePt(205.5, 2.55);
  const bp = (lx, lz) => {
    const p = localToWorldXZ(BAMBOO_PAV.x, BAMBOO_PAV.z, BAMBOO_PAV.yaw, lx, lz);
    return [p.x, p.z];
  };
  return [j, bp(1.1, 11.4), bp(0.75, 10.2), bp(0.35, 8.2), bp(0.1, 6.2), bp(0, 4.4), bp(0, 2.55)];
})();

export const PERGOLA_CONNECT_PTS = (() => {
  const j = shorePt(119.2, 2.55);
  return [j, pgWorld(8.2, 0.35), pgWorld(7.0, 0.08), pgWorld(5.8, 0)];
})();

export const STONE_PATHS = [
  { pts: COURTYARD_APPROACH_PTS, width: 1.5 },
  { pts: BAMBOO_PATH_PTS, width: 1.45 },
  { pts: PERGOLA_CONNECT_PTS, width: 1.4 },
];

export const PATH_JUNCTIONS = [
  ...STONE_PATHS.map((p) => ({ x: p.pts[0][0], z: p.pts[0][1], r: 2.15 })),
];

export const LANDSCAPE_PADS = [
  {
    x: COURTYARD.x, z: COURTYARD.z, yaw: COURTYARD.yaw,
    cxLocal: 0, czLocal: -1.8, hx: 8.2, hz: 9.4, round: 1.6,
    y: COURTYARD.soilY, blend: 3.6,
  },
  {
    x: PERGOLA.x, z: PERGOLA.z, yaw: PERGOLA.yaw,
    cxLocal: 0, czLocal: 0, hx: 7.4, hz: 2.15, round: 1.2,
    y: PERGOLA.soilY, blend: 2.6,
  },
  {
    x: BAMBOO_PAV.x, z: BAMBOO_PAV.z, yaw: BAMBOO_PAV.yaw,
    cxLocal: 0, czLocal: 0, hx: 3.5, hz: 3.5, round: 1.75,
    y: BAMBOO_PAV.soilY, blend: 2.8,
  },
];

function clampN(x, a, b) {
  return x < a ? a : x > b ? b : x;
}

function smooth(a, b, x) {
  const t = clampN((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function padSDF(p, wx, wz) {
  const l = worldToLocalXZ(p.x, p.z, p.yaw, wx, wz);
  const dx = Math.abs(l.x - p.cxLocal) - (p.hx - p.round);
  const dz = Math.abs(l.z - p.czLocal) - (p.hz - p.round);
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - p.round;
}

export function applyLandscapePads(wx, wz, h) {
  let out = h;
  for (const p of LANDSCAPE_PADS) {
    const sd = padSDF(p, wx, wz);
    if (sd < p.blend) {
      const w = 1 - smooth(0, p.blend, sd);
      out = out + (p.y - out) * w;
    }
  }
  return out;
}

function distToSeg(x, z, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz || 1e-8;
  const t = clampN(((x - ax) * vx + (z - az) * vz) / l2, 0, 1);
  return Math.hypot(x - (ax + vx * t), z - (az + vz * t));
}

export function distToPolyline(x, z, pts) {
  let m = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const d = distToSeg(x, z, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < m) m = d;
  }
  return m;
}

export function newStonePathDistance(x, z) {
  let m = Infinity;
  for (const p of STONE_PATHS) {
    const d = distToPolyline(x, z, p.pts);
    if (d < m) m = d;
  }
  return m;
}

export function inRectLocal(wx, wz, cx, cz, yaw, hx, czLocal, hz) {
  const l = worldToLocalXZ(cx, cz, yaw, wx, wz);
  return Math.abs(l.x) <= hx && Math.abs(l.z - czLocal) <= hz;
}

export function waterPavWalkwayPoints() {
  const back = localToWorldXZ(WATER_PAV.x, WATER_PAV.z, WATER_PAV.yaw, 0, -WATER_PAV.halfD);
  const shoreEnd = shorePt(-86, 4.35);
  return [[back.x, back.z], shoreEnd];
}

export function inSolidFootprint(wx, wz, margin = 0) {
  if (inRectLocal(wx, wz, COURTYARD.x, COURTYARD.z, COURTYARD.yaw, COURTYARD.wallX + 0.22 + margin, (COURTYARD.sideBackZ + COURTYARD.frontZ) * 0.5, (COURTYARD.frontZ - COURTYARD.sideBackZ) * 0.5 + 0.22 + margin)) return true;
  if (inRectLocal(wx, wz, PERGOLA.x, PERGOLA.z, PERGOLA.yaw, PERGOLA.halfL + 0.15 + margin, 0, PERGOLA.halfW + 0.18 + margin)) return true;
  if (Math.hypot(wx - BAMBOO_PAV.x, wz - BAMBOO_PAV.z) < BAMBOO_PAV.radius + 0.75 + margin) return true;
  if (inRectLocal(wx, wz, BAMBOO_PAV.x, BAMBOO_PAV.z, BAMBOO_PAV.yaw, 0.88 + margin, 3.48, 0.46 + margin)) return true;
  if (inRectLocal(wx, wz, WATER_PAV.x, WATER_PAV.z, WATER_PAV.yaw, WATER_PAV.halfW + 0.2 + margin, 0, WATER_PAV.halfD + 0.2 + margin)) return true;
  const w = waterPavWalkwayPoints();
  if (distToPolyline(wx, wz, w) < 1.05 + margin) return true;
  return false;
}

export function inExpansionAvoid(wx, wz) {
  if (inSolidFootprint(wx, wz, 0.35)) return true;
  if (newStonePathDistance(wx, wz) < 1.42) return true;
  if (inRectLocal(wx, wz, COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 2.9, 10.2, 3.4)) return true;
  return false;
}

export function isNearPathJunction(wx, wz, extra = 0) {
  for (const j of PATH_JUNCTIONS) {
    if (Math.hypot(wx - j.x, wz - j.z) < j.r + extra) return true;
  }
  const w = waterPavWalkwayPoints();
  if (distToPolyline(wx, wz, w) < 1.3 + extra) return true;
  return false;
}

export function intersectsNewRoofs(wx, wz, crownR, bottomY, topY) {
  const cr = crownR * 0.8;
  if (topY > BAMBOO_PAV.floorY + 1.6 && bottomY < BAMBOO_PAV.floorY + 5.5) {
    if (Math.hypot(wx - BAMBOO_PAV.x, wz - BAMBOO_PAV.z) < 3.45 + cr) return true;
  }
  if (topY > WATER_PAV.deckY + 2.1 && bottomY < WATER_PAV.deckY + 4.9) {
    if (inRectLocal(wx, wz, WATER_PAV.x, WATER_PAV.z, WATER_PAV.yaw, WATER_PAV.halfW + cr + 0.8, 0, WATER_PAV.halfD + cr + 0.8)) return true;
  }
  if (topY > PERGOLA.floorY + 2.3 && bottomY < PERGOLA.floorY + 3.5) {
    if (inRectLocal(wx, wz, PERGOLA.x, PERGOLA.z, PERGOLA.yaw, PERGOLA.halfL + cr + 0.4, 0, PERGOLA.halfW + cr + 0.3)) return true;
  }
  if (topY > COURTYARD.floorY + 1.5 && bottomY < COURTYARD.floorY + 6.6) {
    if (inRectLocal(wx, wz, COURTYARD.x, COURTYARD.z, COURTYARD.yaw, COURTYARD.wallX + cr + 0.5, -2.0, 8.8 + cr + 0.5)) return true;
  }
  return false;
}

export function floorHeightAt(wx, wz) {
  let f = -Infinity;
  if (inRectLocal(wx, wz, COURTYARD.x, COURTYARD.z, COURTYARD.yaw, COURTYARD.wallX - 0.15, (COURTYARD.courtBackZ + COURTYARD.frontZ) * 0.5, (COURTYARD.frontZ - COURTYARD.courtBackZ) * 0.5)) {
    f = Math.max(f, COURTYARD.floorY);
  }
  if (inRectLocal(wx, wz, COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 5.5, (-10.6 + -5.4) * 0.5, 2.6)) {
    f = Math.max(f, COURTYARD.floorY + 0.42);
  }
  if (inRectLocal(wx, wz, PERGOLA.x, PERGOLA.z, PERGOLA.yaw, PERGOLA.halfL, 0, PERGOLA.halfW)) f = Math.max(f, PERGOLA.floorY);
  if (Math.hypot(wx - BAMBOO_PAV.x, wz - BAMBOO_PAV.z) < BAMBOO_PAV.radius + 0.35) f = Math.max(f, BAMBOO_PAV.floorY);
  if (inRectLocal(wx, wz, WATER_PAV.x, WATER_PAV.z, WATER_PAV.yaw, WATER_PAV.halfW, 0, WATER_PAV.halfD)) f = Math.max(f, WATER_PAV.deckY);
  return f;
}
