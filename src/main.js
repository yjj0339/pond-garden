import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';
import { createEnvironment, PHASE_TARGETS, phaseNameAt } from './environment.js';
import { createWorld } from './world.js';
import { terrainHeight, clamp, lerp, smoothstep } from './math.js';
import { createAtmosphere } from './atmosphere.js';
import { floorHeightAt } from './layout.js';
import { createDistantScenery } from './scenery.js';
import { createPostFX } from './postfx.js';
import { PHOTO_SHOTS } from './photoShots.js';

const bootT0 = performance.now();
const CYCLE_SECONDS = 144;
const START_HOUR = 6.12;

const PHASE_DESC = {
  破晓: '微亮天际 · 薄雾将散',
  日出: '暖金晨光 · 玫瑰色水面',
  晨光: '清透晨光 · 花叶初醒',
  正午: '明亮日光 · 碧水倒影',
  午后: '柔暖斜阳 · 金色花影',
  夕照: '琥珀斜照 · 长影入池',
  落日: '霞红漫天 · 流金倒影',
  暮色: '蓝紫暮光 · 灯火初上',
  月光: '银蓝月色 · 萤火微光',
  深夜: '星夜静谧 · 月影沉水',
};
const DEFAULT_LOOK_SRC = {
  focus: 14, cocScale: 0, maxCoC: 0, godRays: 0.22, ao: 0.48,
  exposure: 1.0, contrast: 0.13, saturation: 0.1,
  shadowTint: '#24395e', highTint: '#ffe7c6', bloomBoost: 1.0,
  mist: 1.0, shaftBoost: 1.0, gradeStrength: 0.09, vignette: 0.24,
};

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  stencil: false,
  powerPreference: 'high-performance',
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.info.autoReset = false;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.08, 650);
camera.layers.enable(0);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.rotateSpeed = 0.55;
controls.panSpeed = 0.7;
controls.zoomSpeed = 0.85;
controls.minDistance = 0.3;
controls.maxDistance = 58;
controls.maxPolarAngle = Math.PI * 0.56;
controls.screenSpacePanning = false;

const state = {
  hour: START_HOUR,
  autoCycle: true,
  speed: 1,
  frozen: false,
  manual: false,
  quality: 'high',
  viewIndex: 0,
  animTime: 12.4,
  activeShotId: null,
  reflectBoost: false,
};

const shared = {
  uTime: { value: state.animTime },
  uWind: { value: 1 },
  uPhaseTint: { value: new THREE.Color(1, 1, 1) },
  uNightGlow: { value: 0 },
  uTransPhase: { value: 1 },
};

const sky = createSky();
scene.add(sky.mesh);
const distant = createDistantScenery(scene, sky.uniforms);

const reflectScale = () => (state.reflectBoost ? 0.85 : state.quality === 'high' ? 0.65 : 0.42);
const reflectMaxW = () => (state.reflectBoost ? 2048 : state.quality === 'high' ? 1536 : 900);
function reflectionSize(forceHigh = false) {
  const boost = forceHigh || state.reflectBoost;
  const sc = boost ? 0.85 : reflectScale();
  const mw = boost ? 2048 : reflectMaxW();
  const mh = boost ? 1280 : state.quality === 'high' ? 1024 : 720;
  const pr = renderer.getPixelRatio();
  const w = clamp(Math.round(window.innerWidth * sc * pr), 320, mw);
  const h = clamp(Math.round(window.innerHeight * sc * pr), 200, mh);
  return { w, h };
}
function applyReflectionSize(forceHigh = false) {
  const rs = reflectionSize(forceHigh);
  water.getRenderTarget().setSize(rs.w, rs.h);
}

const initR = reflectionSize();
const water = createWater(initR.w, initR.h);
scene.add(water);

const bootTWorld = performance.now();
const world = createWorld(scene, shared, sky.uniforms);
const bootTimings = { beforeWorldMs: +(performance.now() - bootT0).toFixed(1), worldMs: +(performance.now() - bootTWorld).toFixed(1) };
{
  const hA = world.heroAnchors;
  const setExact = (id, pos, target, focus) => {
    const s = PHOTO_SHOTS.find((it) => it.id === id);
    if (!s) return;
    s.pos = pos.slice();
    s.target = target.slice();
    s.focus = focus !== undefined ? focus : Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]) - 0.04;
  };
  setExact('backlit-rose-butterfly', hA.roseCamExact, hA.roseTargetExact, hA.roseFocusDist);
  setExact('dew-lotus-dragonfly', hA.lotusCamExact, hA.lotusTargetExact, hA.lotusFocusDist);
  setExact('wisteria-cascade-light', hA.wisteriaCamExact, hA.wisteriaTargetExact);
  setExact('basin-lotus-lacquer', hA.basinCamExact, hA.basinTargetExact, hA.basinFocusDist);
}
const environment = createEnvironment(scene, sky, water, shared, world.pointLightDefs);
const atmosphere = createAtmosphere(scene, world.shaftAnchors, terrainHeight);

environment.apply(state.hour, renderer);
environment.refreshEnv(renderer);
const initEnvTex = environment.getEnvTexture();
if (initEnvTex) {
  scene.traverse((obj) => {
    if (!obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (m && m.userData && m.userData.envIntensity) {
        m.envMap = initEnvTex;
        m.envMapIntensity = m.userData.envIntensity;
        m.needsUpdate = true;
      }
    }
  });
}

