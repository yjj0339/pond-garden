import * as THREE from 'three';

export function createSky() {
  const uniforms = {
    uTopColor: { value: new THREE.Color('#5aa0e8') },
    uHorizonColor: { value: new THREE.Color('#cde8fb') },
    uFogColor: { value: new THREE.Color('#cde8fb') },
    uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.3).normalize() },
    uSunColor: { value: new THREE.Color('#fff2d6') },
    uSunGlow: { value: 1.0 },
    uSunDisc: { value: 8.0 },
    uMoonDir: { value: new THREE.Vector3(-0.4, 0.7, 0.4).normalize() },
    uMoonU: { value: new THREE.Vector3(1, 0, 0) },
    uMoonV: { value: new THREE.Vector3(0, 1, 0) },
    uMoonColor: { value: new THREE.Color('#cfdfff') },
    uMoonStrength: { value: 0.0 },
    uStarAlpha: { value: 0.0 },
    uCloudColor: { value: new THREE.Color('#ffffff') },
    uCloudShadow: { value: new THREE.Color('#c5d5e8') },
    uCloudAmount: { value: 0.65 },
    uTime: { value: 0 },
  };

  const vertexShader = `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = `
    uniform vec3 uTopColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uFogColor;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform float uSunGlow;
    uniform float uSunDisc;
    uniform vec3 uMoonDir;
    uniform vec3 uMoonU;
    uniform vec3 uMoonV;
    uniform vec3 uMoonColor;
    uniform float uMoonStrength;
    uniform float uStarAlpha;
    uniform vec3 uCloudColor;
    uniform vec3 uCloudShadow;
    uniform float uCloudAmount;
    uniform float uTime;
    varying vec3 vWorldPos;

    float hash21(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    vec3 hash33(vec3 p) {
      p = fract(p * vec3(443.897, 441.423, 437.195));
      p += dot(p, p.yzx + 19.19);
      return fract((p.xxy + p.yxx) * p.zyx);
    }

    float vnoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = hash21(i);
      float b = hash21(i + vec2(1.0, 0.0));
      float c = hash21(i + vec2(0.0, 1.0));
      float d = hash21(i + vec2(1.0, 1.0));
      return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
    }

    float fbmCloud(vec2 p) {
      const mat2 rot = mat2(1.6, 1.2, -1.2, 1.6);
      float n = 0.5 * vnoise(p);
      p = rot * p + vec2(3.7, -2.1);
      n += 0.26 * vnoise(p);
      p = rot * p + vec2(-1.3, 5.4);
      n += 0.15 * vnoise(p);
      p = rot * p + vec2(4.2, 1.9);
      n += 0.09 * vnoise(p);
      return n;
    }

    void main() {
      vec3 dir = normalize(vWorldPos - cameraPosition);
      float y = dir.y;
      float yp = max(y, 0.0);
      vec3 midCol = mix(uHorizonColor, uTopColor, 0.44);
      vec3 col = mix(mix(uHorizonColor, midCol, smoothstep(0.0, 0.2, yp)), uTopColor, smoothstep(0.12, 0.82, yp));

      float sd = dot(dir, uSunDir);
      float sunLow = smoothstep(-0.12, 0.08, uSunDir.y);
      vec2 sunAz = normalize(uSunDir.xz + vec2(0.00001));
      vec2 dirAz = normalize(dir.xz + vec2(0.00001));
      float azDot = max(dot(dirAz, sunAz), 0.0);
      float horizonBand = pow(azDot, 4.0) * exp(-yp * 6.8) * uSunGlow * sunLow;
      col += uSunColor * horizonBand * 0.42;
      col += uSunColor * (pow(max(sd, 0.0), 32.0) * 0.48 + pow(max(sd, 0.0), 320.0) * 1.65 + pow(max(sd, 0.0), 6.0) * 0.07) * uSunGlow * sunLow;

      if (y > 0.03 && uCloudAmount > 0.01) {
        vec2 cp = dir.xz / (y + 0.45) * 2.05 + vec2(uTime * 0.0042, uTime * 0.0021);
        vec2 warp = vec2(vnoise(cp * 0.62 + vec2(7.1, 1.3)), vnoise(cp * 0.62 + vec2(-3.7, 9.2))) - 0.5;
        vec2 wp = cp + warp * 0.9;
        float n = fbmCloud(wp);
        vec2 sunStep = normalize(uSunDir.xz + vec2(0.001, 0.001)) * 0.24;
        float nTowardSun = vnoise((wp + sunStep) * 1.7) * 0.55 + vnoise(wp * 1.7) * 0.45;
        float thr = mix(0.76, 0.43, clamp(uCloudAmount, 0.0, 1.0));
        float cov = smoothstep(thr, thr + 0.13, n) * smoothstep(0.045, 0.19, y);
        float shade = clamp(0.74 + (n - nTowardSun) * 2.8, 0.28, 1.2);
        vec3 cloudCol = mix(uCloudShadow, uCloudColor, clamp((shade - 0.28) / 0.92, 0.0, 1.0));
        float rimEdge = (1.0 - smoothstep(thr + 0.015, thr + 0.13, n)) * cov;
        cloudCol += uSunColor * pow(max(sd, 0.0), 9.0) * (0.32 + rimEdge * 1.2) * uSunGlow * 0.58 * sunLow;
        col = mix(col, cloudCol, cov * 0.93);
      }

      if (uStarAlpha > 0.002) {
        vec3 sp = dir * 122.0;
        vec3 cell = floor(sp);
        vec3 f = fract(sp) - 0.5;
        vec3 h = hash33(cell);
        if (h.x > 0.996) {
          vec3 center = (h - 0.5) * 0.44;
          float d = length(f - center);
          float star = smoothstep(0.3, 0.05, d);
          float tw = 0.88 + 0.12 * sin(uTime * 0.65 + h.y * 40.0);
          float horizonFade = smoothstep(0.006, 0.065, y);
          float moonFade = 1.0 - 0.82 * smoothstep(0.9985, 0.99985, dot(dir, uMoonDir));
          vec3 sc = mix(vec3(0.78, 0.88, 1.25), vec3(1.2, 1.05, 0.85), h.z);
          col += sc * star * tw * uStarAlpha * horizonFade * moonFade * 2.6;
        }
      }

      float md = dot(dir, uMoonDir);
      if (uMoonStrength > 0.002) {
        float mx = dot(dir, uMoonU) / 0.02;
        float my = dot(dir, uMoonV) / 0.02;
        float rn = sqrt(mx * mx + my * my);
        float mdisc = 1.0 - smoothstep(0.94, 1.05, rn);
        float maria = 0.8 + 0.2 * vnoise(vec2(mx * 2.1 + 3.1, my * 2.1 - 1.7)) + 0.08 * vnoise(vec2(mx * 4.2, my * 4.2));
        float limb = sqrt(max(0.0, 1.0 - min(rn, 1.0) * min(rn, 1.0) * 0.7));
        col += uMoonColor * mdisc * maria * (0.72 + 0.5 * limb) * uMoonStrength * 2.1;
        float halo = pow(max(md, 0.0), 1200.0) * 0.5 + pow(max(md, 0.0), 140.0) * 0.11 + pow(max(md, 0.0), 28.0) * 0.024;
        col += uMoonColor * halo * uMoonStrength * smoothstep(-0.02, 0.15, uMoonDir.y);
      }

      if (uSunDisc > 0.01) {
        float sdisc = smoothstep(0.99958, 0.99972, sd);
        col += uSunColor * sdisc * uSunDisc * smoothstep(-0.015, 0.02, uSunDir.y);
      }

      col = mix(col, uFogColor, smoothstep(0.04, -0.06, y));
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  const mat = new THREE.ShaderMaterial({
    name: 'GardenSky',
    uniforms,
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(320, 64, 32), mat);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  mesh.layers.enable(1);
  return { mesh, uniforms };
}
