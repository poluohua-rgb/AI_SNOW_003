import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { GRADE_KEYS } from './grade-keys.js';

/**
 * Frozen render baseline v3.
 * Same AgX chain as v2, with the snow-shadow and far-field corrections the
 * texture scores could not absorb: a softer sun, a higher ground fill, a
 * greyer grade and fog, and less depth of field so the north forest stays crisp.
 * Every pass is a function of the current frame only.
 */
export const RENDER_BASELINE = Object.freeze({
  version: 3,
  toneMapping: 'AgX',
  exposure: 1.14,
  bloom: { strength: 0.16, radius: 0.35, threshold: 2.2 },
  dof: { aperture: 0.00014, maxblur: 0.008 },
  gradeBalance: [1, 1.015, 1.04],
  fog: { color: 0xc9d0dc, near: 140, far: 460 },
  background: 0xd4dbe6,
  sun: { color: 0xfff6ee, intensity: 2.75, shadowRadius: 11 },
  hemisphere: { sky: 0xe8eef4, ground: 0xc8d0da, intensity: 1.45 },
});

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    contrast: { value: 1 },
    saturation: { value: 1 },
    shadowTint: { value: new THREE.Vector3(1, 1, 1) },
    highTint: { value: new THREE.Vector3(1, 1, 1) },
    vignette: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float contrast;
    uniform float saturation;
    uniform vec3 shadowTint;
    uniform vec3 highTint;
    uniform float vignette;
    varying vec2 vUv;
    void main() {
      vec3 x = texture2D(tDiffuse, vUv).rgb;
      x *= vec3(1.0, 1.015, 1.04);
      x = (x - 0.5) * contrast + 0.5;
      float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
      x = mix(vec3(l), x, saturation);
      float sh = 1.0 - smoothstep(0.05, 0.55, l);
      float hi = smoothstep(0.5, 0.95, l);
      x *= mix(vec3(1.0), shadowTint, sh);
      x *= mix(vec3(1.0), highTint, hi);
      float v = smoothstep(0.32, 0.9, length((vUv - 0.5) * vec2(1.0, 1.2)));
      x *= 1.0 - vignette * v;
      gl_FragColor = vec4(clamp(x, 0.0, 1.0), 1.0);
    }
  `,
};

class LinearRenderPass extends RenderPass {
  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    const tone = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    renderer.toneMapping = tone;
  }
}

function gradeAt(time) {
  const keys = GRADE_KEYS;
  let i = 0;
  while (i < keys.length - 2 && time >= keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[Math.min(i + 1, keys.length - 1)];
  const span = b[0] - a[0];
  const u = span <= 0 ? 1 : Math.min(1, Math.max(0, (time - a[0]) / span));
  const s = u * u * (3 - 2 * u);
  const out = [];
  for (let k = 1; k < a.length; k++) out.push(a[k] + (b[k] - a[k]) * s);
  return out;
}

/** PMREM of a cool sky over a pale snow ground. Lambert materials ignore it; standard materials will pick it up. */
export function attachSky(renderer, scene) {
  const sky = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0xd5e2f2) },
      horizon: { value: new THREE.Color(0xdee6f1) },
      ground: { value: new THREE.Color(0xc5d2e6) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 ground;
      void main() {
        float h = normalize(vDir).y;
        vec3 c = h > 0.0
          ? mix(horizon, top, smoothstep(0.0, 0.6, h))
          : mix(horizon, ground, smoothstep(0.0, -0.45, h));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), mat);
  sky.add(mesh);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(sky, 0.04, 0.1, 50).texture;
  pmrem.dispose();
  mesh.geometry.dispose();
  mat.dispose();
}

/** The WebGL renderer. Tone mapping is applied by the post chain, not the beauty pass. */
export function createRenderer(canvas, { capture = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: capture });
  renderer.setPixelRatio(capture ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(720, 900, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = RENDER_BASELINE.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  return renderer;
}

/** Post chain. render(time, focusDist) draws the current scene. */
export function createPost(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const ratio = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(size.x * ratio, size.y * ratio, {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  const composer = new EffectComposer(renderer, target);
  const beauty = new LinearRenderPass(scene, camera);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(360, 450),
    RENDER_BASELINE.bloom.strength,
    RENDER_BASELINE.bloom.radius,
    RENDER_BASELINE.bloom.threshold,
  );
  const grade = new ShaderPass(GradeShader);
  const dof = new BokehPass(scene, camera, {
    focus: 20,
    aperture: RENDER_BASELINE.dof.aperture,
    maxblur: RENDER_BASELINE.dof.maxblur,
  });
  composer.addPass(beauty);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  composer.addPass(grade);
  composer.addPass(dof);

  return {
    render(time, focusDist) {
      const [contrast, saturation, sr, sg, sb, hr, hg, hb, vignette] = gradeAt(time);
      grade.uniforms.contrast.value = contrast;
      grade.uniforms.saturation.value = saturation;
      grade.uniforms.shadowTint.value.set(sr, sg, sb);
      grade.uniforms.highTint.value.set(hr, hg, hb);
      grade.uniforms.vignette.value = vignette;
      const dist = Math.max(1, focusDist || 20);
      dof.uniforms.focus.value = dist;
      dof.uniforms.aperture.value = dist > 45 ? 0.00004 : RENDER_BASELINE.dof.aperture;
      dof.uniforms.nearClip.value = camera.near;
      dof.uniforms.farClip.value = camera.far;
      composer.render(0);
    },
  };
}
