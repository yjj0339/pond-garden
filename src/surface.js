import * as THREE from 'three';

const KIND_ID = { stone: 0, wood: 1, wall: 2, roof: 3, terrain: 4, bamboo: 5 };

const NOISE_GLSL = `
float sHash31(vec3 p) {
  vec3 p3 = fract(p * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec4 sNoised(vec3 x) {
  vec3 p = floor(x);
  vec3 w = fract(x);
  vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0);
  vec3 du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
  float a = sHash31(p);
  float b = sHash31(p + vec3(1.0, 0.0, 0.0));
  float c = sHash31(p + vec3(0.0, 1.0, 0.0));
  float d = sHash31(p + vec3(1.0, 1.0, 0.0));
  float e = sHash31(p + vec3(0.0, 0.0, 1.0));
  float f = sHash31(p + vec3(1.0, 0.0, 1.0));
  float g = sHash31(p + vec3(0.0, 1.0, 1.0));
  float h = sHash31(p + vec3(1.0, 1.0, 1.0));
  float k0 = a;
  float k1 = b - a;
  float k2 = c - a;
  float k3 = e - a;
  float k4 = a - b - c + d;
  float k5 = a - c - e + g;
  float k6 = a - b - e + f;
  float k7 = -a + b + c - d + e - f - g + h;
  return vec4(
    k0 + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(
      k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
      k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
      k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y
    )
  );
}
float sAaFade(float freq, float fw) {
  return 1.0 - smoothstep(0.14, 0.38, fw * freq);
}
`;

export function applySurfaceDetail(mat, kind = 'stone', extra = {}) {
  const kid = KIND_ID[kind] ?? 0;
  const baseRough = { 0: 0.78, 1: 0.76, 2: 0.92, 3: 0.46, 4: 0.94, 5: 0.56 }[kid];
  const bumpAmt = { 0: 0.026, 1: 0.012, 2: 0.006, 3: 0.007, 4: 0.024, 5: 0.006 }[kid];
  mat.roughness = extra.roughness ?? baseRough;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSurfKind = { value: kid };
    shader.uniforms.uSurfBump = { value: bumpAmt };
    shader.uniforms.uSurfBumpScale = extra.bumpScaleUniform || { value: 1 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSurfWPos;\nvarying vec3 vSurfWNormal;`)
      .replace('#include <worldpos_vertex>', `
        #include <worldpos_vertex>
        vec4 sWp = vec4(transformed, 1.0);
        vec3 sWn = objectNormal;
        #ifdef USE_INSTANCING
          sWp = instanceMatrix * sWp;
          sWn = mat3(instanceMatrix) * sWn;
        #endif
        sWp = modelMatrix * sWp;
        vSurfWPos = sWp.xyz;
        vSurfWNormal = normalize(mat3(modelMatrix) * sWn);
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSurfWPos;\nvarying vec3 vSurfWNormal;\nuniform float uSurfKind;\nuniform float uSurfBump;\nuniform float uSurfBumpScale;\n${NOISE_GLSL}`)
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 sp = vSurfWPos;
        float sFw = max(length(dFdx(sp)), length(dFdy(sp)));
        int sk = int(uSurfKind + 0.5);
        float fA = sk == 2 ? 0.75 : (sk == 1 ? 6.0 : (sk == 3 ? 3.5 : (sk == 4 ? 0.42 : 3.1)));
        float fB = sk == 2 ? 22.0 : (sk == 1 ? 24.0 : (sk == 3 ? 14.0 : (sk == 4 ? 1.35 : 11.5)));
        vec4 sN1 = sNoised(sp * fA);
        vec4 sN2 = sNoised(sp * fB + vec3(7.1, 3.3, 5.7));
        float sF1 = sAaFade(fA, sFw);
        float sF2 = sAaFade(fB, sFw);
        if (sk == 0) {
          diffuseColor.rgb *= 1.0 + (sN1.x - 0.5) * 0.2 * sF1 + (sN2.x - 0.5) * 0.14 * sF2;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.93, 0.98, 1.05), smoothstep(0.56, 0.82, sN1.x) * 0.35);
        } else if (sk == 2) {
          diffuseColor.rgb *= 1.0 + (sN1.x - 0.5) * 0.07 * sF1 + (sN2.x - 0.5) * 0.035 * sF2;
          float sBase = exp(-max(sp.y - 1.32, 0.0) * 3.2);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.88, 0.8), sBase * 0.22);
        } else if (sk == 1) {
          diffuseColor.rgb *= 1.0 + (sN1.x - 0.5) * 0.16 * sF1 + (sN2.x - 0.5) * 0.08 * sF2;
        } else if (sk == 3) {
          diffuseColor.rgb *= 1.0 + (sN1.x - 0.5) * 0.14 * sF1 + (sN2.x - 0.5) * 0.06 * sF2;
        } else if (sk == 5) {
          diffuseColor.rgb *= 1.0 + (sN1.x - 0.5) * 0.08 * sF1;
        } else if (sk == 4) {
          float sR = length(sp.xz);
          float sForest = smoothstep(26.0, 42.0, sR);
          vec4 sC1 = sNoised(vec3(sp.x * 0.48, sp.y * 0.65, sp.z * 0.48));
          vec4 sC2 = sNoised(vec3(sp.x * 1.2, sp.y * 1.4, sp.z * 1.2) + 11.0);
          float sCrown = clamp((sC1.x - 0.25) * 1.5, 0.0, 1.0) * 0.75 + (sC2.x - 0.5) * 0.35 * sF2;
          vec3 sForestCol = mix(vec3(0.02, 0.055, 0.026), vec3(0.075, 0.15, 0.05), sCrown);
          sForestCol = mix(sForestCol, diffuseColor.rgb * 0.72, 0.25);
          float sTopLight = smoothstep(-0.1, 0.85, vSurfWNormal.y);
          sForestCol *= mix(0.72, 1.16, sTopLight);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + (sN1.x - 0.5) * 0.14 * sF1), sForestCol, sForest * 0.88);
        }
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float rVar = uSurfKind < 0.5 ? 0.26 : (uSurfKind > 2.5 && uSurfKind < 3.5 ? 0.22 : 0.12);
        roughnessFactor = clamp(roughnessFactor + (sN2.x - 0.5) * rVar * sF2, 0.25, 1.0);
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        {
          float bFreq = uSurfKind < 0.5 ? 9.0 : (uSurfKind < 1.5 ? 20.0 : (uSurfKind < 2.5 ? 22.0 : (uSurfKind < 3.5 ? 11.0 : (uSurfKind < 4.5 ? 0.48 : 11.0))));
          float bFade = sAaFade(bFreq, sFw);
          vec4 b1 = sNoised(sp * bFreq);
          vec3 grad = b1.yzw * bFreq * bFade;
          vec3 wN = normalize(vSurfWNormal);
          vec3 sGrad = mat3(viewMatrix) * (grad - wN * dot(grad, wN));
          float distFade = 1.0 / (1.0 + length(sp - cameraPosition) * 0.025);
          vec3 nNext = normalize(normal - sGrad * (uSurfBump * uSurfBumpScale * bFade * distFade));
          if (length(nNext) > 0.1) normal = nNext;
        }
      `);
  };
  mat.customProgramCacheKey = () => 'surfaceDetailUnifiedV1';
  return mat;
}
