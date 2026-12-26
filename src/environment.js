import * as THREE from 'three';
import { smoothstep, lerp } from './math.js';
import { sunDirectionAt, moonDirectionAt } from './solar.js';

const C = (h) => new THREE.Color(h);

const STOPS = [
  {
    h: 0.0, name: '深夜',
    top: '#060e22', horizon: '#162645', fog: '#13213c', fogD: 0.0072,
    sunColor: '#ffb37a', sunInt: 0.0, sunGlow: 0.0, sunDisc: 0.0,
    hemiSky: '#4f6eb0', hemiGround: '#121e32', hemiInt: 0.32, ambInt: 0.025,
    waterDeep: '#041322', waterShallow: '#0d2c40', reflectTint: '#9ebff2', moonLight: 2.55, moonColor: '#9cc4ff', moonStrength: 1.0, moonGlint: 1.2,
    cloudColor: '#223354', cloudShadow: '#101a30', cloudAmount: 0.4, starAlpha: 0.98,
    flowerTint: '#c2d6ff', nightGlow: 0.11, lantern: 1.0, firefly: 1.0, exposure: 1.16,
  },
  {
    h: 4.6, name: '黎明前',
    top: '#101b3b', horizon: '#45436c', fog: '#3b3d60', fogD: 0.0084,
    sunColor: '#ff9670', sunInt: 0.08, sunGlow: 0.22, sunDisc: 0.0,
    hemiSky: '#6470aa', hemiGround: '#1c2538', hemiInt: 0.42, ambInt: 0.03,
    waterDeep: '#0b1e36', waterShallow: '#22445c', reflectTint: '#b3aed8', moonLight: 0.7, moonColor: '#a5c0ff', moonStrength: 0.32, moonGlint: 0.42,
    cloudColor: '#645f8c', cloudShadow: '#2a3152', cloudAmount: 0.52, starAlpha: 0.42,
    flowerTint: '#d6d2f2', nightGlow: 0.06, lantern: 0.88, firefly: 0.45, exposure: 1.12,
  },
  {
    h: 5.45, name: '破晓',
    top: '#2f4d86', horizon: '#e88368', fog: '#c2867d', fogD: 0.0082,
    sunColor: '#ff824d', sunInt: 0.85, sunGlow: 0.85, sunDisc: 2.2,
    hemiSky: '#d2948e', hemiGround: '#262932', hemiInt: 0.46, ambInt: 0.035,
    waterDeep: '#143248', waterShallow: '#386770', reflectTint: '#ffb493', moonLight: 0.0, moonColor: '#a5c0ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#ffab88', cloudShadow: '#6e648a', cloudAmount: 0.62, starAlpha: 0.0,
    flowerTint: '#ffd5c4', nightGlow: 0.01, lantern: 0.3, firefly: 0.0, exposure: 1.06,
  },
  {
    h: 6.0, name: '日出',
    top: '#2f5ea8', horizon: '#ff9d58', fog: '#d9977c', fogD: 0.0068,
    sunColor: '#ff8432', sunInt: 5.6, sunGlow: 1.4, sunDisc: 5.6,
    hemiSky: '#82a8ec', hemiGround: '#382f22', hemiInt: 0.42, ambInt: 0.03,
    waterDeep: '#0e3842', waterShallow: '#22655f', reflectTint: '#ffbe8e', moonLight: 0.0, moonColor: '#9cc4ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#ffc28c', cloudShadow: '#8d6f8c', cloudAmount: 0.58, starAlpha: 0.0,
    flowerTint: '#ffe0cc', nightGlow: 0.0, lantern: 0.0, firefly: 0.0, exposure: 1.02,
  },
  {
    h: 7.8, name: '晨光',
    top: '#2c74d0', horizon: '#bce2fa', fog: '#bad9e7', fogD: 0.0056,
    sunColor: '#ffdc9e', sunInt: 5.8, sunGlow: 0.62, sunDisc: 5.6,
    hemiSky: '#aed2ff', hemiGround: '#344b27', hemiInt: 0.52, ambInt: 0.03,
    waterDeep: '#093f49', waterShallow: '#166b62', reflectTint: '#d8eef5', moonLight: 0.0, moonColor: '#9cc4ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#fffaf2', cloudShadow: '#9cb8dc', cloudAmount: 0.56, starAlpha: 0.0,
    flowerTint: '#fff5ea', nightGlow: 0.0, lantern: 0.0, firefly: 0.0, exposure: 0.98,
  },
  {
    h: 12.0, name: '正午',
    top: '#1d65ca', horizon: '#b5defb', fog: '#b8dcf0', fogD: 0.0048,
    sunColor: '#fff3df', sunInt: 6.0, sunGlow: 0.36, sunDisc: 6.0,
    hemiSky: '#aed8ff', hemiGround: '#3c5c2b', hemiInt: 0.55, ambInt: 0.03,
    waterDeep: '#06363d', waterShallow: '#15685d', reflectTint: '#d3edf5', moonLight: 0.0, moonColor: '#9cc4ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#ffffff', cloudShadow: '#96b4da', cloudAmount: 0.56, starAlpha: 0.0,
    flowerTint: '#ffffff', nightGlow: 0.0, lantern: 0.0, firefly: 0.0, exposure: 0.92,
  },
  {
    h: 16.6, name: '午后',
    top: '#3476c8', horizon: '#f4d7ae', fog: '#d7d2c8', fogD: 0.0058,
    sunColor: '#ffcc82', sunInt: 5.5, sunGlow: 0.72, sunDisc: 5.4,
    hemiSky: '#c3d5f2', hemiGround: '#3f4c2a', hemiInt: 0.48, ambInt: 0.03,
    waterDeep: '#0d4c55', waterShallow: '#328a7d', reflectTint: '#ffe8cc', moonLight: 0.0, moonColor: '#9cc4ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#fff0dc', cloudShadow: '#b2b8d0', cloudAmount: 0.56, starAlpha: 0.0,
    flowerTint: '#fff0de', nightGlow: 0.0, lantern: 0.08, firefly: 0.0, exposure: 0.98,
  },
  {
    h: 17.25, name: '夕照',
    top: '#3a549c', horizon: '#ff8034', fog: '#d98860', fogD: 0.007,
    sunColor: '#ff6220', sunInt: 5.4, sunGlow: 1.75, sunDisc: 5.2,
    hemiSky: '#9390dc', hemiGround: '#322426', hemiInt: 0.4, ambInt: 0.025,
    waterDeep: '#182d46', waterShallow: '#7a514c', reflectTint: '#ffad7c', moonLight: 0.0, moonColor: '#9cc4ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#ffae70', cloudShadow: '#6f4d7e', cloudAmount: 0.62, starAlpha: 0.0,
    flowerTint: '#ffc7a8', nightGlow: 0.0, lantern: 0.18, firefly: 0.08, exposure: 1.0,
  },
  {
    h: 18.0, name: '落日',
    top: '#27386e', horizon: '#ff5334', fog: '#c6645e', fogD: 0.0074,
    sunColor: '#ff4d1e', sunInt: 4.6, sunGlow: 2.05, sunDisc: 5.0,
    hemiSky: '#7c78c8', hemiGround: '#2a2030', hemiInt: 0.38, ambInt: 0.025,
    waterDeep: '#14233c', waterShallow: '#6e3d50', reflectTint: '#ff9478', moonLight: 0.0, moonColor: '#9cc4ff', moonStrength: 0.0, moonGlint: 0.0,
    cloudColor: '#ff8664', cloudShadow: '#4d396b', cloudAmount: 0.62, starAlpha: 0.06,
    flowerTint: '#ffb8b0', nightGlow: 0.03, lantern: 0.72, firefly: 0.32, exposure: 1.04,
  },
  {
    h: 19.2, name: '暮色',
    top: '#101d42', horizon: '#655c96', fog: '#494d79', fogD: 0.0075,
    sunColor: '#ff7d6b', sunInt: 0.0, sunGlow: 0.35, sunDisc: 0.0,
    hemiSky: '#6576c4', hemiGround: '#182136', hemiInt: 0.42, ambInt: 0.03,
    waterDeep: '#091830', waterShallow: '#223a5e', reflectTint: '#a6b2ea', moonLight: 1.2, moonColor: '#a4c0ff', moonStrength: 0.45, moonGlint: 0.55,
    cloudColor: '#6f6ca4', cloudShadow: '#222c50', cloudAmount: 0.5, starAlpha: 0.5,
    flowerTint: '#d2d2f6', nightGlow: 0.06, lantern: 1.0, firefly: 0.8, exposure: 1.14,
  },
  {
    h: 21.2, name: '月光',
    top: '#07132c', horizon: '#1c3864', fog: '#183050', fogD: 0.0066,
    sunColor: '#9ec4ff', sunInt: 0.0, sunGlow: 0.0, sunDisc: 0.0,
    hemiSky: '#5d82d6', hemiGround: '#101c2e', hemiInt: 0.33, ambInt: 0.025,
    waterDeep: '#051528', waterShallow: '#123850', reflectTint: '#accaff', moonLight: 3.05, moonColor: '#9cc6ff', moonStrength: 1.0, moonGlint: 1.4,
    cloudColor: '#2c4370', cloudShadow: '#101b34', cloudAmount: 0.38, starAlpha: 0.96,
    flowerTint: '#c4d8ff', nightGlow: 0.12, lantern: 1.0, firefly: 1.0, exposure: 1.15,
  },
  {
    h: 24.0, name: '深夜',
    top: '#060e22', horizon: '#162645', fog: '#13213c', fogD: 0.0072,
    sunColor: '#ffb37a', sunInt: 0.0, sunGlow: 0.0, sunDisc: 0.0,
    hemiSky: '#4f6eb0', hemiGround: '#121e32', hemiInt: 0.32, ambInt: 0.025,
    waterDeep: '#041322', waterShallow: '#0d2c40', reflectTint: '#9ebff2', moonLight: 2.55, moonColor: '#9cc4ff', moonStrength: 1.0, moonGlint: 1.2,
    cloudColor: '#223354', cloudShadow: '#101a30', cloudAmount: 0.4, starAlpha: 0.98,
    flowerTint: '#c2d6ff', nightGlow: 0.11, lantern: 1.0, firefly: 0.95, exposure: 1.16,
  },
];

