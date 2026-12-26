import * as THREE from 'three';
import {
  GeoBucket, matAt, addLatticeWindow, addDoorLeaf, buildGableRoof, buildPolyRoof,
  gableSegmentWallGeometry, buildScholarRockCluster, addStoneTableSet, addPalaceLantern,
  addBambooFence, latheMesh,
} from './architecture.js';
import { makeTube } from './geometry.js';
import { applySurfaceDetail } from './surface.js';
import { PALETTES } from './plants.js';
import { mulberry32, fbmSmooth } from './math.js';
import {
  COURTYARD, PERGOLA, BAMBOO_PAV, WATER_PAV, STONE_PATHS, BAMBOO_PATH_PTS,
  localToWorldXZ, inSolidFootprint, newStonePathDistance, waterPavWalkwayPoints,
  shoreRadius,
} from './layout.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function worldMat(cx, cz, yaw) {
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(cx, 0, cz);
}

function transferParts(src, dst, m) {
  for (const g of src.parts) {
    if (m) g.applyMatrix4(m);
    dst.parts.push(g);
  }
  src.parts = [];
}

function segMatrix(x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const L = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  return { L, m: new THREE.Matrix4().makeRotationY(yaw).setPosition(x0, 0, z0) };
}

function segBox(segM, w, h, d, u, y, zOff, color, jitter = 0) {
  const m = new THREE.Matrix4().makeTranslation(u, y, zOff).premultiply(segM);
  const g = new THREE.BoxGeometry(w, h, d);
  return { g, m, color, jitter };
}

class Builder {
  constructor() {
    this.b = {
      wall: new GeoBucket(), roof: new GeoBucket(), stone: new GeoBucket(), wood: new GeoBucket(),
      bamboo: new GeoBucket(), paper: new GeoBucket(), redGlow: new GeoBucket(),
    };
  }

  add(name, geo, m = null, color = 0xffffff, jitter = 0) {
    this.b[name].add(geo, m, color, jitter);
    geo.dispose();
  }

  box(name, w, h, d, m, color, jitter = 0) {
    this.add(name, new THREE.BoxGeometry(w, h, d), m, color, jitter);
  }

  cyl(name, rt, rb, h, seg, m, color) {
    this.add(name, new THREE.CylinderGeometry(rt, rb, h, seg, 1), m, color);
  }

  tube(name, pts, r0, r1, seg, tseg, color, m = null) {
    this.add(name, makeTube(pts, r0, r1, seg, tseg), m, color);
  }

  ring(name, cx, cy, cz, rOuter, rInner, depth, color, seg = 56) {
    const s = new THREE.Shape();
    s.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, rInner, 0, Math.PI * 2, true);
    s.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: seg });
    g.translate(0, 0, -depth * 0.5);
    g.rotateX(-Math.PI / 2);
    this.add(name, g, new THREE.Matrix4().makeTranslation(cx, cy, cz), color);
  }

  finish(worldM, mats, parent) {
    const meshes = {};
    for (const [key, bucket] of Object.entries(this.b)) {
      if (!bucket.parts.length) continue;
      const g = bucket.build();
      if (worldM) g.applyMatrix4(worldM);
      const mesh = new THREE.Mesh(g, mats[key]);
      mesh.castShadow = key !== 'paper' && key !== 'redGlow';
      mesh.receiveShadow = key !== 'paper' && key !== 'redGlow';
      mesh.layers.enable(1);
      parent.add(mesh);
      meshes[key] = mesh;
    }
    return meshes;
  }
}

function addWallCoping(c, segM, L, topY, th) {
  const halfRun = th * 0.5 + 0.18;
  const rise = 0.2;
  const ang = Math.atan2(rise, halfRun);
  const slopeLen = Math.hypot(halfRun, rise);
  for (const side of [-1, 1]) {
    const localM = new THREE.Matrix4().makeTranslation(L * 0.5, topY + 0.13, side * halfRun * 0.5)
      .multiply(new THREE.Matrix4().makeRotationX(side * ang))
      .premultiply(segM);
    c.box('roof', L + 0.08, 0.055, slopeLen, localM, '#333a44');
    for (let u = 0.14; u < L - 0.06; u += 0.28) {
      c.tube('roof', [V3(u, topY + 0.25, 0), V3(u, topY + 0.055, side * halfRun)], 0.033, 0.04, 5, 2, '#4c5563', segM);
    }
  }
  c.tube('roof', [V3(-0.06, topY + 0.26, 0), V3(L + 0.06, topY + 0.26, 0)], 0.075, 0.075, 7, 2, '#2b313a', segM);
}

function addWallRun(c, x0, z0, x1, z1, th, H, baseY, openings) {
  const { L, m: segM } = segMatrix(x0, z0, x1, z1);
  const topAbs = baseY + H;
  const wallCol = '#ece8dd';

  const wallBox = (u0, u1, y0, y1, col = wallCol, name = 'wall', extraD = 0) => {
    if (u1 - u0 <= 0.002 || y1 - y0 <= 0.002) return;
    const s = segBox(segM, u1 - u0, y1 - y0, th + extraD, (u0 + u1) * 0.5, (y0 + y1) * 0.5, 0, col);
    c.add(name, s.g, s.m, s.color);
  };

  const sorted = [...openings].sort((a, b) => (a.u - (a.bayW || a.w) * 0.5) - (b.u - (b.bayW || b.w) * 0.5));
  let cur = 0;
  const solidIntervals = [];

  for (const op of sorted) {
    const bw = op.bayW || op.w;
    const uL = Math.max(0, op.u - bw * 0.5);
    const uR = Math.min(L, op.u + bw * 0.5);
    if (uL > cur) {
      wallBox(cur, uL, baseY, topAbs);
      solidIntervals.push([cur, uL]);
    }
    if (op.moon) {
      const s = new THREE.Shape();
      s.moveTo(uL, baseY);
      s.lineTo(uR, baseY);
      s.lineTo(uR, topAbs);
      s.lineTo(uL, topAbs);
      s.closePath();
      const hole = new THREE.Path();
      hole.absarc(op.u, op.cy, op.r, 0, Math.PI * 2, true);
      s.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 56 });
      g.translate(0, 0, -th * 0.5);
      c.add('wall', g, segM, wallCol);

      const ringS = new THREE.Shape();
      ringS.absarc(op.u, op.cy, op.r + 0.115, 0, Math.PI * 2, false);
      const ringH = new THREE.Path();
      ringH.absarc(op.u, op.cy, op.r - 0.012, 0, Math.PI * 2, true);
      ringS.holes.push(ringH);
      const rg = new THREE.ExtrudeGeometry(ringS, { depth: th + 0.09, bevelEnabled: false, curveSegments: 56 });
      rg.translate(0, 0, -(th + 0.09) * 0.5);
      c.add('stone', rg, segM, '#8f8a7f');

      const sm = segBox(segM, op.r * 2 - 0.06, 0.1, th + 0.16, op.u, baseY + 0.09, 0, '#9c978c');
      c.add('stone', sm.g, sm.m, sm.color);
    } else {
      wallBox(uL, uR, baseY, op.bottom);
      wallBox(uL, uR, op.top, topAbs);
      const cm = new THREE.Matrix4().makeTranslation(op.u, (op.bottom + op.top) * 0.5, 0).premultiply(segM);
      addLatticeWindow(c.b.wood, c.b.stone, op.paper ? c.b.paper : null, cm, op.w, op.h, {
        stoneColor: op.stoneColor || '#8f8b81',
        paperColor: '#f6e1ba',
        depth: th * 0.6,
        paperBack: 0.07,
      });
    }
    cur = Math.max(cur, uR);
  }
  if (cur < L) {
    wallBox(cur, L, baseY, topAbs);
    solidIntervals.push([cur, L]);
  }

  for (const [a, e] of solidIntervals) {
    wallBox(a, e, baseY - 0.02, baseY + 0.44, '#7e858e', 'stone', 0.06);
  }
  addWallCoping(c, segM, L, topAbs, th);
}

function addBrickField(c, bounds, skipFn, F, seed = 5, bw = 0.4, bd = 0.19, palette = ['#6f7680', '#767d86', '#68707a', '#7b828a']) {
  const rng = mulberry32(seed);
  const [xMin, xMax, zMin, zMax] = bounds;
  const stepX = bw + 0.016;
  const stepZ = bd + 0.016;
  let row = 0;
  for (let z = zMin + bd * 0.5; z <= zMax - bd * 0.5; z += stepZ, row++) {
    const off = row % 2 ? stepX * 0.5 : 0;
    for (let x = xMin + bw * 0.5 - off; x <= xMax - bw * 0.5; x += stepX) {
      if (x < xMin + bw * 0.5 - 0.01) continue;
      if (skipFn(x, z)) continue;
      c.box('stone', bw, 0.026, bd, matAt(x, F - 0.013, z), palette[Math.floor(rng() * palette.length)], (rng() - 0.5) * 0.05);
    }
  }
}