const initPR = Math.min(window.devicePixelRatio || 1, 1.25);
renderer.setPixelRatio(initPR);
renderer.setSize(window.innerWidth, window.innerHeight, false);

const postfx = createPostFX(renderer, scene, camera, window.innerWidth, window.innerHeight, initPR);
const { composer, bloomPass, aoPass, rayPass, lightPass, gradePass, srgbVec3 } = postfx;
aoPass.enabled = true;

function makeLook(o = {}) {
  return {
    focus: o.focus ?? 14,
    cocScale: o.cocScale ?? 0,
    maxCoC: o.maxCoC ?? 0,
    godRays: o.godRays ?? 0.22,
    ao: o.ao ?? 0.48,
    exposure: o.exposure ?? 1,
    contrast: o.contrast ?? 0.13,
    saturation: o.saturation ?? 0.1,
    shadowTint: srgbVec3(o.shadowTint || '#24395e'),
    highTint: srgbVec3(o.highTint || '#ffe7c6'),
    bloomBoost: o.bloomBoost ?? 1,
    mist: o.mist ?? 1,
    shaftBoost: o.shaftBoost ?? 1,
    gradeStrength: o.gradeStrength ?? 0.09,
    vignette: o.vignette ?? 0.24,
  };
}

function copyLook(dst, src) {
  for (const k of Object.keys(dst)) {
    if (dst[k] instanceof THREE.Vector3) dst[k].copy(src[k]);
    else dst[k] = src[k];
  }
}

function lerpLook(dst, src, k) {
  for (const key of Object.keys(dst)) {
    if (dst[key] instanceof THREE.Vector3) dst[key].lerp(src[key], k);
    else dst[key] = lerp(dst[key], src[key], k);
  }
}

const lookCurrent = makeLook(DEFAULT_LOOK_SRC);
let lookTarget = makeLook(DEFAULT_LOOK_SRC);

const fireflyWarm = new THREE.Color('#ffcf86');
const glowDayColor = new THREE.Color('#4d463e');
const glowNightColor = new THREE.Color('#ffd48c');

let camTween = null;
let hourTween = null;
let scrubbing = false;
const frameTimes = [];

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const cardTitleEl = document.getElementById('cardTitle');
const galleryPanel = document.getElementById('galleryPanel');
const galleryBtn = document.getElementById('galleryBtn');
const toastEl = document.getElementById('toast');
let toastTimer = 0;

function showToast(msg, dur = 3000) {
  if (state.cleanView) return;
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), dur);
}

function toggleGallery(force) {
  const open = force !== undefined ? force : !galleryPanel.classList.contains('open');
  galleryPanel.classList.toggle('open', open);
  galleryBtn.classList.toggle('active', open);
}

function setCleanView(v) {
  state.cleanView = !!v;
  document.body.classList.toggle('cleanView', !!v);
  if (v) toggleGallery(false);
}

function markActiveShotCards() {
  for (const el of document.querySelectorAll('.shotCard')) {
    el.classList.toggle('active', el.dataset.shotId === state.activeShotId);
  }
  cardTitleEl.textContent = state.activeShotId ? (PHOTO_SHOTS.find((s) => s.id === state.activeShotId)?.name || '镜池花园') : '镜池花园';
}

function resetPhotoLook(clearShot = true) {
  copyLook(lookTarget, makeLook(DEFAULT_LOOK_SRC));
  if (clearShot) {
    state.activeShotId = null;
    state.reflectBoost = false;
    applyReflectionSize();
    markActiveShotCards();
  }
}

function applyViewInstant(i) {
  const p = world.presets[i];
  state.viewIndex = i;
  camera.position.copy(p.pos);
  controls.target.copy(p.target);
  camera.fov = p.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  controls.update();
  camTween = null;
  markActiveView();
}

function goToView(i, instant = false) {
  i = ((i % world.presets.length) + world.presets.length) % world.presets.length;
  const p = world.presets[i];
  resetPhotoLook(true);
  state.viewIndex = i;
  markActiveView();
  if (instant) {
    applyViewInstant(i);
    return;
  }
  camTween = {
    start: performance.now(),
    dur: 1650,
    fromPos: camera.position.clone(),
    toPos: p.pos.clone(),
    fromTarget: controls.target.clone(),
    toTarget: p.target.clone(),
    fromFov: camera.fov,
    toFov: p.fov,
  };
}

controls.addEventListener('start', () => {
  camTween = null;
  if (state.activeShotId) resetPhotoLook(true);
});

function jumpToHour(targetHour) {
  resetPhotoLook(true);
  const delta = (targetHour - state.hour + 24) % 24;
  if (delta < 0.01) return;
  hourTween = {
    from: state.hour,
    delta,
    start: performance.now(),
    dur: clamp(delta * 0.2, 0.85, 3.0) * 1000,
  };
}

function tweenToHourShort(targetHour) {
  let delta = (targetHour - state.hour) % 24;
  if (delta > 12) delta -= 24;
  if (delta < -12) delta += 24;
  if (Math.abs(delta) < 0.01) { state.hour = targetHour; return; }
  hourTween = {
    from: state.hour,
    delta,
    start: performance.now(),
    dur: clamp(Math.abs(delta) * 0.28, 0.9, 2.4) * 1000,
  };
}