const COLOR_KEYS = ['top', 'horizon', 'fog', 'sunColor', 'hemiSky', 'hemiGround', 'waterDeep', 'waterShallow', 'reflectTint', 'moonColor', 'cloudColor', 'cloudShadow', 'flowerTint'];

for (const s of STOPS) {
  for (const k of COLOR_KEYS) s[k + '_c'] = C(s[k]);
}

export const PHASE_TARGETS = { sunrise: 6.0, noon: 12.0, sunset: 18.0, moonlight: 21.2 };

export function phaseNameAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 4.2 && h < 5.5) return '破晓';
  if (h >= 5.5 && h < 6.8) return '日出';
  if (h >= 6.8 && h < 10.5) return '晨光';
  if (h >= 10.5 && h < 13.8) return '正午';
  if (h >= 13.8 && h < 16.8) return '午后';
  if (h >= 16.8 && h < 17.65) return '夕照';
  if (h >= 17.65 && h < 18.6) return '落日';
  if (h >= 18.6 && h < 20.2) return '暮色';
  return '月光';
}

function buildTransLightsChunk() {
  const base = THREE.ShaderChunk.lights_fragment_begin;
  const marker = '#if ( NUM_DIR_LIGHTS > 0 )';
  const idx = base.indexOf(marker);
  if (idx < 0) return base;
  const head = base.slice(0, idx);
  const tail = base.slice(idx);
  const target = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const inject = `${target}
    {
      float transBack = smoothstep( 0.35, -0.55, dot( geometryNormal, directLight.direction ) );
      float transFwd = pow( clamp( dot( -geometryViewDir, directLight.direction ), 0.0, 1.0 ), 2.2 );
      reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * ( transBack * 0.34 + transFwd * 0.78 ) * uTransPhase * uTransScale * ( 0.45 + 0.55 * vTintW );
    }`;
  const ti = tail.indexOf(target);
  if (ti < 0) return base;
  return head + tail.slice(0, ti) + inject + tail.slice(ti + target.length);
}