function addFlowerBed(c, cx, cz, w, d, F, extraItems, toWorld, terrainHeight, rng, typeMix = 'mix') {
  const curbT = 0.14;
  const curbTop = F + 0.34;
  const curbBot = F - 0.04;
  const curbH = curbTop - curbBot;
  const curbY = (curbTop + curbBot) * 0.5;
  const stoneCol = '#8e8b82';
  c.box('stone', w, curbH, curbT, matAt(cx, curbY, cz - d * 0.5 + curbT * 0.5), stoneCol);
  c.box('stone', w, curbH, curbT, matAt(cx, curbY, cz + d * 0.5 - curbT * 0.5), stoneCol);
  c.box('stone', curbT, curbH, d - curbT * 2 + 0.02, matAt(cx - w * 0.5 + curbT * 0.5, curbY, cz), stoneCol);
  c.box('stone', curbT, curbH, d - curbT * 2 + 0.02, matAt(cx + w * 0.5 - curbT * 0.5, curbY, cz), stoneCol);
  c.box('stone', w - curbT * 2 + 0.04, 0.3, d - curbT * 2 + 0.04, matAt(cx, F + 0.11, cz), '#3a2f24');

  const nx = Math.max(1, Math.floor((w - 0.3) / 0.38));
  const nz = Math.max(1, Math.floor((d - 0.3) / 0.38));
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const lx = cx - (w - 0.34) * 0.5 + ((w - 0.34) * (i + 0.5)) / nx + (rng() - 0.5) * 0.06;
      const lz = cz - (d - 0.34) * 0.5 + ((d - 0.34) * (j + 0.5)) / nz + (rng() - 0.5) * 0.06;
      const wp = toWorld(lx, lz);
      const isHyd = typeMix === 'hyd' || (typeMix === 'mix' && (i + j) % 3 === 0);
      if (isHyd) {
        extraItems.hydrangea.push({
          x: wp.x, y: F + 0.24, z: wp.z, scale: 0.52 + rng() * 0.14, rot: rng() * 6.28,
          color: PALETTES.hydrangea[Math.floor(rng() * PALETTES.hydrangea.length)],
        });
      } else {
        extraItems.rose.push({
          x: wp.x, y: F + 0.24, z: wp.z, scale: 0.88 + rng() * 0.18, rot: rng() * 6.28,
          color: PALETTES.rose[Math.floor(rng() * PALETTES.rose.length)].clone(),
        });
      }
    }
  }
  void terrainHeight;
}

