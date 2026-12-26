const SUN_ELEV_KEYS = [
  [0, -50], [4.6, -36], [5.45, -9], [6.0, 6.4], [7.8, 28], [12.0, 62],
  [17.25, 22], [18.0, 6.2], [18.6, -3.5], [19.6, -22], [24.0, -50],
];

export function sunElevationRad(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < SUN_ELEV_KEYS.length - 2 && h >= SUN_ELEV_KEYS[i + 1][0]) i++;
  const a = SUN_ELEV_KEYS[i];
  const b = SUN_ELEV_KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0])));
  const s = t * t * (3 - 2 * t);
  return ((a[1] + (b[1] - a[1]) * s) * Math.PI) / 180;
}

export function sunDirectionAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  const az = ((h - 6) / 12) * Math.PI;
  const se = sunElevationRad(h);
  const x = Math.cos(az) * Math.cos(se);
  const y = Math.sin(se);
  const z = Math.sin(az) * Math.cos(se);
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
}

export function moonDirectionAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  const psi = ((h - 22.2) * Math.PI * 2) / 24;
  const me = 0.29 * Math.cos(psi);
  const phi = 0.32 * Math.sin(psi);
  const x = Math.sin(phi) * Math.cos(me);
  const y = Math.sin(me);
  const z = -Math.cos(phi) * Math.cos(me);
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
}
