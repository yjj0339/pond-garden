import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, shoreRadius, pondRadius, mulberry32, fbmSmooth, smoothstep, clamp, lerp } from './math.js';
import {
  buildRose, buildTulip, buildCosmos, buildSpire, buildShrub, buildGrassTuft,
  buildLilyPadCluster, buildLotus, buildLotusLeaf, buildLotusBud, buildReed,
  buildTreeStructure, buildFlowerSpray, buildLeafSpray, buildMapleSpray, buildWillow, buildGroundcover, PALETTES,
  buildBamboo, buildWisteriaRaceme, buildWisteriaLeaf,
} from './plants.js';
import { makeTube } from './geometry.js';
import { applySurfaceDetail } from './surface.js';
import { createHeroWorld } from './hero.js';
import { PHOTO_GUARDS, PHOTO_SHOTS } from './photoShots.js';
import { inHeroClearing, inHeroSightSegment, HERO_LAYOUT } from './heroLayout.js';
import { applyPlantShader } from './environment.js';
import { buildExpansion } from './expansion.js';
import {
  COURTYARD, PERGOLA, BAMBOO_PAV, localToWorldXZ, inExpansionAvoid, newStonePathDistance,
  distToPolyline, waterPavWalkwayPoints, intersectsNewRoofs,
} from './layout.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

function distToSegmentXZ(x, z, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const l2 = vx * vx + vz * vz || 1;
  const t = clamp(((x - ax) * vx + (z - az) * vz) / l2, 0, 1);
  return Math.hypot(x - (ax + vx * t), z - (az + vz * t));
}

function shorePointXZRad(theta, offset) {
  const r = shoreRadius(theta) + offset;
  return { x: r * Math.cos(theta), z: r * Math.sin(theta) };
}

function bridgeEnds() {
  const a = shorePointXZRad((-24 * Math.PI) / 180, 0.85);
  const b = shorePointXZRad((24 * Math.PI) / 180, 0.85);
  a.y = terrainHeight(a.x, a.z) + 0.1;
  b.y = terrainHeight(b.x, b.z) + 0.1;
  return { a, b };
}

function bridgeDeckYAt(t, a, b) {
  return lerp(a.y, b.y, t) + 0.82 * Math.sin(Math.PI * t);
}

function terraceCenter() {
  return { x: -7.8, z: -21.5 };
}

function terraceFloorY() {
  const c = terraceCenter();
  let hmax = -10;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    hmax = Math.max(hmax, terrainHeight(c.x + Math.cos(a) * 2.8, c.z + Math.sin(a) * 2.8));
  }
  return hmax + 0.62;
}

const DECK_THETA = (80 * Math.PI) / 180;

function definePresets() {
  const p1x = 2.2, p1z = 21.5;
  const p2x = -14.6, p2z = 7.6;
  const deckR = shoreRadius(DECK_THETA) - 1.95;
  const p3x = Math.cos(DECK_THETA) * deckR + 0.3;
  const p3z = Math.sin(DECK_THETA) * deckR;

  const { a, b } = bridgeEnds();
  const bx = (a.x + b.x) * 0.5;
  const bz = (a.z + b.z) * 0.5;
  const by = bridgeDeckYAt(0.5, a, b);

  const p4x = -17.6, p4z = -3.8;
  const tc = terraceCenter();

  const c7 = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 0, 12.6);
  const t7 = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 0, -4.5);
  const c8 = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, -5.2, 4.9);
  const t8 = localToWorldXZ(COURTYARD.x, COURTYARD.z, COURTYARD.yaw, 3.0, -2.8);
  const c9 = localToWorldXZ(BAMBOO_PAV.x, BAMBOO_PAV.z, BAMBOO_PAV.yaw, 0.78, 10.35);
  const t9 = localToWorldXZ(BAMBOO_PAV.x, BAMBOO_PAV.z, BAMBOO_PAV.yaw, 0, -1.8);
  const c10 = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, -5.4, 0.12);
  const t10 = localToWorldXZ(PERGOLA.x, PERGOLA.z, PERGOLA.yaw, 8.6, -0.05);

  return [
    { name: '湖畔全景', short: '全景', group: 0, pos: V3(p1x, terrainHeight(p1x, p1z) + 6.0, p1z), target: V3(-1.0, terrainHeight(p1x, p1z) + 2.6, -2.0), fov: 52 },
    { name: '花径低语', short: '花径', group: 0, pos: V3(p2x, terrainHeight(p2x, p2z) + 1.75, p2z), target: V3(1.8, 0.6, -1.2), fov: 50 },
    { name: '睡莲近观', short: '睡莲', group: 0, pos: V3(p3x, 0.72 + 1.58, p3z), target: V3(-1.6, 0.15, -2.8), fov: 48 },
    { name: '柳岸花桥', short: '花桥', group: 0, pos: V3(p4x, terrainHeight(p4x, p4z) + 2.15, p4z), target: V3(2.4, 0.7, 1.8), fov: 48 },
    { name: '高台远眺', short: '高台', group: 0, pos: V3(tc.x, terraceFloorY() + 1.62, tc.z), target: V3(-0.5, 0.25, 1.0), fov: 48 },
    { name: '桥上观霞', short: '桥上', group: 0, pos: V3(bx, by + 1.62, bz), target: V3(-3.5, 2.55, 0.0), fov: 50 },
    { name: '月门入院', short: '月门', group: 1, pos: V3(c7.x, terrainHeight(c7.x, c7.z) + 1.62, c7.z), target: V3(t7.x, COURTYARD.floorY + 1.38, t7.z), fov: 54 },
    { name: '庭院深秀', short: '庭院', group: 1, pos: V3(c8.x, COURTYARD.floorY + 1.56, c8.z), target: V3(t8.x, COURTYARD.floorY + 1.45, t8.z), fov: 54 },
    { name: '竹径听风', short: '竹径', group: 1, pos: V3(c9.x, terrainHeight(c9.x, c9.z) + 1.62, c9.z), target: V3(t9.x, BAMBOO_PAV.floorY + 1.42, t9.z), fov: 55 },
    { name: '紫藤花廊', short: '紫藤', group: 1, pos: V3(c10.x, PERGOLA.floorY + 1.52, c10.z), target: V3(t10.x, PERGOLA.floorY + 1.12, t10.z), fov: 56 },
  ];
}