function buildCourtyard(ctx) {
  const C = COURTYARD;
  const F = C.floorY;
  const S = C.soilY;
  const WX = C.wallX;
  const FZ = C.frontZ;
  const wallTh = 0.34;
  const wallH = 2.75;

  const c = new Builder();
  const w2 = (lx, lz) => {
    const p = localToWorldXZ(C.x, C.z, C.yaw, lx, lz);
    return { x: p.x, z: p.z };
  };

  const platBot = S - 0.55;
  const platTop = F - 0.03;
  putFoundationBox(c, -WX - 0.38, WX + 0.38, -10.8, FZ + 0.38, platBot, platTop, '#999fa6');
  c.box('stone', 14.84, 0.06, 11.84, matAt(0, F - 0.05, (6.56 - 5.26) * 0.5), '#4a5058');

  const HF = F + 0.42;
  const hallPlatZ0 = -10.95;
  const hallPlatZ1 = -4.8;

  const skipBrick = (x, z) => {
    if (x > -5.92 && x < 5.92 && z < hallPlatZ1 + 0.02) return true;
    if (x > -1.74 && x < 1.74 && z < -4.16) return true;
    if (Math.abs(x) < 1.13 && z > -4.2 && z < 3.36) return true;
    if (Math.abs(x) < 1.13 && z > 5.82 && z < FZ) return true;
    if (Math.hypot(x, z - 4.6) < 1.27) return true;
    if (Math.abs(x + 3.6) < 1.42 && Math.abs(z - 0.6) < 1.3) return true;
    if (Math.abs(x + 4.3) < 1.42 && Math.abs(z + 2.6) < 1.12) return true;
    if (Math.abs(x - 3.5) < 0.88 && Math.abs(z + 0.4) < 0.88) return true;
    if (Math.abs(x + 6.8) < 0.62 && z > -3.78 && z < 0.18) return true;
    if (Math.abs(x - 6.8) < 0.62 && z > -3.78 && z < -0.42) return true;
    return false;
  };

  addBrickField(c, [-7.4, 7.4, -5.24, 6.54], skipBrick, F, 21);

  for (const [za, zb] of [[-4.2, 3.34], [5.84, 6.52]]) {
    for (let z = za + 0.28; z < zb - 0.1; z += 0.57) {
      c.box('stone', 0.98, 0.06, 0.53, matAt(0, F - 0.006, z), '#a6a296', 0.012);
    }
  }

  const medX = 0, medZ = 4.6;
  c.cyl('stone', 1.23, 1.23, 0.052, 40, matAt(medX, F - 0.014, medZ), '#545b64');
  for (const [ro, ri, col] of [[1.21, 1.08, '#cfc7b3'], [1.06, 0.94, '#636b76'], [0.92, 0.8, '#d6ceba'], [0.78, 0.66, '#5d6570']]) {
    c.ring('stone', medX, F + 0.018, medZ, ro, ri, 0.012, col, 40);
  }
  c.cyl('stone', 0.64, 0.64, 0.016, 32, matAt(medX, F + 0.02, medZ), '#cfc7b3');
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2;
    const pg = new THREE.SphereGeometry(0.16, 8, 4);
    pg.scale(0.85, 0.06, 1.35);
    c.add('stone', pg, matAt(medX + Math.cos(a) * 0.33, F + 0.036, medZ + Math.sin(a) * 0.33, 0, -a + Math.PI / 2, 0), '#e7dfca');
  }
  c.cyl('stone', 0.14, 0.14, 0.014, 16, matAt(medX, F + 0.033, medZ), '#b98b3d');

  addWallRun(c, -WX, FZ, WX, FZ, wallTh, wallH, F - 0.04, [
    { u: WX - 4.5, w: 1.06, h: 1.06, bottom: F + 1.09, top: F + 2.15 },
    { u: WX, bayW: 3.5, moon: true, r: C.gateRadius, cy: F + C.gateCenterY },
    { u: WX + 4.5, w: 1.06, h: 1.06, bottom: F + 1.09, top: F + 2.15 },
  ]);

  addWallRun(c, WX, FZ, WX, C.sideBackZ, wallTh, wallH, F - 0.04, [
    { u: FZ - 3.6, w: 1.12, h: 1.08, bottom: F + 1.06, top: F + 2.14 },
    { u: FZ - 0.2, w: 1.12, h: 1.08, bottom: F + 1.06, top: F + 2.14 },
  ]);
  addWallRun(c, -WX, C.sideBackZ, -WX, FZ, wallTh, wallH, F - 0.04, [
    { u: -0.2 - C.sideBackZ, w: 1.12, h: 1.08, bottom: F + 1.06, top: F + 2.14 },
    { u: 3.6 - C.sideBackZ, w: 1.12, h: 1.08, bottom: F + 1.06, top: F + 2.14 },
  ]);

  const sbZ = C.sideBackZ;
  const inset = wallTh * 0.5 + 0.01;
  addWallRun(c, -WX + inset, sbZ, -5.15, sbZ, wallTh, wallH, F - 0.04, []);
  addWallRun(c, 5.15, sbZ, WX - inset, sbZ, wallTh, wallH, F - 0.04, []);

  putFoundationBox(c, -5.85, 5.85, hallPlatZ0, hallPlatZ1, platBot, HF - 0.03, '#6f7276');
  const slabRng = mulberry32(31);
  for (let x = -5.38; x <= 5.38; x += 0.9) {
    for (let z = hallPlatZ0 + 0.42; z <= hallPlatZ1 - 0.36; z += 0.86) {
      c.box('stone', 0.86, 0.03, 0.82, matAt(x, HF - 0.015, z), slabRng() < 0.5 ? '#aba69b' : '#a29d92', (slabRng() - 0.5) * 0.03);
    }
  }
  putFoundationBox(c, -1.65, 1.65, hallPlatZ1, hallPlatZ1 + 0.32, F - 0.06, HF - 0.14, '#a8a396');
  putFoundationBox(c, -1.65, 1.65, hallPlatZ1 + 0.32, hallPlatZ1 + 0.64, F - 0.06, HF - 0.28, '#b0aba0');

  const colX = [-4.8, -1.6, 1.6, 4.8];
  const colZ = -5.45;
  const colH = 2.95;
  for (const cx of colX) {
    const bp = latheMesh([[0, 0], [0.21, 0], [0.22, 0.05], [0.18, 0.14], [0.14, 0.17], [0, 0.17]], 16);
    c.add('stone', bp, matAt(cx, HF, colZ), '#a5a095');
    c.cyl('wood', 0.118, 0.135, colH - 0.17, 14, matAt(cx, HF + 0.17 + (colH - 0.17) * 0.5, colZ), '#6e2b23');
  }
  c.box('wood', 10.2, 0.2, 0.18, matAt(0, HF + 2.82, colZ), '#5b2720');
  c.box('wood', 10.4, 0.14, 0.22, matAt(0, HF + 3.0, colZ), '#7d3328');
  c.box('wood', 10.2, 0.16, 0.16, matAt(0, HF + 2.82, -10.65), '#5b2720');

  const facadeZ = -6.15;
  const backZ = -10.67;
  const sideX = 5.2;
  const roofZC = -8.475;
  const roofHalfSpan = 3.65;
  const roofRidgeY = HF + 4.35;
  const roofEaveY = HF + 3.06;
  const surfY = (u) => roofRidgeY - (roofRidgeY - roofEaveY) * (1 - Math.pow(1 - Math.min(1, Math.abs(u)), 1.62)) + 0.16 * Math.pow(Math.abs(u), 6);
  const roofUnderYAtZ = (z) => surfY((z - roofZC) / roofHalfSpan) - 0.11;

  for (const sx of [-sideX, sideX]) {
    const g = gableSegmentWallGeometry(sbZ, facadeZ, HF - 0.02, roofUnderYAtZ, 0.26, 24);
    g.translate(sx, 0, 0);
    c.add('wall', g, null, '#eae5d9');
  }
  putFoundationBox(c, -5.08, 5.08, backZ - 0.13, backZ + 0.13, HF - 0.02, roofUnderYAtZ(backZ) - 0.02, '#eae5d9');

  for (const bx of [-3.2, 3.2]) {
    putFoundationBox(c, bx - 1.42, bx + 1.42, facadeZ - 0.11, facadeZ + 0.11, HF - 0.02, HF + 0.78, '#7b3b2e');
    c.box('wood', 3.05, 0.05, 0.3, matAt(bx, HF + 0.805, facadeZ), '#5e2c22');
    addLatticeWindow(c.b.wood, c.b.stone, c.b.paper, matAt(bx, HF + 1.66, facadeZ), 2.72, 1.66, {
      stoneColor: '#5a2e24', depth: 0.16, paperBack: 0.06, paperColor: '#f7e0b5',
    });
  }

  for (const sx of [-1.24, 1.24]) {
    addDoorLeaf(c.b.wood, c.b.paper, matAt(sx, HF + 1.18, facadeZ), 0.68, 2.36, true);
  }
  c.box('wood', 1.84, 0.18, 0.17, matAt(0, HF + 0.09, facadeZ), '#5c2b21');
  c.box('wood', 3.2, 0.26, 0.22, matAt(0, HF + 2.51, facadeZ), '#5c2b21');
  c.box('wood', 9.6, 0.2, 0.16, matAt(0, HF + 2.72, facadeZ), '#5b2720');

  const wLeaf = 0.85;
  const hLeaf = 2.32;
  for (const [hingeX, openAng, sideSign] of [[-0.88, 0.96, 1], [0.88, -0.96, -1]]) {
    const tw = new Builder();
    addDoorLeaf(tw.b.wood, tw.b.paper, new THREE.Matrix4(), wLeaf, hLeaf, true);
    const m = new THREE.Matrix4().makeTranslation(hingeX, HF + 1.18, facadeZ)
      .multiply(new THREE.Matrix4().makeRotationY(openAng))
      .multiply(new THREE.Matrix4().makeTranslation(sideSign * wLeaf * 0.5, 0, 0));
    transferParts(tw.b.wood, c.b.wood, m);
    transferParts(tw.b.paper, c.b.paper, m);
  }

  c.box('wood', 9.8, 2.9, 0.12, matAt(0, HF + 1.45, -9.35), '#4a2620');
  c.box('paper', 3.6, 2.0, 0.03, matAt(0, HF + 1.75, -9.28), '#f0d3a0');
  for (let k = -3; k <= 3; k++) c.box('wood', 0.035, 2.04, 0.04, matAt(k * 0.52, HF + 1.75, -9.25), '#5e3226');
  c.box('wood', 3.66, 0.05, 0.05, matAt(0, HF + 2.74, -9.25), '#5e3226');
  c.box('wood', 3.66, 0.05, 0.05, matAt(0, HF + 0.76, -9.25), '#5e3226');

  c.box('wood', 3.4, 0.09, 0.62, matAt(0, HF + 0.86, -8.65), '#4d221b');
  c.box('wood', 3.52, 0.05, 0.66, matAt(0, HF + 0.93, -8.65), '#5c2b21');
  for (const lx of [-1.45, 1.45]) {
    for (const lz of [-0.22, 0.22]) c.box('wood', 0.08, 0.84, 0.08, matAt(lx, HF + 0.42, -8.65 + lz), '#4d221b');
  }
  for (const sx of [-2.9, 2.9]) {
    c.box('wood', 0.56, 0.06, 0.5, matAt(sx, HF + 0.48, -8.2), '#4d221b');
    c.box('wood', 0.56, 0.56, 0.06, matAt(sx, HF + 0.78, -8.42), '#54261d');
    for (const dx of [-0.23, 0.23]) {
      for (const dz of [-0.2, 0.2]) c.box('wood', 0.05, 0.48, 0.05, matAt(sx + dx, HF + 0.24, -8.2 + dz), '#4d221b');
    }
  }

  const roof = buildGableRoof({
    halfWidthX: 5.85, halfSpanZ: roofHalfSpan, ridgeY: roofRidgeY, eaveY: roofEaveY,
    thickness: 0.13, power: 1.62, flick: 0.16, cornerLift: 0.26, zCenter: roofZC,
  });
  c.add('roof', roof.slab, null, '#2c333d');
  for (const r of roof.ribs) c.add('roof', r, null, '#3f4856');
  for (const r of roof.ridge) c.add('roof', r.geo, null, r.color);

  for (const bx of [-5.84, 5.84]) {
    for (const side of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const u = side * (k / 10);
        const cu = Math.pow(Math.abs(u), 4) * 0.26;
        pts.push(V3(bx, surfY(u) + cu - 0.01, roofZC + u * roofHalfSpan));
      }
      c.tube('wood', pts, 0.05, 0.05, 5, 10, '#3b2520');
    }
  }

  const rockPlinth = latheMesh([[0, 0], [1.24, 0], [1.28, 0.08], [1.16, 0.16], [1.12, 0.3], [1.22, 0.36], [1.22, 0.42], [0, 0.42]], 8);
  c.add('stone', rockPlinth, matAt(-3.6, F, 0.6, 0, Math.PI / 8, 0), '#a39e93');
  const rocks = buildScholarRockCluster(77, 1.0);
  const rockM = new THREE.Matrix4().compose(V3(-3.6, F + 0.38, 0.6), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.5, 0)), V3(1.15, 1.25, 1.12));
  transferParts(rocks, c.b.stone, rockM);

  c.box('stone', 1.5, 0.21, 1.5, matAt(3.5, F + 0.055, -0.4), '#9b968b');
  c.cyl('stone', 0.62, 0.66, 0.08, 20, matAt(3.5, F + 0.18, -0.4), '#473a2b');
  const mapleW = w2(3.5, -0.4);
  const st = ctx.getTreeStruct('mapleS', 733, 1.05);
  ctx.placeTreeStructure(st, mapleW.x, mapleW.z, 0.88, 1.4, 'maple', PALETTES.blossomPink);

  addStoneTableSet(c.b.stone, 4.2, F, 2.4);

  const basinX = -4.3, basinZ = -2.6, bw = 2.5, bd = 1.8, wallT = 0.24;
  c.box('stone', bw + 0.44, 0.06, bd + 0.44, matAt(basinX, F, basinZ), '#9c988e');
  c.box('stone', bw, 0.36, wallT, matAt(basinX, F + 0.2, basinZ - bd * 0.5 + wallT * 0.5), '#969187');
  c.box('stone', bw, 0.36, wallT, matAt(basinX, F + 0.2, basinZ + bd * 0.5 - wallT * 0.5), '#969187');
  c.box('stone', wallT, 0.36, bd - wallT * 2 + 0.02, matAt(basinX - bw * 0.5 + wallT * 0.5, F + 0.2, basinZ), '#8f8a80');
  c.box('stone', wallT, 0.36, bd - wallT * 2 + 0.02, matAt(basinX + bw * 0.5 - wallT * 0.5, F + 0.2, basinZ), '#8f8a80');
  c.box('stone', bw - wallT * 2, 0.04, bd - wallT * 2, matAt(basinX, F + 0.06, basinZ), '#23383c');

  const basinWaterY = F + 0.28;
  const extraLotus = [];
  const extraLotusLeaf = [];
  const extraLotusBud = [];
  addFlowerBed(c, -6.8, -1.8, 0.9, 3.6, F, ctx.extraItems, (lx, lz) => w2(lx, lz), ctx.terrainHeight, mulberry32(61), 'mix');
  addFlowerBed(c, 6.8, -2.1, 0.9, 3.2, F, ctx.extraItems, (lx, lz) => w2(lx, lz), ctx.terrainHeight, mulberry32(62), 'hyd');

  addPalaceLantern(c.b.wood, c.b.redGlow, V3(-3.2, HF + 2.72, colZ + 0.12), 1.02, 0.26);
  addPalaceLantern(c.b.wood, c.b.redGlow, V3(3.2, HF + 2.72, colZ + 0.12), 1.02, 0.26);

  for (const sx of [-1.95, 1.95]) {
    c.box('wood', 0.08, 0.08, 0.5, matAt(sx, F + 2.46, FZ - 0.39), '#4c2c22');
    c.box('wood', 0.06, 0.34, 0.06, matAt(sx, F + 2.32, FZ - 0.2), '#4c2c22');
    addPalaceLantern(c.b.wood, c.b.redGlow, V3(sx, F + 2.42, FZ - 0.56), 0.86, 0.18);
  }

  const rngB = mulberry32(83);
  for (const side of [-1, 1]) {
    for (let k = 0; k < 14; k++) {
      const lx = side * (3.2 + (k % 4) * 0.62) + (rngB() - 0.5) * 0.2;
      const lz = 7.85 + Math.floor(k / 4) * 0.58 + (rngB() - 0.5) * 0.2;
      const wp = w2(lx, lz);
      if (newStonePathDistance(wp.x, wp.z) < 1.2) continue;
      if (!ctx.clearOfPresets(wp.x, wp.z, ctx.terrainHeight(wp.x, wp.z) + 0.8, 0.3, true)) continue;
      ctx.extraItems.rose.push({
        x: wp.x, y: ctx.terrainHeight(wp.x, wp.z) - 0.03, z: wp.z, scale: 0.95 + rngB() * 0.25, rot: rngB() * 6.28,
        color: PALETTES.rose[(k + (side > 0 ? 2 : 0)) % PALETTES.rose.length].clone(),
      });
    }
  }

  const cwm = worldMat(C.x, C.z, C.yaw);
  c.finish(cwm, ctx.mats, ctx.parent);

  const basinGeo = new THREE.PlaneGeometry(bw - wallT * 2 + 0.06, bd - wallT * 2 + 0.06);
  basinGeo.rotateX(-Math.PI / 2);
  const basinMesh = new THREE.Mesh(basinGeo, ctx.mats.basinWater);
  const bCenter = w2(basinX, basinZ);
  basinMesh.position.set(bCenter.x, basinWaterY, bCenter.z);
  basinMesh.rotation.y = C.yaw;
  basinMesh.userData.noOcclusion = true;
  ctx.parent.add(basinMesh);

  const hallLightP = w2(0, colZ + 0.55);
  const pointLights = [
    { pos: V3(hallLightP.x, HF + 2.3, hallLightP.z), color: '#ffb45e', intensity: 14, distance: 15 },
  ];

  const rotDir = (lx, lz) => {
    const co = Math.cos(C.yaw), si = Math.sin(C.yaw);
    return [co * lx + si * lz, -si * lx + co * lz];
  };
  const en = rotDir(1, 0);
  const wn = rotDir(-1, 0);
  const fn = rotDir(0, 1);
  const shafts = [];
  for (const lz of [3.6, 0.2]) {
    const p = w2(WX, lz);
    shafts.push({ pos: V3(p.x, F + 1.6, p.z), radius: 0.42, kind: 'window', normal: [en[0], 0, en[1]], floorY: F, strength: 1.15 });
  }
  for (const lx of [-4.5, 4.5]) {
    const p = w2(lx, FZ);
    shafts.push({ pos: V3(p.x, F + 1.62, p.z), radius: 0.42, kind: 'window', normal: [fn[0], 0, fn[1]], floorY: F, strength: 1.05 });
  }
  {
    const p = w2(0, FZ);
    shafts.push({ pos: V3(p.x, F + C.gateCenterY, p.z), radius: 0.86, kind: 'moonGate', normal: [fn[0], 0, fn[1]], floorY: F, strength: 1.3 });
  }
  for (const [lx, lz] of [[-2.5, -1.5], [1.8, 0.8], [0.5, -2.8], [-1.2, 2.4]]) {
    const p = w2(lx, lz);
    shafts.push({ pos: V3(p.x, F + 6.2, p.z), radius: 0.36, maxLen: 6.5, kind: 'open', normal: [0, 1, 0], floorY: F, strength: 0.85 });
  }
  void wn;

  const bambooItems = [];
  const brng = mulberry32(91);
  for (const bc of [
    { lx: 9.7, lz: -3.5, n: 11, spread: 1.2 },
    { lx: 10.0, lz: 0.8, n: 12, spread: 1.3 },
    { lx: 9.5, lz: 4.2, n: 9, spread: 1.0 },
    { lx: -9.7, lz: -2.5, n: 10, spread: 1.2 },
    { lx: -9.4, lz: 2.8, n: 9, spread: 1.1 },
  ]) {
    for (let i = 0; i < bc.n; i++) {
      const a = brng() * Math.PI * 2;
      const rr = Math.sqrt(brng()) * bc.spread;
      const wp = w2(bc.lx + Math.cos(a) * rr, bc.lz + Math.sin(a) * rr);
      if (inSolidFootprint(wp.x, wp.z, 0.55) || newStonePathDistance(wp.x, wp.z) < 1.5 || ctx.worldInAvoid(wp.x, wp.z)) continue;
      if (!ctx.clearOfPresets(wp.x, wp.z, ctx.terrainHeight(wp.x, wp.z) + 5.5, 0.7, false)) continue;
      let ok = true;
      for (const it of bambooItems) if (Math.hypot(it.x - wp.x, it.z - wp.z) < 0.32) { ok = false; break; }
      if (!ok) continue;
      bambooItems.push({
        x: wp.x, y: ctx.terrainHeight(wp.x, wp.z) - 0.08, z: wp.z,
        scale: 0.82 + brng() * 0.34, rot: brng() * Math.PI * 2, tiltX: (brng() - 0.5) * 0.05, tiltZ: (brng() - 0.5) * 0.05,
      });
      ctx.registerPlant(wp.x, wp.z, 0.2);
    }
  }

  return {
    bambooItems, extraLotus, extraLotusLeaf, extraLotusBud, pointLights, shafts,
  };
}