const viewRowLake = document.getElementById('viewRowLake');
const viewRowNew = document.getElementById('viewRowNew');
const viewButtons = world.presets.map((p, i) => {
  const btn = document.createElement('button');
  btn.className = 'viewBtn' + (i === 0 ? ' active' : '');
  const badge = i < 9 ? String(i + 1) : '0';
  btn.innerHTML = `<span class="numBadge">${badge}</span><span>${p.name}</span>`;
  btn.title = `切换到「${p.name}」（快捷键 ${badge}）`;
  btn.addEventListener('click', () => goToView(i, false));
  (p.group === 1 ? viewRowNew : viewRowLake).appendChild(btn);
  return btn;
});

function markActiveView() {
  viewButtons.forEach((b, i) => b.classList.toggle('active', i === state.viewIndex));
}

const clockEl = document.getElementById('clock');
const phaseEl = document.getElementById('phaseName');
const descEl = document.getElementById('phaseDesc');
const slider = document.getElementById('timeSlider');
const playBtn = document.getElementById('playBtn');
const pauseIcon = document.getElementById('pauseIcon');
const playIcon = document.getElementById('playIcon');
const liveDot = document.getElementById('liveDot');
const cycleState = document.getElementById('cycleState');
const phaseChips = Array.from(document.querySelectorAll('#phaseChips .chip'));
const speedBtn = document.getElementById('speedBtn');
const qualityBtn = document.getElementById('qualityBtn');
const hideBtn = document.getElementById('hideBtn');

function syncPlayUI() {
  const playing = state.autoCycle;
  pauseIcon.style.display = playing ? '' : 'none';
  playIcon.style.display = playing ? 'none' : '';
  playBtn.setAttribute('aria-label', playing ? '暂停昼夜循环' : '继续昼夜循环');
  liveDot.classList.toggle('paused', !playing);
  cycleState.textContent = playing ? '自动昼夜' : state.activeShotId ? '光影定格' : '已暂停';
}

function setAutoCycle(v) {
  state.autoCycle = v;
  if (v) {
    hourTween = null;
    if (state.activeShotId) resetPhotoLook(true);
  }
  syncPlayUI();
}

playBtn.addEventListener('click', () => setAutoCycle(!state.autoCycle));

phaseChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    jumpToHour(PHASE_TARGETS[chip.dataset.phase]);
    markPhaseChip(chip.dataset.phase);
  });
});

function markPhaseChip(key) {
  phaseChips.forEach((c) => c.classList.toggle('active', c.dataset.phase === key));
}

speedBtn.addEventListener('click', () => {
  const speeds = [1, 2, 4];
  state.speed = speeds[(speeds.indexOf(state.speed) + 1) % speeds.length];
  speedBtn.textContent = `${state.speed}×`;
  speedBtn.classList.toggle('active', state.speed !== 1);
});

slider.addEventListener('pointerdown', () => { scrubbing = true; });
window.addEventListener('pointerup', () => { scrubbing = false; });
slider.addEventListener('input', () => {
  hourTween = null;
  resetPhotoLook(true);
  state.hour = parseFloat(slider.value) % 24;
  environment.markEnvDirty();
  updateReadout();
});

function setQuality(q) {
  state.quality = q === 'smooth' ? 'smooth' : 'high';
  const pr = state.quality === 'high' ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 1.0);
  renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  aoPass.enabled = state.quality === 'high';
  composer.setPixelRatio(pr);
  composer.setSize(window.innerWidth, window.innerHeight);
  applyReflectionSize();
  world.fireflyUniforms.uScale.value = pr;
  atmosphere.setPixelScale(pr);
  qualityBtn.textContent = state.quality === 'high' ? '画质：精致' : '画质：流畅';
}

qualityBtn.addEventListener('click', () => setQuality(state.quality === 'high' ? 'smooth' : 'high'));

function toggleUI() {
  if (state.cleanView) {
    setCleanView(false);
    document.body.classList.remove('uiHidden');
    return;
  }
  document.body.classList.toggle('uiHidden');
}
hideBtn.addEventListener('click', toggleUI);
document.getElementById('cleanBtn').addEventListener('click', () => {
  setCleanView(true);
});
galleryBtn.addEventListener('click', () => toggleGallery());
document.getElementById('galleryClose').addEventListener('click', () => toggleGallery(false));

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
    if (e.key !== 'Escape') return;
  }
  if (e.key === 'Escape') {
    if (state.cleanView) setCleanView(false);
    else toggleGallery(false);
    return;
  }
  if (e.key === 'h' || e.key === 'H') {
    if (state.cleanView) setCleanView(false);
    else toggleUI();
    return;
  }
  if (e.key === 'p' || e.key === 'P') toggleGallery();
  else if (e.key >= '1' && e.key <= '9') goToView(Number(e.key) - 1, false);
  else if (e.key === '0') goToView(9, false);
  else if (e.key === 'ArrowRight') goToView(state.viewIndex + 1, false);
  else if (e.key === 'ArrowLeft') goToView(state.viewIndex - 1, false);
  else if (e.code === 'Space') { e.preventDefault(); setAutoCycle(!state.autoCycle); }
});

