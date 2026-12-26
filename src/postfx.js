import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const FS_VERT = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const VIEW_POS_GLSL = `
  float viewZFromDepth(float d) {
    return (uNear * uFar) / ((uFar - uNear) * d - uFar);
  }
  vec3 viewPosAt(vec2 uv, float d) {
    float vz = viewZFromDepth(d);
    vec2 ndc = uv * 2.0 - 1.0;
    return vec3(ndc / uProjScale * (-vz), vz);
  }
  float ignNoise(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }
`;

class DepthAOPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rtA = new THREE.WebGLRenderTarget(1, 1, opts);
    this.rtB = new THREE.WebGLRenderTarget(1, 1, opts);
    this.w = 1;
    this.h = 1;

    this.aoMat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: null },
        uNear: { value: 0.1 },
        uFar: { value: 650 },
        uProjScale: { value: new THREE.Vector2(1, 1) },
        uTexel: { value: new THREE.Vector2(1, 1) },
        uAoHeight: { value: 1 },
        uRadius: { value: 0.48 },
        uAoPower: { value: 2.4 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tDepth;
        uniform float uNear, uFar;
        uniform vec2 uProjScale;
        uniform vec2 uTexel;
        uniform float uAoHeight;
        uniform float uRadius;
        uniform float uAoPower;
        varying vec2 vUv;
        ${VIEW_POS_GLSL}
        void main() {
          float d = texture2D(tDepth, vUv).x;
          if (d >= 0.9999) { gl_FragColor = vec4(1.0); return; }
          vec3 pos = viewPosAt(vUv, d);
          vec3 dx = dFdx(pos);
          vec3 dy = dFdy(pos);
          vec3 N = normalize(cross(dx, dy));
          if (dot(N, -pos) < 0.0) N = -N;
          float dist = -pos.z;
          float radPx = clamp(uRadius * uProjScale.y * 0.5 * uAoHeight / max(dist, 0.1), 2.0, 34.0);
          float ang0 = ignNoise(gl_FragCoord.xy) * 6.2831853;
          float occ = 0.0;
          for (int i = 0; i < 16; i++) {
            float fi = float(i) + 0.5;
            float r = sqrt(fi / 16.0) * radPx;
            float a = fi * 2.3999632 + ang0;
            vec2 suv = clamp(vUv + vec2(cos(a), sin(a)) * r * uTexel, vec2(0.001), vec2(0.999));
            float sd = texture2D(tDepth, suv).x;
            if (sd >= 0.9999) continue;
            vec3 sp = viewPosAt(suv, sd);
            vec3 dv = sp - pos;
            float len = length(dv);
            if (len > uRadius * 2.4 || len < 1e-4) continue;
            float nd = dot(N, dv / len);
            float rw = 1.0 - smoothstep(uRadius * 0.4, uRadius * 1.8, len);
            occ += smoothstep(0.1, 0.45, nd) * rw;
          }
          float ao = clamp(1.0 - (occ / 16.0) * uAoPower, 0.12, 1.0);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        tAO: { value: null },
        tDepth: { value: null },
        uDir: { value: new THREE.Vector2(1, 0) },
        uNear: { value: 0.1 },
        uFar: { value: 650 },
        uProjScale: { value: new THREE.Vector2(1, 1) },
        uBlurScale: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tAO;
        uniform sampler2D tDepth;
        uniform vec2 uDir;
        uniform float uNear, uFar, uBlurScale;
        varying vec2 vUv;
        float vzAt(vec2 uv) {
          float d = texture2D(tDepth, uv).x;
          return (uNear * uFar) / ((uFar - uNear) * d - uFar);
        }
        void main() {
          float z0 = -vzAt(vUv);
          float c0 = texture2D(tAO, vUv).r * 0.227027;
          float sum = c0, wsum = 0.227027;
          float offs[2];
          offs[0] = 1.384615 * uBlurScale;
          offs[1] = 3.230769 * uBlurScale;
          float wts[2];
          wts[0] = 0.316216; wts[1] = 0.070270;
          for (int k = 0; k < 2; k++) {
            vec2 o1 = uDir * offs[k];
            float za = -vzAt(vUv + o1);
            float zb = -vzAt(vUv - o1);
            float wa = wts[k] * exp(-abs(za - z0) / max(z0 * 0.045, 0.05));
            float wb = wts[k] * exp(-abs(zb - z0) / max(z0 * 0.045, 0.05));
            sum += texture2D(tAO, vUv + o1).r * wa + texture2D(tAO, vUv - o1).r * wb;
            wsum += wa + wb;
          }
          float v = sum / max(wsum, 1e-5);
          gl_FragColor = vec4(v, v, v, 1.0);
        }
      `,
    });
    this.fsQuad = new FullScreenQuad(this.aoMat);
  }

  get texture() { return this.rtA.texture; }

  setSize(w, h) {
    this.w = Math.max(1, Math.round(w * 0.5));
    this.h = Math.max(1, Math.round(h * 0.5));
    this.rtA.setSize(this.w, this.h);
    this.rtB.setSize(this.w, this.h);
    this.aoMat.uniforms.uTexel.value.set(1 / this.w, 1 / this.h);
    this.aoMat.uniforms.uAoHeight.value = this.h;
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!readBuffer.depthTexture) return;
    const prev = renderer.getRenderTarget();
    const cam = this.camera;
    const e = cam.projectionMatrix.elements;
    this.aoMat.uniforms.tDepth.value = readBuffer.depthTexture;
    this.aoMat.uniforms.uNear.value = cam.near;
    this.aoMat.uniforms.uFar.value = cam.far;
    this.aoMat.uniforms.uProjScale.value.set(e[0], e[5]);

    this.fsQuad.material = this.aoMat;
    renderer.setRenderTarget(this.rtA);
    this.fsQuad.render(renderer);

    this.fsQuad.material = this.blurMat;
    this.blurMat.uniforms.tDepth.value = readBuffer.depthTexture;
    this.blurMat.uniforms.uNear.value = cam.near;
    this.blurMat.uniforms.uFar.value = cam.far;
    this.blurMat.uniforms.uProjScale.value.set(e[0], e[5]);

    this.blurMat.uniforms.tAO.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(1 / this.w, 0);
    this.blurMat.uniforms.uBlurScale.value = 1.0;
    renderer.setRenderTarget(this.rtB);
    this.fsQuad.render(renderer);

    this.blurMat.uniforms.tAO.value = this.rtB.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1 / this.h);
    renderer.setRenderTarget(this.rtA);
    this.fsQuad.render(renderer);

    this.blurMat.uniforms.tAO.value = this.rtA.texture;
    this.blurMat.uniforms.uDir.value.set(1.6 / this.w, 0);
    this.blurMat.uniforms.uBlurScale.value = 1.15;
    renderer.setRenderTarget(this.rtB);
    this.fsQuad.render(renderer);

    this.blurMat.uniforms.tAO.value = this.rtB.texture;
    this.blurMat.uniforms.uDir.value.set(0, 1.6 / this.h);
    renderer.setRenderTarget(this.rtA);
    this.fsQuad.render(renderer);

    renderer.setRenderTarget(prev);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.aoMat.dispose();
    this.blurMat.dispose();
    this.fsQuad.dispose();
  }
}

class GodRayPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDepth: { value: null },
        uSunUv: { value: new THREE.Vector2(0.5, 0.7) },
        uColor: { value: new THREE.Color(1, 0.8, 0.5) },
        uStrength: { value: 0 },
        uAspect: { value: 1.6 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tDepth;
        uniform vec2 uSunUv;
        uniform vec3 uColor;
        uniform float uStrength;
        uniform float uAspect;
        varying vec2 vUv;
        void main() {
          if (uStrength < 0.0005) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
          vec2 delta = (uSunUv - vUv) * (0.92 / 64.0);
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          vec2 uv = vUv + delta * jit;
          float illum = 0.0;
          float decay = 1.0;
          for (int i = 0; i < 64; i++) {
            uv += delta;
            float inB = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
            float d = texture2D(tDepth, clamp(uv, vec2(0.0), vec2(1.0))).x;
            float sky = step(0.9998, d) * inB;
            illum += sky * decay;
            decay *= 0.974;
          }
          float avg = illum / 32.0;
          vec2 ds = (vUv - uSunUv) * vec2(uAspect, 1.0);
          float falloff = exp(-length(ds) * 1.35);
          float shaft = pow(clamp(avg, 0.0, 1.3), 1.8) * falloff;
          gl_FragColor = vec4(uColor * (shaft * uStrength), 1.0);
        }
      `,
    });
    this.fsQuad = new FullScreenQuad(this.mat);
  }

  setSize(w, h) {
    const rw = Math.max(1, Math.round(w * 0.36));
    const rh = Math.max(1, Math.round(h * 0.36));
    this.rt.setSize(rw, rh);
    this.mat.uniforms.uAspect.value = w / Math.max(1, h);
  }

  render(renderer, writeBuffer, readBuffer) {
    if (this.mat.uniforms.uStrength.value < 0.0005) {
      const prev = renderer.getRenderTarget();
      const oldClear = renderer.getClearColor(new THREE.Color());
      const oldAlpha = renderer.getClearAlpha();
      renderer.setRenderTarget(this.rt);
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, false, false);
      renderer.setClearColor(oldClear, oldAlpha);
      renderer.setRenderTarget(prev);
      return;
    }
    const prev = renderer.getRenderTarget();
    this.mat.uniforms.tDepth.value = readBuffer.depthTexture;
    this.fsQuad.material = this.mat;
    renderer.setRenderTarget(this.rt);
    this.fsQuad.render(renderer);
    renderer.setRenderTarget(prev);
  }

  dispose() {
    this.rt.dispose();
    this.mat.dispose();
    this.fsQuad.dispose();
  }
}