function putFoundationBox(c, x0, x1, z0, z1, y0, y1, color) {
  c.box('stone', x1 - x0, y1 - y0, z1 - z0, matAt((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5), color);
}

function buildBambooPavilion(ctx) {
  const P = BAMBOO_PAV;
  const FP = P.floorY;
  const c = new Builder();
  const p2w = (lx, lz) => localToWorldXZ(P.x, P.z, P.yaw, lx, lz);

  const plinthH = FP - (P.soilY - 0.55);
  const plinthG = new THREE.CylinderGeometry(3.0, 3.08, plinthH, 6, 1, false, Math.PI / 6);
  c.add('stone', plinthG, matAt(0, FP - plinthH * 0.5, 0), '#a39e93');

  for (let z = -2.62; z <= 2.62; z += 0.23) {
    const halfW = Math.min(2.78, (2.78 - Math.abs(z)) * 1.732);
    if (halfW < 0.2) continue;
    c.box('wood', halfW * 2, 0.034, 0.215, matAt(0, FP - 0.012, z), Math.round(z * 10) % 2 ? '#9a7c52' : '#8f734b');
  }

  const Rcol = 2.18;
  const colH = 2.62;
  const colPts = [];
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 3 + (k * Math.PI) / 3;
    const cx = Math.cos(a) * Rcol;
    const cz = Math.sin(a) * Rcol;
    colPts.push([cx, cz]);
    c.cyl('stone', 0.16, 0.19, 0.14, 12, matAt(cx, FP, cz), '#a7a295');
    c.cyl('bamboo', 0.082, 0.094, colH - 0.12, 10, matAt(cx, FP + 0.14 + (colH - 0.14) * 0.5, cz), '#9b854f');
    for (let ny = 0.4; ny < colH - 0.1; ny += 0.44) {
      c.cyl('bamboo', 0.095, 0.095, 0.022, 10, matAt(cx, FP + 0.14 + ny, cz), '#7e6c3e');
    }
  }

  for (let k = 0; k < 6; k++) {
    const k2 = (k + 1) % 6;
    const [x0, z0] = colPts[k];
    const [x1, z1] = colPts[k2];
    const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5;
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(-(z1 - z0), x1 - x0);
    c.box('wood', len + 0.1, 0.14, 0.14, matAt(mx, FP + colH - 0.05, mz, 0, ang, 0), '#6b4c30');

    if (k !== 0) {
      c.box('wood', len - 0.26, 0.055, 0.38, matAt(mx * 0.92, FP + 0.43, mz * 0.92, 0, ang, 0), '#a28354');
      c.box('wood', len - 0.26, 0.05, 0.05, matAt(mx * 0.95, FP + 0.86, mz * 0.95, 0, ang, 0), '#8f7047');
      for (let s = 1; s < 9; s++) {
        const u = s / 9 - 0.5;
        const sx = mx + (x1 - x0) * u * 0.86;
        const sz = mz + (z1 - z0) * u * 0.86;
        c.box('wood', 0.036, 0.4, 0.032, matAt(sx * 0.94, FP + 0.65, sz * 0.94, 0, ang, 0), '#9b7b4e');
      }
      for (const u of [-0.34, 0.34]) {
        const lx = mx + (x1 - x0) * u;
        const lz = mz + (z1 - z0) * u;
        c.box('wood', 0.06, 0.42, 0.32, matAt(lx * 0.92, FP + 0.21, lz * 0.92, 0, ang, 0), '#7d5f3b');
      }
    }
  }

  const upperR = buildPolyRoof({
    sides: 6, R: 2.62, rHub: 0.24, yTop: FP + 4.62, eaveY: FP + 3.22,
    rotationOffset: Math.PI / 3, nu: 11, nv: 48, flick: 0.14, cornerLift: 0.36,
  });
  c.add('roof', upperR.slab, null, '#303843');
  for (const r of upperR.ribs) c.add('roof', r, null, '#434d5b');
  for (const t of upperR.trim) c.add('roof', t.geo, null, t.color);

  const lowerR = buildPolyRoof({
    sides: 6, R: 3.32, rHub: 1.62, yTop: FP + 2.95, eaveY: FP + 2.38,
    rotationOffset: Math.PI / 3, nu: 6, nv: 48, flick: 0.08, cornerLift: 0.28, cornerFlare: 0.05,
  });
  c.add('roof', lowerR.slab, null, '#2e3540');
  for (const r of lowerR.ribs) c.add('roof', r, null, '#3f4855');
  for (const t of lowerR.trim) c.add('roof', t.geo, null, t.color);

  const ceilG = new THREE.CylinderGeometry(1.78, 1.78, 0.06, 6, 1, false, Math.PI / 6);
  c.add('wood', ceilG, matAt(0, FP + 2.88, 0), '#7c5c39');
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 3 + (k * Math.PI) / 3;
    c.tube('wood', [V3(0, FP + 2.84, 0), V3(Math.cos(a) * 1.8, FP + 2.84, Math.sin(a) * 1.8)], 0.04, 0.03, 5, 2, '#523825');
  }
  const caisson = latheMesh([[0, 0], [0.34, 0], [0.3, 0.08], [0.18, 0.14], [0.1, 0.2], [0, 0.2]], 16);
  c.add('wood', caisson, matAt(0, FP + 2.66, 0), '#8f3d2b');

  const finG = latheMesh([[0, 0], [0.26, 0.02], [0.28, 0.14], [0.14, 0.28], [0.17, 0.4], [0.12, 0.52], [0.04, 0.66], [0, 0.72]], 16);
  c.add('roof', finG, matAt(0, FP + 4.56, 0), '#8a7445');

  addPalaceLantern(c.b.wood, c.b.redGlow, V3(0, FP + 2.62, 0), 0.9, 0.16);

  const stepBot = P.soilY - 0.22;
  c.box('stone', 1.86, FP - 0.06 - stepBot, 0.3, matAt(0, (FP - 0.06 + stepBot) * 0.5, 2.75), '#aba69b');
  c.box('stone', 1.8, P.soilY + 0.05 - stepBot, 0.32, matAt(0, (P.soilY + 0.05 + stepBot) * 0.5, 3.06), '#b2ada2');
  c.box('stone', 1.6, P.soilY + 0.05 - stepBot, 0.42, matAt(0, (P.soilY + 0.05 + stepBot) * 0.5, 3.46), '#a9a498');

  const mats = { ...ctx.mats, bamboo: ctx.mats.bambooFence };
  c.finish(worldMat(P.x, P.z, P.yaw), mats, ctx.parent);

  const shafts = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rr = 3.4 + (i % 3) * 1.2;
    const wp = p2w(Math.cos(a) * rr, Math.sin(a) * rr);
    shafts.push({ pos: V3(wp.x, ctx.terrainHeight(wp.x, wp.z) + 4.4, wp.z), radius: 0.32, maxLen: 8, kind: 'canopy', normal: [0, 1, 0], floorY: null, strength: 1.0 });
  }

  const lightPos = p2w(0, 0.6);
  return {
    pointLights: [{ pos: V3(lightPos.x, FP + 1.85, lightPos.z), color: '#ffbe6e', intensity: 11, distance: 13 }],
    shafts,
  };
}