function updateReadout() {
  const h = ((state.hour % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  clockEl.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const ph = phaseNameAt(h);
  phaseEl.textContent = ph;
  if (state.activeShotId) {
    const shot = PHOTO_SHOTS.find((s) => s.id === state.activeShotId);
    descEl.textContent = shot ? shot.desc : PHASE_DESC[ph] || '';
  } else {
    descEl.textContent = PHASE_DESC[ph] || '';
  }
  if (!scrubbing) slider.value = h.toFixed(2);
  const activeKey = Object.keys(PHASE_TARGETS).find((k) => {
    let d = Math.abs(h - PHASE_TARGETS[k]);
    d = Math.min(d, 24 - d);
    return d < 0.55;
  });
  phaseChips.forEach((c) => c.classList.toggle('active', c.dataset.phase === activeKey));
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  setQuality(state.quality);
});

function enforceCameraSafety() {
  const t = controls.target;
  const tr = Math.hypot(t.x, t.z);
  if (tr > 36) {
    t.x *= 36 / tr;
    t.z *= 36 / tr;
  }
  t.y = clamp(t.y, -0.2, 9.0);
  const flY = floorHeightAt(camera.position.x, camera.position.z);
  const floorMin = flY > -100 ? flY + 0.38 : -Infinity;
  const minY = Math.max(0.36, terrainHeight(camera.position.x, camera.position.z) + 0.42, floorMin);
  if (camera.position.y < minY) camera.position.y = minY;
}

const rayWorld = new THREE.Vector3();
const camForward = new THREE.Vector3();
const rayCol = new THREE.Color();
const camRayTmp = new THREE.Vector3();

function stepScene(dtMs) {
  if (!state.frozen) {
    state.animTime += dtMs / 1000;
  }

  if (hourTween && !state.frozen) {
    const t = clamp((performance.now() - hourTween.start) / hourTween.dur, 0, 1);
    state.hour = (((hourTween.from + hourTween.delta * easeInOut(t)) % 24) + 24) % 24;
    if (t >= 1) hourTween = null;
  } else if (state.autoCycle && !state.frozen && !scrubbing) {
    state.hour = (state.hour + (dtMs / 1000) * state.speed * (24 / CYCLE_SECONDS)) % 24;
  }

  if (camTween && !state.frozen) {
    const t = clamp((performance.now() - camTween.start) / camTween.dur, 0, 1);
    const e = easeInOut(t);
    camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
    controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
    camera.fov = camTween.fromFov + (camTween.toFov - camTween.fromFov) * e;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    if (t >= 1) camTween = null;
  } else if (!state.frozen) {
    controls.update();
    enforceCameraSafety();
  }

  const lk = dtMs > 0 && !state.frozen ? 1 - Math.exp(-dtMs * 0.006) : 1;
  lerpLook(lookCurrent, lookTarget, lk);

  shared.uTime.value = state.animTime;
  const res = environment.apply(state.hour, renderer);
  renderer.toneMappingExposure *= lookCurrent.exposure;
  water.material.uniforms.uTime.value = state.animTime;
  sky.uniforms.uTime.value = state.animTime;
  world.fireflyUniforms.uTime.value = state.animTime;
  world.fireflyUniforms.uAlpha.value = res.firefly;
  world.lanternGlowMat.emissiveIntensity = res.lanternK * 2.0;
  world.lanternGlowMat.color.copy(glowDayColor).lerp(glowNightColor, res.lanternK);
  world.lanternGlowMat.emissive.set('#ff7b1c');
  world.redLanternMat.emissiveIntensity = res.lanternK * 2.6;
  world.windowGlowMat.emissiveIntensity = lerp(0.06, 2.1, res.lanternK);

  const wu = water.material.uniforms;
  const bu = world.basinUniforms;
  bu.uTime.value = state.animTime;
  bu.uSunGlint.value = wu.uSunGlint.value;
  bu.uMoonGlint.value = wu.uMoonGlint.value;
  bu.uFogDensity.value = wu.uFogDensity.value;
  bu.uDeepColor.value.copy(wu.uDeepColor.value);
  bu.uShallowColor.value.copy(wu.uShallowColor.value);
  bu.uReflectTint.value.copy(wu.uReflectTint.value);
  bu.uSunColor.value.copy(wu.uSunColor.value);
  bu.uMoonColor.value.copy(wu.uMoonColor.value);
  bu.uFogColor.value.copy(wu.uFogColor.value);
  bu.uSunDir.value.copy(wu.uSunDir.value);
  bu.uMoonDir.value.copy(wu.uMoonDir.value);
  if (bu.uSkyTop) bu.uSkyTop.value.copy(sky.uniforms.uTopColor.value);
  if (bu.uLanternK) bu.uLanternK.value = res.lanternK;

  atmosphere.setBoost(lookCurrent.shaftBoost, lookCurrent.mist);
  atmosphere.update(res, state.animTime, state.hour);

  bloomPass.strength = res.bloomStrength * lookCurrent.bloomBoost;
  bloomPass.threshold = res.bloomThreshold;
  bloomPass.radius = 0.26;

  lightPass.mat.uniforms.uAoStrength.value = aoPass.enabled ? lookCurrent.ao : 0;
  lightPass.mat.uniforms.uFocusDist.value = lookCurrent.focus;
  lightPass.mat.uniforms.uCoCScale.value = lookCurrent.cocScale;
  lightPass.mat.uniforms.uMaxCoC.value = lookCurrent.maxCoC;

  gradePass.uniforms.uContrast.value = lookCurrent.contrast;
  gradePass.uniforms.uSaturation.value = lookCurrent.saturation;
  gradePass.uniforms.uShadowTint.value.copy(lookCurrent.shadowTint);
  gradePass.uniforms.uHighTint.value.copy(lookCurrent.highTint);
  gradePass.uniforms.uGradeStrength.value = lookCurrent.gradeStrength;
  gradePass.uniforms.uVignette.value = lookCurrent.vignette;
  gradePass.uniforms.uAspect.value = camera.aspect;

  const sunRayW = smoothstep(0.02, 0.35, res.sunIntensity);
  const moonRayW = (1 - sunRayW) * clamp(res.moonIntensity / 2.2, 0, 1);
  const rDir = camRayTmp.copy(res.sunDir).multiplyScalar(sunRayW).addScaledVector(res.moonDir, moonRayW);
  if (rDir.lengthSq() > 1e-6) rDir.normalize(); else rDir.copy(res.moonDir);
  camera.getWorldDirection(camForward);
  rayWorld.copy(rDir).multiplyScalar(400).add(camera.position).project(camera);
  const uvx = rayWorld.x * 0.5 + 0.5;
  const uvy = rayWorld.y * 0.5 + 0.5;
  const align = camForward.dot(rDir);
  const edge = Math.min(uvx, 1 - uvx, uvy, 1 - uvy);
  const vis = smoothstep(-0.05, 0.25, align) * smoothstep(-0.38, 0.03, edge) * smoothstep(0.0, 0.07, rDir.y);
  rayPass.mat.uniforms.uSunUv.value.set(uvx, uvy);
  rayCol.copy(wu.uMoonColor.value).lerp(res.sunColor, sunRayW);
  rayPass.mat.uniforms.uColor.value.copy(rayCol);
  rayPass.mat.uniforms.uStrength.value = lookCurrent.godRays * (sunRayW + 0.62 * moonRayW) * vis;

  renderer.info.reset();
  renderer.shadowMap.needsUpdate = true;
  composer.render(dtMs > 0 ? dtMs / 1000 : undefined);

  updateReadout();
}

let lastNow = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = now - lastNow;
  lastNow = now;
  if (state.manual) return;
  const dt = clamp(rawDt, 0, 50);
  stepScene(dt);
  if (rawDt > 0 && rawDt < 250) {
    frameTimes.push(rawDt);
    if (frameTimes.length > 90) frameTimes.shift();
  }
}