export function createWorld(scene, shared, skyUniforms = {}) {
  const rng = mulberry32(20261226);
  const presets = definePresets();
  const guardPresets = [...presets, ...PHOTO_GUARDS];
  const bridge = bridgeEnds();
  const tc = terraceCenter();
  const tfY = terraceFloorY();

  const group = new THREE.Group();
  scene.add(group);

  const structureAvoid = [];
  const pushAvoid = (x, z, r) => structureAvoid.push({ x, z, r });
  pushAvoid(bridge.a.x, bridge.a.z, 2.6);
  pushAvoid(bridge.b.x, bridge.b.z, 2.6);
  pushAvoid(tc.x, tc.z, 4.3);

  const deckRIn = shoreRadius(DECK_THETA) + 2.3;
  const deckROut = shoreRadius(DECK_THETA) - 2.5;
  const deckLen = deckRIn - deckROut;

  function distToDeck(x, z) {
    const ax = Math.cos(DECK_THETA) * deckROut;
    const az = Math.sin(DECK_THETA) * deckROut;
    const bx = Math.cos(DECK_THETA) * deckRIn;
    const bz = Math.sin(DECK_THETA) * deckRIn;
    return distToSegmentXZ(x, z, ax, az, bx, bz);
  }

  function baseAvoidZone(x, z) {
    for (const a of structureAvoid) {
      if (Math.hypot(x - a.x, z - a.z) < a.r) return true;
    }
    return false;
  }

  function inAvoidZone(x, z) {
    if (baseAvoidZone(x, z)) return true;
    if (inExpansionAvoid(x, z)) return true;
    return false;
  }

  function distToBridge(x, z) {
    return distToSegmentXZ(x, z, bridge.a.x, bridge.a.z, bridge.b.x, bridge.b.z);
  }

  function distToPath(x, z) {
    const loopD = Math.abs(Math.hypot(x, z) - (shoreRadius(Math.atan2(z, x)) + 2.55));
    return Math.min(loopD, newStonePathDistance(x, z));
  }

  function rayClearForPreset(px, pz, topY, radius, preset, maxCheckDist = 26) {
    const dx = preset.target.x - preset.pos.x;
    const dy = preset.target.y - preset.pos.y;
    const dz = preset.target.z - preset.pos.z;
    const dl = Math.hypot(dx, dy, dz);
    if (dl < 1e-4) return true;
    const dirX = dx / dl, dirY = dy / dl, dirZ = dz / dl;
    for (let s = 1.4; s < maxCheckDist; s += 0.7) {
      const qx = preset.pos.x + dirX * s;
      const qy = preset.pos.y + dirY * s;
      const qz = preset.pos.z + dirZ * s;
      if (Math.hypot(px - qx, pz - qz) < radius * 0.92 + 0.25 && topY > qy - 0.3) return false;
    }
    return true;
  }

  function clearOfPresets(px, pz, topY, radius, isLow = false) {
    for (let i = 0; i < guardPresets.length; i++) {
      const pr = guardPresets[i];
      const isExtra = i >= presets.length;
      const macro = !!(pr.macro && isExtra);
      const dCam = Math.hypot(px - pr.pos.x, pz - pr.pos.z);
      if (isLow) {
        const camD = isExtra ? (macro ? 0.36 : 1.25) : 1.6;
        if (dCam < camD + radius * 0.5) return false;
        const dx = pr.target.x - pr.pos.x;
        const dz = pr.target.z - pr.pos.z;
        const dl = Math.hypot(dx, dz) || 1;
        const sEnd = isExtra ? (macro ? Math.min(1.2, (pr.rayDist || 5) * 0.25) : 7.5) : 7.5;
        const rTol = macro ? radius * 0.5 + 0.09 : radius * 0.8 + 0.3;
        for (let s = macro ? 0.28 : 1.0; s < sEnd; s += 0.5) {
          const qx = pr.pos.x + (dx / dl) * s;
          const qz = pr.pos.z + (dz / dl) * s;
          const qy = pr.pos.y + (pr.target.y - pr.pos.y) * (s / dl);
          if (Math.hypot(px - qx, pz - qz) < rTol && topY > qy - 0.18) return false;
        }
      } else {
        const camD = isExtra ? (macro ? 1.1 : pr.camClear || 2.2) : 3.0;
        if (dCam < camD + radius) return false;
        const maxD = isExtra ? (pr.rayDist || 16) : 26;
        if (!rayClearForPreset(px, pz, topY, radius, pr, maxD)) return false;
      }
    }
    return true;
  }

  const terrainMesh = new THREE.Mesh(
    buildTerrainGeometry(),
    applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.0 }), 'terrain'),
  );
  terrainMesh.receiveShadow = true;
  terrainMesh.layers.enable(1);
  group.add(terrainMesh);

  const stoneMat = applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.0 }), 'stone');
  const pathParts = [];
  const walkwayLine = waterPavWalkwayPoints();
  buildLoopPath(pathParts, bridge, walkwayLine);
  buildTerrace(pathParts, tc, tfY);
  const pathMesh = new THREE.Mesh(mergeColoredParts(pathParts), stoneMat);
  pathMesh.castShadow = true;
  pathMesh.receiveShadow = true;
  pathMesh.layers.enable(1);
  group.add(pathMesh);

  const woodMat = applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 }), 'wood');
  const bridgeMesh = new THREE.Mesh(buildBridgeGeometry(bridge.a, bridge.b), woodMat);
  bridgeMesh.castShadow = true;
  bridgeMesh.receiveShadow = true;
  bridgeMesh.layers.enable(1);
  group.add(bridgeMesh);

  const deckMesh = new THREE.Mesh(buildDeckGeometry(DECK_THETA, deckRIn, deckROut), woodMat);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  deckMesh.layers.enable(1);
  group.add(deckMesh);

  const lanternInfo = buildLanterns(group);
  lanternInfo.stone.layers.enable(1);
  lanternInfo.glow.layers.enable(1);

  const rockProtoGeo = buildRockGeometry(77);
  const rockXforms = [];
  for (let c = 0; c < 70; c++) {
    const th = (c / 70) * Math.PI * 2 + (rng() - 0.5) * 0.06;
    const deg = (((th * 180) / Math.PI) % 360 + 360) % 360;
    if (deg > 330 || deg < 32) continue;
    const center = shorePointXZRad(th, -0.1 + rng() * 0.85);
    if (inAvoidZone(center.x, center.z) || distToDeck(center.x, center.z) < 2.9) continue;
    const n = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const x = center.x + (rng() - 0.5) * 1.5;
      const z = center.z + (rng() - 0.5) * 1.5;
      if (inAvoidZone(x, z) || distToBridge(x, z) < 1.6 || distToDeck(x, z) < 2.6) continue;
      const s = 0.22 + rng() * 0.4;
      rockXforms.push({ x, z, s, sx: 1 + rng() * 0.5, sy: 0.55 + rng() * 0.35, sz: 0.85 + rng() * 0.4, rot: rng() * 6.28 });
    }
  }
  for (let i = 0; i < 80; i++) {
    const th = rng() * Math.PI * 2;
    const r = shoreRadius(th) + 3.4 + rng() * 10;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z) || distToPath(x, z) < 1.1) continue;
    if (!clearOfPresets(x, z, terrainHeight(x, z) + 0.45, 0.5, false)) continue;
    const s = 0.2 + rng() * 0.35;
    rockXforms.push({ x, z, s, sx: 1 + rng() * 0.4, sy: 0.5 + rng() * 0.4, sz: 0.8 + rng() * 0.4, rot: rng() * 6.28 });
  }
  const rockMesh = new THREE.InstancedMesh(
    rockProtoGeo,
    applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'stone'),
    rockXforms.length,
  );
  rockMesh.frustumCulled = false;
  rockXforms.forEach((r, i) => {
    const y = terrainHeight(r.x, r.z) - r.s * r.sy * 0.3;
    const m = new THREE.Matrix4().compose(
      V3(r.x, y, r.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.rot, (rng() - 0.5) * 0.15)),
      V3(r.s * r.sx, r.s * r.sy, r.s * r.sz),
    );
    rockMesh.setMatrixAt(i, m);
  });
  rockMesh.instanceMatrix.needsUpdate = true;
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.layers.enable(1);
  group.add(rockMesh);

  const sharedDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  applyPlantShader(sharedDepth, shared, true);

  const prototypes = {
    rose: buildRose(),
    tulip: buildTulip(),
    cosmos: buildCosmos(),
    spire: buildSpire(),
    hydrangea: buildShrub(true),
    bush: buildShrub(false),
    grass: buildGrassTuft(),
    pad: buildLilyPadCluster(),
    lotus: buildLotus(),
    lotusLeaf: buildLotusLeaf(),
    lotusBud: buildLotusBud(),
    reed: buildReed(),
    willow: buildWillow(),
    groundcover: buildGroundcover(),
    bamboo: buildBamboo(),
    wisteria: buildWisteriaRaceme(),
    wisteriaLeaf: buildWisteriaLeaf(),
  };

  const placedByKey = {};

  function spawnInstances(key, items, opts = {}) {
    const proto = prototypes[key];
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.0 });
    applyPlantShader(mat, shared, false, opts.transScale ?? proto.transScale ?? 1, opts.petalRough ?? 0.58);
    const geo = proto.geometry.clone();
    const n = items.length;
    const tints = new Float32Array(n * 3);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eu = new THREE.Euler();
    const sV = new THREE.Vector3();
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) {
      const it = items[i];
      eu.set(it.tiltX ?? 0, it.rot ?? 0, it.tiltZ ?? 0, 'YXZ');
      q.setFromEuler(eu);
      const s = it.scale ?? 1;
      sV.set(s * (it.sx ?? 1), s * (it.sy ?? 1), s * (it.sx ?? 1));
      m4.compose(V3(it.x, it.y, it.z), q, sV);
      mesh.setMatrixAt(i, m4);
      const tcCol = it.color || white;
      tints[i * 3] = tcCol.r;
      tints[i * 3 + 1] = tcCol.g;
      tints[i * 3 + 2] = tcCol.b;
    }
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = opts.castShadow ?? proto.castShadow;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    mesh.frustumCulled = false;
    mesh.customDepthMaterial = sharedDepth;
    if (proto.reflect !== false && opts.reflect !== false) mesh.layers.enable(1);
    mesh.name = `plant_${key}`;
    mesh.userData.protoHeight = proto.height;
    mesh.userData.protoRadius = proto.radius;
    group.add(mesh);
    placedByKey[key] = mesh;
    return mesh;
  }

  const occupancy = new Map();
  const CELL = 0.9;
  function tooClose(x, z, minDist, selfRadius = 0) {
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    const r = Math.ceil((minDist + selfRadius) / CELL) + 1;
    for (let ix = gx - r; ix <= gx + r; ix++) {
      for (let iz = gz - r; iz <= gz + r; iz++) {
        const arr = occupancy.get(`${ix},${iz}`);
        if (!arr) continue;
        for (const p of arr) {
          const need = Math.max(minDist, (selfRadius + p.r) * 0.55);
          if ((x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) < need * need) return true;
        }
      }
    }
    return false;
  }
  function registerPlant(x, z, r) {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let arr = occupancy.get(k);
    if (!arr) {
      arr = [];
      occupancy.set(k, arr);
    }
    arr.push({ x, z, r });
  }

  function clearTreeAt(x, z, groundY, bottomRel, topRel, crownR) {
    const bottomY = groundY + bottomRel;
    const topY = groundY + topRel;
    if (intersectsNewRoofs(x, z, crownR, bottomY, topY)) return false;
    for (const pr of guardPresets) {
      const dCam = Math.hypot(x - pr.pos.x, z - pr.pos.z);
      if (dCam < (pr.macro ? 2.4 : 5.2)) return false;
      const dx = pr.target.x - pr.pos.x;
      const dy = pr.target.y - pr.pos.y;
      const dz = pr.target.z - pr.pos.z;
      const dl = Math.hypot(dx, dy, dz);
      const sMax = pr.macro ? 14 : 28;
      for (let s = 1.5; s < sMax; s += 0.7) {
        const qx = pr.pos.x + (dx / dl) * s;
        const qy = pr.pos.y + (dy / dl) * s;
        const qz = pr.pos.z + (dz / dl) * s;
        const hd = Math.hypot(x - qx, z - qz);
        if (hd < 0.65) return false;
        if (hd < crownR * 0.86 + 0.35 && bottomY < qy + 0.3 && topY > qy - 0.3) return false;
      }
    }
    return true;
  }

  const sprayMatFlower = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  const sprayMatLeaf = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.84 });
  applyPlantShader(sprayMatFlower, shared, false, 1.15);
  applyPlantShader(sprayMatLeaf, shared, false, 0.85);

  const flowerSprayItems = [];
  const greenSprayItems = [];
  const mapleSprayItems = [];
  const woodGeos = [];

  function placeTreeStructure(struct, x, z, scale, rotY, mode, blossomColor) {
    const groundY = terrainHeight(x, z) - 0.06;
    const mTree = new THREE.Matrix4().compose(
      V3(x, groundY, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
      V3(scale, scale, scale),
    );
    const wg = struct.woodGeometry.clone();
    wg.applyMatrix4(mTree);
    woodGeos.push(wg);

    const addSpray = (sp, list, col) => {
      const wp = sp.pos.clone().applyMatrix4(mTree);
      list.push({
        x: wp.x, y: wp.y, z: wp.z,
        scale: sp.scale * scale,
        rot: sp.rot + rotY, tiltX: sp.tilt, tiltZ: (rng() - 0.5) * 0.5,
        color: col,
      });
    };
    for (const sp of struct.crownSprays) {
      if (mode === 'maple') addSpray(sp, mapleSprayItems, null);
      else if (mode === 'green') addSpray(sp, greenSprayItems, null);
      else addSpray(sp, flowerSprayItems, blossomColor.clone().multiplyScalar(0.93 + rng() * 0.14));
    }
    for (const sp of struct.leafSprays) {
      if (mode === 'maple') addSpray(sp, mapleSprayItems, null);
      else addSpray(sp, greenSprayItems, null);
    }
  }

  const innerTreeSpecs = [
    { th: 35, d: 15.5, mode: 'pink', s: 1.06 },
    { th: 60, d: 17.5, mode: 'white', s: 1.05 },
    { th: 96, d: 15.0, mode: 'coral', s: 1.08 },
    { th: 118, d: 18.5, mode: 'pink', s: 1.12 },
    { th: 138, d: 15.8, mode: 'maple', s: 1.02 },
    { th: 162, d: 16.5, mode: 'white', s: 1.1 },
    { th: 178, d: 20.0, mode: 'pink', s: 1.15 },
    { th: 196, d: 14.8, mode: 'maple', s: 1.0 },
    { th: 212, d: 18.5, mode: 'pink', s: 1.1 },
    { th: 238, d: 15.8, mode: 'coral', s: 1.06 },
    { th: 258, d: 14.5, mode: 'pink', s: 1.1 },
    { th: 276, d: 18.2, mode: 'white', s: 1.14 },
    { th: 294, d: 15.0, mode: 'coral', s: 1.04 },
    { th: 326, d: 18.0, mode: 'maple', s: 1.0 },
    { th: 346, d: 19.5, mode: 'pink', s: 1.1 },
  ];

  const structCache = new Map();
  function getStruct(key, seed, hs = 1) {
    const ck = key + '_' + hs;
    if (!structCache.has(ck)) structCache.set(ck, buildTreeStructure(seed, hs));
    return structCache.get(ck);
  }

  function filterExpansionWisteria(x, y, z, r) {
    for (const hw of HERO_LAYOUT.wisteria) {
      const hcy = hw.y - 0.3 * hw.scale;
      if (Math.hypot(x - hw.x, (y - hcy) * 0.55, z - hw.z) < 0.24 + r) return true;
    }
    for (const s of PHOTO_SHOTS) {
      if (!s.guard.macro) continue;
      const ax = s.pos[0], ay = s.pos[1], az = s.pos[2];
      const vx = s.target[0] - ax, vy = s.target[1] - ay, vz = s.target[2] - az;
      const l2 = vx * vx + vy * vy + vz * vz || 1;
      let t = ((x - ax) * vx + (y - ay) * vy + (z - az) * vz) / l2;
      t = Math.max(0, Math.min(1, t));
      const dx = x - (ax + vx * t), dy = y - (ay + vy * t), dz = z - (az + vz * t);
      if (Math.hypot(dx, dy, dz) < r + 0.16) return true;
    }
    return false;
  }

  const expData = buildExpansion({
    parent: group,
    terrainHeight,
    spawnInstances,
    placeTreeStructure,
    getTreeStruct: getStruct,
    registerPlant,
    clearOfPresets,
    clearTreeAt,
    presets: guardPresets,
    filterWisteria: filterExpansionWisteria,
    worldInAvoid: baseAvoidZone,
  });

  innerTreeSpecs.forEach((ts, i) => {
    const th = (ts.th * Math.PI) / 180;
    const r = shoreRadius(th) + ts.d;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z)) return;
    const hsVar = 0.85 + ((i * 37) % 10) * 0.055;
    const sc = ts.s * (0.88 + ((i * 53) % 10) * 0.05);
    if (!clearTreeAt(x, z, terrainHeight(x, z), 1.8 * sc, 5.4 * sc, 2.9 * sc)) return;
    const key = ts.mode === 'maple' ? 'mapleS' : 'pinkS';
    const st = getStruct(key, (ts.mode === 'maple' ? 701 : 501) + (i % 3) * 17, hsVar);
    const bc = ts.mode === 'white' ? PALETTES.blossomWhite : ts.mode === 'coral' ? PALETTES.blossomCoral : PALETTES.blossomPink;
    placeTreeStructure(st, x, z, sc, rng() * 6.28, ts.mode === 'maple' ? 'maple' : 'flower', bc);
    registerPlant(x, z, 2.0 * ts.s);
  });

  for (let i = 0; i < 38; i++) {
    const th = (i / 38) * Math.PI * 2 + (rng() - 0.5) * 0.08;
    const d = 25.5 + rng() * 16.5;
    const r = shoreRadius(th) + d;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z)) continue;
    if (!clearTreeAt(x, z, terrainHeight(x, z), 1.8 * 1.25, 6.5 * 1.25, 3.6)) continue;
    const isMaple = i % 9 === 4;
    const isBlossom = !isMaple && i % 3 === 0;
    const s = 1.15 + rng() * 0.35;
    const st = isMaple ? getStruct('mapleS', 701, 1) : isBlossom ? getStruct('pinkS', 501, 1) : getStruct('greenS', 901, 1);
    const mode = isMaple ? 'maple' : isBlossom ? 'flower' : 'green';
    const bc = i % 2 ? PALETTES.blossomWhite : PALETTES.blossomPink;
    placeTreeStructure(st, x, z, s, rng() * 6.28, mode, bc);
    registerPlant(x, z, 2.4 * s);
  }

  function spawnSprayMesh(geo, items, mat) {
    const n = items.length;
    const g = geo.clone();
    const tints = new Float32Array(n * 3);
    const mesh = new THREE.InstancedMesh(g, mat, n);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eu = new THREE.Euler();
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) {
      const it = items[i];
      eu.set(it.tiltX, it.rot, it.tiltZ, 'YXZ');
      q.setFromEuler(eu);
      m4.compose(V3(it.x, it.y, it.z), q, V3(it.scale, it.scale, it.scale));
      mesh.setMatrixAt(i, m4);
      const c = it.color || white;
      tints[i * 3] = c.r;
      tints[i * 3 + 1] = c.g;
      tints[i * 3 + 2] = c.b;
    }
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints, 3));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.customDepthMaterial = sharedDepth;
    mesh.layers.enable(1);
    group.add(mesh);
    return mesh;
  }

  spawnSprayMesh(buildFlowerSpray(5), flowerSprayItems, sprayMatFlower);
  spawnSprayMesh(buildLeafSpray(), greenSprayItems, sprayMatLeaf);
  spawnSprayMesh(buildMapleSpray(), mapleSprayItems, sprayMatLeaf);

  const woodMerged = mergeGeometries(woodGeos, false);
  for (const g of woodGeos) g.dispose();
  const woodMesh = new THREE.Mesh(woodMerged, applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), 'wood'));
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  woodMesh.layers.enable(1);
  group.add(woodMesh);

  const willowList = [];
  for (const deg of [46, 126, 218, 286]) {
    const th = (deg * Math.PI) / 180;
    const p = shorePointXZRad(th, 1.2);
    if (distToBridge(p.x, p.z) < 5.0) continue;
    if (!clearTreeAt(p.x, p.z, terrainHeight(p.x, p.z), 1.0, 6.2, 2.5)) continue;
    willowList.push({ x: p.x, y: terrainHeight(p.x, p.z) - 0.08, z: p.z, scale: 0.9 + rng() * 0.14, rot: rng() * 6.28 });
    registerPlant(p.x, p.z, 2.5);
  }
  spawnInstances('willow', willowList);

  const shrubLists = { hydrangea: [], bush: [] };
  for (let attempt = 0; attempt < 1900; attempt++) {
    const th = rng() * Math.PI * 2;
    const d = 4.4 + Math.pow(rng(), 0.85) * 26;
    const r = shoreRadius(th) + d;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z) || distToDeck(x, z) < 3.2 || distToBridge(x, z) < 2.2 || inHeroClearing(x, z, 'low', 0.15)) continue;
    if (distToPath(x, z) < 1.45) continue;
    const isFlower = fbmSmooth(x * 0.13 + 5, z * 0.13 - 8) > 0.47;
    const proto = isFlower ? prototypes.hydrangea : prototypes.bush;
    const scale = 0.95 + rng() * 0.55;
    const topY = terrainHeight(x, z) + proto.height * scale;
    if (!clearOfPresets(x, z, topY, 0.55 * scale, false)) continue;
    if (tooClose(x, z, 1.9, 0.5 * scale)) continue;
    registerPlant(x, z, 0.55 * scale);
    const col = PALETTES.hydrangea[Math.floor(rng() * PALETTES.hydrangea.length)];
    shrubLists[isFlower ? 'hydrangea' : 'bush'].push({ x, y: terrainHeight(x, z) - 0.05, z, scale, rot: rng() * 6.28, color: col });
  }
  for (let attempt = 0; attempt < 5200; attempt++) {
    const th = rng() * Math.PI * 2;
    const d = 14.5 + rng() * 20;
    const r = shoreRadius(th) + d;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z) || tooClose(x, z, 1.85, 0.6) || inHeroClearing(x, z, 'low', 0.15)) continue;
    if (!clearOfPresets(x, z, terrainHeight(x, z) + 1.5, 1.0, false)) continue;
    registerPlant(x, z, 0.85);
    const col = PALETTES.hydrangea[0];
    shrubLists.bush.push({ x, y: terrainHeight(x, z) - 0.08, z, scale: 1.45 + rng() * 0.55, rot: rng() * 6.28, color: col });
  }
  shrubLists.hydrangea.push(...expData.extraItems.hydrangea);
  spawnInstances('hydrangea', shrubLists.hydrangea);
  spawnInstances('bush', shrubLists.bush);

  const flowerLists = { rose: [], tulip: [], cosmos: [], spire: [] };
  const flowerRadius = { rose: 0.34, tulip: 0.2, cosmos: 0.22, spire: 0.16 };

  for (let attempt = 0; attempt < 90000; attempt++) {
    const th = rng() * Math.PI * 2;
    const d = 0.22 + Math.pow(rng(), 1.08) * 13.0;
    const r = shoreRadius(th) + d;
    const x = Math.cos(th) * r + (rng() - 0.5) * 0.26;
    const z = Math.sin(th) * r + (rng() - 0.5) * 0.26;
    if (inAvoidZone(x, z) || distToDeck(x, z) < 2.55 || distToBridge(x, z) < 1.5) continue;
    if (distToPath(x, z) < 1.1) continue;
    const h = terrainHeight(x, z);
    if (h < 0.08) continue;

    const patch = fbmSmooth(x * 0.14 + 3.7, z * 0.14 - 9.2);
    const patch2 = fbmSmooth(x * 0.11 - 21.4, z * 0.11 + 15.8);
    let key;
    const spireClump = Math.sin(th * 9 + 1.3) * 0.5 + 0.5;
    if (d < 1.85) key = rng() < 0.55 ? 'cosmos' : 'tulip';
    else if (spireClump > 0.76 && patch2 > 0.5 && rng() < 0.52) key = 'spire';
    else if (patch > 0.6) key = rng() < 0.66 ? 'rose' : 'tulip';
    else if (patch < 0.4) key = rng() < 0.76 ? 'tulip' : 'spire';
    else key = rng() < 0.68 ? 'cosmos' : 'rose';

    const proto = prototypes[key];
    let scale = 0.9 + rng() * 0.36;
    if (d < 1.85 && key !== 'spire') scale *= 0.88;
    if (key === 'spire') scale = 0.88 + rng() * 0.3;
    if (key === 'rose') scale = 0.95 + rng() * 0.35;
    const minSp = key === 'rose' ? 0.43 : key === 'tulip' ? 0.29 : key === 'cosmos' ? 0.31 : 0.44;
    if (tooClose(x, z, minSp, flowerRadius[key] * 0.7)) continue;

    const topY = h + proto.height * scale;
    const low = key !== 'spire';
    if (!clearOfPresets(x, z, topY, flowerRadius[key] * scale, low)) continue;
    if (inHeroClearing(x, z, 'low', 0) || inHeroSightSegment(x, z, flowerRadius[key] * 0.45)) continue;

    registerPlant(x, z, flowerRadius[key] * 0.7);

    const pal = key === 'rose' ? PALETTES.rose : key === 'tulip' ? PALETTES.tulip : key === 'cosmos' ? PALETTES.cosmos : PALETTES.spire;
    const idxBase = Math.floor(fbmSmooth(x * 0.09 + (key === 'tulip' ? 40 : 80), z * 0.09 - 12) * pal.length * 2.3);
    let col = pal[idxBase % pal.length];
    if (rng() < 0.18) col = pal[(idxBase + 1) % pal.length];
    const jitter = new THREE.Color().copy(col).multiplyScalar(0.92 + rng() * 0.16);

    flowerLists[key].push({
      x, y: h - 0.03, z, scale, rot: rng() * Math.PI * 2,
      tiltX: (rng() - 0.5) * 0.16, tiltZ: (rng() - 0.5) * 0.16, color: jitter,
    });
  }

  flowerLists.rose.push(...expData.extraItems.rose);
  flowerLists.cosmos.push(...expData.extraItems.cosmos);
  spawnInstances('rose', flowerLists.rose);
  spawnInstances('tulip', flowerLists.tulip, { transScale: 1.15 });
  spawnInstances('cosmos', flowerLists.cosmos, { castShadow: false, transScale: 1.15 });
  spawnInstances('spire', flowerLists.spire, { transScale: 1.1 });

  const grassItems = [];
  for (let attempt = 0; attempt < 48000 && grassItems.length < 4400; attempt++) {
    const th = rng() * Math.PI * 2;
    const d = 0.1 + Math.pow(rng(), 0.9) * 28;
    const r = shoreRadius(th) + d;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z) || distToDeck(x, z) < 2.3 || distToBridge(x, z) < 1.3) continue;
    const h = terrainHeight(x, z);
    if (h < 0.04) continue;
    if (inHeroClearing(x, z, 'low', 0) || inHeroSightSegment(x, z, 0.06)) continue;
    const onPath = distToPath(x, z) < 0.78;
    if (onPath && rng() < 0.88) continue;
    const s = (onPath ? 0.42 : 0.75) + rng() * 0.55;
    grassItems.push({
      x, y: h - 0.02, z, scale: s, rot: rng() * 6.28,
      color: rng() < 0.55 ? PALETTES.wildflower[0] : PALETTES.wildflower[Math.floor(rng() * PALETTES.wildflower.length)],
    });
  }
  spawnInstances('grass', grassItems, { castShadow: false, receiveShadow: true, reflect: false });

  const gcItems = [];
  for (let attempt = 0; attempt < 36000 && gcItems.length < 3200; attempt++) {
    const th = rng() * Math.PI * 2;
    const d = 0.25 + Math.pow(rng(), 0.95) * 24;
    const r = shoreRadius(th) + d;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (inAvoidZone(x, z) || distToDeck(x, z) < 2.2 || distToBridge(x, z) < 1.4 || distToPath(x, z) < 0.95) continue;
    const h = terrainHeight(x, z);
    if (h < 0.06) continue;
    if (inHeroClearing(x, z, 'low', 0) || inHeroSightSegment(x, z, 0.06)) continue;
    if (tooClose(x, z, 0.4, 0.1)) continue;
    registerPlant(x, z, 0.14);
    gcItems.push({ x, y: h - 0.015, z, scale: 0.85 + rng() * 0.55, rot: rng() * 6.28 });
  }
  spawnInstances('groundcover', gcItems, { castShadow: false, receiveShadow: true, reflect: false });

  const padItems = [];
  const lotusItems = [];
  const lotusLeafItems = [];
  const budItems = [];
  const lotusPatches = [
    { x: 0.5, z: 5.2, r: 2.6 },
    { x: -3.2, z: 3.8, r: 2.2 },
    { x: 4.6, z: 3.4, r: 2.0 },
    { x: -5.8, z: -2.4, r: 2.4 },
    { x: 5.4, z: -3.2, r: 2.3 },
    { x: -1.5, z: -6.2, r: 2.5 },
    { x: 7.8, z: 6.8, r: 1.9 },
    { x: -7.4, z: 4.4, r: 1.8 },
  ];

  for (const patch of lotusPatches) {
    const targetCount = 20 + Math.floor(rng() * 8);
    let placedInPatch = 0;
    for (let attempt = 0; attempt < 140 && placedInPatch < targetCount; attempt++) {
      const a = rng() * Math.PI * 2;
      const rr = patch.r * 1.18 * Math.sqrt(rng());
      const x = patch.x + Math.cos(a) * rr;
      const z = patch.z + Math.sin(a) * rr;
      const scale = 0.85 + rng() * 0.45;
      const rad = 0.34 * scale;
      if (terrainHeight(x, z) > -0.14) continue;
      let ok = true;
      for (const p of padItems) {
        if (Math.hypot(x - p.x, z - p.z) < p.rad + rad + 0.03) { ok = false; break; }
      }
      if (!ok || inHeroClearing(x, z, 'water', rad * 0.75) || inHeroClearing(x, z, 'pad', rad * 0.6)) continue;
      padItems.push({ x, y: 0.024 + rng() * 0.012, z, scale, rad, rot: rng() * 6.28, tiltX: (rng() - 0.5) * 0.04, tiltZ: (rng() - 0.5) * 0.04 });
      placedInPatch++;
      if (rng() < 0.28 && !inHeroClearing(x + 0.16, z - 0.12, 'water', 0.18)) {
        lotusItems.push({ x: x + 0.16, y: 0, z: z - 0.12, scale: 1.05 + rng() * 0.32, rot: rng() * 6.28, color: PALETTES.lotus[Math.floor(rng() * PALETTES.lotus.length)] });
      }
    }
    for (let k = 0; k < 4; k++) {
      const a = rng() * Math.PI * 2;
      const rr = patch.r * (0.3 + 0.8 * rng());
      const x = patch.x + Math.cos(a) * rr;
      const z = patch.z + Math.sin(a) * rr;
      if (terrainHeight(x, z) > -0.25) continue;
      if (inHeroClearing(x, z, 'water', 0.28) || inHeroClearing(x, z, 'pad', 0.2)) continue;
      lotusLeafItems.push({ x, y: 0, z, scale: 0.85 + rng() * 0.35, rot: rng() * 6.28 });
      if (rng() < 0.55) budItems.push({ x: x + 0.3, y: 0, z: z + 0.2, scale: 0.9 + rng() * 0.25, rot: rng() * 6.28, color: PALETTES.lotus[Math.floor(rng() * 3)] });
    }
  }
  lotusItems.push(...expData.extraLotus);
  lotusLeafItems.push(...expData.extraLotusLeaf);
  budItems.push(...expData.extraLotusBud);
  spawnInstances('pad', padItems, { castShadow: false });
  spawnInstances('lotus', lotusItems, { castShadow: false });
  spawnInstances('lotusLeaf', lotusLeafItems, { castShadow: false });
  spawnInstances('lotusBud', budItems, { castShadow: false });

  const reedItems = [];
  for (const deg of [110, 164, 287]) {
    for (let i = 0; i < 15; i++) {
      const th = ((deg + (rng() - 0.5) * 7) * Math.PI) / 180;
      const r = shoreRadius(th) + (-0.55 + rng() * 0.85);
      const x = Math.cos(th) * r;
      const z = Math.sin(th) * r;
      if (distToDeck(x, z) < 3.5 || distToBridge(x, z) < 2.5) continue;
      const h = terrainHeight(x, z);
      if (h > 0.35 || h < -0.65) continue;
      if (!clearOfPresets(x, z, h + 1.5, 0.35, false)) continue;
      reedItems.push({ x, y: h - 0.05, z, scale: 0.82 + rng() * 0.3, rot: rng() * 6.28 });
    }
  }
  spawnInstances('reed', reedItems);

  const heroWorld = createHeroWorld(group, shared, skyUniforms);

  const fireflies = buildFireflies(rng);
  group.add(fireflies.points);

  const counts = {};
  let plantInstances = 0;
  for (const [k, m] of Object.entries(placedByKey)) {
    counts[k] = m.count;
    plantInstances += m.count;
  }

  const pointLightDefs = [
    { pos: V3(lanternInfo.pointPositions[0].x, lanternInfo.pointPositions[0].y, lanternInfo.pointPositions[0].z), color: '#ff9a38', intensity: 1.7, distance: 8 },
    ...expData.pointLightDefs.map((d) => ({ ...d, intensity: (d.intensity ?? 10) * 0.32 })),
  ];

  const extraWillowShafts = [];
  for (const w of willowList) {
    extraWillowShafts.push({
      pos: V3(w.x, w.y + 4.2, w.z), radius: 0.36, maxLen: 8.5, kind: 'canopy', normal: [0, 1, 0], floorY: null, strength: 0.95,
    });
  }

  return {
    presets,
    counts,
    plantInstances,
    lanternGlowMat: lanternInfo.glowMat,
    redLanternMat: expData.redLanternMat,
    windowGlowMat: expData.windowGlowMat,
    basinUniforms: expData.basinUniforms,
    fireflyUniforms: fireflies.uniforms,
    pointLightDefs,
    shaftAnchors: [...expData.shaftAnchors, ...extraWillowShafts],
    placedByKey,
    heroMeshes: heroWorld.meshes,
    heroAnchors: heroWorld.anchors,
    heroCounts: heroWorld.counts,
    heroGroup: heroWorld.group,
    terrainMesh,
  };
}