function buildWisteriaPergola(ctx) {
  const P = PERGOLA;
  const FL = P.floorY;
  const halfL = P.halfL;
  const c = new Builder();

  putFoundationBox(c, -halfL - 0.24, halfL + 0.24, -P.halfW - 0.18, P.halfW + 0.18, P.soilY - 0.5, FL - 0.03, '#6e747c');
  c.box('stone', halfL * 2 + 0.3, 0.04, 2.7, matAt(0, FL - 0.05, 0), '#4a5058');
  addBrickField(c, [-halfL + 0.1, halfL - 0.1, -1.32, 1.32], () => false, FL, 41, 0.36, 0.18, ['#747b84', '#7d848d', '#6a717a']);

  for (const side of [-1, 1]) {
    c.box('stone', halfL * 2 + 0.44, 0.22, 0.26, matAt(0, FL - 0.06, side * 1.47), '#9e9a8f');
  }

  const nCols = 7;
  const colZ = 1.38;
  for (let i = 0; i < nCols; i++) {
    const s = -halfL + (i / (nCols - 1)) * halfL * 2;
    for (const side of [-1, 1]) {
      const cz = side * colZ;
      c.cyl('stone', 0.15, 0.18, 0.14, 10, matAt(s, FL, cz), '#a5a095');
      c.cyl('wood', 0.086, 0.1, 2.65, 10, matAt(s, FL + 1.325, cz), i % 2 ? '#6b4a31' : '#745136');
    }
  }
  for (const side of [-1, 1]) {
    c.box('wood', halfL * 2 + 0.56, 0.16, 0.13, matAt(0, FL + 2.73, side * colZ), '#5e402b');
  }

  const nRafters = 47;
  for (let i = 0; i < nRafters; i++) {
    const s = -halfL - 0.2 + (i / (nRafters - 1)) * (halfL * 2 + 0.4);
    c.box('wood', 0.055, 0.07, 3.9, matAt(s, FL + 2.845, 0), i % 2 ? '#7b583b' : '#6e4d33');
  }
  for (const t of [-1.0, 0, 1.0]) {
    c.box('wood', halfL * 2 + 0.44, 0.03, 0.045, matAt(0, FL + 2.895, t), '#65472f');
  }

  for (const side of [-1, 1]) {
    for (const [sa, sb] of [[-6.1, -2.5], [-1.7, 1.7], [2.5, 6.1]]) {
      const len = sb - sa;
      const mid = (sa + sb) * 0.5;
      const tz = side * 1.2;
      for (let k = -1; k <= 1; k++) c.box('wood', len, 0.04, 0.1, matAt(mid, FL + 0.43, tz + k * 0.12), '#8a6543');
      for (let leg = 0; leg < 4; leg++) {
        const lx = sa + 0.2 + (leg >> 1) * (len - 0.4);
        const lz = tz + (leg % 2 ? 0.14 : -0.14);
        c.box('wood', 0.055, 0.42, 0.055, matAt(lx, FL + 0.21, lz), '#63452e');
      }
    }
  }

  const rng = mulberry32(141);
  for (let i = 0; i < 8; i++) {
    const s0 = -halfL + 0.4 + i * 1.8;
    for (const side of [-1, 1]) {
      const pts = [];
      const cxCol = Math.min(halfL - 0.1, s0);
      for (let k = 0; k <= 24; k++) {
        const u = k / 24;
        const a = u * Math.PI * 3.0 + i * 1.7;
        pts.push(V3(cxCol + Math.cos(a) * 0.102, FL + 0.05 + u * 2.62, side * colZ + Math.sin(a) * 0.102));
      }
      c.tube('wood', pts, 0.021, 0.013, 5, 24, '#5b3e28');
    }
    c.tube('wood', [V3(s0, FL + 2.92, -1.55), V3(s0 + 0.25, FL + 2.95, 0), V3(s0 + 0.4, FL + 2.92, 1.55)], 0.02, 0.014, 5, 8, '#5b3e28');
  }

  c.finish(worldMat(P.x, P.z, P.yaw), ctx.mats, ctx.parent);

  const p2w = (ls, lt) => localToWorldXZ(P.x, P.z, P.yaw, ls, lt);
  const wisteriaItems = [];
  const wisteriaLeafItems = [];
  const pal = [
    new THREE.Color('#7e52e0'), new THREE.Color('#8d62ea'), new THREE.Color('#6e40d0'),
    new THREE.Color('#9e74f2'), new THREE.Color('#6234bc'), new THREE.Color('#efe8ff'), new THREE.Color('#c87ee4'),
  ];
  for (let i = 0; i < 46; i++) {
    const s = -halfL + (i / 45) * halfL * 2;
    const clusterHue = fbmSmooth(s * 0.35 + 10, 3.3);
    for (let k = 0; k < 24; k++) {
      const t = (rng() * 2 - 1) * 1.82;
      if (rng() < 0.22) continue;
      const sJ = s + (rng() - 0.5) * 0.28;
      const longSide = Math.abs(t) > 1.1;
      const scale = longSide ? 1.05 + rng() * 0.42 : 0.72 + rng() * 0.36;
      let ci = Math.floor(Math.abs((clusterHue * 3.5 + rng() * 1.8) % 5));
      if (rng() < 0.08) ci = 5;
      else if (rng() < 0.07) ci = 6;
      const wp = p2w(sJ, t);
      if (ctx.filterWisteria && ctx.filterWisteria(wp.x, FL + 2.5, wp.z, 0.2)) continue;
      wisteriaItems.push({
        x: wp.x, y: FL + 2.79, z: wp.z,
        scale, rot: rng() * Math.PI * 2,
        tiltX: (rng() - 0.5) * 0.09, tiltZ: (rng() - 0.5) * 0.09,
        color: pal[ci].clone().multiplyScalar(0.93 + rng() * 0.12),
      });
    }
  }

  for (let i = 0; i < 980; i++) {
    const s = (rng() * 2 - 1) * (halfL + 0.25);
    const t = (rng() * 2 - 1) * 1.85;
    const onTop = i < 720;
    const wp = p2w(s, t);
    if (ctx.filterWisteria && ctx.filterWisteria(wp.x, FL + 2.78, wp.z, 0.1)) continue;
    wisteriaLeafItems.push({
      x: wp.x, y: onTop ? FL + 2.97 + rng() * 0.08 : FL + 2.78, z: wp.z,
      scale: onTop ? 1.25 + rng() * 0.55 : 0.85 + rng() * 0.3,
      rot: rng() * Math.PI * 2, tiltX: onTop ? (rng() - 0.5) * 0.3 : (rng() - 0.5) * 0.4,
      tiltZ: (rng() - 0.5) * 0.3,
    });
  }

  for (const [ls, lt, key] of [[-7.9, -2.2, 'rose'], [-7.6, 2.3, 'cosmos'], [7.9, -2.3, 'rose'], [8.1, 2.1, 'hydrangea']]) {
    const wp = p2w(ls, lt);
    for (let k = 0; k < 5; k++) {
      const x = wp.x + (rng() - 0.5) * 1.2;
      const z = wp.z + (rng() - 0.5) * 1.2;
      if (inSolidFootprint(x, z, 0.2) || newStonePathDistance(x, z) < 1.2 || ctx.worldInAvoid(x, z)) continue;
      const y = ctx.terrainHeight(x, z);
      if (!ctx.clearOfPresets(x, z, y + 0.9, 0.3, true)) continue;
      if (key === 'hydrangea') ctx.extraItems.hydrangea.push({ x, y: y - 0.04, z, scale: 0.85 + rng() * 0.2, rot: rng() * 6, color: PALETTES.hydrangea[Math.floor(rng() * 3)] });
      else if (key === 'cosmos') ctx.extraItems.cosmos.push({ x, y: y - 0.03, z, scale: 0.95, rot: rng() * 6, color: PALETTES.cosmos[k % PALETTES.cosmos.length] });
      else ctx.extraItems.rose.push({ x, y: y - 0.03, z, scale: 1.05, rot: rng() * 6, color: PALETTES.rose[(k + 3) % PALETTES.rose.length] });
    }
  }

  const shafts = [];
  for (let i = 0; i < 16; i++) {
    const ls = -5.8 + (i / 15) * 11.6;
    const lt = (i % 3 - 1) * 0.75;
    const wp = p2w(ls, lt);
    shafts.push({ pos: V3(wp.x, FL + 3.2, wp.z), radius: 0.28, maxLen: 5.0, kind: 'pergola', normal: [0, 1, 0], floorY: FL, strength: 1.05 });
  }

  const cPos = p2w(0, 0);
  return {
    wisteriaItems, wisteriaLeafItems, shafts,
    pointLights: [{ pos: V3(cPos.x, FL + 2.15, cPos.z), color: '#ffb868', intensity: 8, distance: 12 }],
  };
}