class CinematicLightPass extends Pass {
  constructor(camera, aoPass, rayPass) {
    super();
    this.camera = camera;
    this.aoPass = aoPass;
    this.rayPass = rayPass;
    this.needsSwap = true;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tAO: { value: null },
        tRays: { value: null },
        uNear: { value: 0.1 },
        uFar: { value: 650 },
        uProjScale: { value: new THREE.Vector2(1, 1) },
        uResolution: { value: new THREE.Vector2(1920, 1080) },
        uAoStrength: { value: 0.5 },
        uFocusDist: { value: 10 },
        uCoCScale: { value: 0 },
        uMaxCoC: { value: 0 },
        uExposureGrade: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: FS_VERT,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform sampler2D tDepth;
        uniform sampler2D tAO;
        uniform sampler2D tRays;
        uniform float uNear, uFar;
        uniform vec2 uProjScale;
        uniform vec2 uResolution;
        uniform float uAoStrength;
        uniform float uFocusDist;
        uniform float uCoCScale;
        uniform float uMaxCoC;
        uniform float uExposureGrade;
        varying vec2 vUv;
        ${VIEW_POS_GLSL}

        float cocOf(float dist) {
          float denom = max(min(dist, uFocusDist) * 2.3, 0.35);
          return clamp(abs(dist - uFocusDist) / denom * uCoCScale, 0.0, uMaxCoC) * (uResolution.y / 1080.0);
        }

        void main() {
          float rawD = texture2D(tDepth, vUv).x;
          float dist = -viewZFromDepth(rawD);
          vec3 col = texture2D(tDiffuse, vUv).rgb;

          if (uMaxCoC > 0.05 && uCoCScale > 0.01) {
            float coc = cocOf(dist);
            float blendF = smoothstep(0.8, 3.2, coc);
            if (blendF > 0.001) {
              float rPx = coc;
              vec2 uvStep = vec2(1.0 / uResolution.x, 1.0 / uResolution.y);
              float jit = ignNoise(gl_FragCoord.xy) * 6.2831853;
              vec3 acc = col;
              float wsum = 1.0;
              for (int i = 0; i < 28; i++) {
                float fi = float(i) + 0.5;
                float rr = sqrt(fi / 28.0);
                float a = float(i) * 2.3999632 + jit;
                vec2 suv = clamp(vUv + vec2(cos(a), sin(a)) * (rr * rPx) * uvStep, vec2(0.001), vec2(0.999));
                float sd = texture2D(tDepth, suv).x;
                float sdist = -viewZFromDepth(sd);
                float tcoc = cocOf(sdist);
                float w = smoothstep(rr * rPx - 2.0, rr * rPx + 2.0, max(tcoc, coc * 0.82));
                acc += texture2D(tDiffuse, suv).rgb * w;
                wsum += w;
              }
              col = mix(col, acc / max(wsum, 1e-4), blendF);
            }
          }

          if (uAoStrength > 0.001 && rawD < 0.9999) {
            float ao = texture2D(tAO, vUv).r;
            float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
            float aoW = uAoStrength * mix(1.0, 0.42, smoothstep(0.6, 2.8, lum));
            col *= mix(1.0, ao, aoW);
          }

          col += texture2D(tRays, vUv).rgb;
          col *= uExposureGrade;
          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    });
    this.fsQuad = new FullScreenQuad(this.mat);
  }

  setSize(w, h) {
    this.mat.uniforms.uResolution.value.set(w, h);
  }

  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera;
    const e = cam.projectionMatrix.elements;
    const u = this.mat.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    u.tAO.value = this.aoPass.texture;
    u.tRays.value = this.rayPass.rt.texture;
    u.uNear.value = cam.near;
    u.uFar.value = cam.far;
    u.uProjScale.value.set(e[0], e[5]);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsQuad.render(renderer);
  }

  dispose() {
    this.mat.dispose();
    this.fsQuad.dispose();
  }
}

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 0.15 },
    uSaturation: { value: 0.1 },
    uShadowTint: { value: new THREE.Vector3(0.2, 0.28, 0.45) },
    uHighTint: { value: new THREE.Vector3(1, 0.9, 0.75) },
    uGradeStrength: { value: 0.1 },
    uVignette: { value: 0.28 },
    uAspect: { value: 1.6 },
  },
  depthTest: false,
  depthWrite: false,
  vertexShader: FS_VERT,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uContrast, uSaturation, uGradeStrength, uVignette, uAspect;
    uniform vec3 uShadowTint, uHighTint;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      vec3 curved = mix(col, smoothstep(vec3(0.0), vec3(1.0), clamp(col, 0.0, 1.0)), uContrast);
      col = clamp(curved, 0.0, 1.0);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, 1.0 + uSaturation);
      float shW = 1.0 - smoothstep(0.0, 0.55, lum);
      float hiW = smoothstep(0.42, 1.0, lum);
      col += (uShadowTint - 0.5) * shW * uGradeStrength;
      col += (uHighTint - 0.5) * hiW * uGradeStrength * 0.8;
      vec2 q = vUv - 0.5;
      q.x *= uAspect * 0.8;
      float vig = clamp(1.0 - dot(q, q) * uVignette, 0.55, 1.0);
      col *= vig;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