function buildTerrainGeometry() {
  const S = 208;
  const rings = [];
  for (let i = 1; i <= 68; i++) rings.push(24 * (i / 68));
  for (let j = 1; j <= 24; j++) {
    const t = j / 24;
    rings.push(24 + 68 * t * t);
  }
  for (let j = 1; j <= 20; j++) {
    const t = j / 20;
    rings.push(92 + 168 * Math.pow(t, 1.35));
  }
  const R = rings.length;
  const positions = [];
  const colors = [];
  const indices = [];
  const tmp = new THREE.Color();
  const cGrassA = new THREE.Color('#497d33');
  const cGrassB = new THREE.Color('#5c8e3d');
  const cGrassC = new THREE.Color('#3d6d2c');
  const cSand = new THREE.Color('#9a8d70');
  const cMud = new THREE.Color('#3a4031');
  const cMeadow = new THREE.Color('#3e6b2e');
  const cFar = new THREE.Color('#3b652f');

  const pushCol = (x, h, z) => {
    const th = Math.atan2(z, x);
    const d = Math.hypot(x, z) - pondRadius(th);
    const n = fbmSmooth(x * 0.16 + 11, z * 0.16 - 7);
    if (h < -0.06) tmp.copy(cMud).multiplyScalar(0.85 + 0.3 * n);
    else if (h < 0.11) tmp.copy(cSand).lerp(cGrassC, smoothstep(0.0, 0.11, h)).multiplyScalar(0.9 + 0.18 * n);
    else {
      tmp.copy(cGrassA).lerp(cGrassB, n).lerp(cGrassC, 0.3 * (1 - n));
      const bedBlend = smoothstep(0.6, 2.0, d) * (1 - smoothstep(10.5, 14.5, d));
      tmp.lerp(cMeadow, bedBlend * 0.45);
      if (d > 13) tmp.lerp(cFar, smoothstep(13, 24, d) * (0.55 + 0.35 * (1 - n)));
    }
    colors.push(tmp.r, tmp.g, tmp.b);
  };

  const h0 = terrainHeight(0, 0);
  positions.push(0, h0, 0);
  pushCol(0, h0, 0);
  for (let r = 0; r < R; r++) {
    const rad = rings[r];
    for (let s = 0; s < S; s++) {
      const a = (s / S) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const h = terrainHeight(x, z);
      positions.push(x, h, z);
      pushCol(x, h, z);
    }
  }
  for (let s = 0; s < S; s++) {
    const s1 = (s + 1) % S;
    indices.push(0, 1 + s1, 1 + s);
  }
  for (let r = 0; r < R - 1; r++) {
    const o0 = 1 + r * S;
    const o1 = 1 + (r + 1) * S;
    for (let s = 0; s < S; s++) {
      const s1 = (s + 1) % S;
      indices.push(o0 + s, o0 + s1, o1 + s);
      indices.push(o0 + s1, o1 + s1, o1 + s);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const pos = geo.attributes.position.array;
  const idx = geo.index.array;
  let upCount = 0;
  const nor = geo.attributes.normal.array;
  for (let i = 0; i < pos.length / 3; i++) if (nor[i * 3 + 1] > 0) upCount++;
  if (upCount < pos.length / 6) {
    for (let i = 0; i < idx.length; i += 3) {
      const t = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t;
    }
    geo.computeVertexNormals();
  }
  return geo;
}

function makeFlagstoneGeo(seed, radius) {
  const rng = mulberry32(seed);
  const n = 9;
  const geo = new THREE.CylinderGeometry(1, 1.04, 1, n, 1);
  const pos = geo.attributes.position.array;
  const rimScale = [];
  for (let i = 0; i < n; i++) rimScale.push(0.84 + rng() * 0.28);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], z = pos[i + 2];
    const a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
    const segF = (a / (Math.PI * 2)) * n;
    const idx = Math.floor(segF) % n;
    const fr = segF - Math.floor(segF);
    const k = (rimScale[idx] + (rimScale[(idx + 1) % n] - rimScale[idx]) * fr) * radius;
    pos[i] = x * k;
    pos[i + 2] = z * k;
  }
  geo.computeVertexNormals();
  return geo;
}