export function applyPlantShader(mat, shared, isDepth, transScale = 1, petalRough = 0.58) {
  const transLightsChunk = isDepth ? '' : buildTransLightsChunk();
  const indBoost = 1.0 + 0.75 * Math.max(0, transScale - 0.65);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWind = shared.uWind;
    if (!isDepth) {
      shader.uniforms.uPhaseTint = shared.uPhaseTint;
      shader.uniforms.uNightGlow = shared.uNightGlow;
      shader.uniforms.uTransPhase = shared.uTransPhase;
      shader.uniforms.uTransScale = { value: transScale };
      shader.uniforms.uIndBoost = { value: indBoost };
      shader.uniforms.uPetalRough = { value: petalRough };
    }
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute float sway;
      ${isDepth ? '' : 'attribute float tint;\n      attribute vec3 aTint;\n      varying float vTintW;\n      varying vec3 vTintCol;'}
      uniform float uTime;
      uniform float uWind;
    `);
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 ipos = vec3(0.0);
      #ifdef USE_INSTANCING
        ipos = vec3(instanceMatrix[3].x, instanceMatrix[3].y, instanceMatrix[3].z);
      #endif
      float ph = dot(ipos.xz, vec2(0.83, 1.17));
      vec2 sw = vec2(
        sin(uTime * 1.35 + ph) * 0.62 + sin(uTime * 2.53 + ph * 1.7) * 0.24 + sin(uTime * 0.53 + ph * 0.4) * 0.32,
        cos(uTime * 1.12 + ph * 1.3) * 0.56 + sin(uTime * 2.17 + ph * 0.9) * 0.22
      );
      transformed.xz += sw * sway * uWind;
      ${isDepth ? '' : 'vTintW = tint;\n      vTintCol = aTint;'}
    `);
    if (!isDepth) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        uniform vec3 uPhaseTint;
        uniform float uNightGlow;
        uniform float uTransPhase;
        uniform float uTransScale;
        uniform float uIndBoost;
        uniform float uPetalRough;
        varying float vTintW;
        varying vec3 vTintCol;
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vTintCol * uPhaseTint, vTintW);
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uPetalRough, vTintW);
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * uNightGlow * vTintW;
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>', transLightsChunk);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
        #include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= mix(1.0, uIndBoost, vTintW);
      `);
    }
  };
  mat.customProgramCacheKey = () => (isDepth ? 'pondPlantDepth' : 'pondPlantStdTrans');
  return mat;
}

function buildHeroLightsChunk() {
  const base = THREE.ShaderChunk.lights_fragment_begin;
  const marker = '#if ( NUM_DIR_LIGHTS > 0 )';
  const idx = base.indexOf(marker);
  if (idx < 0) return base;
  const head = base.slice(0, idx);
  const tail = base.slice(idx);
  const target = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const inject = `${target}
    {
      float hBack = smoothstep( 0.45, -0.6, dot( geometryNormal, directLight.direction ) );
      float hFwd = pow( clamp( dot( -geometryViewDir, directLight.direction ), 0.0, 1.0 ), 2.0 );
      float hPetal = clamp( step( 0.5, vOrgan ) * step( vOrgan, 1.5 ) + step( 3.5, vOrgan ), 0.0, 1.0 );
      float hThin = mix( 0.82, 1.32, clamp( vPUv.y, 0.0, 1.0 ) );
      float hWrap = hBack * 0.24 + hFwd * 0.46;
      reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * hWrap * uTransPhase * uTransScale * mix( 0.22, hThin, hPetal ) * 0.85;
    }`;
  const ti = tail.indexOf(target);
  if (ti < 0) return base;
  return head + tail.slice(0, ti) + inject + tail.slice(ti + target.length);
}

export function applyHeroShader(mat, shared, transScale = 1.2, petalRough = 0.46) {
  const lightsChunk = buildHeroLightsChunk();
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uWind = shared.uWind;
    shader.uniforms.uPhaseTint = shared.uPhaseTint;
    shader.uniforms.uNightGlow = shared.uNightGlow;
    shader.uniforms.uTransPhase = shared.uTransPhase;
    shader.uniforms.uTransScale = { value: transScale };
    shader.uniforms.uPetalRough = { value: petalRough };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `
        #include <common>
        attribute float sway;
        attribute float tint;
        attribute float organ;
        attribute vec2 aPetalUv;
        attribute vec3 aTint;
        varying float vTintW;
        varying float vOrgan;
        varying vec2 vPUv;
        varying vec3 vTintCol;
      `)
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vTintW = tint;
        vOrgan = organ;
        vPUv = aPetalUv;
        vTintCol = aTint;
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `
        #include <common>
        uniform vec3 uPhaseTint;
        uniform float uNightGlow;
        uniform float uTransPhase;
        uniform float uTransScale;
        uniform float uPetalRough;
        varying float vTintW;
        varying float vOrgan;
        varying vec2 vPUv;
        varying vec3 vTintCol;
      `)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vTintCol * uPhaseTint, vTintW);
        {
          float pM = step(0.5, vOrgan) * step(vOrgan, 1.5);
          float lM = step(1.5, vOrgan) * step(vOrgan, 2.5);
          float rM = step(2.5, vOrgan) * step(vOrgan, 3.5);
          float bM = step(3.5, vOrgan);
          float fw = max(fwidth(vPUv.x), fwidth(vPUv.y));
          float vf = 1.0 - smoothstep(0.018, 0.075, fw);
          float stri = pow(0.5 + 0.5 * sin(vPUv.x * 62.0 + sin(vPUv.y * 8.0) * 1.4), 8.0);
          diffuseColor.rgb *= 1.0 + pM * vf * (stri - 0.16) * 0.065;
          float midrib = exp(-pow((vPUv.x - 0.5) * 25.0, 2.0));
          float lat = pow(0.5 + 0.5 * sin((abs(vPUv.x - 0.5) * 8.0 - vPUv.y * 14.0) * 6.283185), 10.0) * (1.0 - abs(vPUv.x - 0.5) * 1.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.32, 1.36, 1.1), lM * vf * clamp(midrib * 0.5 + lat * 0.2, 0.0, 0.6));
          float radV = pow(0.5 + 0.5 * cos(vPUv.x * 131.9469), 16.0) * smoothstep(0.05, 0.25, vPUv.y) + exp(-pow(vPUv.y * 45.0, 2.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.36, 1.4, 1.08), rM * vf * clamp(radV * 0.48, 0.0, 0.55));
          if (bM > 0.5) {
            float u = clamp(vPUv.y, 0.0, 1.0);
            float v = clamp(vPUv.x, 0.0, 1.0);
            vec2 wc = vec2(u, (v - 0.5) * 0.72);
            float ang = atan(wc.y, wc.x + 0.06);
            float vein = pow(0.5 + 0.5 * cos(ang * 23.0), 18.0) * smoothstep(0.04, 0.2, u);
            float border = smoothstep(0.68, 0.86, u) + smoothstep(0.32, 0.48, abs(v - 0.5)) * 0.7;
            vec3 orange = mix(vec3(0.78, 0.16, 0.018), vec3(1.12, 0.44, 0.03), smoothstep(0.1, 0.65, u));
            vec3 wingCol = mix(orange, vec3(0.035, 0.024, 0.02), clamp(max(vein * 0.75, border), 0.0, 1.0));
            float spots = smoothstep(0.82, 0.96, sin(u * 52.0 + 0.6) * sin(v * 41.0)) * smoothstep(0.72, 0.86, u) * step(abs(v - 0.5), 0.46);
            wingCol = mix(wingCol, vec3(0.95, 0.92, 0.85), spots * 0.9);
            diffuseColor.rgb = mix(diffuseColor.rgb, wingCol, bM);
          }
        }
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float rPet = step(0.5, vOrgan) * step(vOrgan, 1.5);
        roughnessFactor = mix(roughnessFactor, uPetalRough, rPet);
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * uNightGlow * vTintW * step(0.5, vOrgan);
      `)
      .replace('#include <lights_fragment_begin>', lightsChunk);
  };
  mat.customProgramCacheKey = () => 'pondHeroPhysicalV1';
  return mat;
}

