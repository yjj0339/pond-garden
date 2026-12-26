import * as THREE from 'three';
import { mulberry32, clamp, smoothstep } from './math.js';
import { terrainHeight, pondRadius } from './math.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function createAtmosphere(scene, anchors, terrainHeightFn) {
  const N = anchors.length;
  const geo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
  const alphaArr = new Float32Array(N);
  const seedArr = new Float32Array(N);
  for (let i = 0; i < N; i++) seedArr[i] = (i * 7.31) % 13.7;
  const alphaAttr = new THREE.InstancedBufferAttribute(alphaArr, 1);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seedArr, 1));

  const uniforms = {
    uColor: { value: new THREE.Color('#ffdca0') },
    uLightDir: { value: new THREE.Vector3(0.6, 0.4, 0.4).normalize() },
  };

  const mat = new THREE.ShaderMaterial({
    name: 'GardenLightShafts',
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    vertexShader: `
      attribute float aAlpha;
      attribute float aSeed;
      varying vec3 vWPos;
      varying vec3 vWN;
      varying float vY;
      varying float vU;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        vY = position.y + 0.5;
        vU = uv.x;
        vAlpha = aAlpha;
        vSeed = aSeed;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWN = normalize(mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uLightDir;
      varying vec3 vWPos;
      varying vec3 vWN;
      varying float vY;
      varying float vU;
      varying float vAlpha;
      varying float vSeed;
      void main() {
        if (vAlpha < 0.001) discard;
        vec3 toCam = cameraPosition - vWPos;
        float camD = length(toCam);
        vec3 V = toCam / max(camD, 0.001);
        float ndv = abs(dot(normalize(vWN), V));
        float profile = pow(ndv, 3.6);
        float lenFade = smoothstep(0.0, 0.24, vY) * smoothstep(1.0, 0.88, vY) * (0.32 + 0.68 * smoothstep(0.08, 0.92, vY));
        float ang = vU * 6.283185;
        float fil = pow(0.5 + 0.5 * sin(ang * 5.0 + vSeed * 3.7), 4.0) * 0.75 + pow(0.5 + 0.5 * sin(ang * 11.0 - vSeed * 2.3), 8.0) * 0.55;
        float nearFade = smoothstep(1.2, 4.8, camD);
        vec3 viewRay = -V;
        float fwd = pow(max(dot(viewRay, uLightDir), 0.0), 3.2);
        float scatter = 0.16 + 0.84 * fwd;
        float a = vAlpha * profile * lenFade * (0.35 + fil) * nearFade * scatter;
        gl_FragColor = vec4(uColor * a, 1.0);
      }
    `,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  mesh.userData.noOcclusion = true;
  scene.add(mesh);

  const rng = mulberry32(6011);
  const DN = Math.min(1100, Math.max(420, N * 8));
  const dPos = new Float32Array(DN * 3);
  const dSeed = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    const a = anchors[i % Math.max(1, N)] || { pos: V3(0, 3, 0), radius: 1 };
    const ang = rng() * Math.PI * 2;
    const rr = rng() * a.radius * 1.4;
    const dy = (rng() - 0.75) * 3.0;
    dPos[i * 3] = a.pos.x + Math.cos(ang) * rr;
    dPos[i * 3 + 1] = Math.max(0.45, a.pos.y - 0.7 + dy);
    dPos[i * 3 + 2] = a.pos.z + Math.sin(ang) * rr;
    dSeed[i] = rng() * 100;
  }
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  dGeo.setAttribute('aSeed', new THREE.BufferAttribute(dSeed, 1));

  const dustUniforms = {
    uTime: { value: 0 },
    uAlpha: { value: 0.4 },
    uScale: { value: 1 },
    uColor: { value: new THREE.Color('#ffe0a3') },
  };
  const dMat = new THREE.ShaderMaterial({
    name: 'GardenDustMotes',
    uniforms: dustUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute float aSeed;
      uniform float uTime;
      uniform float uScale;
      varying float vTw;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.19 + aSeed) * 0.42 + sin(uTime * 0.43 + aSeed * 1.7) * 0.11;
        p.y += sin(uTime * 0.16 + aSeed * 0.7) * 0.32;
        p.z += cos(uTime * 0.21 + aSeed * 1.3) * 0.42 + cos(uTime * 0.39 + aSeed * 2.1) * 0.11;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = max(1.2, -mv.z);
        gl_PointSize = clamp(38.0 / d, 1.8, 9.0) * uScale;
        vTw = (0.5 + 0.5 * sin(uTime * 0.8 + aSeed * 3.7)) * smoothstep(1.2, 4.0, d);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uAlpha;
      uniform vec3 uColor;
      varying float vTw;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float r2 = dot(q, q) * 4.0;
        if (r2 > 1.0) discard;
        float s = exp(-r2 * 5.0) * 0.6 + exp(-r2 * 22.0) * 0.7;
        gl_FragColor = vec4(uColor * (s * vTw * uAlpha), 1.0);
      }
    `,
  });
  const dust = new THREE.Points(dGeo, dMat);
  dust.frustumCulled = false;
  dust.renderOrder = 7;
  dust.userData.noOcclusion = true;
  scene.add(dust);

  const mistCount = 30;
  const mGeoBase = new THREE.PlaneGeometry(1, 1, 1, 1);
  const mGeo = new THREE.InstancedBufferGeometry();
  mGeo.index = mGeoBase.index;
  mGeo.attributes.position = mGeoBase.attributes.position;
  mGeo.attributes.uv = mGeoBase.attributes.uv;
  const mCenter = new Float32Array(mistCount * 3);
  const mScale = new Float32Array(mistCount * 2);
  const mSeed = new Float32Array(mistCount);
  let placedM = 0;
  for (let attempt = 0; attempt < 500 && placedM < mistCount; attempt++) {
    const a = rng() * Math.PI * 2;
    const rr = Math.sqrt(rng()) * pondRadius(a) * 0.78;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    if (terrainHeight(x, z) > -0.22) continue;
    mCenter[placedM * 3] = x;
    mCenter[placedM * 3 + 1] = 0.28 + rng() * 0.5;
    mCenter[placedM * 3 + 2] = z;
    mScale[placedM * 2] = 8.5 + rng() * 7.5;
    mScale[placedM * 2 + 1] = 1.05 + rng() * 1.15;
    mSeed[placedM] = rng() * 50;
    placedM++;
  }
  mGeo.instanceCount = placedM;
  mGeo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(mCenter, 3));
  mGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(mScale, 2));
  mGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(mSeed, 1));
  mGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 30);

  const mistUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.1 },
    uMistColor: { value: new THREE.Color('#f4d4c2') },
    uSunColor: { value: new THREE.Color('#ffb070') },
    uSunDir: { value: new THREE.Vector3(1, 0.2, 0).normalize() },
  };
  const mistMat = new THREE.ShaderMaterial({
    name: 'PondLowMist',
    uniforms: mistUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.NormalBlending,
    vertexShader: `
      attribute vec3 aCenter;
      attribute vec2 aScale;
      attribute float aSeed;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 c = aCenter;
        c.x = aCenter.x + sin(uTime * 0.026 + aSeed) * 1.8;
        c.z += cos(uTime * 0.021 + aSeed * 1.3) * 1.5;
        vec3 toCam = cameraPosition - c;
        vec3 right = normalize(vec3(toCam.z, 0.0, -toCam.x) + vec3(0.0001, 0.0, 0.0));
        vec3 wp = c + right * position.x * aScale.x + vec3(0.0, position.y * aScale.y, 0.0);
        vWPos = wp;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uMistColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying float vSeed;

      float mHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float mNoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(mHash(i), mHash(i + vec2(1, 0)), u.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), u.x), u.y);
      }
      void main() {
        float ex = vUv.x * 2.0 - 1.0;
        float ey = vUv.y;
        float shape = exp(-ex * ex * 3.4) * smoothstep(0.0, 0.3, ey) * smoothstep(1.0, 0.42, ey);
        vec2 np = vec2(vUv.x * 4.5 + uTime * 0.022 + vSeed, ey * 2.0 - uTime * 0.01);
        float n = 0.65 * mNoise(np) + 0.35 * mNoise(np * 2.3 + 7.1);
        float camD = length(cameraPosition - vWPos);
        float nearFade = smoothstep(3.0, 10.0, camD);
        vec3 toP = normalize(vWPos - cameraPosition);
        float fwd = pow(max(dot(toP, uSunDir), 0.0), 3.0) * smoothstep(-0.05, 0.1, uSunDir.y);
        vec3 col = mix(uMistColor, uSunColor, fwd * 0.42);
        float a = uOpacity * shape * (0.4 + 0.75 * n) * nearFade;
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mist = new THREE.Mesh(mGeo, mistMat);
  mist.frustumCulled = false;
  mist.renderOrder = 4;
  mist.userData.noOcclusion = true;
  scene.add(mist);

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const lightDir = new THREE.Vector3();
  const center = new THREE.Vector3();
  const scaleV = new THREE.Vector3();
  const colDay = new THREE.Color('#ffd08a');
  const colNoon = new THREE.Color('#fff0d2');
  const colMoon = new THREE.Color('#8fb8ff');
  const mistDayCol = new THREE.Color('#f7d7be');
  const mistMoonCol = new THREE.Color('#8aa8d8');
  let shaftBoost = 1;
  let mistBoost = 1;

  function update(info, animTime, hour = 6) {
    const { sunDir, moonDir, sunIntensity, moonIntensity, cloudAmount } = info;
    const sunW = clamp(sunIntensity / 4.4, 0, 1);
    const moonW = clamp(moonIntensity / 2.6, 0, 1);
    const sunMix = sunIntensity / Math.max(0.001, sunIntensity + moonIntensity * 1.8);

    lightDir.copy(sunDir).multiplyScalar(sunMix).addScaledVector(moonDir, 1 - sunMix).normalize();
    uniforms.uLightDir.value.copy(lightDir);
    dustUniforms.uTime.value = animTime;

    const total = Math.max(sunW, moonW);
    const nightMix = 1 - clamp(sunW / Math.max(0.05, sunW + moonW * 0.6), 0, 1);
    uniforms.uColor.value.copy(info.sunColor || colDay).lerp(colNoon, smoothstep(0.3, 0.85, lightDir.y) * 0.65).lerp(colMoon, nightMix);

    const cloudGate = 1 - 0.24 * (cloudAmount ?? 0.4);
    const goldenBoost = 1 + 0.45 * (1 - smoothstep(0.12, 0.62, lightDir.y)) * clamp(sunW, 0, 1);
    const master = (sunW * 0.14 * goldenBoost + moonW * 0.045) * cloudGate * shaftBoost;
    dustUniforms.uAlpha.value = (sunW * 0.36 * cloudGate + moonW * 0.2) * Math.min(1.5, shaftBoost);
    dustUniforms.uColor.value.copy(colDay).lerp(colMoon, nightMix);

    q.setFromUnitVectors(up, lightDir);

    for (let i = 0; i < N; i++) {
      const a = anchors[i];
      let strength = a.strength ?? 1;
      if (a.kind === 'window' || a.kind === 'moonGate') {
        const n = a.normal;
        const align = lightDir.x * n[0] + lightDir.z * n[2];
        const gate = smoothstep(0.06, 0.45, align) * Math.pow(clamp(align, 0, 1), 1.2);
        strength *= gate * 2.2;
      } else if (a.kind === 'open') {
        strength *= 0.5 + 0.5 * (1 - clamp(lightDir.y, 0, 1));
      } else {
        strength *= 0.6 + 0.4 * (1 - clamp(lightDir.y, 0, 1));
      }

      const alpha = master * strength;
      alphaArr[i] = alpha < 0.0012 ? 0 : alpha;

      let L;
      if (a.floorY !== null && a.floorY !== undefined) {
        L = (a.pos.y - a.floorY) / Math.max(0.2, lightDir.y);
      } else {
        let gEst = 0.3;
        for (let it = 0; it < 3; it++) {
          L = (a.pos.y - gEst) / Math.max(0.2, lightDir.y);
          const bx = a.pos.x - lightDir.x * L;
          const bz = a.pos.z - lightDir.z * L;
          gEst = Math.max(0, terrainHeightFn(bx, bz));
        }
        L = (a.pos.y - gEst) / Math.max(0.2, lightDir.y);
      }
      const maxL = a.maxLen || (a.kind === 'window' || a.kind === 'moonGate' ? 12 : a.kind === 'pergola' ? 5 : 7.5);
      L = clamp(L, 1.2, maxL);

      center.copy(a.pos).addScaledVector(lightDir, -L * 0.5);
      scaleV.set(a.radius * 0.62, L, a.radius * 0.62);
      m4.compose(center, q, scaleV);
      mesh.setMatrixAt(i, m4);
    }

    mesh.instanceMatrix.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    mesh.visible = total > 0.01 && master > 0.002;

    const h = ((hour % 24) + 24) % 24;
    const dawnMist = Math.exp(-Math.pow((h - 6.25) / 1.65, 2));
    const duskMist = Math.exp(-Math.pow((h - 18.0) / 1.35, 2));
    const nightMist = smoothstep(19.0, 21.0, h) + (1 - smoothstep(2.5, 4.8, h));
    const baseMist = 0.062 * dawnMist + 0.028 * duskMist + 0.03 * Math.min(1, nightMist);
    mistUniforms.uTime.value = animTime;
    mistUniforms.uOpacity.value = baseMist * mistBoost;
    mistUniforms.uSunDir.value.copy(sunDir);
    if (info.sunColor) mistUniforms.uSunColor.value.copy(info.sunColor);
    mistUniforms.uMistColor.value.copy(mistDayCol).lerp(mistMoonCol, clamp(nightMist, 0, 1));
    mist.visible = mistUniforms.uOpacity.value > 0.003;
  }

  return {
    mesh, dust, mist, uniforms, dustUniforms, mistUniforms, update,
    setPixelScale(s) { dustUniforms.uScale.value = s; },
    setBoost(shaftB, mistB) { shaftBoost = shaftB; mistBoost = mistB; },
  };
}