function prepPlain(geo, colorHex, matrix = null, jitter = 0) {
  const g = geo.index ? geo.clone() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.normal) g.computeVertexNormals();
  const base = new THREE.Color(colorHex);
  const shade = 1 + jitter;
  colorizeGeo(g, (x, y, z, ny, tmp) => {
    const k = (0.9 + 0.1 * Math.max(0, ny)) * shade;
    return tmp.setRGB(base.r * k, base.g * k, base.b * k);
  });
  return g;
}

function colorizeGeo(g, colorFn) {
  const pos = g.attributes.position.array;
  const nor = g.attributes.normal.array;
  const cols = new Float32Array(pos.length);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const c = colorFn(x, y, z, nor[i * 3 + 1], tmp);
    cols[i * 3] = c.r;
    cols[i * 3 + 1] = c.g;
    cols[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
}

function mergeColoredParts(parts) {
  const merged = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return merged;
}

function buildLoopPath(out, bridge, walkwayLine) {
  const rng = mulberry32(404);
  const palette = ['#b0a998', '#bab3a4', '#a59e8e', '#b6afa0', '#aba494'];
  const count = 138;
  for (let i = 0; i < count; i++) {
    const th = (i / count) * Math.PI * 2;
    const off = 2.55 + (i % 2 === 0 ? -0.26 : 0.26) + (rng() - 0.5) * 0.12;
    const r = shoreRadius(th) + off;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;

    let skip = false;
    if (newStonePathDistance(x, z) < 1.0 || distToPolyline(x, z, walkwayLine) < 1.15) skip = true;
    for (const bp of [bridge.a, bridge.b]) if (Math.hypot(x - bp.x, z - bp.z) < 2.5) skip = true;
    if (distToSegmentXZ(x, z, Math.cos(DECK_THETA) * shoreRadius(DECK_THETA), Math.sin(DECK_THETA) * shoreRadius(DECK_THETA), Math.cos(DECK_THETA) * 20, Math.sin(DECK_THETA) * 20) < 2.4) {
      const rDeck = Math.hypot(x, z);
      if (rDeck > 7 && rDeck < 15) skip = true;
    }
    if (Math.hypot(x - terraceCenter().x, z - terraceCenter().z) < 4.4) skip = true;
    if (skip) continue;

    const h = terrainHeight(x, z);
    const rad = 0.38 + rng() * 0.12;
    const geo = makeFlagstoneGeo(900 + i, rad);
    const m = new THREE.Matrix4().compose(
      V3(x, h - 0.035, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng() * 6.28, 0)),
      V3(1, 0.17, 1),
    );
    out.push(prepPlain(geo, palette[i % palette.length], m, (rng() - 0.5) * 0.06));
    geo.dispose();
  }
}

