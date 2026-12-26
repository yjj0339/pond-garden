import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { terrainHeight, WATER_Y } from './math.js';

export function createWater(textureWidth, textureHeight) {
  const geo = new THREE.PlaneGeometry(36, 36, 116, 116);
  const pos = geo.attributes.position.array;
  const depths = new Float32Array(pos.length / 3);
  for (let i = 0; i < depths.length; i++) {
    const lx = pos[i * 3];
    const ly = pos[i * 3 + 1];
    const wx = lx;
    const wz = -ly;
    depths[i] = Math.max(0, WATER_Y - terrainHeight(wx, wz));
  }
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));

  const shader = {
    name: 'PondWaterShader',
    uniforms: {
      color: { value: new THREE.Color('#8fb8b0') },
      tDiffuse: { value: null },
      textureMatrix: { value: new THREE.Matrix4() },
      uTime: { value: 0 },
      uRippleAmp: { value: 1 },
      uDeepColor: { value: new THREE.Color('#0f5960') },
      uShallowColor: { value: new THREE.Color('#2f9a8f') },
      uReflectTint: { value: new THREE.Color('#e8f6ff') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.5, 0.5).normalize() },
      uSunColor: { value: new THREE.Color('#fff2d6') },
      uSunGlint: { value: 1.5 },
      uMoonDir: { value: new THREE.Vector3(-0.4, 0.7, 0.3).normalize() },
      uMoonColor: { value: new THREE.Color('#9ec5ff') },
      uMoonGlint: { value: 0.0 },
      uFogColor: { value: new THREE.Color('#cde8fb') },
      uFogDensity: { value: 0.007 },
    },
    vertexShader: `
      uniform mat4 textureMatrix;
      attribute float aDepth;
      varying vec4 vUv;
      varying vec3 vWorldPos;
      varying float vDepth;
      void main() {
        vUv = textureMatrix * vec4(position, 1.0);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vDepth = aDepth;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform vec3 color;
      uniform float uTime;
      uniform float uRippleAmp;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uReflectTint;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunGlint;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonColor;
      uniform float uMoonGlint;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec4 vUv;
      varying vec3 vWorldPos;
      varying float vDepth;

      float ggxLobe(vec3 N, vec3 V, vec3 L, float rough) {
        float nl = max(dot(N, L), 0.0);
        float nv = max(dot(N, V), 0.05);
        if (nl <= 0.0) return 0.0;
        vec3 H = normalize(V + L);
        float nh = max(dot(N, H), 0.0);
        float vh = max(dot(V, H), 0.0);
        float a = max(rough * rough, 0.015);
        float a2 = a * a;
        float den = nh * nh * (a2 - 1.0) + 1.0;
        float D = a2 / (3.14159265 * den * den + 1e-6);
        float k = (rough + 1.0) * (rough + 1.0) * 0.125;
        float gv = nv / (nv * (1.0 - k) + k);
        float gl = nl / (nl * (1.0 - k) + k);
        float F = 0.03 + 0.97 * pow(clamp(1.0 - vh, 0.0, 1.0), 5.0);
        return min((D * gv * gl * F) / max(4.0 * nv, 0.1), 14.0);
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float t = uTime;
        float dist = length(cameraPosition - vWorldPos);
        float atten1 = 1.0 / (1.0 + dist * 0.035);
        float atten2 = 1.0 / (1.0 + dist * dist * 0.004);
        float aaFine = 1.0 - smoothstep(0.08, 0.24, dist * 0.0035);

        vec2 slope = vec2(0.0);
        vec2 specSlope = vec2(0.0);
        vec2 w1 = vec2(0.94, 0.34) * cos(dot(p, vec2(0.94, 0.34)) * 2.15 + t * 1.15) * 0.015;
        vec2 w2 = vec2(-0.42, 0.91) * cos(dot(p, vec2(-0.42, 0.91)) * 2.95 + t * 0.92) * 0.011;
        vec2 w3 = vec2(0.66, -0.75) * cos(dot(p, vec2(0.66, -0.75)) * 4.4 + t * 1.4) * 0.0068 * atten1;
        vec2 w4 = vec2(-0.88, -0.47) * cos(dot(p, vec2(-0.88, -0.47)) * 5.8 + t * 1.65) * 0.0042 * atten2;
        vec2 w5 = vec2(0.31, 0.95) * cos(dot(p, vec2(0.31, 0.95)) * 8.3 - t * 1.8) * 0.0022 * atten2 * aaFine;

        slope = w1 + w2 + w3 + w4 + w5;
        specSlope = w1 * 0.9 + w2 * 0.9 + w3 * 0.8 + w4 * 0.65 + w5 * 0.4;

        vec2 dx = p - vec2(1.6, 4.8);
        float dr = length(dx) + 0.001;
        slope += (dx / dr) * cos(dr * 5.2 - t * 1.9) * 0.006 * exp(-dr * 0.45) * atten1;
        specSlope += (dx / dr) * cos(dr * 5.2 - t * 1.9) * 0.005 * exp(-dr * 0.45) * atten1;
        vec2 dx2 = p - vec2(-3.8, -2.2);
        float dr2 = length(dx2) + 0.001;
        slope += (dx2 / dr2) * cos(dr2 * 4.6 - t * 1.65) * 0.005 * exp(-dr2 * 0.4) * atten1;

        slope *= uRippleAmp;
        specSlope *= uRippleAmp;
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 Ns = normalize(vec3(-specSlope.x, 1.0, -specSlope.y));
        vec3 V = normalize(cameraPosition - vWorldPos);
        float cosT = clamp(dot(N, V), 0.0, 1.0);

        float F = mix(0.06, 0.88, pow(1.0 - cosT, 4.8));

        vec2 rUv = vUv.xy / max(vUv.w, 0.0001);
        float distortScale = mix(0.3, 0.16, clamp(dist / 40.0, 0.0, 1.0)) * uRippleAmp;
        vec2 uv = clamp(rUv + N.xz * distortScale, vec2(0.0015), vec2(0.9985));
        vec3 refl = texture2D(tDiffuse, uv).rgb;

        float depthT = smoothstep(0.0, 0.9, vDepth);
        vec3 body = mix(uShallowColor, uDeepColor, depthT);
        vec3 sunHoriz = vec3(uSunDir.x, 0.0, uSunDir.z) / max(length(uSunDir.xz), 0.001);
        float scatter = pow(max(dot(normalize(vec3(-V.x, 0.0, -V.z)), sunHoriz), 0.0), 3.0);
        body += uSunColor * 0.04 * scatter * uSunGlint * (1.0 - 0.6 * depthT);

        float c1 = sin(p.x * 3.1 + t * 0.72 + sin(p.y * 2.3 - t * 0.5) * 1.5) * sin(p.y * 3.6 - t * 0.64 + sin(p.x * 2.7 + t * 0.44) * 1.4);
        float c2 = sin(p.x * 4.7 - t * 0.58 + sin(p.y * 3.9 + t * 0.6)) * sin(p.y * 4.3 + t * 0.51);
        float caust = (pow(clamp(1.0 - abs(c1), 0.0, 1.0), 7.0) + pow(clamp(1.0 - abs(c2), 0.0, 1.0), 8.0) * 0.6) * atten1;
        float shallowMask = (1.0 - smoothstep(0.08, 0.72, vDepth)) * smoothstep(0.0, 0.12, vDepth);
        body += uSunColor * caust * 0.12 * uSunGlint * shallowMask * smoothstep(0.0, 0.2, uSunDir.y);

        vec3 col = mix(body, refl * uReflectTint * 0.88, F);

        float sunGate = smoothstep(-0.005, 0.04, uSunDir.y);
        col += uSunColor * ggxLobe(Ns, V, uSunDir, 0.19) * uSunGlint * 0.42 * sunGate;
        col += uSunColor * pow(max(dot(Ns, normalize(uSunDir + V)), 0.0), 48.0) * 0.045 * uSunGlint * sunGate;

        float moonGate = smoothstep(0.0, 0.08, uMoonDir.y);
        col += uMoonColor * ggxLobe(Ns, V, uMoonDir, 0.17) * uMoonGlint * 0.5 * moonGate;
        col += uMoonColor * pow(max(dot(Ns, normalize(uMoonDir + V)), 0.0), 40.0) * 0.03 * uMoonGlint * moonGate;

        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, fogF);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  };

  const water = new Reflector(geo, {
    textureWidth,
    textureHeight,
    clipBias: 0.0035,
    multisample: 4,
    shader,
    color: 0xffffff,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  water.material.toneMapped = true;
  water.camera.layers.set(1);
  water.renderOrder = 1;
  return water;
}