function applyPhotoShot(idOrIndex, instant = true) {
  const idx = typeof idOrIndex === 'number' ? idOrIndex : PHOTO_SHOTS.findIndex((s) => s.id === idOrIndex);
  const shot = PHOTO_SHOTS[idx >= 0 ? idx : 0];
  if (!shot) return null;
  state.activeShotId = shot.id;
  state.reflectBoost = true;
  applyReflectionSize();
  lookTarget = makeLook(shot);
  markActiveShotCards();
  setAutoCycle(false);

  if (instant) {
    hourTween = null;
    camTween = null;
    state.hour = ((shot.hour % 24) + 24) % 24;
    camera.position.set(shot.pos[0], shot.pos[1], shot.pos[2]);
    controls.target.set(shot.target[0], shot.target[1], shot.target[2]);
    camera.fov = shot.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    controls.update();
    copyLook(lookCurrent, lookTarget);
    environment.markEnvDirty();
    syncPlayUI();
    updateReadout();
    stepScene(0);
    environment.refreshEnv(renderer);
    stepScene(0);
    return shot;
  }

  tweenToHourShort(shot.hour);
  camTween = {
    start: performance.now(),
    dur: 1650,
    fromPos: camera.position.clone(),
    toPos: new THREE.Vector3(shot.pos[0], shot.pos[1], shot.pos[2]),
    fromTarget: controls.target.clone(),
    toTarget: new THREE.Vector3(shot.target[0], shot.target[1], shot.target[2]),
    fromFov: camera.fov,
    toFov: shot.fov,
  };
  syncPlayUI();
  return shot;
}

function captureDataURL(w = 2560, h = 1440) {
  w = Math.max(64, Math.round(w));
  h = Math.max(64, Math.round(h));
  const prevPR = renderer.getPixelRatio();
  const prevW = window.innerWidth, prevH = window.innerHeight;
  const prevAspect = camera.aspect;
  const prevFrozen = state.frozen;
  state.frozen = true;

  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  composer.setPixelRatio(1);
  composer.setSize(w, h);
  applyReflectionSize(true);

  stepScene(0);
  stepScene(0);
  const url = renderer.domElement.toDataURL('image/png');

  renderer.setPixelRatio(prevPR);
  renderer.setSize(prevW, prevH, false);
  camera.aspect = prevAspect;
  camera.updateProjectionMatrix();
  composer.setPixelRatio(prevPR);
  composer.setSize(prevW, prevH);
  applyReflectionSize();
  state.frozen = prevFrozen;
  stepScene(0);
  return url;
}