function buildTerrace(out, tc, floorY) {
  const baseH = terrainHeight(tc.x, tc.z);
  const R = 3.2;
  const bodyBottom = baseH - 1.2;
  const bodyTop = floorY - 0.12;
  const bodyH = bodyTop - bodyBottom;
  const body = new THREE.CylinderGeometry(R - 0.08, R + 0.22, bodyH, 8, 1);
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 8, 0));
  out.push(prepPlain(body, '#a8a296', new THREE.Matrix4().compose(V3(tc.x, bodyBottom + bodyH * 0.5, tc.z), q, V3(1, 1, 1))));
  body.dispose();

  const cap = new THREE.CylinderGeometry(R, R, 0.12, 8, 1);
  out.push(prepPlain(cap, '#c5bfb2', new THREE.Matrix4().compose(V3(tc.x, floorY - 0.06, tc.z), q, V3(1, 1, 1))));
  cap.dispose();

  for (let s = 0; s < 8; s++) {
    if (s === 1 || s === 2) continue;
    const a = (s / 8) * Math.PI * 2 + Math.PI / 8;
    const px = tc.x + Math.cos(a) * (R - 0.18);
    const pz = tc.z + Math.sin(a) * (R - 0.18);
    const seg = new THREE.BoxGeometry(2.02, 0.48, 0.24);
    const qs = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -a + Math.PI / 2, 0));
    out.push(prepPlain(seg, '#bcb5a6', new THREE.Matrix4().compose(V3(px, floorY + 0.24, pz), qs, V3(1, 1, 1)), (s % 2) * 0.03));
    seg.dispose();
  }

  for (let st = 0; st < 3; st++) {
    const sx = tc.x + 2.9 + st * 0.46;
    const sz = tc.z + 1.3 + st * 0.28;
    const step = new THREE.BoxGeometry(0.55, 0.2, 1.3);
    const qs = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.55, 0));
    out.push(prepPlain(step, '#beb7a8', new THREE.Matrix4().compose(V3(sx, floorY - 0.12 - 0.2 * st, sz), qs, V3(1, 1, 1))));
    step.dispose();
  }
}