function buildWatersidePavilion(ctx) {
  const P = WATER_PAV;
  const D = P.deckY;
  const halfW = P.halfW;
  const halfD = P.halfD;
  const c = new Builder();
  const pwm = worldMat(P.x, P.z, P.yaw);

  for (let z = -halfD + 0.09; z < halfD - 0.04; z += 0.175) {
    c.box('wood', halfW * 2, 0.05, 0.165, matAt(0, D - 0.025, z), Math.round(z * 20) % 2 ? '#9c744c' : '#8e6a45');
  }
  for (const x of [-1.5, 0, 1.5]) {
    c.box('wood', 0.14, 0.16, halfD * 2 + 0.1, matAt(x, D - 0.13, 0), '#5f422b');
  }

  const walkBack = localToWorldXZ(P.x, P.z, P.yaw, 0, -halfD);
  const walkPts = waterPavWalkwayPoints();
  const endX = walkPts[1][0];
  const endZ = walkPts[1][1];
  const walkLen = Math.hypot(endX - walkBack.x, endZ - walkBack.z);
  const nWPlank = Math.floor(walkLen / 0.18);
  for (let i = 0; i < nWPlank; i++) {
    c.box('wood', 1.66, 0.05, 0.168, matAt(0, D - 0.025, -halfD - 0.09 - i * 0.18), i % 2 ? '#987249' : '#8d6a44');
  }
  for (const sx of [-0.72, 0.72]) {
    c.box('wood', 0.12, 0.14, walkLen + 0.1, matAt(sx, D - 0.12, -halfD - walkLen * 0.5), '#5f422b');
  }
  for (const side of [-1, 1]) {
    for (const lz of [-halfD - 0.2, -halfD - walkLen * 0.5, -halfD - walkLen + 0.1]) {
      c.box('wood', 0.075, 0.78, 0.075, matAt(side * 0.82, D + 0.36, lz), '#775236');
      c.box('wood', 0.07, 0.05, 0.07, matAt(side * 0.82, D + 0.78, lz), '#65452e');
    }
    c.box('wood', 0.07, 0.06, walkLen, matAt(side * 0.82, D + 0.74, -halfD - walkLen * 0.5), '#825c3d');
    c.box('wood', 0.05, 0.04, walkLen, matAt(side * 0.82, D + 0.42, -halfD - walkLen * 0.5), '#8c6443');
  }

  const endGround = ctx.terrainHeight(endX, endZ);
  const stepTop = (D + endGround) * 0.5;
  c.box('stone', 1.7, stepTop - (endGround - 0.2), 0.4,
    matAt(0, (stepTop + endGround - 0.2) * 0.5, -halfD - walkLen - 0.2).premultiply(pwm), '#a4a094');

  const postXZ = [[-1.5, -1.35], [0, -1.35], [1.5, -1.35], [-1.5, 0], [1.5, 0], [-1.5, 1.35], [0, 1.35], [1.5, 1.35]];
  for (const [px, pz] of postXZ) {
    const wp = localToWorldXZ(P.x, P.z, P.yaw, px, pz);
    const ground = ctx.terrainHeight(wp.x, wp.z) - 0.32;
    const top = D - 0.18;
    c.cyl('wood', 0.11, 0.12, top - ground, 10,
      matAt(px, (top + ground) * 0.5, pz).premultiply(pwm), '#5d3f2b');
  }
  for (const [px, pz] of [[-0.65, -halfD - walkLen * 0.3], [0.65, -halfD - walkLen * 0.3], [-0.65, -halfD - walkLen * 0.85], [0.65, -halfD - walkLen * 0.85]]) {
    const wp = localToWorldXZ(P.x, P.z, P.yaw, px, pz);
    const ground = ctx.terrainHeight(wp.x, wp.z) - 0.25;
    const top = D - 0.18;
    c.cyl('wood', 0.085, 0.095, top - ground, 8,
      matAt(px, (top + ground) * 0.5, pz).premultiply(pwm), '#5d3f2b');
  }

  const colXs = [-1.5, 1.5];
  const colZs = [-1.35, 0, 1.35];
  const colH = 2.62;
  for (const cx of colXs) {
    for (const cz of colZs) {
      c.cyl('stone', 0.15, 0.17, 0.12, 10, matAt(cx, D, cz), '#aba599');
      c.cyl('wood', 0.105, 0.118, colH, 12, matAt(cx, D + 0.1 + colH * 0.5, cz), '#733026');
    }
    c.box('wood', 0.14, 0.16, 3.05, matAt(cx, D + 2.64, 0), '#662920');
    for (const [za, zb] of [[-1.35, -0.06], [0.06, 1.35]]) {
      const zm = (za + zb) * 0.5;
      const zl = zb - za - 0.1;
      c.box('wood', 0.34, 0.045, zl, matAt(cx * 0.95, D + 0.42, zm), '#8c603f');
      c.box('wood', 0.06, 0.05, zl, matAt(cx * 0.98, D + 0.78, zm), '#7a5035');
      for (let k = 0; k < 5; k++) {
        const zz = za + 0.18 + (k / 4) * (zb - za - 0.36);
        c.box('wood', 0.03, 0.34, 0.03, matAt(cx * 0.97, D + 0.59, zz), '#8a5d3d');
      }
    }
  }
  for (const cz of [-1.35, 1.35]) {
    c.box('wood', 3.15, 0.16, 0.14, matAt(0, D + 2.64, cz), '#662920');
  }

  const roof = buildPolyRoof({
    sides: 4, R: 2.78, rHub: 0.24, yTop: D + 4.06, eaveY: D + 2.78,
    rotationOffset: Math.PI / 4, nu: 12, nv: 48, flick: 0.14, cornerLift: 0.36, cornerFlare: 0.05,
  });
  c.add('roof', roof.slab, null, '#2c333d');
  for (const r of roof.ribs) c.add('roof', r, null, '#3f4856');
  for (const t of roof.trim) c.add('roof', t.geo, null, t.color);
  const hubCap = latheMesh([[0, 0], [0.3, 0], [0.28, 0.08], [0.16, 0.14], [0, 0.14]], 16);
  c.add('roof', hubCap, matAt(0, D + 4.02, 0), '#2c323b');

  const finG = latheMesh([[0, 0], [0.24, 0.02], [0.26, 0.13], [0.13, 0.27], [0.16, 0.38], [0.1, 0.5], [0.03, 0.64], [0, 0.7]], 16);
  c.add('roof', finG, matAt(0, D + 4.0, 0), '#8a7445');

  addPalaceLantern(c.b.wood, c.b.redGlow, V3(-1.05, D + 2.58, 1.32), 0.88, 0.2);
  addPalaceLantern(c.b.wood, c.b.redGlow, V3(1.05, D + 2.58, 1.32), 0.88, 0.2);

  c.finish(pwm, ctx.mats, ctx.parent);

  const lp = localToWorldXZ(P.x, P.z, P.yaw, 0, 0.2);
  return {
    pointLights: [{ pos: V3(lp.x, D + 1.85, lp.z), color: '#ffb257', intensity: 12, distance: 14 }],
  };
}