function srgbVec3(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function createPostFX(renderer, scene, camera, width, height, pixelRatio) {
  const rt = new THREE.WebGLRenderTarget(Math.round(width * pixelRatio), Math.round(height * pixelRatio), {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  rt.depthTexture = new THREE.DepthTexture(Math.round(width * pixelRatio), Math.round(height * pixelRatio));
  rt.depthTexture.type = THREE.UnsignedIntType;

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  const aoPass = new DepthAOPass(camera);
  const rayPass = new GodRayPass(camera);
  const lightPass = new CinematicLightPass(camera, aoPass, rayPass);
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.26, 0.6, 1.2);
  const outputPass = new OutputPass();
  const gradePass = new ShaderPass(GradeShader);
  gradePass.material.depthTest = false;
  gradePass.material.depthWrite = false;

  composer.addPass(renderPass);
  composer.addPass(aoPass);
  composer.addPass(rayPass);
  composer.addPass(lightPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);
  composer.addPass(gradePass);

  return {
    composer, renderPass, aoPass, rayPass, lightPass, bloomPass, outputPass, gradePass, srgbVec3,
    setMSAA(samples) {
      if (composer.renderTarget1.samples !== samples) {
        composer.renderTarget1.samples = samples;
        composer.renderTarget2.samples = samples;
        composer.renderTarget1.dispose();
        composer.renderTarget2.dispose();
      }
    },
  };
}