function buildBridgeGeometry(a, b) {
  const parts = [];
  const N = 46;
  const vx = b.x - a.x;
  const vz = b.z - a.z;
  const L = Math.hypot(vx, vz);
  const dirX = vx / L;
  const dirZ = vz / L;
  const latX = -dirZ;
  const latZ = dirX;
  const yaw = Math.atan2(dirX, dirZ);
  const width = 2.2;
  const rng = mulberry32(606);

  for (let i = 0; i < N; i++) {
    const t = (i + 0.5) / N;
    const x = a.x + vx * t;
    const z = a.z + vz * t;
    const y = bridgeDeckYAt(t, a, b);
    const tPrev = Math.max(0, t - 0.01);
    const tNext = Math.min(1, t + 0.01);
    const slope = (bridgeDeckYAt(tNext, a, b) - bridgeDeckYAt(tPrev, a, b)) / ((tNext - tPrev) * L);
    const pitch = Math.atan(slope);
    const plank = new THREE.BoxGeometry(width, 0.06, (L / N) * 0.985);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, 0, 'YXZ'));
    const m = new THREE.Matrix4().compose(V3(x, y - 0.03, z), q, V3(1, 1, 1));
    parts.push(prepPlain(plank, i % 3 === 0 ? '#a9784f' : '#9c6e46', m, (rng() - 0.5) * 0.08));
    plank.dispose();
  }

  for (const side of [-1, 1]) {
    const off = side * 0.78;
    const ptsLow = [];
    for (let i = 0; i <= 32; i++) {
      const t = i / 32;
      ptsLow.push(V3(a.x + vx * t + latX * off, bridgeDeckYAt(t, a, b) - 0.13, a.z + vz * t + latZ * off));
    }
    const lowTube = makeTube(ptsLow, 0.085, 0.085, 6, 32);
    parts.push(prepPlain(lowTube, '#6e4b32'));
    lowTube.dispose();

    const railOff = side * (width * 0.5 - 0.06);
    const handPts = [];
    const midPts = [];
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      const x = a.x + vx * t + latX * railOff;
      const z = a.z + vz * t + latZ * railOff;
      const y = bridgeDeckYAt(t, a, b);
      handPts.push(V3(x, y + 0.88, z));
      midPts.push(V3(x, y + 0.44, z));
    }
    const hTube = makeTube(handPts, 0.048, 0.048, 7, 40);
    parts.push(prepPlain(hTube, '#7d5638'));
    hTube.dispose();
    const mTube = makeTube(midPts, 0.028, 0.028, 5, 32);
    parts.push(prepPlain(mTube, '#8b6040'));
    mTube.dispose();

    const postCount = 13;
    for (let p = 0; p < postCount; p++) {
      const t = p / (postCount - 1);
      const x = a.x + vx * t + latX * railOff;
      const z = a.z + vz * t + latZ * railOff;
      const y = bridgeDeckYAt(t, a, b);
      const post = new THREE.BoxGeometry(0.085, 0.9, 0.085);
      parts.push(prepPlain(post, '#775136', new THREE.Matrix4().makeTranslation(x, y + 0.42, z), (rng() - 0.5) * 0.05));
      post.dispose();
      const cap = new THREE.SphereGeometry(0.06, 8, 5);
      parts.push(prepPlain(cap, '#5f402b', new THREE.Matrix4().makeTranslation(x, y + 0.95, z)));
      cap.dispose();
    }

    for (const t of [0.18, 0.5, 0.82]) {
      const x = a.x + vx * t + latX * off * 0.85;
      const z = a.z + vz * t + latZ * off * 0.85;
      const topY = bridgeDeckYAt(t, a, b) - 0.12;
      const bedY = Math.min(terrainHeight(x, z), 0.2) - 0.35;
      const h = Math.max(0.3, topY - bedY);
      const pier = new THREE.CylinderGeometry(0.1, 0.11, h, 8);
      parts.push(prepPlain(pier, '#68482f', new THREE.Matrix4().makeTranslation(x, topY - h * 0.5, z)));
      pier.dispose();
    }
  }

  for (const end of [a, b]) {
    const abut = new THREE.BoxGeometry(width + 0.3, 0.5, 0.55);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(vx, vz), 0));
    parts.push(prepPlain(abut, '#a49d8f', new THREE.Matrix4().compose(V3(end.x, end.y - 0.28, end.z), q, V3(1, 1, 1))));
    abut.dispose();
  }

  return mergeColoredParts(parts);
}