function addStonePaths(ctx) {
  const b = new GeoBucket();
  const rng = mulberry32(4041);
  const cols = ['#b0a998', '#bab3a4', '#a59e8e', '#b6afa0', '#aba494'];
  const placed = [];
  for (let pi = 0; pi < STONE_PATHS.length; pi++) {
    const p = STONE_PATHS[pi];
    const curve = new THREE.CatmullRomCurve3(p.pts.map(([x, z]) => V3(x, 0, z)));
    const n = Math.floor(curve.getLength() / 0.56);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const pt = curve.getPointAt(t);
      const tan = curve.getTangentAt(t);
      const nx = -tan.z, nz = tan.x;
      const sideOff = i % 2 === 0 ? -0.24 : 0.24;
      const x = pt.x + nx * sideOff;
      const z = pt.z + nz * sideOff;
      if (inSolidFootprint(x, z, 0.05)) continue;
      const rLoop = Math.abs(Math.hypot(x, z) - (shoreRadius(Math.atan2(z, x)) + 2.55));
      if (rLoop < 1.0) continue;
      let ok = true;
      for (const q of placed) if (Math.hypot(x - q.x, z - q.z) < 0.74) { ok = false; break; }
      if (!ok) continue;
      const rad = 0.33 + rng() * 0.07;
      placed.push({ x, z, r: rad });
      const g = new THREE.CylinderGeometry(1, 1.04, 1, 9, 1);
      const pos = g.attributes.position.array;
      const rim = [];
      for (let k = 0; k < 9; k++) rim.push(0.86 + rng() * 0.26);
      for (let k = 0; k < pos.length; k += 3) {
        const px = pos[k], pz = pos[k + 2];
        const a = (Math.atan2(pz, px) + Math.PI * 2) % (Math.PI * 2);
        const sf = (a / (Math.PI * 2)) * 9;
        const k0 = Math.floor(sf) % 9;
        const rr = (rim[k0] + (rim[(k0 + 1) % 9] - rim[k0]) * (sf % 1)) * rad;
        pos[k] = px * rr;
        pos[k + 2] = pz * rr;
      }
      g.computeVertexNormals();
      const h = ctx.terrainHeight(x, z);
      b.add(g, matAt(x, h - 0.035, z, 0, rng() * 6.28, 0, 1, 0.17, 1), cols[(i + pi) % cols.length], (rng() - 0.5) * 0.04);
      g.dispose();
    }
  }
  const mesh = new THREE.Mesh(b.build(), ctx.mats.stone);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.layers.enable(1);
  ctx.parent.add(mesh);
}

function addBambooFences(ctx) {
  const b = new GeoBucket();
  const pts = BAMBOO_PATH_PTS;
  for (const side of [-1, 1]) {
    for (let i = 1; i < pts.length - 2; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = (-(bz - az) / len) * side;
      const nz = ((bx - ax) / len) * side;
      const off = 1.95;
      const p0x = ax + nx * off, p0z = az + nz * off;
      const p1x = bx + nx * off, p1z = bz + nz * off;
      const mx = (p0x + p1x) * 0.5, mz = (p0z + p1z) * 0.5;
      if (inSolidFootprint(mx, mz, 0.5) || newStonePathDistance(mx, mz) < 1.5) continue;
      if (!ctx.clearOfPresets(mx, mz, ctx.terrainHeight(mx, mz) + 0.9, 0.2, false)) continue;
      addBambooFence(b, p0x, p0z, p1x, p1z, ctx.terrainHeight, 300 + i + (side > 0 ? 20 : 0));
    }
  }
  if (b.parts.length) {
    const mesh = new THREE.Mesh(b.build(), ctx.mats.bambooFence);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.layers.enable(1);
    ctx.parent.add(mesh);
  }
}

function placeBambooGrove(ctx) {
  const rng = mulberry32(2027);
  const items = [];
  const minDistPts = [];

  const tryBamboo = (x, z, scaleMin, scaleMax, pathClear = 1.38, camClear = 2.6) => {
    if (ctx.worldInAvoid(x, z)) return false;
    if (inSolidFootprint(x, z, 1.25) || newStonePathDistance(x, z) < pathClear) return false;
    const rLoop = Math.abs(Math.hypot(x, z) - (shoreRadius(Math.atan2(z, x)) + 2.55));
    if (rLoop < 1.65) return false;
    const y = ctx.terrainHeight(x, z);
    if (y < 0.25) return false;
    if (!ctx.clearOfPresets(x, z, y + 5.4, 0.32, false)) return false;
    for (const pr of ctx.presets) {
      if (Math.hypot(x - pr.pos.x, z - pr.pos.z) < camClear) return false;
    }
    for (const p of minDistPts) if (Math.hypot(x - p.x, z - p.z) < 0.3) return false;
    minDistPts.push({ x, z });
    items.push({
      x, y: y - 0.08, z,
      scale: scaleMin + rng() * (scaleMax - scaleMin),
      rot: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.06, tiltZ: (rng() - 0.5) * 0.06,
    });
    ctx.registerPlant(x, z, 0.2);
    return true;
  };

  const groveCenters = [];
  for (let attempt = 0; attempt < 420 && groveCenters.length < 54; attempt++) {
    const th = ((196 + rng() * 42) * Math.PI) / 180;
    const r = shoreRadius(th) + 5.5 + rng() * 20;
    const cx = r * Math.cos(th);
    const cz = r * Math.sin(th);
    if (inSolidFootprint(cx, cz, 3.2) || newStonePathDistance(cx, cz) < 2.4) continue;
    if (Math.abs(Math.hypot(cx, cz) - (shoreRadius(th) + 2.55)) < 2.6) continue;
    let ok = true;
    for (const g of groveCenters) if (Math.hypot(cx - g.x, cz - g.z) < 3.0) { ok = false; break; }
    if (!ok) continue;
    groveCenters.push({ x: cx, z: cz });
    const n = 5 + Math.floor(rng() * 6);
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const rr = 0.25 + rng() * 1.35;
      tryBamboo(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, 0.82, 1.24, 1.38, 2.7);
    }
  }

  for (let attempt = 0; attempt < 500 && items.length < 380; attempt++) {
    const th = ((192 + rng() * 50) * Math.PI) / 180;
    const r = shoreRadius(th) + 6 + rng() * 23;
    tryBamboo(r * Math.cos(th), r * Math.sin(th), 0.85, 1.28, 1.38, 2.7);
  }

  for (let attempt = 0; attempt < 240; attempt++) {
    const th = ((-76 + rng() * 34) * Math.PI) / 180;
    const r = shoreRadius(th) + 3.4 + rng() * 8.5;
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    if (Math.hypot(x - COURTYARD.x, z - COURTYARD.z) < 12) continue;
    tryBamboo(x, z, 0.78, 1.15, 1.55, 3.2);
  }

  return items;
}