function downloadDataURL(url, filename) {
  const b64 = url.split(',')[1] || '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: 'image/png' });
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 15000);
}

function cloneLook(src) {
  return makeLook({
    ...src,
    shadowTint: '#000000',
    highTint: '#000000',
  });
}

function snapshotFull() {
  const lc = {
    ...lookCurrent,
    shadowTint: lookCurrent.shadowTint.clone(),
    highTint: lookCurrent.highTint.clone(),
  };
  const lt = {
    ...lookTarget,
    shadowTint: lookTarget.shadowTint.clone(),
    highTint: lookTarget.highTint.clone(),
  };
  return {
    hour: state.hour, autoCycle: state.autoCycle, activeShotId: state.activeShotId, reflectBoost: state.reflectBoost,
    pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov,
    lc, lt,
  };
}

function restoreFull(s) {
  state.hour = s.hour;
  state.autoCycle = s.autoCycle;
  state.activeShotId = s.activeShotId;
  state.reflectBoost = s.reflectBoost;
  applyReflectionSize();
  camera.position.copy(s.pos);
  controls.target.copy(s.target);
  camera.fov = s.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  controls.update();
  lookCurrent.shadowTint.copy(s.lc.shadowTint);
  lookCurrent.highTint.copy(s.lc.highTint);
  for (const k of Object.keys(s.lc)) if (!(lookCurrent[k] instanceof THREE.Vector3)) lookCurrent[k] = s.lc[k];
  lookTarget.shadowTint.copy(s.lt.shadowTint);
  lookTarget.highTint.copy(s.lt.highTint);
  for (const k of Object.keys(s.lt)) if (!(lookTarget[k] instanceof THREE.Vector3)) lookTarget[k] = s.lt[k];
  camTween = null;
  hourTween = null;
  markActiveShotCards();
  syncPlayUI();
  environment.markEnvDirty();
  stepScene(0);
}

function exportShotNow(shot) {
  const snap = snapshotFull();
  applyPhotoShot(shot.id, true);
  const url = captureDataURL(shot.res[0], shot.res[1]);
  restoreFull(snap);
  downloadDataURL(url, shot.file);
  return true;
}

const shotGridPano = document.getElementById('shotGridPano');
const shotGridDetail = document.getElementById('shotGridDetail');
PHOTO_SHOTS.forEach((shot, i) => {
  const card = document.createElement('div');
  card.className = 'shotCard';
  card.dataset.shotId = shot.id;
  const mainBtn = document.createElement('button');
  mainBtn.className = 'shotMain';
  mainBtn.innerHTML = `<div class="shotTop"><span class="shotNum">${String(i + 1).padStart(2, '0')}</span><span class="shotName">${shot.name}</span></div><div class="shotMeta"><span class="shotTag">${shot.tag}</span><span class="shotRes">${shot.res[0]}×${shot.res[1]}</span></div>`;
  mainBtn.addEventListener('click', () => {
    applyPhotoShot(shot.id, false);
    toggleGallery(false);
    showToast(`已定格「${shot.name}」· H 纯净观赏 · 空格恢复昼夜`, 3600);
  });
  const expBtn = document.createElement('button');
  expBtn.className = 'shotExport';
  expBtn.textContent = '存图';
  expBtn.title = `直接导出 ${shot.res[0]}×${shot.res[1]} 原图`;
  expBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showToast(`正在渲染导出「${shot.name}」…`, 20000);
    setTimeout(() => {
      try {
        exportShotNow(shot);
        showToast(`已导出「${shot.name}」高清 PNG`);
      } catch (err) {
        console.error(err);
        showToast('导出失败，请重试');
      }
    }, 40);
  });
  card.appendChild(mainBtn);
  card.appendChild(expBtn);
  (shot.group === 0 ? shotGridPano : shotGridDetail).appendChild(card);
});

document.getElementById('exportCurrentBtn').addEventListener('click', () => {
  const w = 2560;
  const h = Math.round(w / camera.aspect);
  showToast('正在导出当前视角 2K PNG…', 20000);
  setTimeout(() => {
    try {
      const url = captureDataURL(w, h);
      downloadDataURL(url, `镜池花园_${clockEl.textContent.replace(':', '')}.png`);
      showToast('已导出当前视角高清 PNG');
    } catch (err) {
      console.error(err);
      showToast('导出失败，请重试');
    }
  }, 40);
});

applyViewInstant(0);
setQuality('high');
syncPlayUI();
updateReadout();

function isSolidHit(obj) {
  return obj.visible && !obj.isPoints && !obj.userData.noOcclusion && obj !== sky.mesh && obj.material !== water.material && !(obj.material && obj.material.transparent && obj.material.blending === THREE.AdditiveBlending);
}