function buildDeckGeometry(theta, rIn, rOut) {
  const parts = [];
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const topY = 0.72;
  const width = 3.6;
  const len = rIn - rOut;
  const rMid = (rIn + rOut) * 0.5;
  const cx = c * rMid;
  const cz = s * rMid;
  const yaw = Math.atan2(c, s);
  const rng = mulberry32(707);

  const nPlanks = 24;
  for (let i = 0; i < nPlanks; i++) {
    const t = (i + 0.5) / nPlanks;
    const r = lerp(rOut, rIn, t);
    const plank = new THREE.BoxGeometry(width, 0.055, (len / nPlanks) * 0.975);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0));
    const m = new THREE.Matrix4().compose(V3(c * r, topY - 0.0275, s * r), q, V3(1, 1, 1));
    parts.push(prepPlain(plank, i % 2 ? '#a17650' : '#987049', m, (rng() - 0.5) * 0.06));
    plank.dispose();
  }

  for (const side of [-1.45, 1.45]) {
    const bx = cx + (-s) * side;
    const bz = cz + c * side;
    const beam = new THREE.BoxGeometry(0.12, 0.14, len + 0.15);
    parts.push(prepPlain(beam, '#6e4e35', new THREE.Matrix4().compose(V3(bx, topY - 0.11, bz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), V3(1, 1, 1))));
    beam.dispose();
  }

  for (const side of [-1.5, 1.5]) {
    for (const rt of [0.04, 0.35, 0.68, 0.96]) {
      const r = lerp(rOut, rIn, rt);
      const px = c * r + (-s) * side;
      const pz = s * r + c * side;
      const bed = terrainHeight(px, pz) - 0.2;
      const topPost = topY - 0.17;
      const h = topPost - bed;
      const post = new THREE.CylinderGeometry(0.065, 0.075, h, 8);
      parts.push(prepPlain(post, '#6a4a31', new THREE.Matrix4().makeTranslation(px, bed + h * 0.5, pz)));
      post.dispose();
    }
    const railStart = rOut + 0.1;
    const railEnd = rOut + len * 0.62;
    const railR = (railStart + railEnd) * 0.5;
    const railLen = railEnd - railStart;
    const rail = new THREE.BoxGeometry(0.075, 0.06, railLen);
    parts.push(prepPlain(rail, '#855d3d', new THREE.Matrix4().compose(V3(c * railR + (-s) * side, topY + 0.42, s * railR + c * side), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), V3(1, 1, 1))));
    rail.dispose();
    for (const rt of [railStart + 0.1, (railStart + railEnd) * 0.5, railEnd]) {
      const bal = new THREE.BoxGeometry(0.065, 0.44, 0.065);
      parts.push(prepPlain(bal, '#7b5639', new THREE.Matrix4().makeTranslation(c * rt + (-s) * side, topY + 0.21, s * rt + c * side)));
      bal.dispose();
    }
  }

  return mergeColoredParts(parts);
}