function createBasinWaterMaterial() {
  const lanW = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, -1.9, -5.0);
  return new THREE.ShaderMaterial({
    name: 'CourtyardBasinWater',
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color('#0d3238') },
      uShallowColor: { value: new THREE.Color('#245c58') },
      uReflectTint: { value: new THREE.Color('#e8f6ff') },
      uSkyTop: { value: new THREE.Color('#5aa0e8') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.5).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uSunGlint: { value: 1.2 },
      uMoonDir: { value: new THREE.Vector3(-0.2, 0.8, -0.4).normalize() },
      uMoonColor: { value: new THREE.Color('#9ec5ff') },
      uMoonGlint: { value: 0 },
      uFogColor: { value: new THREE.Color('#cde8fb') },
      uFogDensity: { value: 0.007 },
      uLanternK: { value: 0 },
      uLanternPos: { value: new THREE.Vector3(lanW.x, COURTYARD.floorY + 2.1, lanW.z) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uReflectTint;
      uniform vec3 uSkyTop;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlint;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonColor;
      uniform float uMoonGlint;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uLanternK;
      uniform vec3 uLanternPos;
      varying vec3 vWorldPos;

      float bggx(vec3 N, vec3 V, vec3 L, float rough) {
        float nl = max(dot(N, L), 0.0);
        float nv = max(dot(N, V), 0.05);
        if (nl <= 0.0) return 0.0;
        vec3 H = normalize(V + L);
        float nh = max(dot(N, H), 0.0);
        float vh = max(dot(V, H), 0.0);
        float a = rough * rough;
        float a2 = a * a;
        float den = nh * nh * (a2 - 1.0) + 1.0;
        float D = a2 / (3.14159265 * den * den + 1e-6);
        float F = 0.03 + 0.97 * pow(clamp(1.0 - vh, 0.0, 1.0), 5.0);
        return min(D * F / max(4.0 * nv, 0.2), 10.0);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float t = uTime;
        vec2 slope = vec2(0.0);
        slope += vec2(0.9, 0.4) * cos(dot(p, vec2(0.9, 0.4)) * 7.5 + t * 1.2) * 0.0065;
        slope += vec2(-0.4, 0.9) * cos(dot(p, vec2(-0.4, 0.9)) * 10.5 - t * 0.95) * 0.0045;
        slope += vec2(0.7, -0.7) * cos(dot(p, vec2(0.7, -0.7)) * 16.0 + t * 1.5) * 0.0025;
        float rRip = length(p - (uLanternPos.xz + vec2(0.4, 0.8))) + 0.01;
        slope += normalize(p - uLanternPos.xz + vec2(0.001)) * cos(rRip * 22.0 - t * 2.4) * 0.002 * exp(-rRip * 1.4);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float cosT = clamp(dot(N, V), 0.0, 1.0);
        float F = 0.035 + 0.72 * pow(1.0 - cosT, 4.5);
        vec3 R = reflect(-V, N);
        float skyMask = smoothstep(0.32, 0.82, R.y);
        vec3 skyRef = mix(uFogColor, uSkyTop, 0.45) * uReflectTint;
        vec3 eaveRef = vec3(0.028, 0.02, 0.018) + uDeepColor * 0.6;
        vec3 refl = mix(eaveRef, skyRef, skyMask);
        vec3 body = mix(uDeepColor * 0.75, uShallowColor * 0.65, 0.25);
        vec3 col = mix(body, refl, F);

        col += uSunColor * bggx(N, V, uSunDir, 0.16) * uSunGlint * 0.32 * smoothstep(0.0, 0.05, uSunDir.y);
        col += uMoonColor * bggx(N, V, uMoonDir, 0.14) * uMoonGlint * 0.4 * smoothstep(0.0, 0.08, uMoonDir.y);

        vec3 Lp = uLanternPos - vWorldPos;
        float lDist = length(Lp);
        vec3 Ld = Lp / max(lDist, 0.01);
        float lanSpec = bggx(N, V, Ld, 0.22) * (1.0 / (1.0 + lDist * lDist * 0.08));
        col += vec3(1.0, 0.48, 0.14) * lanSpec * uLanternK * 1.5;

        float dist = length(cameraPosition - vWorldPos);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, fogF);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function buildExpansion(ctx) {
  ctx.extraItems = { rose: [], hydrangea: [], cosmos: [] };
  const basinWater = createBasinWaterMaterial();

  const mats = {
    wall: applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }), 'wall'),
    roof: applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.12 }), 'roof'),
    stone: applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), 'stone'),
    wood: applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 }), 'wood'),
    bambooFence: applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 }), 'bamboo'),
    bamboo: applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.56, metalness: 0 }), 'bamboo'),
    paper: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffb85c', emissiveIntensity: 0.5, roughness: 0.72 }),
    redGlow: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ff5c26', emissiveIntensity: 0, roughness: 0.65 }),
    basinWater,
  };
  mats.roof.userData.envIntensity = 1.35;
  ctx.mats = mats;

  addStonePaths(ctx);

  const cy = buildCourtyard(ctx);
  const bp = buildBambooPavilion(ctx);
  const pg = buildWisteriaPergola(ctx);
  const wp = buildWatersidePavilion(ctx);

  addBambooFences(ctx);

  const bambooItems = [...placeBambooGrove(ctx), ...cy.bambooItems];
  ctx.spawnInstances('bamboo', bambooItems, { castShadow: true, transScale: 0.85 });
  ctx.spawnInstances('wisteria', pg.wisteriaItems, { castShadow: true, receiveShadow: false, transScale: 0.95, petalRough: 0.92 });
  ctx.spawnInstances('wisteriaLeaf', pg.wisteriaLeafItems, { castShadow: true, transScale: 0.85 });

  const extraBambooCanopy = [];
  const brng = mulberry32(505);
  for (let i = 0; i < 26; i++) {
    const th = ((198 + brng() * 36) * Math.PI) / 180;
    const r = shoreRadius(th) + 8 + brng() * 14;
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    if (inSolidFootprint(x, z, 1) || newStonePathDistance(x, z) < 1.2) continue;
    extraBambooCanopy.push({
      pos: V3(x, ctx.terrainHeight(x, z) + 4.5, z), radius: 0.3 + brng() * 0.22, maxLen: 8.5,
      kind: 'canopy', normal: [0, 1, 0], floorY: null, strength: 0.95,
    });
  }
  for (let i = 0; i < 40; i++) {
    const th = (brng() * Math.PI * 2);
    const r = shoreRadius(th) + 2.5 + brng() * 8;
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    if (inSolidFootprint(x, z, 1.5) || newStonePathDistance(x, z) < 1.5) continue;
    extraBambooCanopy.push({
      pos: V3(x, ctx.terrainHeight(x, z) + 4.5, z), radius: 0.34 + brng() * 0.24, maxLen: 9,
      kind: 'canopy', normal: [0, 1, 0], floorY: null, strength: 0.9,
    });
  }

  const pointLightDefs = [...cy.pointLights, ...bp.pointLights, ...pg.pointLights, ...wp.pointLights];
  const shafts = [...cy.shafts, ...bp.shafts, ...pg.shafts, ...extraBambooCanopy];

  return {
    basinUniforms: basinWater.uniforms,
    redLanternMat: mats.redGlow,
    windowGlowMat: mats.paper,
    pointLightDefs,
    extraLotus: cy.extraLotus,
    extraLotusLeaf: cy.extraLotusLeaf,
    extraLotusBud: cy.extraLotusBud,
    extraItems: ctx.extraItems,
    shaftAnchors: shafts,
  };
}
