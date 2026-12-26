import { applyLandscapePads, pondRadius, shoreOffset, shoreRadius } from './layout.js';

export const WATER_Y = 0;
export const GARDEN_SEED = 20261226;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function valueNoise2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}

export function fbmSmooth(x, z) {
  return 0.55 * valueNoise2(x, z) + 0.3 * valueNoise2(x * 2.07 + 13.1, z * 2.07 + 7.7) + 0.15 * valueNoise2(x * 4.13 - 5.2, z * 4.13 + 3.9);
}

export { pondRadius, shoreOffset, shoreRadius };

export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const th = Math.atan2(z, x);
  const d = r - pondRadius(th);
  let base;
  if (d <= -3.8) {
    const rippleFade = 1 - smoothstep(-5.4, -3.8, d);
    base = -1.95 + 0.045 * Math.sin(x * 0.7) * Math.cos(z * 0.62) * rippleFade;
  } else {
    base = -1.95 + 2.55 * smoothstep(-3.8, 1.2, d);
  }
  const outerT = smoothstep(1.2, 8.5, d);
  const n1 = valueNoise2(x * 0.075 + 11.3, z * 0.075 - 4.7) * 2 - 1;
  const n2 = valueNoise2(x * 0.16 - 3.1, z * 0.16 + 8.2) * 2 - 1;
  const outer = outerT * (0.42 + 0.5 * n1 + 0.2 * n2 + 2.6 * smoothstep(21, 48, r));
  const farT = smoothstep(44, 128, r);
  const pass = 0.26 + 0.74 * Math.pow(Math.abs(Math.sin(th)), 0.75);
  const farHills = farT * pass * (4.5 + 12.0 * fbmSmooth(x * 0.017 + 3.1, z * 0.017 - 5.4) + 4.0 * valueNoise2(x * 0.041 - 9.2, z * 0.041 + 2.7));
  return applyLandscapePads(x, z, base + outer + farHills);
}

export function shorePointXZ(theta, offsetFromShore) {
  const r = shoreRadius(theta) + offsetFromShore;
  return { x: r * Math.cos(theta), z: r * Math.sin(theta) };
}

export function pickWeighted(rng, items) {
  let total = 0;
  for (const it of items) total += it.w;
  let r = rng() * total;
  for (const it of items) {
    r -= it.w;
    if (r <= 0) return it.v;
  }
  return items[items.length - 1].v;
}