export function createEnvironment(scene, sky, water, shared, lightDefs = []) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1.0);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xffffff, 0.05);
  scene.add(ambient);

  const shadowTarget = new THREE.Vector3(2.5, 0, -2.5);
  const sunLight = new THREE.DirectionalLight(0xffffff, 3.0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(4096, 4096);
  sunLight.shadow.camera.left = -38;
  sunLight.shadow.camera.right = 38;
  sunLight.shadow.camera.top = 38;
  sunLight.shadow.camera.bottom = -38;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 190;
  sunLight.shadow.bias = -0.00018;
  sunLight.shadow.normalBias = 0.028;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.autoUpdate = false;
  sunLight.shadow.needsUpdate = true;
  sunLight.target.position.copy(shadowTarget);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const moonLight = new THREE.DirectionalLight(0x9ec4ff, 0.0);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(4096, 4096);
  moonLight.shadow.camera.left = -38;
  moonLight.shadow.camera.right = 38;
  moonLight.shadow.camera.top = 38;
  moonLight.shadow.camera.bottom = -38;
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 190;
  moonLight.shadow.bias = -0.0003;
  moonLight.shadow.normalBias = 0.04;
  moonLight.shadow.camera.updateProjectionMatrix();
  moonLight.shadow.autoUpdate = false;
  moonLight.shadow.needsUpdate = true;
  moonLight.target.position.copy(shadowTarget);
  scene.add(moonLight);
  scene.add(moonLight.target);

  const bounceLight = new THREE.DirectionalLight(0xffc890, 0.2);
  bounceLight.castShadow = false;
  scene.add(bounceLight);
  scene.add(bounceLight.target);

  scene.fog = new THREE.FogExp2(0xc6e6f7, 0.005);
  scene.background = new THREE.Color('#c6e6f7');

  const lanternLights = [];
  for (const def of lightDefs.slice(0, 6)) {
    const p = def.pos || def;
    const pl = new THREE.PointLight(def.color || '#ffb458', 0, def.distance || 15, 2);
    pl.position.copy(p);
    pl.userData.baseIntensity = def.intensity ?? 11;
    pl.castShadow = false;
    scene.add(pl);
    lanternLights.push(pl);
  }

  const EW = 256, EH = 128;
  const eqData = new Uint16Array(EW * EH * 4);
  const eqDirs = new Float32Array(EW * EH * 3);
  for (let j = 0; j < EH; j++) {
    const el = ((j + 0.5) / EH - 0.5) * Math.PI;
    const ce = Math.cos(el), se = Math.sin(el);
    for (let i = 0; i < EW; i++) {
      const u = (i + 0.5) / EW;
      const az = (u - 0.5) * Math.PI * 2;
      const k = (j * EW + i) * 3;
      eqDirs[k] = Math.cos(az) * ce;
      eqDirs[k + 1] = se;
      eqDirs[k + 2] = Math.sin(az) * ce;
    }
  }
  const eqTex = new THREE.DataTexture(eqData, EW, EH, THREE.RGBAFormat, THREE.HalfFloatType);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.LinearSRGBColorSpace;
  eqTex.magFilter = THREE.LinearFilter;
  eqTex.minFilter = THREE.LinearFilter;
  eqTex.generateMipmaps = false;
  eqTex.flipY = false;
  eqTex.needsUpdate = true;

  let pmrem = null;
  let envRT = null;
  let envDirty = true;
  let lastEnvHour = -99;
  let lastEnvMs = 0;
  const toHalf = THREE.DataUtils.toHalfFloat;

  function updateEnvMap(renderer, force = false) {
    if (!renderer) return;
    if (!pmrem) {
      pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
    }
    const now = performance.now();
    const hCur = ((lastAppliedHour % 24) + 24) % 24;
    let dh = Math.abs(hCur - lastEnvHour);
    dh = Math.min(dh, 24 - dh);
    if (!force && !envDirty && envRT && dh < 0.015) return;

    const u = sky.uniforms;
    const topR = u.uTopColor.value.r, topG = u.uTopColor.value.g, topB = u.uTopColor.value.b;
    const horR = u.uHorizonColor.value.r, horG = u.uHorizonColor.value.g, horB = u.uHorizonColor.value.b;
    const fogR = u.uFogColor.value.r, fogG = u.uFogColor.value.g, fogB = u.uFogColor.value.b;
    const sunR = u.uSunColor.value.r, sunG = u.uSunColor.value.g, sunB = u.uSunColor.value.b;
    const sx = u.uSunDir.value.x, sy = u.uSunDir.value.y, sz = u.uSunDir.value.z;
    const mx = u.uMoonDir.value.x, my = u.uMoonDir.value.y, mz = u.uMoonDir.value.z;
    const mR = u.uMoonColor.value.r, mG = u.uMoonColor.value.g, mB = u.uMoonColor.value.b;
    const moonStr = u.uMoonStrength.value;
    const sunGlow = u.uSunGlow.value;
    const sunUp = smoothstep(-0.03, 0.08, sy);
    const grR = hemi.groundColor.r * 1.4, grG = hemi.groundColor.g * 1.4, grB = hemi.groundColor.b * 1.4;
    const wR = water.material.uniforms.uDeepColor.value.r, wG = water.material.uniforms.uDeepColor.value.g, wB = water.material.uniforms.uDeepColor.value.b;
    const sunDiscPeak = Math.min(32, Math.max(2, lastSunInt * 4.5));

    for (let i = 0; i < EW * EH; i++) {
      const k = i * 3;
      const dx = eqDirs[k], dy = eqDirs[k + 1], dz = eqDirs[k + 2];
      let r, g, b;
      if (dy >= 0) {
        const t = Math.pow(dy, 0.52);
        r = horR + (topR - horR) * t;
        g = horG + (topG - horG) * t;
        b = horB + (topB - horB) * t;
        const hz = Math.exp(-dy * 14) * 0.3;
        r += (fogR - r) * hz; g += (fogG - g) * hz; b += (fogB - b) * hz;
        const sd = Math.max(0, dx * sx + dy * sy + dz * sz);
        const glow = (Math.pow(sd, 14) * 0.5 + Math.pow(sd, 110) * 1.8) * sunGlow * sunUp;
        const sdDisc = smoothstep(0.99915, 0.99955, sd) * sunDiscPeak * sunUp;
        r += sunR * (glow + sdDisc);
        g += sunG * (glow + sdDisc);
        b += sunB * (glow + sdDisc);
        if (moonStr > 0.001) {
          const md = Math.max(0, dx * mx + dy * my + dz * mz);
          const mh = (Math.pow(md, 90) * 0.35 + smoothstep(0.9992, 0.9996, md) * 5.0) * moonStr;
          r += mR * mh; g += mG * mh; b += mB * mh;
        }
      } else {
        const gt = smoothstep(0, -0.4, dy);
        const hr = horR * 0.42 + wR * 0.3, hg = horG * 0.42 + wG * 0.3, hb = horB * 0.42 + wB * 0.3;
        r = hr + (grR - hr) * gt;
        g = hg + (grG - hg) * gt;
        b = hb + (grB - hb) * gt;
      }
      const o = i * 4;
      eqData[o] = toHalf(Math.min(40, Math.max(0, r)));
      eqData[o + 1] = toHalf(Math.min(40, Math.max(0, g)));
      eqData[o + 2] = toHalf(Math.min(40, Math.max(0, b)));
      eqData[o + 3] = toHalf(1);
    }
    eqTex.needsUpdate = true;
    envRT = pmrem.fromEquirectangular(eqTex, envRT || null);
    scene.environment = envRT.texture;
    envDirty = false;
    lastEnvHour = hCur;
    lastEnvMs = now;
  }

  const sunDir = new THREE.Vector3();
  const moonDir = new THREE.Vector3();
  const tmpU = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const tmpC = new THREE.Color();
  const bounceColor = new THREE.Color();
  let lastAppliedHour = 6.0;
  let lastSunInt = 0;

  function apply(hour, renderer) {
    const h = ((hour % 24) + 24) % 24;
    lastAppliedHour = h;
    let i = 0;
    while (i < STOPS.length - 2 && h >= STOPS[i + 1].h) i++;
    const a = STOPS[i];
    const b = STOPS[i + 1];
    const rawT = Math.max(0, Math.min(1, (h - a.h) / (b.h - a.h)));
    const t = rawT * rawT * (3 - 2 * rawT);

    const u = sky.uniforms;
    u.uTopColor.value.lerpColors(a.top_c, b.top_c, t);
    u.uHorizonColor.value.lerpColors(a.horizon_c, b.horizon_c, t);
    u.uFogColor.value.lerpColors(a.fog_c, b.fog_c, t);
    u.uCloudColor.value.lerpColors(a.cloudColor_c, b.cloudColor_c, t);
    u.uCloudShadow.value.lerpColors(a.cloudShadow_c, b.cloudShadow_c, t);
    u.uCloudAmount.value = lerp(a.cloudAmount, b.cloudAmount, t);
    u.uStarAlpha.value = lerp(a.starAlpha, b.starAlpha, t);

    const sd = sunDirectionAt(h);
    sunDir.set(sd.x, sd.y, sd.z);
    const md = moonDirectionAt(h);
    moonDir.set(md.x, md.y, md.z);

    tmpU.crossVectors(moonDir, yAxis);
    if (tmpU.lengthSq() < 1e-5) tmpU.set(1, 0, 0);
    tmpU.normalize();
    tmpV.crossVectors(tmpU, moonDir).normalize();

    u.uSunDir.value.copy(sunDir);
    u.uMoonDir.value.copy(moonDir);
    u.uMoonU.value.copy(tmpU);
    u.uMoonV.value.copy(tmpV);
    u.uSunColor.value.lerpColors(a.sunColor_c, b.sunColor_c, t);
    u.uSunGlow.value = lerp(a.sunGlow, b.sunGlow, t);
    u.uSunDisc.value = lerp(a.sunDisc, b.sunDisc, t);

    const moonUp = smoothstep(0.02, 0.12, moonDir.y);
    const moonStrength = lerp(a.moonStrength, b.moonStrength, t) * moonUp;
    u.uMoonStrength.value = moonStrength;
    u.uMoonColor.value.lerpColors(a.moonColor_c, b.moonColor_c, t);
    u.uStarAlpha.value *= smoothstep(-0.12, 0.05, -sunDir.y);

    const su = water.material.uniforms;
    su.uDeepColor.value.lerpColors(a.waterDeep_c, b.waterDeep_c, t);
    su.uShallowColor.value.lerpColors(a.waterShallow_c, b.waterShallow_c, t);
    su.uReflectTint.value.lerpColors(a.reflectTint_c, b.reflectTint_c, t);
    su.uSunDir.value.copy(sunDir);
    su.uSunColor.value.copy(u.uSunColor.value);
    su.uMoonDir.value.copy(moonDir);
    su.uMoonColor.value.copy(u.uMoonColor.value);
    su.uMoonGlint.value = lerp(a.moonGlint, b.moonGlint, t) * moonUp;
    su.uFogColor.value.copy(u.uFogColor.value);
    su.uFogDensity.value = lerp(a.fogD, b.fogD, t);

    const sunInt = lerp(a.sunInt, b.sunInt, t) * smoothstep(-0.025, 0.02, sunDir.y);
    lastSunInt = sunInt;
    su.uSunGlint.value = Math.min(2.8, (sunInt / 3.2) * 1.4);

    sunLight.color.copy(u.uSunColor.value);
    sunLight.intensity = sunInt;
    sunLight.position.copy(sunDir).multiplyScalar(95).add(shadowTarget);
    sunLight.shadow.needsUpdate = sunInt > 0.01;

    moonLight.color.copy(u.uMoonColor.value);
    moonLight.intensity = lerp(a.moonLight, b.moonLight, t) * moonUp;
    moonLight.position.copy(moonDir).multiplyScalar(95).add(shadowTarget);
    moonLight.shadow.needsUpdate = moonLight.intensity > 0.01;

    hemi.color.lerpColors(a.hemiSky_c, b.hemiSky_c, t);
    hemi.groundColor.lerpColors(a.hemiGround_c, b.hemiGround_c, t);
    hemi.intensity = lerp(a.hemiInt, b.hemiInt, t);
    ambient.intensity = lerp(a.ambInt, b.ambInt, t);
    ambient.color.copy(hemi.color).lerp(tmpC.set(0xffffff), 0.4);

    const mInt = moonLight.intensity;
    const sunBounceI = sunInt * lerp(0.11, 0.065, smoothstep(0.15, 0.65, sunDir.y));
    const moonBounceI = mInt * 0.12;
    bounceLight.intensity = sunBounceI + moonBounceI;
    const bDx = -sunDir.x * sunBounceI - moonDir.x * moonBounceI;
    const bDz = -sunDir.z * sunBounceI - moonDir.z * moonBounceI;
    const bLen = Math.hypot(bDx, bDz);
    if (bLen > 1e-5) bounceLight.position.set(shadowTarget.x + (bDx / bLen) * 70, 26, shadowTarget.z + (bDz / bLen) * 70);
    bounceLight.target.position.copy(shadowTarget);
    const sunBFrac = sunBounceI / Math.max(1e-4, bounceLight.intensity);
    bounceColor.set('#6d8fd6').lerp(tmpC.copy(u.uSunColor.value).lerp(hemi.color, 0.32), sunBFrac);
    bounceLight.color.copy(bounceColor);

    scene.fog.color.copy(u.uFogColor.value);
    scene.fog.density = su.uFogDensity.value;
    scene.background.copy(u.uFogColor.value);
    scene.environmentIntensity = lerp(0.26, 0.34, 1 - smoothstep(0.1, 0.6, sunDir.y)) + 0.04 * moonStrength;

    shared.uPhaseTint.value.lerpColors(a.flowerTint_c, b.flowerTint_c, t);
    shared.uNightGlow.value = lerp(a.nightGlow, b.nightGlow, t);
    const sunTrans = lerp(0.85, 1.45, 1 - smoothstep(0.12, 0.72, sunDir.y)) * smoothstep(0.0, 0.05, sunDir.y);
    const moonTrans = 0.55 * moonUp * lerp(a.moonStrength, b.moonStrength, t);
    shared.uTransPhase.value = Math.max(sunTrans, moonTrans);
    renderer.toneMappingExposure = lerp(a.exposure, b.exposure, t);

    const lanternK = lerp(a.lantern, b.lantern, t);
    for (const pl of lanternLights) pl.intensity = lanternK * pl.userData.baseIntensity;
    const bloomNight = smoothstep(0.05, 0.8, lanternK);
    const goldenBloom = (1 - smoothstep(0.08, 0.45, sunDir.y)) * smoothstep(-0.02, 0.08, sunDir.y);
    const bloomStrength = lerp(lerp(0.18, 0.27, goldenBloom), 0.32, bloomNight);
    const bloomThreshold = lerp(lerp(1.3, 1.18, goldenBloom), 1.12, bloomNight);

    updateEnvMap(renderer, false);

    return {
      lanternK, firefly: lerp(a.firefly, b.firefly, t), label: rawT < 0.5 ? a.name : b.name,
      sunDir, moonDir, sunIntensity: sunInt, moonIntensity: moonLight.intensity,
      cloudAmount: u.uCloudAmount.value, bloomStrength, bloomThreshold, sunColor: u.uSunColor.value,
    };
  }

  return {
    apply,
    sunLight, moonLight, hemi, bounceLight,
    markEnvDirty() { envDirty = true; },
    refreshEnv(renderer) { updateEnvMap(renderer, true); },
    getEnvTexture() { return envRT ? envRT.texture : null; },
    getLanternLights() { return lanternLights; },
  };
}
