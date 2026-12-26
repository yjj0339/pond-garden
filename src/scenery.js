import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainHeight, mulberry32, fbmSmooth, valueNoise2 } from './math.js';

function makeCrownProto() {
  const parts = [];
  const specs = [
    [0, 2.15, 0, 2.6, 2.25, 2.55],
    [-1.55, 1.65, 0.7, 1.95, 1.75, 1.9],
    [1.5, 1.8, -0.65, 2.0, 1.8, 2.0],
  ];
  const tmp = new THREE.Color();
  for (let s = 0; s < specs.length; s++) {
    const [cx, cy, cz, rx, ry, rz] = specs[s];
    let g = new THREE.IcosahedronGeometry(1, 1);
    g.deleteAttribute('uv');
    g = mergeVertices(g, 1e-4);
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) {
      const vx = p[i], vy = p[i + 1], vz = p[i + 2];
      const n = valueNoise2((vx + s * 3.1) * 3.4 + cx, (vz + vy * 1.9) * 3.4 + cz);
      const n2 = valueNoise2(vx * 7.1 - s * 2.2, vz * 7.1 + vy * 5.3);
      const k = 0.68 + 0.46 * n + 0.18 * (n2 - 0.5);
      p[i] = cx + vx * rx * k;
      p[i + 1] = cy + vy * ry * k;
      p[i + 2] = cz + vz * rz * k;
    }
    g.computeVertexNormals();
    const nor = g.attributes.normal.array;
    const cols = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) {
      const up = Math.max(0, nor[i + 1]);
      const shade = 0.38 + 0.78 * Math.pow(up, 0.8) + 0.1 * (p[i] / (cx + rx));
      tmp.setRGB(shade * 0.96, shade, shade * 0.94);
      cols[i] = tmp.r; cols[i + 1] = tmp.g; cols[i + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  }
  return mergeGeometries(parts, false);
}