function buildLanterns(parent) {
  const stoneParts = [];
  const glowParts = [];
  const lanternAngles = [56, 144, 224, 318];
  const positions = [];
  for (let i = 0; i < lanternAngles.length; i++) {
    const th = (lanternAngles[i] * Math.PI) / 180;
    const r = shoreRadius(th) + 3.85;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    const base = terrainHeight(x, z) - 0.04;
    positions.push(V3(x, base, z));

    const put = (geo, y, col, extraM = null) => {
      const m = new THREE.Matrix4().makeTranslation(x, base + y, z);
      if (extraM) m.multiply(extraM);
      stoneParts.push(prepPlain(geo, col, m));
      geo.dispose();
    };
    put(new THREE.BoxGeometry(0.62, 0.14, 0.62), 0.07, '#a9a397');
    put(new THREE.CylinderGeometry(0.15, 0.2, 0.52, 8), 0.4, '#b3ada0');
    put(new THREE.BoxGeometry(0.48, 0.09, 0.48), 0.7, '#a9a397');
    for (const sx of [-0.15, 0.15]) {
      for (const sz of [-0.15, 0.15]) {
        put(new THREE.BoxGeometry(0.06, 0.3, 0.06), 0.9, '#b8b2a5', new THREE.Matrix4().makeTranslation(sx, 0, sz));
      }
    }
    put(new THREE.BoxGeometry(0.44, 0.04, 0.44), 0.76, '#9d978b');
    put(new THREE.CylinderGeometry(0.06, 0.42, 0.22, 4), 1.16, '#9e988c', new THREE.Matrix4().makeRotationY(Math.PI / 4));
    put(new THREE.BoxGeometry(0.72, 0.045, 0.72), 1.07, '#a59f92');
    put(new THREE.SphereGeometry(0.075, 8, 6), 1.32, '#b3ada0');

    const core = new THREE.CylinderGeometry(0.11, 0.11, 0.22, 8);
    core.translate(x, base + 0.89, z);
    glowParts.push(core);
  }

  const stoneGeo = mergeColoredParts(stoneParts);
  const stone = new THREE.Mesh(stoneGeo, applySurfaceDetail(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }), 'stone'));
  stone.castShadow = true;
  stone.receiveShadow = true;
  parent.add(stone);

  const glowGeo = mergeGeometries(glowParts.map((g) => {
    if (g.attributes.uv) g.deleteAttribute('uv');
    return g;
  }), false);
  const glowMat = new THREE.MeshStandardMaterial({ color: '#4d463e', emissive: '#ff9e34', emissiveIntensity: 0, roughness: 0.6 });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  parent.add(glow);

  return {
    stone,
    glow,
    glowMat,
    pointPositions: positions.slice(0, 2).map((p) => V3(p.x, p.y + 0.9, p.z)),
  };
}

function buildRockGeometry(seed) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position.array;
  const rng = mulberry32(seed);
  const o = [rng() * 10, rng() * 10, rng() * 10];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const k = 0.85 + 0.26 * Math.sin(x * 2.7 + o[0]) * Math.cos(z * 2.3 + o[1]) + 0.12 * Math.sin(y * 4.1 + o[2]);
    pos[i] = x * k;
    pos[i + 1] = y * k * 0.8;
    pos[i + 2] = z * k;
  }
  geo.computeVertexNormals();
  const cols = new Float32Array(pos.length);
  const cGray = new THREE.Color('#8f8d85');
  const cMoss = new THREE.Color('#6f8549');
  const tmp = new THREE.Color();
  const nor = geo.attributes.normal.array;
  for (let i = 0; i < pos.length / 3; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const ny = nor[i * 3 + 1];
    const n = 0.88 + 0.22 * Math.sin(x * 5.3 + z * 4.1);
    tmp.copy(cGray).multiplyScalar(n);
    tmp.lerp(cMoss, smoothstep(0.35, 0.85, ny) * 0.55);
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (geo.attributes.uv) geo.deleteAttribute('uv');
  return geo;
}

function buildFireflies(rng) {
  const N = 110;
  const base = new Float32Array(N * 3);
  const seeds = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const th = rng() * Math.PI * 2;
    const r = shoreRadius(th) + 0.6 + rng() * 10.5;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    base[i * 3] = x;
    base[i * 3 + 1] = Math.max(0.3, terrainHeight(x, z)) + 0.45 + rng() * 1.5;
    base[i * 3 + 2] = z;
    seeds[i] = rng() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const uniforms = {
    uTime: { value: 0 },
    uAlpha: { value: 0 },
    uScale: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uScale;
      varying float vGlow;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.42 + aSeed) * 0.65 + sin(uTime * 0.93 + aSeed * 1.7) * 0.18;
        p.z += cos(uTime * 0.36 + aSeed * 1.3) * 0.65 + cos(uTime * 0.81 + aSeed * 2.1) * 0.18;
        p.y += sin(uTime * 0.77 + aSeed * 0.7) * 0.24;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(1.0, -mv.z);
        gl_PointSize = clamp(95.0 / d, 4.0, 26.0) * uScale;
        vGlow = 0.55 + 0.45 * sin(uTime * 1.45 + aSeed * 3.1);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uAlpha;
      varying float vGlow;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float r2 = dot(q, q) * 4.0;
        if (r2 > 1.0) discard;
        float halo = exp(-r2 * 4.5);
        float core = exp(-r2 * 28.0);
        vec3 col = mix(vec3(0.85, 1.35, 0.35), vec3(1.7, 1.8, 0.8), core) * (halo * 0.55 + core * 1.4);
        gl_FragColor = vec4(col * vGlow * uAlpha, 1.0);
      }
    `,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return { points, uniforms };
}