window.__garden = {
  ready: false,
  bootTimings,
  raycastScreen(nx, ny) {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
    return rc.intersectObjects(scene.children, true).filter((h) => isSolidHit(h.object)).slice(0, 6).map((h) => ({ name: h.object.name, type: h.object.type, dist: h.distance, mat: h.object.material && h.object.material.name }));
  },
  _sky: sky.uniforms,
  _water: water.material.uniforms,
  _renderer: renderer,
  _scene: scene,
  _camera: camera,
  _composer: composer,
  _bloom: bloomPass,
  _atmosphere: atmosphere,
  _postfx: postfx,
  _environment: environment,
  _world: world,
  views: world.presets.map((p) => ({ name: p.name, pos: p.pos.toArray(), target: p.target.toArray(), fov: p.fov })),
  shots: PHOTO_SHOTS.map((s) => ({ id: s.id, name: s.name, file: s.file, hour: s.hour, res: s.res.slice(), aspect: s.aspect, pos: s.pos.slice(), target: s.target.slice(), fov: s.fov })),
  counts: world.counts,
  heroCounts: world.heroCounts,
  plantInstances: world.plantInstances,
  setView(i, instant = true) { goToView(i, instant); },
  applyPhotoShot(idOrIndex, instant = true) { return applyPhotoShot(idOrIndex, instant); },
  captureDataURL(w, h) { return captureDataURL(w, h); },
  exportShotNow(idOrIndex) {
    const shot = typeof idOrIndex === 'number' ? PHOTO_SHOTS[idOrIndex] : PHOTO_SHOTS.find((s) => s.id === idOrIndex);
    return exportShotNow(shot);
  },
  setCleanView(v) { setCleanView(v); },
  setHour(h, pauseAuto = true) {
    hourTween = null;
    state.hour = ((h % 24) + 24) % 24;
    if (pauseAuto) setAutoCycle(false);
    environment.markEnvDirty();
    updateReadout();
  },
  jumpToHour(h) { jumpToHour(h); },
  setAutoCycle(v) { setAutoCycle(v); },
  setSpeed(s) { state.speed = s; speedBtn.textContent = `${s}×`; },
  setFrozen(v) {
    state.frozen = v;
    if (v) camTween = null;
  },
  setManualMode(v) { state.manual = v; lastNow = performance.now(); },
  renderNow(dtMs = 0) {
    stepScene(dtMs);
  },
  bench(frames = 30) {
    const gl = renderer.getContext();
    const px = new Uint8Array(4);
    const syncGpu = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    stepScene(16.67);
    syncGpu();
    const t0 = performance.now();
    for (let i = 0; i < frames; i++) {
      stepScene(16.67);
      syncGpu();
    }
    const ms = (performance.now() - t0) / frames;
    return { msPerFrame: ms, fps: 1000 / ms };
  },
  setPose(pos, target, fov = 45) {
    camTween = null;
    camera.position.set(pos[0], pos[1], pos[2]);
    controls.target.set(target[0], target[1], target[2]);
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    controls.update();
  },
  setQuality(q) { setQuality(q); },
  findMacroPose(key, sampleIndex, dist = 0.85, elevDeg = 28, fov = 36) {
    const mesh = world.placedByKey[key];
    if (!mesh) return null;
    const m4 = new THREE.Matrix4();
    mesh.getMatrixAt((sampleIndex * 97) % mesh.count, m4);
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    m4.decompose(v, q, sc);
    const hProto = mesh.userData.protoHeight || 0.5;
    const targetY = key === 'wisteria' ? v.y - hProto * sc.x * 0.45 : v.y + hProto * sc.x * (key === 'lotus' ? 0.98 : key === 'bamboo' ? 0.72 : 0.86);
    const center = new THREE.Vector3(v.x, targetY, v.z);
    const rc = new THREE.Raycaster();
    const elev = (elevDeg * Math.PI) / 180;
    for (let k = 0; k < 20; k++) {
      const az = (k / 20) * Math.PI * 2;
      const cam = new THREE.Vector3(center.x + Math.cos(az) * Math.cos(elev) * dist, center.y + Math.sin(elev) * dist, center.z + Math.sin(az) * Math.cos(elev) * dist);
      rc.set(cam, center.clone().sub(cam).normalize());
      const hits = rc.intersectObjects(scene.children, true).filter((h) => isSolidHit(h.object));
      const firstD = hits.length ? hits[0].distance : Infinity;
      if (firstD >= dist - 0.24) {
        return { cam: cam.toArray(), target: center.toArray(), fov, angleIndex: k };
      }
    }
    return { cam: [center.x + dist * 0.7, center.y + dist * 0.5, center.z + dist * 0.7], target: center.toArray(), fov, angleIndex: -1 };
  },
  samplePlants(key, n = 5) {
    const mesh = world.placedByKey[key];
    if (!mesh) return [];
    const out = [];
    const m4 = new THREE.Matrix4();
    const v = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const step = Math.max(1, Math.floor(mesh.count / Math.max(1, n * 12)));
    for (let i = 0; i < mesh.count && out.length < n; i += step) {
      mesh.getMatrixAt(i, m4);
      m4.decompose(v, q, sc);
      out.push({ pos: v.toArray(), scale: sc.x, height: (mesh.userData.protoHeight || 0.5) * sc.x });
    }
    return out;
  },
  occlusionReport() {
    const rc = new THREE.Raycaster();
    const savedPos = camera.position.clone();
    const savedTarget = controls.target.clone();
    const savedFov = camera.fov;
    const out = [];
    const skipSphereKeys = new Set(['bamboo', 'wisteria', 'wisteriaLeaf']);
    for (let i = 0; i < world.presets.length; i++) {
      const p = world.presets[i];
      camera.position.copy(p.pos);
      controls.target.copy(p.target);
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(p.target);
      camera.updateMatrixWorld(true);

      let minSphereClear = Infinity;
      let closestSpecies = '';
      for (const [key, mesh] of Object.entries(world.placedByKey)) {
        if (skipSphereKeys.has(key)) continue;
        mesh.geometry.computeBoundingSphere();
        const br = mesh.geometry.boundingSphere.radius;
        const m4 = new THREE.Matrix4();
        const v = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const sc = new THREE.Vector3();
        for (let k = 0; k < mesh.count; k++) {
          mesh.getMatrixAt(k, m4);
          m4.decompose(v, q, sc);
          const dist = p.pos.distanceTo(v) - br * Math.max(sc.x, sc.y, sc.z);
          if (dist < minSphereClear) {
            minSphereClear = dist;
            closestSpecies = key;
          }
        }
      }

      const centerDistances = [];
      for (const nx of [-0.4, -0.2, 0, 0.2, 0.4]) {
        for (const ny of [-0.3, 0, 0.3]) {
          rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
          const hits = rc.intersectObjects(scene.children, true).filter((h) => isSolidHit(h.object));
          centerDistances.push(hits.length ? Number(hits[0].distance.toFixed(2)) : null);
        }
      }
      const validD = centerDistances.filter((d) => d !== null);
      out.push({ index: i, name: p.name, minInstanceSphereClearance: Number(minSphereClear.toFixed(2)), closestSpecies, minCentralRayDistance: validD.length ? Math.min(...validD) : null });
    }
    camera.position.copy(savedPos);
    controls.target.copy(savedTarget);
    camera.fov = savedFov;
    camera.updateProjectionMatrix();
    camera.lookAt(savedTarget);
    return out;
  },
  photoShotRayReport() {
    const savedPos = camera.position.clone();
    const savedTarget = controls.target.clone();
    const savedFov = camera.fov;
    const rc = new THREE.Raycaster();
    const out = [];
    for (const s of PHOTO_SHOTS) {
      camera.position.set(...s.pos);
      controls.target.set(...s.target);
      camera.fov = s.fov;
      camera.aspect = s.aspect;
      camera.updateProjectionMatrix();
      camera.lookAt(controls.target);
      camera.updateMatrixWorld(true);
      const ds = [];
      for (const nx of [-0.5, -0.25, 0, 0.25, 0.5]) {
        for (const ny of [-0.3, 0, 0.3]) {
          rc.setFromCamera(new THREE.Vector2(nx, ny), camera);
          const hits = rc.intersectObjects(scene.children, true).filter((h) => isSolidHit(h.object));
          ds.push(hits.length ? +hits[0].distance.toFixed(3) : null);
        }
      }
      rc.setFromCamera(new THREE.Vector2(0, 0), camera);
      const centerHits = rc.intersectObjects(scene.children, true).filter((h) => isSolidHit(h.object)).slice(0, 3).map((h) => ({ d: +h.distance.toFixed(3), name: h.object.name || h.object.type }));
      out.push({ id: s.id, name: s.name, minGridDist: Math.min(...ds.filter((d) => d !== null)), centerHits });
    }
    camera.position.copy(savedPos);
    controls.target.copy(savedTarget);
    camera.fov = savedFov;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    camera.lookAt(savedTarget);
    return out;
  },
  getState() {
    const avgMs = frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length : 0;
    const gl = renderer.getContext();
    return {
      hour: state.hour,
      phase: phaseNameAt(state.hour),
      viewIndex: state.viewIndex,
      activeShotId: state.activeShotId,
      autoCycle: state.autoCycle,
      cameraPos: camera.position.toArray(),
      target: controls.target.toArray(),
      fov: camera.fov,
      fps: avgMs ? 1000 / avgMs : 0,
      frameMs: avgMs,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      glError: gl.getError(),
      pixelRatio: renderer.getPixelRatio(),
      reflectSize: [water.getRenderTarget().width, water.getRenderTarget().height],
      plantInstances: world.plantInstances,
      counts: world.counts,
      heroCounts: world.heroCounts,
    };
  },
};

(async function bootAsync() {
  const tC = performance.now();
  const prevRT = renderer.getRenderTarget();
  try {
    if (renderer.compileAsync) {
      renderer.setRenderTarget(composer.renderTarget1);
      await Promise.race([
        renderer.compileAsync(scene, camera),
        new Promise((resolve) => setTimeout(resolve, 10000)),
      ]);
    }
  } catch (err) {
    console.warn('并行预编译回退同步渲染', err);
  } finally {
    renderer.setRenderTarget(prevRT);
  }
  bootTimings.compileAsyncMs = +(performance.now() - tC).toFixed(1);
  const tF = performance.now();
  stepScene(0);
  bootTimings.firstRenderMs = +(performance.now() - tF).toFixed(1);
  bootTimings.totalBootMs = +(performance.now() - bootT0).toFixed(1);
  const loaderEl = document.getElementById('loader');
  if (loaderEl) loaderEl.remove();
  lastNow = performance.now();
  window.__garden.ready = true;
  requestAnimationFrame(loop);
})();