function makeRidgeRing(radius, baseY, heightScale, seed, layerIndex, skyU) {
  const segs = 256;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    const pass = 0.18 + 0.82 * Math.pow(Math.abs(Math.sin(a)), 0.85);
    const n = fbmSmooth(Math.cos(a) * 3.4 + seed, Math.sin(a) * 3.4 - seed);
    const n2 = valueNoise2(Math.cos(a) * 12 + seed * 2.3, Math.sin(a) * 12 - seed);
    const peak = (14 + 42 * Math.pow(n, 1.25) + 8 * (n2 - 0.5)) * pass * heightScale;
    const topY = baseY + peak;
    positions.push(x, baseY - 14, z, x, topY, z);
    const nx = -Math.cos(a), nz = -Math.sin(a);
    normals.push(nx, 0.18, nz, nx * 0.92, 0.38, nz * 0.92);
    uvs.push(i / segs, 0, i / segs, 1);
    if (i < segs) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  const nearCols = ['#1d3f3c', '#2e505d', '#476980'];
  const uniforms = {
    uBaseColor: { value: new THREE.Color(nearCols[layerIndex]) },
    uFogColor: skyU.uFogColor,
    uHorizonColor: skyU.uHorizonColor,
    uSunDir: skyU.uSunDir,
    uSunColor: skyU.uSunColor,
    uSunGlow: skyU.uSunGlow,
    uMoonDir: skyU.uMoonDir,
    uMoonColor: skyU.uMoonColor,
    uMoonStrength: skyU.uMoonStrength,
    uLayerHaze: { value: [0.2, 0.4, 0.6][layerIndex] },
  };
  const mat = new THREE.ShaderMaterial({
    name: `DistantRidge${layerIndex}`,
    uniforms,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vWPos;
      varying vec3 vWN;
      varying float vFrac;
      void main() {
        vFrac = uv.y;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uFogColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlow;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonColor;
      uniform float uMoonStrength;
      uniform float uLayerHaze;
      varying vec3 vWPos;
      varying vec3 vWN;
      varying float vFrac;
      void main() {
        vec3 N = normalize(vWN);
        if (dot(N, cameraPosition - vWPos) < 0.0) N = -N;
        vec3 V = normalize(vWPos - cameraPosition);
        float sunUp = smoothstep(-0.04, 0.14, uSunDir.y);
        float sunLit = max(dot(N, uSunDir), 0.0) * sunUp;
        float moonLit = max(dot(N, uMoonDir), 0.0) * uMoonStrength;
        vec3 body = uBaseColor * (0.5 + 0.55 * vFrac);
        body += uSunColor * sunLit * 0.22 * uSunGlow;
        body += uMoonColor * moonLit * 0.14;
        float valleyMist = exp(-max(vFrac, 0.0) * 2.4) * 0.5;
        float haze = clamp(uLayerHaze + valleyMist, 0.0, 0.92);
        vec3 airCol = mix(uFogColor, uHorizonColor, 0.38);
        vec3 col = mix(body, airCol, haze);
        float towardSun = pow(max(dot(normalize(vec3(V.x, 0.0, V.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + 0.0001)), 0.0), 5.0);
        float ridgeGlow = smoothstep(0.85, 1.0, vFrac) * towardSun * (0.35 + uSunGlow * 0.5);
        col += uSunColor * ridgeGlow * 0.36 * sunUp;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -20 + layerIndex;
  mesh.layers.enable(1);
  return mesh;
}

export function createDistantScenery(scene, skyU) {
  const group = new THREE.Group();
  group.name = 'DistantLandscape';
  const rng = mulberry32(88231);

  const ringSpecs = [
    { r: 178, baseY: 3, h: 1.7, seed: 4.3, layer: 2 },
    { r: 148, baseY: 3, h: 1.32, seed: 9.7, layer: 1 },
    { r: 122, baseY: 2.5, h: 0.9, seed: 15.1, layer: 0 },
  ];
  for (const s of ringSpecs) group.add(makeRidgeRing(s.r, s.baseY, s.h, s.seed, s.layer, skyU));

  const proto = makeCrownProto();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  const items = [];
  for (let attempt = 0; attempt < 28000 && items.length < 2350; attempt++) {
    const th = rng() * Math.PI * 2;
    const r = 44 + Math.pow(rng(), 0.95) * 58;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    const pass = 0.46 + 0.54 * Math.pow(Math.abs(Math.sin(th)), 0.7);
    const s = (0.5 + rng() * 0.42) * (r < 56 ? 0.92 : 1.05);
    items.push({ x, z, y: terrainHeight(x, z) - 0.5, s, sy: s * pass * (0.88 + rng() * 0.3), rot: rng() * 6.28, tone: rng() });
  }
  const mesh = new THREE.InstancedMesh(proto, mat, items.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sv = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const cDeep = new THREE.Color('#1b4228');
  const cMid = new THREE.Color('#2f6234');
  const cWarm = new THREE.Color('#556d2d');
  const cPink = new THREE.Color('#b56f80');
  const cCoral = new THREE.Color('#a64836');
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    e.set((rng() - 0.5) * 0.14, it.rot, (rng() - 0.5) * 0.14);
    q.setFromEuler(e);
    sv.set(it.s, it.sy, it.s);
    p.set(it.x, it.y, it.z);
    m4.compose(p, q, sv);
    mesh.setMatrixAt(i, m4);
    if (it.tone > 0.968 && Math.hypot(it.x, it.z) < 70) c.copy(it.tone > 0.984 ? cCoral : cPink).multiplyScalar(0.8);
    else c.copy(cDeep).lerp(cMid, Math.min(1, it.tone * 1.3)).lerp(cWarm, Math.max(0, it.tone - 0.72) * 1.3);
    mesh.setColorAt(i, c);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  mesh.layers.enable(1);
  group.add(mesh);

  scene.add(group);
  return { group, forestMesh: mesh };
}
