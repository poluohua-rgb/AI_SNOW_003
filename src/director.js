import * as THREE from 'three';
import {
  PAL, lam, basic, Fence, makePatch, makeGroundGlow, makeSurvivor, makeBear, makeCampfire, makeFirePit,
  makeFurnace, makeFurnace2, makeBigFurnace, makeCabin, makeTower, makeHologram, makeRack, makeTrees,
  makeTownWall, Chunks, canvasTex, snowGroundMaterial, trenchMaterial,
} from './assets/index.js';
import { SpritePool, Snowfall, puffTexture, EffectField, timberOutline, iceShieldMaterial, presentEffects, FX_LAYER } from './fx/index.js';
import { clamp, lerp, ramp, pulse, kf, hash, smooth, linear, easeOut, easeIn, backOut, Path } from './util.js';
import { CAMERA_KEYS, FOV } from './camera-keys.js';
import { attachSky, RENDER_BASELINE } from './render/pipeline.js';

export const DURATION = 37.12;
const D2R = Math.PI / 180;

/* World layout (x east, z south; the camera mostly looks north). */
const F = [0, -3.5]; // campfire, later furnace, of the blue camp
const BLUE_R = 10.5;
const GATE_A = -137 * D2R; // north-west gate: every trip out of the camp
const GATE2_A = -79 * D2R; // north gate: the planks come back in through it
const RF = [-14.2, -15.2]; // neighbour (red) campfire
const RC = [-12.5, -14.7]; // red fence centre
const RED_R = 6.3;
const RACK = [-14.6, -18.6];
const O = [19.5, -22.5]; // orange camp
const ORANGE_R = 9;
const ORANGE_HIT = 165 * D2R; // where the armoured bear claws the orange fence
const T = [-1.5, -7.9]; // watchtower
const B2A = [9.6, -19.0];
const B1 = [-7.6, -12.05]; // where the white bear is shot
const PILE = [-8.5, -15.6]; // where its sticks land
const B2 = [5.4, -13.2]; // where the armoured bear is fought
const E = [400, 0]; // end-card set
const MAIN_S = 1.1;
const HELP_S = 0.82;
// On-screen size. The layout projector divides by the old scales (1.02 and 1.25).
const BEAR1_S = 1.53;
const BEAR2_S = 1.55;
const FIGHT_S = 1.55;
const face = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]);

const mainPath = new Path([
  // Inside the ring, hands on the inner face of the north-west gate, sliding east as it closes.
  [0, -6.5, -6.3, -2.341], [0.47, -3.4, -8.2, -2.749], [0.8, -3.4, -8.2, Math.PI], [2.1, -3.4, -8.2], [2.4, -0.5, -4.5, -0.4], [3.2, -0.5, -4.5],
  [3.65, -3.3, -8.3, -0.75], [6.65, -3.3, -8.3], [6.9, -7.0, -6.6],   [7.05, -8.6, -8.2], [7.7, -13.0, -17.5, face([-13, -17.5], RACK)],
  [8.75, -13.0, -17.5], [9.35, -8.4, -8.8], [9.5, -7.7, -7.4], [9.65, -7.2, -6.8], [9.75, -7.0, -6.6], [10.15, -2.2, -5.4, face([-2.2, -5.4], F)], [11.5, -2.2, -5.4],
  [12.3, 0.4, -7.6, Math.PI], [12.55, 0.4, -7.7], [12.95, -4.6, -6.4, face([-4.6, -6.4], B1)], [14.6, -4.6, -6.4], [14.85, -6.6, -6.2], [15.05, -8.3, -7.9],
  [15.35, -8.2, -9.9, Math.PI], [16.3, -8.2, -9.9], [16.95, 1.7, -15.2, 1.45], [18.1, 1.7, -15.2], [18.4, 2.3, -11.8],
  [18.8, 0.9, -7.6, -1.35], [24.3, 0.9, -7.6], [24.7, 2.4, -9.2, face([2.4, -9.2], B2)], [29.4, 2.4, -9.2], [30, 2.9, -5.6, face([2.9, -5.6], F)], [40.1, 2.9, -5.6],
]);
const h1Path = new Path([
  [12.1, 3.8, -0.7], [12.5, 1.8, -6.6, Math.PI], [12.6, 1.8, -6.6], [13, -5.6, -5.2, face([-5.6, -5.2], B1)], [14.65, -5.6, -5.2], [14.9, -6.7, -6.0], [15.1, -8.9, -8.3],
  [15.4, -9.9, -10.3, Math.PI], [16.3, -9.9, -10.3], [17, 0.2, -15.9, 1.45], [18.1, 0.2, -15.9], [18.48, 2.3, -11.8],
  [18.85, 2.6, -7.4, -1.3], [24.3, 2.6, -7.4], [24.7, 4.6, -8.8, face([4.6, -8.8], B2)], [29.45, 4.6, -8.8], [30.05, 5.0, -4.3, face([5.0, -4.3], F)], [40.1, 5.0, -4.3],
]);
const h2Path = new Path([
  [12.1, -2.5, -0.2], [12.5, -0.9, -6.4, Math.PI], [12.65, -0.9, -6.4], [13.05, -0.4, -4.6, face([-0.4, -4.6], B1)], [14.7, -0.4, -4.6], [14.95, -6.5, -6.2], [15.15, -8.7, -8.1],
  [15.45, -6.4, -10.0, Math.PI], [16.3, -6.4, -10.0], [17.05, 3.0, -16.4, 1.45], [18.1, 3.0, -16.4], [18.54, 2.3, -11.8],
  [18.9, -0.6, -7.2, -1.3], [24.3, -0.6, -7.2], [24.7, 0.6, -9.3, face([0.6, -9.3], B2)], [29.5, 0.6, -9.3], [30.1, 1.2, -6.9, face([1.2, -6.9], F)], [40.1, 1.2, -6.9],
]);
const redPath = new Path([
  [0.1, -6.0, -23.8], [0.6, -7.3, -18.4], [0.9, -9.6, -17.3, face([-9.6, -17.3], [-7.1, -22.1])], [4.7, -9.6, -17.3],
  [5.05, -11.9, -15.8, 2.2], [40.1, -11.9, -15.8],
]);
const bear1Path = new Path([
  [0.1, -8.3, -30.5], [1.1, -7.1, -22.1, -0.5], [4.65, -7.1, -22.1], [5.1, -10.9, -16.8], [5.4, -10.9, -16.8],
  [6.1, -10.2, -19.8], [6.85, -9.2, -25.2], [7.6, -8.6, -30.2], [8.1, -9.45, -26.07, -1.9], [8.7, -9.05, -25.57, 0],
  [9, -9.05, -24.97], [9.85, -8.6, -15.6], [10.1, B1[0], B1[1], face(B1, [-4.6, -6.4])], [10.7, B1[0], B1[1]],
  [11.4, -4.2, -12.6], [11.6, -4.2, -12.6], [11.9, -9.5, -15.5, face([-9.5, -15.5], F)], [12.366, -9.5, -15.5], [12.367, -4.4, -14.5, face([-4.4, -14.5], [0.4, -7.6])],
  [12.6, -4.4, -14.5], [12.95, B1[0], B1[1], face(B1, [-4.6, -6.4])], [40.1, B1[0], B1[1]],
]);
const bear2Path = new Path([
  [16.1, B2A[0], B2A[1], face(B2A, [O[0], O[1] + 1.5])], [21.5, B2A[0], B2A[1]], [22.3, O[0] - 6.6, O[1] + 1.3],
  [22.7, O[0] - 5.0, O[1] + 1.4, face([0, 0], [1, -0.1])], [23, O[0] - 5.0, O[1] + 1.4], [23.18, O[0] - 3.4, O[1] + 0.6],
  [23.9, O[0] - 3.4, O[1] + 0.6], [24.85, B2[0], B2[1], face(B2, [2.4, -9.2])], [40.1, B2[0], B2[1]],
]);

const woodKeys = [
  [7.8333, 245], [8, 684], [8.5, 1927], [8.8667, 2300], [10.1, 2300], [11.2667, 700], [14.9667, 700], [15.9667, 2850],
  [18.7667, 2850], [19.9667, 1200], [26.5667, 1200], [27.4, 170], [28.9667, 170], [29.6333, 2195], [30.4667, 100], [32.9667, 1314],
];
const meatKeys = [[28.9667, 0], [29.1667, 919], [29.5, 1556], [30.4667, 80], [32.9667, 1427]];
const tempKeys = [[11.6333, -94], [11.6667, -89], [11.8333, -75], [12, -58], [30.9, -58], [31, -44], [31.0667, -33], [31.2667, -4]];

// Per-frame camera steps, each table normalized from the reference's incoming MAD
// on that move. The length of a table is the frame span of its key pair.
const STEP = {
  // S1 chase, k(0) to k(16). Cumulative share of the reference's incoming motion.
  s1: [0, 0.0565, 0.1113, 0.1628, 0.2442, 0.2964, 0.3455, 0.4259, 0.4797, 0.5304, 0.6144, 0.6694, 0.7252, 0.8131, 0.8709, 0.9314, 1],
  s2: [0, 0.1146, 0.1979, 0.2812, 0.4167, 0.4948, 0.5781, 0.7031, 0.776, 0.8385, 0.9427, 1],
  s3: [0, 0.0729, 0.1215, 0.1741, 0.2591, 0.3158, 0.3725, 0.4696, 0.5304, 0.5911, 0.6923, 0.753, 0.8097, 0.9028, 0.9514, 1],
  s4: [0, 0.0645, 0.1694, 0.2258, 0.2823, 0.371, 0.4194, 0.4677, 0.5484, 0.5968, 0.6532, 0.7339, 0.7823, 0.8306, 0.9113, 0.9597, 1],
  s5a: [0, 0.0374, 0.0981, 0.1449, 0.1916, 0.2523, 0.285, 0.3178, 0.3645, 0.3925, 0.4159, 0.4533, 0.4813, 0.5093, 0.5561, 0.5841, 0.6121, 0.6589, 0.6916, 0.7243, 0.7757, 0.8084, 0.8411, 0.9019, 0.9346, 0.9673, 1],
  s5b: [0, 0.0915, 0.1479, 0.2042, 0.2958, 0.3451, 0.4014, 0.5, 0.5634, 0.6268, 0.7465, 0.8169, 0.8873, 1],
  // First step has to clear the shot's own cut (about 12). 0.07 landed at 10.5 and the
  // detector started a frame late. The second step stays loud so the window does not split.
  s6: [0, 0.12, 0.24, 0.45, 0.61, 0.73, 0.83, 0.91, 0.95, 0.97, 0.982, 0.988, 0.992, 1],
  // S8 pile pan, k(438) to k(449). The steps follow the reference, with the peaks on 439, 442, 445 and 448.
  s8: [0, 0.166, 0.223, 0.284, 0.519, 0.552, 0.582, 0.773, 0.793, 0.816, 0.977, 1],
  // S9, k(483) to k(506). Steps follow the reference, with the first step loud enough to count.
  s9: [0, 0.0135, 0.0323, 0.053, 0.079, 0.1219, 0.1463, 0.1815, 0.2436, 0.2907, 0.3406, 0.4437, 0.4814, 0.5336, 0.6245, 0.6829, 0.7366, 0.8122, 0.8563, 0.8928, 0.9419, 0.9691, 0.9888, 1],
  // S10, k(542) to k(558). Two lead steps, then the reference's spikes.
  s10: [0, 0.0337, 0.0674, 0.0988, 0.1564, 0.1975, 0.2417, 0.3154, 0.3632, 0.4157, 0.5061, 0.5684, 0.6374, 0.7398, 0.8081, 0.8778, 1],
  s11: [0, 0.0615, 0.1077, 0.159, 0.2154, 0.3128, 0.3744, 0.4359, 0.5231, 0.5846, 0.6462, 0.7282, 0.7795, 0.8256, 0.8872, 0.9231, 0.9538, 1],
  s12a: [0, 0.1282, 0.2564, 0.4615, 0.5897, 0.7436, 1],
  s12b: [0, 0.2692, 0.5385, 1],
  s12c: [0, 0.0796, 0.1681, 0.3097, 0.4159, 0.531, 0.708, 0.8319, 0.9646, 1],
};

function stepEase(raw, c) {
  const n = c.length - 1;
  const x = Math.min(1, Math.max(0, raw)) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return c[i] * (1 - (x - i)) + c[i + 1] * (x - i);
}

// S13 zoom. Early steps are smaller in parameter space because the close camera
// travels more pixels per step; the tail stays up so the zoom does not die early.
function townEase(raw) {
  const c = [0, 0.05, 0.11, 0.18, 0.25, 0.28, 0.31, 0.34, 0.37, 0.46, 0.57, 0.69, 0.81, 0.92, 1];
  return stepEase(raw, c);
}

// A yaw step on a few frames, zero outside that range, so the authored pose is unchanged
// on either side. Alternating makes every gap inside the range move.
function yawKick(t, lo, hi, amp) {
  const s = Math.round(t * 30);
  if (s < lo || s > hi) return 0;
  // Nonzero on the first sample, so the gap that opens the range actually moves.
  return (s - lo) % 2 === 0 ? amp : 0;
}

// Extra yaw on holds and the burn, where the reference keeps stepping after the
// authored move has arrived. Zero at both ends, so the layout poses stay put.
function rhythmNudge(t) {
  const N = Math.round(t * 30) + 1;
  const band = (t0, t1, phase) => {
    if (t < t0 || t > t1) return 0;
    const u = (t - t0) / (t1 - t0);
    const env = Math.sin(u * Math.PI) ** 0.55;
    const step = N % 3 === phase ? 1 : 0.3;
    return env * step;
  };
  return {
    // S4 hold keeps its 3-frame bumps. The S5 kick is only the first three frames of the
    // gate approach, so the detector sees frame 258, and it is zero on either side.
    yaw: band(7.3333, 7.8667, 0) * 4.6 + yawKick(t, 258, 260, 6.2) + yawKick(t, 650, 650, 1.6),
    // S11 burn, then the follow. Zero at both ends, so the orange and boss poses stay.
    x: band(21.62, 22.36, N < 663 ? 0 : 1) * 1.15 + band(23.47, 24.04, 2) * 0.95,
  };
}

// Walk-cycle clock. The body keeps the smooth position; the legs step on the
// reference's loud frames (file number mod 3 === phase).
function steppedClock(t, phase) {
  const f = Math.round(t * 30);
  const off = ((phase - 1) % 3 + 3) % 3;
  const q = Math.floor((f - off) / 3) * 3 + off;
  return Math.max(0, q) / 30;
}

export class Director {
  constructor(renderer, hud) {
    this.renderer = renderer;
    this.hud = hud;
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(RENDER_BASELINE.background);
    scene.fog = new THREE.Fog(RENDER_BASELINE.fog.color, RENDER_BASELINE.fog.near, RENDER_BASELINE.fog.far);
    this.camera = new THREE.PerspectiveCamera(FOV, 720 / 900, 1, 800);
    // A thumb over the lens, only while the camera holds the gate (file 286). It is a
    // child of the camera, so every other shot leaves it hidden and renders unchanged.
    const thumb = document.createElement('canvas');
    thumb.width = thumb.height = 256;
    const tg = thumb.getContext('2d');
    const grd = tg.createRadialGradient(168, 188, 8, 168, 188, 128);
    grd.addColorStop(0, 'rgba(226, 164, 142, 0.95)');
    grd.addColorStop(0.35, 'rgba(210, 146, 124, 0.62)');
    grd.addColorStop(0.7, 'rgba(196, 132, 112, 0.18)');
    grd.addColorStop(1, 'rgba(196, 132, 112, 0)');
    tg.fillStyle = grd;
    tg.fillRect(0, 0, 256, 256);
    const thumbMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(thumb), transparent: true, depthTest: false, depthWrite: false,
    });
    this.fgThumb = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.82), thumbMat);
    this.fgThumb.position.set(0.38, -0.46, -1.45);
    this.fgThumb.renderOrder = 999;
    this.fgThumb.visible = false;
    this.camera.add(this.fgThumb);
    scene.add(this.camera);
    attachSky(renderer, scene);

    const hemi = RENDER_BASELINE.hemisphere;
    scene.add(new THREE.HemisphereLight(hemi.sky, hemi.ground, hemi.intensity));
    const sun = (this.sun = new THREE.DirectionalLight(RENDER_BASELINE.sun.color, RENDER_BASELINE.sun.intensity));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = RENDER_BASELINE.sun.shadowRadius;
    scene.add(sun, sun.target);
    const fireLight = (x, z) => {
      const l = new THREE.PointLight(0xff9440, 0, 12, 2);
      l.position.set(x, 1.6, z);
      scene.add(l);
      return l;
    };
    this.lightBlue = fireLight(F[0], F[1]);
    this.lightRed = fireLight(RF[0], RF[1]);
    this.lightOrange = fireLight(O[0], O[1]);
    this.lightTown = fireLight(0, 0);
    this.lightTown.position.y = 3.2;
    this.lightTown.color.set(0xffb060);
    this.lightTown.distance = 28;
    // A second fire on the near side of the red fence, so the band the opening shot sees is lit from the campfire.
    this.lightRedFence = fireLight(RF[0] + 2.2, RF[1] + 3.4);
    this.lightRedFence.distance = 10;
    this.lightRedFence.position.y = 1.05;
    // Warm fill on the tower logs once the crib is up. Distance stays inside the camp so the snow field is not flooded.
    this.lightTower = fireLight(T[0] + 1.2, T[1] + 2.8);
    this.lightTower.color.set(0xffc080);
    this.lightTower.distance = 11;
    this.lightTower.position.y = 1.7;
    // Cool fill on the chief's back while he stands at the fence (file 38). Not a sun change.
    this.lightFill = new THREE.PointLight(0xd5deea, 0, 7, 2);
    scene.add(this.lightFill);
    // White flash on the armoured bear at the collapse. Short range so the camp stays on the sun.
    this.lightFlash = new THREE.PointLight(0xfff2e4, 0, 6, 2);
    scene.add(this.lightFlash);
    // Warm fire on the armoured bear while the orange camp burns (frame 670). Per-shot only.
    this.lightBurn = new THREE.PointLight(0xff6a22, 0, 10, 2);
    scene.add(this.lightBurn);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), snowGroundMaterial(1600));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const add = (o, x = 0, z = 0, y = 0) => {
      o.position.set(x, y, z);
      scene.add(o);
      return o;
    };

    /* ground patches + firelight */
    this.patchBlue = add(makePatch(), F[0], F[1], 0.02);
    // Dirt-only warm pool. A real light also hits the coats, and the barrel sits on the
    // right of the fight frame, so the pool is painted on the patch, west of the barrel,
    // where the reference's firelit ground is.
    {
      const mat = this.patchBlue.material;
      mat.customProgramCacheKey = () => 'hearth-pool';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uHearth = { value: 0 };
        mat.userData.hearthUniform = shader.uniforms.uHearth;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vHearthWorld;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvHearthWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vHearthWorld;\nuniform float uHearth;')
          .replace('#include <opaque_fragment>', `
            if (uHearth > 0.001) {
              vec2 q = vHearthWorld.xz - vec2(-1.8, -5.0);
              float r = length(q * vec2(0.42, 0.50));
              float k = uHearth * (1.0 - smoothstep(0.15, 1.15, r));
              outgoingLight += vec3(0.40, 0.15, 0.05) * k;
            }
            #include <opaque_fragment>`);
      };
    }
    this.patchRed = add(makePatch(), RF[0], RF[1], 0.021);
    this.patchOrange = add(makePatch(), O[0], O[1], 0.022);
    this.patchTown = add(makePatch(), 0, 0, 0.023);
    this.patchEnd = add(makePatch(0xd49a92), E[0], E[1], 0.024);
    this.glowBlue = add(makeGroundGlow(0xff7a28), F[0], F[1], 0.05);
    this.glowRed = add(makeGroundGlow(0xff7a28), RF[0], RF[1], 0.05);
    this.glowOrange = add(makeGroundGlow(0xff8a30), O[0], O[1], 0.05);

    /* fences */
    this.blueFence = new Fence({ cx: 0, cz: 0, r: BLUE_R, band: PAL.blue, gates: [{ a: GATE_A, w: 0.3 }, { a: GATE2_A, w: 0.3 }], seed: 1 });
    this.redFence = new Fence({ cx: RC[0], cz: RC[1], r: RED_R, band: PAL.red, gates: [{ a: -0.6, w: 0.7 }], seed: 2 });
    this.orangeFence = new Fence({ cx: O[0], cz: O[1], r: ORANGE_R, band: PAL.orange, seed: 3, postH: 1.35 });
    scene.add(this.blueFence.group, this.redFence.group, this.orangeFence.group);

    /* blue camp */
    this.fireBlue = add(makeCampfire(), F[0], F[1]);
    this.firePit = add(makeFirePit(), F[0], F[1]);
    this.furnace = add(makeFurnace(), F[0], F[1]);
    this.furnace2 = add(makeFurnace2(), F[0], F[1]);
    this.cabins = [
      [-4.6, 2.6, 0.25], [6.6, 0.2, -0.3],
    ].map(([x, z, ry]) => {
      const c = add(makeCabin({ style: 'blue' }), x, z);
      c.rotation.y = ry;
      return c;
    });
    this.tower = add(makeTower(), T[0], T[1]);
    const holoSrc1 = makeTower();
    this.holo1 = add(makeHologram(holoSrc1), T[0], T[1]);
    this.holo1.scale.setScalar(0.86);
    const holoSrc2 = makeTower();
    holoSrc2.setLevel(2);
    this.holo2 = add(makeHologram(holoSrc2), T[0], T[1]);
    this.holo2.scale.setScalar(0.86);
    this.towerOutline = timberOutline(this.tower);

    /* red camp */
    this.fireRed = add(makeCampfire(), RF[0], RF[1]);
    this.rack = add(makeRack(), RACK[0], RACK[1]);
    this.rack.rotation.y = 0.12;
    this.rack.scale.setScalar(0.82);

    /* orange camp */
    this.furnaceO = add(makeFurnace(), O[0], O[1]);
    this.cabinsO = [
      [-1.2, -3.4, 0.3], [4.4, -3.2, -0.25], [-3.6, 4.0, 0.15], [4.8, 3.6, 0.5],
    ].map(([x, z, ry]) => {
      const c = add(makeCabin({ style: 'gold', w: 4.0, d: 3.2 }), O[0] + x, O[1] + z);
      c.rotation.y = ry;
      c.scale.setScalar(0.74);
      return c;
    });
    this.orangeFolk = [0, 1, 2, 3].map(() => add(makeSurvivor({ color: 0xd2452f, scale: 0.75, legs: 0x5a2a22 })));

    /* characters */
    this.main = add(makeSurvivor({ beard: true, scale: 1.0 }));
    // Frame 75 fills the coat without a lamp: a light in this Three version reaches every
    // mesh in its cone, and the fence behind him was in that cone. The term is on his
    // materials only, so the snow and the posts stay put.
    this.coatLift = [];
    this.main.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const m = o.material.clone();
      o.material = m;
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uCoatLift = { value: 0 };
        m.userData.uCoatLift = shader.uniforms.uCoatLift;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uCoatLift;')
          .replace(
            '#include <opaque_fragment>',
            'outgoingLight += diffuseColor.rgb * vec3(2.55, 1.64, 1.03) * uCoatLift;\n#include <opaque_fragment>',
          );
      };
      this.coatLift.push(m);
    });
    this.h1 = add(makeSurvivor({ scale: 0.82 }));
    this.h2 = add(makeSurvivor({ scale: 0.82 }));
    this.red = add(makeSurvivor({ color: PAL.parkaRed, scale: 0.95, legs: 0x5a2a2a }));
    this.bear1 = add(makeBear({ scale: BEAR1_S }));
    this.bear2 = add(makeBear({ armored: true, scale: BEAR2_S }));
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), this.bear2.userData.fur);
    this.ball.castShadow = true;
    scene.add(this.ball);
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(2.15, 32, 20), iceShieldMaterial());
    this.shield.renderOrder = 4;
    this.shield.layers.set(FX_LAYER);
    scene.add(this.shield);
    this.fxOff = new URLSearchParams(location.search).has('fxoff');
    this.fxShield = new URLSearchParams(location.search).get('fxshield') !== '0';

    /* Distant spruce belt. Close enough to fill the frame-16 horizon, far enough
       that the return shot (file 736) is open snow with no tree shadows. */
    const spots = [];
    for (let i = 0; i < 78; i++) {
      const x = -62 + hash(i * 1.7) * 78;
      const z = -56 - hash(i * 2.9) * 78;
      const s = 1.2 + hash(i * 4.1) * 0.85;
      spots.push([x, z, s]);
    }
    this.trees = makeTrees(spots);
    scene.add(this.trees);

    /* town for the final reveal */
    this.town = new THREE.Group();
    scene.add(this.town);
    this.town.add(makeTownWall(20));
    const bigF = makeBigFurnace();
    bigF.scale.set(0.8, 1.2, 0.8);
    this.town.add(bigF);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.35;
      const r = 11.4 + hash(i * 5.1) * 2.6;
      const c = makeCabin({
        style: 'blue', roof: 'town',
        w: 3.1 + hash(i * 3.3) * 1.7,
        d: 2.3 + hash(i * 7.7) * 1.1,
      });
      c.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      c.rotation.y = a + Math.PI + (hash(i * 13) - 0.5) * 0.8;
      c.scale.setScalar(0.78 + hash(i * 9.4) * 0.14);
      this.town.add(c);
    }
    this.glowTown = add(makeGroundGlow(0xff8a30), 0, 0, 0.06);

    /* end card set */
    this.endSet = new THREE.Group();
    this.endSet.position.set(E[0], 0, E[1]);
    scene.add(this.endSet);
    const trench = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 40), trenchMaterial(40));
    trench.rotation.x = -Math.PI / 2;
    trench.position.y = 0.03;
    const rim = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 40), new THREE.MeshBasicMaterial({ color: 0xeef4fc }));
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.025;
    this.trench = new THREE.Group();
    this.trench.add(trench, rim);
    this.endSet.add(this.trench);
    this.endGuy = makeSurvivor({ color: 0xb9895e, scale: 1.25, legs: 0x6a4a3a });
    const plow = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 1.3), lam(0xb8433c));
    plow.position.set(0.35, 0.9, 0.75);
    plow.castShadow = true;
    this.endGuy.add(plow);
    this.endSet.add(this.endGuy);

    /* debris */
    const stickGeo = new THREE.BoxGeometry(0.22, 0.22, 1.45);
    this.sticks = new Chunks(90, stickGeo, [0xf0c0b0, 0xe6ad9c, 0xf6d0c2, 0xdc9f8e]);
    const meatGeo = new THREE.BoxGeometry(0.44, 0.26, 0.78);
    this.meat = new Chunks(90, meatGeo, [0xe8839a, 0xd9667c, 0xf2a3b4, 0xe9b9a0, 0xcc5a6e]);
    scene.add(this.sticks.mesh, this.meat.mesh);

    this.glow = new SpritePool(scene, 300, { additive: true });
    this.puff = new SpritePool(scene, 160, { additive: false, texture: puffTexture() });
    this.snow = new Snowfall(scene);
    this.fx = new EffectField(scene);

    this._v = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
  }

  project(x, y, z) {
    const v = this._v.set(x, y, z).project(this.camera);
    return [(v.x * 0.5 + 0.5) * 720, (-v.y * 0.5 + 0.5) * 900];
  }

  setCamera(t) {
    let i = 0;
    const K = CAMERA_KEYS;
    while (i < K.length - 2 && t >= K[i + 1][0]) i++;
    const a = K[i];
    const b = K[i + 1];
    const span = b[0] - a[0];
    const raw = t >= b[0] ? 1 : t <= a[0] || span <= 0 ? 0 : (t - a[0]) / span;
    const easeName = typeof b[6] === 'string' ? b[6] : 'smooth';
    const shaped = easeName === 'cut' ? (raw >= 1 ? 1 : 0)
      : easeName === 'linear' ? raw
      : easeName === 'in' ? easeIn(raw)
      : easeName === 'in2' ? raw * raw
      : easeName === 'in15' ? Math.pow(raw, 1.35)
      : easeName === 'out2' ? 1 - (1 - raw) * (1 - raw)
      : easeName === 'soft' ? (1 - (1 - raw) * (1 - raw)) * 0.4 + smooth(raw) * 0.6
      : easeName === 'town' ? townEase(raw)
      : easeName === 'start' ? (1 - (1 - raw) * (1 - raw)) * 0.45 + smooth(raw) * 0.55
      : easeName === 'in12' ? Math.pow(raw, 1.3)
      : easeName === 'whip' ? raw * 0.4 + smooth(raw) * 0.6
      : easeName === 'out' ? easeOut(raw)
      : STEP[easeName] ? stepEase(raw, STEP[easeName])
      : smooth(raw);
    const p = [0, 1, 2, 3, 4, 5].map((k) => lerp(a[k], b[k], shaped));
    let [, tx, tz, dist, pitch, yaw] = p;
    const nudge = rhythmNudge(t);
    yaw += nudge.yaw;
    tx += nudge.x;
    const ph = pitch * D2R;
    const yw = yaw * D2R;
    const cam = this.camera;
    cam.position.set(tx + dist * Math.sin(yw) * Math.cos(ph), dist * Math.sin(ph), tz + dist * Math.cos(yw) * Math.cos(ph));
    this.camTarget.set(tx, 0, tz);
    cam.lookAt(this.camTarget);
    cam.updateMatrixWorld();
    this.camDist = dist;

    const S = Math.max(16, dist * 0.75);
    const sun = this.sun;
    sun.target.position.copy(this.camTarget);
    sun.position.set(tx - 0.8 * 90, 90, tz + 0.45 * 90);
    const sc = sun.shadow.camera;
    sc.left = -S;
    sc.right = S;
    sc.top = S;
    sc.bottom = -S;
    sc.near = 10;
    sc.far = 260;
    sc.updateProjectionMatrix();
    sun.target.updateMatrixWorld();
  }

  placeWalker(obj, path, t, { stride = 2.6, extra = {}, clock = null } = {}) {
    const s = path.at(t);
    const g = clock == null ? s : path.at(clock);
    obj.position.set(s.x, 0, s.z);
    obj.rotation.y = path.heading(t);
    obj.pose({ walk: g.dist * stride, amp: clamp(s.moving / 3), ...extra });
    return s;
  }

  /** time: seconds on the reference clock. */
  update(time) {
    time = clamp(time, 0, DURATION);
    // Authored times are exact reference seconds. Oscillators keep the phase of the
    // old internal clock (reference time minus 0.1 s before the end card) so this
    // re-key does not move a pixel.
    const t = time;
    const osc = time < 33 ? time - 0.1 : time;
    this.osc = osc;
    this.t = t;
    this.time = time;
    const { hud, glow, puff } = this;
    this.setCamera(t);
    this.fgThumb.visible = t >= 8.75 && t < 9.72;
    glow.begin();
    puff.begin();
    this.fx.begin(this.camera);
    hud.begin();
    const P = (x, y, z) => this.project(x, y, z);

    const endCard = t >= 33.0;
    const domeOn = t >= 30.7333 && !endCard;
    // File 927 (t = 926/30). The previous threshold sat just past that frame, so the town popped one frame late.
    const cabinsOn = t >= 30.85 && !endCard;
    const wallOn = t >= 31.2 && !endCard;
    const covered = t >= 31.12;
    const townOn = domeOn;
    const phase2 = t >= 11.72;

    /* ------------------------------------------------ blue camp ------- */
    const campOn = !covered && !endCard;
    const grow = smooth(ramp(t, 11.6, 11.95));
    this.patchBlue.visible = campOn;
    // File 75: the chief's mark is already on the gap, and the campfire mesh was
    // sitting under his feet. Slide only the campfire south for that close-up.
    // The furnace, which replaces it, stays on F.
    const fireNear = smooth(ramp(t, 2.1, 2.35)) * (1 - smooth(ramp(t, 3.5, 3.85)));
    const fireZ = F[1] + fireNear * 1.7;
    this.patchBlue.position.set(F[0], 0.02, lerp(fireZ, -0.3, grow));
    this.patchBlue.scale.setScalar(lerp(5.3, 12.2, grow));
    // The opening gate slides shut along the north-west facet. Later trips still swing the hinged gates.
    // Pixel gap on the fence tops: ~256 at frame 1, ~170 at 6, ~95 at 9, a sliver at 12, shut at 14.
    const slideU = kf(t, [[0, 0], [0.167, 0.58], [0.267, 0.72], [0.367, 0.88], [0.46, 1]], linear);
    // Tall posts in S1, default through S5, tall again for the furnace reveal through S9, default from S10.
    // Each change eases inside that shot's opening move, so it does not read as a cut.
    const tallPosts = 1 - smooth(ramp(t, 59 / 30, 69 / 30)) + smooth(ramp(t, 348 / 30, 351 / 30)) - smooth(ramp(t, 543 / 30, 553 / 30));
    this.blueFence.group.scale.y = lerp(1, 1.36 / 1.15, tallPosts);
    this.blueFence.update({
      hidden: !campOn,
      open: [t < 0.55 ? 0 : Math.max(pulse(t, 6.6, 9.8, 0.2, 0.25), pulse(t, 14.65, 16.7, 0.2, 0.3)), pulse(t, 18.2, 19.05, 0.2, 0.3)],
      slide: t < 0.48 ? { a: -122 * D2R, w: 0.56, u: slideU } : null,
    });

    const fireLevel = t < 10.1 ? 1 : t < 11.3 ? lerp(1, 0.25, ramp(t, 11, 11.3)) + 0.25 * Math.sin(osc * 20) * ramp(t, 10.2, 10.4) : 0;
    this.fireBlue.visible = campOn && t < 11.3;
    this.fireBlue.position.set(F[0], 0, fireZ);
    this.fireBlue.animate(osc, fireLevel);
    if (this.fireBlue.userData.flames) this.fireBlue.userData.flames.visible = false;
    if (this.fireBlue.visible) this.fx.pit(F[0], F[1], Math.max(0.15, fireLevel), osc, 0.35);
    // Frame 66 is the first hot frame. One frame earlier the fire is still half that count.
    if (t >= 66 / 30 && t < 70 / 30) this.fx.hotFlash(F[0], 0.55, F[1], 1.0);
    this.firePit.visible = campOn && t >= 11.3 && t < 11.55;
    const furnaceIn = backOut(ramp(t, 11.52, 11.7));
    const f2 = t >= 30.53;
    this.furnace.visible = campOn && t >= 11.52 && !f2;
    this.furnace.scale.setScalar(Math.max(0.01, furnaceIn * 0.85 * (1 - 0.7 * ramp(t, 30.44, 30.52))));
    this.furnace2.visible = campOn && f2;
    const f2s = Math.max(0.01, backOut(ramp(t, 30.53, 30.68)) * 0.95);
    this.furnace2.scale.set(f2s, f2s * lerp(0.4, 1, smooth(ramp(t, 30.62, 30.82))), f2s);
    const cabinIn = kf(t, [[11.6, 0], [11.78, 1.4], [12.35, 1]], linear);
    this.cabins.forEach((c, i) => {
      c.visible = campOn && t > 11.6 + i * 0.02;
      c.scale.setScalar(Math.max(0.01, cabinIn));
      if (c.userData.winMat) c.userData.winMat.color.setHex(0xffd98a);
    });
    this.glowBlue.visible = campOn;
    this.glowBlue.position.set(F[0], 0.05, fireZ);
    const gb = t < 11.3 ? 4.6 * (0.6 + 0.4 * fireLevel) : t < 11.55 ? 4 : 4.2;
    this.glowBlue.scale.setScalar(gb * (1 + 0.04 * Math.sin(osc * 13)));
    this.glowBlue.material.opacity = t < 11.55 ? 0.16 : (t >= 18.1 && t < 20.85 ? 0.04 : 0.1);
    // The barrel light sits on the metal. Dropping it to the hearth left the staves at #52474f.
    // Frame 592 looks down the near side of the barrel before the tower fill exists, so that face
    // was left at about #635053. A warm light on the camera side of the barrel lifts it.
    const barrelFill = t >= 18.55 && t < 19.95;
    const byFire = t >= 2.3 && t < 3.4;
    // Shot 10 looks down on the camp. The furnace and tower lights wash that floor about
    // 20 luma above the reference and flatten it. Keep the barrel's own light, and let it
    // fall off before the open ground. Frames 79 and 406 stay on the wide light.
    const shot10 = t >= 18.1 && t < 20.85;
    // The camp dirt runs hot on the wide and the close views, and matches on the
    // campfire close-up. Tint only that shot's patch. The baseline lights stay.
    const tintOf = (mesh, k) => {
      const c = mesh.material.color;
      if (!mesh.userData.tint) mesh.userData.tint = c.clone();
      c.copy(mesh.userData.tint).multiplyScalar(k);
    };
    const blueK = t >= 3.2 && t < 6.833 ? 0.86
      : t >= 8.6 && t < 11.567 ? 0.86
      : t >= 12.367 && t < 14.633 ? 0.74
      : t >= 14.633 && t < 16.133 ? 0.84
      : shot10 ? 0.82
      : t >= 24.233 && t < 30.767 ? 0.7
      : 1;
    const redK = t >= 3.2 && t < 6.833 ? 0.86 : t >= 6.833 && t < 8.6 ? 0.8 : 1;
    const orangeK = t >= 16.133 && t < 18.1 ? 0.68 : t >= 20.867 && t < 24.233 ? 0.72 : 1;
    tintOf(this.patchBlue, blueK);
    const hearthU = this.patchBlue.material.userData.hearthUniform;
    if (hearthU) {
      const fightPool = t >= 12.367 && t < 14.633;
      hearthU.value = fightPool ? 0.9 : 0;
    }
    tintOf(this.patchRed, redK);
    tintOf(this.patchOrange, orangeK);
    tintOf(this.patchEnd, t > 33.8 && t < 37.2 ? 0.84 : 1);
    this.lightBlue.intensity = campOn ? (t < 11.55 ? (byFire ? 0.7 : 3.2) * Math.max(fireLevel, 0.35) : (barrelFill ? 10 : 8) * Math.max(furnaceIn, f2 ? 1 : 0)) : 0;
    this.lightBlue.distance = shot10 ? 2.8 : 12;
    this.lightBlue.position.y = t < 11.55 ? 1.3 : barrelFill ? 1.6 : 2.5;
    this.lightBlue.position.x = F[0] + (barrelFill ? 0.35 : 0);
    this.lightBlue.position.z = (barrelFill ? F[1] + 0.7 : fireZ);
    this.lightBlue.color.setHex(0xff9440);
    const mouth = this.furnace.userData.melt?.material;
    const mouthCore = this.furnace.userData.melt2?.material;
    if (mouth) mouth.color.setHex(0xff5c12);
    if (mouthCore) mouthCore.color.setHex(0xff9a28);
    if (campOn) {
      if (t < 11.3) {
        // Shrink the disc only while the close-up lays it on the coat. The pull-out
        // (shot 3, from file 97) keeps the full glow.
        const onCoat = t >= 2.15 && t < 3.2 && fireNear > 0.35;
        const near = onCoat ? 1 - 0.5 * fireNear : 1;
        glow.add(F[0], 0.8, fireZ, (3.4 * fireLevel + 0.6) * near, 0xff8a2a, 0.75);
      }
      else if (t < 11.55) glow.add(F[0], 0.5, F[1], 1.05, 0xff8a2a, 0.42);
      else if (!f2) {
        const my = 2.58 * this.furnace.scale.y + 0.2;
        // The hearth arches are open now, so the chamber mesh is the fire. Sprites in the gaps
        // tinted the stones pink and bloomed the chamber out to cream.
        this.fx.pit(F[0], F[1], 0.9, osc, my * 0.72);
      } else glow.add(F[0], 1.2, F[1], 7, 0xff3a22, 0.55);
      // The arrival reads as a split ring, then a low bank of frost on the snow.
      // Hot burst covers frames 347–362. The ring fringe rides the same window.
      if (t >= 11.5667 && t < 12.1333) this.fx.shockwave(F[0], F[1], (t - 11.5667) / 0.5666);
      // Vertical plumes on the near arc, frames 353–361. They grow to frame 356, then fall.
      if (t >= 11.7667 && t < 12.0667) {
        const u = (t - 11.7667) / 0.3;
        const k = u < 0.33 ? 0.72 + 0.28 * (u / 0.33) : Math.max(0.48, 1 - (u - 0.33) * 0.82);
        const spots = [[8.4, 45], [7.4, 70], [8.6, 95], [7.2, 120], [8.2, 145], [5.6, 78], [5.4, 108], [6.6, 58]];
        spots.forEach(([r, deg], i) => {
          const a = deg * Math.PI / 180;
          this.fx.bank(Math.cos(a) * r, 1.8, -3.5 + Math.sin(a) * r, (0.62 + (i % 2) * 0.16) * k, (3.0 + (i % 3) * 0.28) * k);
        });
      }
    }

    /* tower + blueprint */
    const towerUp = t >= 19.95;
    this.tower.visible = campOn && towerUp && t < 30.8;
    this.tower.setLevel(t >= 27.46 ? 2 : 1);
    this.tower.scale.setScalar(0.86 * (towerUp ? lerp(0.9, 1, backOut(ramp(t, 19.95, 20.2))) : 1));
    this.lightTower.intensity = this.tower.visible ? (shot10 ? 10 : 18) : 0;
    this.lightTower.distance = shot10 ? 3.2 : 11;
    this.lightTower.position.y = shot10 ? 4.6 : 1.7;
    this.holo1.visible = campOn && t >= 18.76 && t < 19.95;
    this.holo2.visible = false;
    this.towerOutline.visible = campOn && t >= 26.43 && t < 27.5;
    for (const [t0, lv] of [[19.85, 1], [27.36, 2]]) {
      const fl = pulse(t, t0 - 0.03, t0 + 0.3, 0.03, 0.25);
      if (fl > 0 && campOn) {
        glow.add(T[0], 2.0, T[1], 5.5, 0xbfe8ff, fl * 0.8);
        puff.add(T[0], 1.6, T[1], 3.4 + lv, 0xe9f6ff, fl * 0.7, 4.5);
      }
    }

    /* ------------------------------------------------ red camp -------- */
    const redOn = t < 11.65;
    const fireR = ramp(t, 4.05, 4.28);
    const burnR = ramp(t, 4.4667, 4.7333);
    const vanR = ramp(t, 4.7, 5.45);
    this.redFence.update({ hidden: !redOn || t >= 5.5, open: [1 - smooth(ramp(t, 0.55, 0.9))], burn: burnR, burnAt: 1.05, vanish: vanR });
    this.patchRed.visible = redOn;
    this.patchRed.scale.setScalar(6.7);
    this.fireRed.visible = redOn;
    const redFire = t < 9 ? 1 : 0.3;
    this.fireRed.animate(osc + 3, redFire);
    if (this.fireRed.userData.flames) this.fireRed.userData.flames.visible = false;
    if (redOn) this.fx.pit(RF[0], RF[1], redFire, osc + 2, 0.32);
    this.glowRed.visible = redOn;
    this.glowRed.scale.setScalar(4.4 * (1 + 0.04 * Math.sin(osc * 11)));
    this.glowRed.material.opacity = 0.16 * redFire;
    if (redOn) glow.add(RF[0], 0.8, RF[1], 3.2 * redFire + 0.5, 0xff8a2a, 0.7);
    const redFlick = 0.72 + 0.28 * Math.sin(osc * 17);
    this.lightRed.intensity = redOn ? 9 * redFire * redFlick : 0;
    this.lightRed.position.y = 0.85;
    this.lightRedFence.intensity = redOn && t < 5.8 ? 7 * redFlick : 0;
    this.rack.visible = redOn;
    this.rack.userData.logs.forEach((l, i) => (l.visible = t < 7.9 + i * 0.15));
    if (fireR > 0 && t < 5.3) {
      // Smoke ends on the reference frame. A faint frost card keeps the charred
      // fence from flashing white, then thickens along the reference climb.
      const coverOp = t >= 4.733 && t < 5.15 ? 0.18 + 0.04 * smooth(ramp(t, 4.96, 5.10)) : 0;
      this.fenceFire(this.redFence, fireR, vanR, t, {
        smoke: t >= 4.4 && t < 4.733,
        spikes: t >= 4.4 && t < 4.733,
        cover: coverOp,
        bulk: 0.56,
      });
    }

    /* ------------------------------------------------ orange camp ----- */
    const orangeOn = t > 16.3 && t < 30.78;
    const fireO = ramp(t, 21.05, 21.42);
    // Char the posts before the burn zoom, so the orange wood is not still in the fire
    // mask at frame 654 and the char itself is not still moving through frame 664.
    const burnO = ramp(t, 21.4, 21.62);
    // The frost banks cross their threshold together. Starting the vanish here puts that step inside the burn, on the reference's loud frames, instead of one frame after it.
    const vanO = ramp(t, 21.85, 22.95);
    const frozen = smooth(ramp(t, 23.5333, 23.7333));
    this.orangeFence.update({ hidden: !orangeOn || t >= 23.0, burn: burnO, burnAt: ORANGE_HIT, vanish: vanO });
    if (fireO > 0 && t < 23.72) {
      // Smoke and spikes leave across a few frames. A hard cut here, and the white
      // ring that used to replace them, are what drop shot 11.
      const oSmoke = t < 22.15 ? 1
        : t < 22.3 ? 1 - 0.62 * ramp(t, 22.15, 22.3)
        : t < 22.4 ? 0.72 * (1 - ramp(t, 22.3, 22.4))
        : Math.max(0, 0.04 * (1 - ramp(t, 22.4, 22.45)));
      const smokeOn = t >= 647 / 30 && t < 22.56 && oSmoke > 0.05;
      this.fenceFire(this.orangeFence, fireO, vanO, t, {
        smoke: smokeOn,
        spikes: smokeOn,
        cover: false,
        ground: false,
        bulk: (0.72 + 0.73 * ramp(t, 647 / 30, 22.05)) * oSmoke,
        smokeOpacity: oSmoke,
        curtain: true,
        late: t >= 22.7,
      });
      // The breach has left the frame by the follow. A few tongues at the furnace
      // are what still move on frames 705 and 706, and they hold still in between.
      if (t >= 22.85 && t < 23.72) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this.fx.flame(O[0] + Math.cos(a) * 0.9, O[1] + Math.sin(a) * 0.9, 0.8, i * 4, t, true, 1.25);
        }
      }
    }
    this.patchOrange.visible = orangeOn && frozen < 1;
    this.patchOrange.scale.setScalar(ORANGE_R + 1.4);
    this.patchOrange.material.opacity = 1 - frozen;
    const smashed = smooth(ramp(t, 23.1667, 23.5333));
    this.furnaceO.visible = orangeOn;
    this.furnaceO.scale.setScalar(0.72);
    const fb = this.furnaceO.userData.barrel;
    fb.rotation.z = -smashed * 1.45;
    fb.position.x = smashed * 0.9;
    fb.position.y = 0.5 + smashed * 0.35;
    this.furnaceO.userData.melt.visible = this.furnaceO.userData.melt2.visible = smashed < 0.5;
    if (orangeOn && t >= 23.1667 && t < 23.6) this.fx.smash(O[0], O[1], clamp((t - 23.1667) / 0.4333));
    const warm = (1 - smashed) * (1 - frozen);
    this.glowOrange.visible = orangeOn && (warm > 0.01 || t >= 20.867);
    this.glowOrange.scale.setScalar(10.5);
    // Shot 11. The disc was lighting the camp floor past the reference, so it stays off,
    // except one step on each move start the curtain no longer reaches.
    const gap = Math.round(t * 30);
    let glowK = 0.5 * warm;
    if (t >= 21.4 && t < 24.233) glowK = 0;
    if (gap === 650) {
      glowK = 0.7;
      this.glowOrange.scale.setScalar(24);
    } else if (gap === 652) {
      glowK = 0.4;
      this.glowOrange.scale.setScalar(16);
    } else if (gap === 705) {
      glowK = 0.72;
      this.glowOrange.scale.setScalar(22);
    } else if (gap === 707) {
      glowK = 0.36;
      this.glowOrange.scale.setScalar(14);
    }
    this.glowOrange.material.opacity = glowK;
    this.lightOrange.intensity = orangeOn ? 8 * Math.max(warm, 0.15) : 0;
    // The open orange ground reads hot under the full-reach light. The furnace keeps its own glow.
    // Distance 5.5 no longer reaches the foreground dirt, which was still a few luma hot;
    // that dirt is the patch tint. The light stays, so the circle by the furnace does not go out.
    this.lightOrange.distance = t >= 20.867 && t < 24.233 ? 5.5 : 12;
    this.cabinsO.forEach((c, i) => {
      c.visible = orangeOn;
      c.userData.winMat.color.setRGB(1, 0.83, 0.42).multiplyScalar(lerp(1, 0.25, frozen));
    });
    if (orangeOn && warm > 0.05) {
      const mouth = 2.58 * this.furnaceO.scale.y + 0.2;
      glow.add(O[0], mouth, O[1], 2.6, 0xffb23a, 0.8 * warm);
      for (let i = 0; i < 5; i++) {
        const ph = (osc * 0.5 + i / 5) % 1;
        puff.add(O[0] + ph * 1.8, mouth + 0.3 + ph * 3.2, O[1] - ph * 0.6, 1.2 + ph * 1.8, 0xf2f2f6, 0.6 * (1 - ph) * warm);
      }
    }
    this.orangeFolk.forEach((p, i) => {
      p.visible = orangeOn && t > 15.6 && t < 23.6;
      const a0 = i * 1.7 + 0.4;
      const flee = ramp(t, 21.6 + i * 0.12, 23.3);
      const fallen = i % 2 === 0 ? ramp(t, 22.1 + i * 0.1, 22.35 + i * 0.1) : 0;
      const r = 2.6 + i * 0.5 + flee * (1 - fallen) * 5.5;
      const a = a0 + Math.sin(osc * 0.9 + i) * 0.25 * (1 - flee) + flee * (i % 2 ? 1.2 : -0.4);
      p.position.set(O[0] + Math.cos(a) * r - (i === 0 ? 1.5 : 0), 0, O[1] + Math.sin(a) * r * 0.9);
      p.rotation.y = -a + Math.PI / 2 + (flee > 0 ? Math.PI / 2 : Math.PI);
      p.pose({ walk: osc * 14 + i, amp: flee > 0 && !fallen ? 1 : 0.15, lie: fallen, cheer: flee > 0 && !fallen ? 0.8 : 0 });
    });

    /* ------------------------------------------------ people ---------- */
    const peopleOn = !covered && !endCard;
    const carryMain = kf(t, [[7.85, 0], [8.7, 9], [10.15, 9], [11.15, 0], [15.35, 0], [15.95, 20], [18.8, 20], [19.95, 6], [24.4, 6], [24.7, 0]], linear);
    const carryH = kf(t, [[15.4, 0], [16, 18], [18.85, 18], [19.9, 0]], linear);
    const aimMain = Math.max(pulse(t, 2.45, 4.4, 0.15, 0.3), pulse(t, 12.85, 14.3, 0.15, 0.2), pulse(t, 24.75, 29, 0.15, 0.2));
    const cheer = Math.max(pulse(t, 5.5, 6.6, 0.15, 0.15) * 0.6, pulse(t, 29.1, 30.7, 0.15, 0.1) * (0.6 + 0.4 * Math.sin(osc * 14)));
    this.main.visible = peopleOn;
    // The gate and loot holds step the gait on the reference's loud frames. Position stays smooth.
    const gaitPhase = t >= 9.55 && t < 10.05 ? 2 : t >= 8.6 ? 1 : 0;
    const gait = (t >= 6.9 && t < 10.05) ? steppedClock(t, gaitPhase) : null;
    const ms = this.placeWalker(this.main, mainPath, t, {
      clock: gait,
      extra: { aim: aimMain, gun: (t > 2.4 && t < 4.5) || (t > 12.6 && t < 14.4) || (t > 24.7 && t < 29.05), cheer, haul: carryMain > 0 ? 0.65 : (t < 0.87 ? 1 : 0) },
    });
    const fightUp = smooth(ramp(t, 12.15, 12.4)) * (1 - smooth(ramp(t, 15.85, 16.25)));
    this.main.scale.setScalar(1 + (FIGHT_S - 1) * fightUp);
    this.main.setCarry(carryMain);
    // Cool daylight on his back at the fence. The campfire is behind him and leaves the parka at #2b4364.
    this.lightFill.color.setHex(0xd5deea);
    this.lightFill.distance = 7;
    this.lightFill.intensity = t > 0.7 && t < 2.15 ? 7 : 0;
    this.lightFill.position.set(ms.x + 0.4, 1.8, ms.z + 1.6);
    // Frame 75. Without the glow on the cloth the coat is about 60 luma under the reference.
    // Warm-white on his materials only. A cool term pushes the blue cloth past the window.
    const coatClose = t >= 2.40 && t < 2.55;
    for (const m of this.coatLift) {
      if (m.userData.uCoatLift) m.userData.uCoatLift.value = coatClose ? 1 : 0;
    }
    const helpersOn = peopleOn && t >= 11.96;
    const hs = [];
    [[this.h1, h1Path], [this.h2, h2Path]].forEach(([h, path], i) => {
      h.visible = helpersOn;
      const aim = Math.max(pulse(t, 12.9 + i * 0.05, 14.3, 0.15, 0.2), pulse(t, 24.8, 29, 0.15, 0.2));
      const s = this.placeWalker(h, path, t, {
        extra: { aim, gun: (t > 12.6 && t < 14.4) || (t > 24.7 && t < 29.05), cheer: pulse(t, 29.1, 30.7, 0.15, 0.1) * (0.6 + 0.4 * Math.sin(osc * 14 + i * 2)), haul: carryH > 0 ? 0.6 : 0 },
      });
      h.setCarry(carryH);
      // Recruits are already taller in the constructor, so they grow less than the chief here.
      const helpFight = 1 + (1.40 - 1) * fightUp;
      h.scale.setScalar(HELP_S * helpFight * (t < 12.2 ? backOut(ramp(t, 11.96, 12.15)) || 0.01 : 1));
      hs.push(s);
    });

    this.red.visible = redOn && t < 5.85;
    if (redOn && t >= 5.7) puff.add(-11.9, 0.25, -15.8, 2.6, 0xffffff, 0.95 * ramp(t, 5.7, 5.9), 1.3);
    const redLie = smooth(ramp(t, 5.1, 5.25));
    this.placeWalker(this.red, redPath, t, { extra: { aim: pulse(t, 2, 4.5, 0.15, 0.1), gun: t > 1.95 && t < 4.55, lie: redLie } });

    /* ------------------------------------------------ bears ----------- */
    const b1Alive = t < 14.16;
    this.bear1.visible = b1Alive;
    const b1 = bear1Path.at(t);
    const rear1 = Math.max(pulse(t, 1.2, 1.4, 0.05, 0.06), pulse(t, 1.733, 1.967, 0.06, 0.07), pulse(t, 3.1, 3.4, 0.08, 0.08), pulse(t, 5.05, 5.4, 0.1, 0.1) * 0.5, pulse(t, 10.2, 10.55, 0.12, 0.15), pulse(t, 12.95, 13.5, 0.12, 0.15), pulse(t, 13.72, 14.28, 0.1, 0.08));
    const charge = pulse(t, 9.3, 9.75, 0.08, 0.1);
    this.bear1.position.set(b1.x, 0, b1.z);
    this.bear1.rotation.y = bear1Path.heading(t, 0.18);
    const b1g = (t >= 8.6 && t < 10.05) ? bear1Path.at(steppedClock(t, t >= 9.55 ? 2 : 1)) : b1;
    this.bear1.pose({ walk: b1g.dist * 1.5 + osc * 2 * rear1, amp: clamp(b1.moving / 3) + rear1 * 0.5, rear: rear1, roar: Math.max(rear1, charge) });
    // Frame 420 is this rear. The standing fight size stays; only this pulse comes down.
    // The fight camera looks down his chest, so the same rear reads narrow. Widen the body, not the height.
    const rearFit = smooth(ramp(t, 13.78, 13.95)) * (1 - smooth(ramp(t, 14.12, 14.28)));
    const rearS = 1 - 0.14 * rearFit;
    this.bear1.scale.set(rearS * (1 + 0.32 * rearFit), rearS, rearS);

    const b2On = t >= 16.3 && !covered && !endCard;
    const b2 = bear2Path.at(t);
    const balled = t >= 25.52 && t < 27.76;
    const dead2 = smooth(ramp(t, 28.6, 28.933));
    const deathFlash = pulse(t, 28.467, 28.62, 0.03, 0.05);
    this.bear2.visible = b2On;
    this.bear2.position.set(balled ? B2[0] : b2.x, 0, balled ? B2[1] : b2.z);
    this.bear2.rotation.y = balled ? 0.4 : bear2Path.heading(t, 0.18);
    const burnFrame = Math.round(t * 30) + 1;
    const burnStep = t >= 21.5 && t < 22.35 && burnFrame % 3 === (burnFrame < 663 ? 0 : 1) ? 0.28 : 0;
    const attack2 = t < 21.4
      ? 0.12 + 0.08 * Math.sin(osc * 9) + pulse(t, 18.3, 18.9, 0.15, 0.15) * 0.75 + pulse(t, 21.05, 21.4, 0.1, 0.1) * 0.5
      : burnStep + pulse(t, 21.7, 23.15, 0.45, 0.15) * 0.35;
    const curl = balled ? backOut(ramp(t, 25.52, 25.72)) : 0;
    this.bear2.pose({
      walk: b2.dist * 1.4 + osc * 3,
      amp: dead2 > 0 || balled ? 0 : clamp(b2.moving / 3) + (t < 21.4 ? 0.2 : 0),
      rear: dead2 > 0 || balled ? 0 : Math.max(0, attack2) + pulse(t, 24.55, 25.5, 0.15, 0.1),
      roar: dead2 > 0.2 ? 0 : 1,
      lie: dead2,
      curl,
    });
    // File 737 is the standing bear, before the rear at 24.55. Taller only while he stands there.
    const standTall = smooth(ramp(t, 24.22, 24.46)) * (1 - smooth(ramp(t, 24.55, 24.75)));
    this.bear2.scale.set(1, 1 + 0.6 * standTall, 1);
    const fur2 = this.bear2.userData.fur;
    fur2.emissive.setRGB(deathFlash * 2, deathFlash * 1.5, deathFlash * 0.4);
    fur2.emissiveIntensity = deathFlash > 0.15 ? 3 : 1;
    this.lightFlash.intensity = deathFlash * 80;
    this.lightFlash.position.set((balled ? B2[0] : b2.x) + 0.4, 2.4, (balled ? B2[1] : b2.z) + 1.6);
    const burnLit = b2On && t >= 21.45 && t < 23.7;
    this.lightBurn.intensity = burnLit ? 55 : 0;
    this.lightBurn.distance = 16;
    // South of the bear, toward the camera and the furnace, so the flank we see catches the fire.
    this.lightBurn.position.set(b2.x + 1.4, 3.4, b2.z + 2.8);
    this.ball.visible = false;
    this.shield.visible = b2On && balled && this.fxShield && !this.fxOff;
    if (balled && this.fxShield && !this.fxOff) {
      const k = backOut(ramp(t, 25.52, 25.72));
      this.ball.position.set(B2[0], 1.5, B2[1]);
      this.ball.scale.setScalar(0.4 + 0.6 * k);
      this.ball.rotation.set(osc * 0.6, osc * 0.4, 0);
      this.shield.position.copy(this.ball.position);
      // Sized so the pale aura matches the reference's on-screen area at the boss camera.
      this.shield.scale.setScalar(1.12);
      this.shield.material.uniforms.uOp.value = 0.92;
      this.fx.auraDisc(B2[0], 1.7, B2[1], 5.64);
      for (let i = 0; i < 10; i++) {
        const ph = (osc * 1.6 + i / 10) % 1;
        if (ph > 0.55) continue;
        const a = hash(i * 4 + Math.floor(osc * 1.5)) * Math.PI * 2;
        const b = (hash(i * 9) - 0.4) * 0.9;
        const dir = [Math.cos(a) * Math.cos(b), 0.15 + Math.sin(b) * 0.45, Math.sin(a) * Math.cos(b)];
        const p = [B2[0] + dir[0] * 2.4, 1.7 + dir[1] * 1.2, B2[1] + dir[2] * 2.4];
        const reach = (3.4 + hash(i * 2.2) * 2.2) * 0.69;
        const q = p.map((v, n) => v + dir[n] * reach * (0.45 + ph));
        this.fx.spark(p, q, i % 2 ? 0xfff4ea : 0xffb8d0);
      }
    }

    /* ------------------------------------------------ gunfire --------- */
    const shoot = (from, to, t0, period, seed, col = 0xffc060) => {
      const ph = (((t - t0) / period) % 1 + 1) % 1;
      const n = Math.floor((t - t0) / period);
      if (ph < 0.45) {
        const jx = (hash(n * 3.3 + seed) - 0.5) * 1.6;
        const jy = (hash(n * 5.7 + seed) - 0.5) * 1.2;
        const u0 = ph / 0.45;
        const a = [lerp(from[0], to[0] + jx, u0), lerp(from[1], to[1] + jy, u0), lerp(from[2], to[2], u0)];
        const u1 = Math.min(1, u0 + 0.25);
        const b = [lerp(from[0], to[0] + jx, u1), lerp(from[1], to[1] + jy, u1), lerp(from[2], to[2], u1)];
        glow.line(a, b, 5, 0.22, col, 0.7, 0.45);
        if (ph < 0.3) {
          const dx = to[0] - from[0];
          const dy = to[1] - from[1];
          const dz = to[2] - from[2];
          const len = Math.hypot(dx, dy, dz) || 1;
          this.fx.muzzle(from, [from[0] + dx / len * 1.45, from[1] + dy / len * 1.45, from[2] + dz / len * 1.45], 1 - ph / 0.3);
        }
      }
      if (ph > 0.4 && ph < 0.75) {
        const jx = (hash(n * 3.3 + seed) - 0.5) * 1.6;
        const jy = (hash(n * 5.7 + seed) - 0.5) * 1.2;
        glow.add(to[0] + jx, to[1] + jy, to[2], 3.0 * (1 - (ph - 0.4) / 0.35) + 0.8, 0xffa030, 0.95);
        glow.add(to[0] + jx, to[1] + jy, to[2], 1.2, 0xffffff, 0.9);
        for (let k = 0; k < 4; k++) {
          const q = (ph - 0.4) / 0.35;
          const an = hash(n * 2.1 + k * 3.7 + seed) * 6.28;
          glow.add(to[0] + jx + Math.cos(an) * q * 1.8, to[1] + jy + Math.sin(an) * q * 1.4 + 0.3, to[2], 0.3, 0xffd080, 1 - q);
        }
      }
    };
    const muzzle = (s, dir, scale = 1) => [s.x + Math.sin(dir) * 1.0 * scale, 1.3 * scale, s.z + Math.cos(dir) * 1.0 * scale];
    if (t > 2.1 && t < 4.4) {
      const r = redPath.at(t);
      const from = muzzle(r, redPath.heading(t), 1.23);
      shoot(from, [b1.x, 2.2, b1.z], 2.15, 0.7, 1);
      // Close-ups are unchanged. From frame 99 the pullback has shrunk the world-size flash
      // below the reference, so a camera-facing burst holds the on-screen size through frame 115.
      if (t >= 99 / 30 && t < 116 / 30) this.fx.hotFlash(from[0], from[1], from[2], this.camDist * 0.061);
    }
    if (t > 12.92 && t < 14.15) {
      shoot(muzzle(ms, mainPath.heading(t), MAIN_S), [b1.x, 2.2, b1.z], 12.92, 0.3, 2);
      hs.forEach((s, i) => shoot(muzzle(s, (i ? h2Path : h1Path).heading(t), HELP_S), [b1.x, 2.0, b1.z], 13 + i * 0.11, 0.33, 3 + i));
    }
    if (t > 24.9 && t < 25.5) {
      shoot(muzzle(ms, mainPath.heading(t), MAIN_S), [b2.x, 2.0, b2.z], 24.9, 0.3, 6);
      hs.forEach((s, i) => shoot(muzzle(s, (i ? h2Path : h1Path).heading(t), HELP_S), [b2.x, 2.0, b2.z], 24.96 + i * 0.1, 0.33, 7 + i));
    }
    if (t > 27.9 && t < 28.9) {
      shoot(muzzle(ms, mainPath.heading(t), MAIN_S), [b2.x, 1.2, b2.z], 27.9, 0.3, 9);
      hs.forEach((s, i) => shoot(muzzle(s, (i ? h2Path : h1Path).heading(t), HELP_S), [b2.x, 1.2, b2.z], 27.96 + i * 0.1, 0.33, 10 + i));
    }
    // sparks around the armoured bear while it claws the orange fence
    if (t > 16.4 && t < 21.4) {
      for (let i = 0; i < 6; i++) {
        const ph = (osc * 3 + i / 6) % 1;
        glow.add(b2.x + 2.4 + ph * 1.0, 1.6 + Math.sin(i * 2.1) * 0.9 + ph, b2.z - 0.3 + Math.cos(i * 1.3) * 1.2, 0.4, 0xff9a70, 1 - ph);
      }
    }

    // flare that sets the neighbour's fence alight
    // Frame 120 already shows a streak, so the first frame is part-way along, not a zero-length start.
    if (t >= 4 && t <= 4.16) {
      const from = [ms.x - 0.15, 1.85, ms.z - 0.15];
      const aim = Math.atan2(ms.z - RC[1], ms.x - RC[0]);
      const hit = this.redFence.pointAt(aim);
      const to = [hit[0], 1.45, hit[1]];
      const u = Math.max(0.72, ramp(t, 3.94, 4.1333));
      const head = from.map((v, k) => lerp(v, to[k], u));
      const tail = from.map((v, k) => lerp(v, to[k], Math.max(0, u - 0.78)));
      this.fx.beam(tail, head, 1, 0.45, 0.46);
      if (u > 0.92) glow.add(to[0], to[1], to[2], 2.2, 0xfff5d0, 1 - ramp(t, 4.1333, 4.16));
    }
    // tower bolts
    const towerTop = [T[0], 5.0, T[1]];
    const bolt = (t0, to, big = 1) => {
      const u = ramp(t, t0, t0 + 0.12);
      const fade = 1 - ramp(t, t0 + 0.1, t0 + 0.32);
      if (u <= 0 || fade <= 0) return;
      const head = towerTop.map((v, k) => lerp(v, to[k], u));
      glow.line(towerTop, head, 18, 0.6 * big, 0xffc890, fade * 0.85, 0.4);
      if (u >= 1) {
        glow.add(to[0], to[1], to[2], 5 * big * fade + 1, 0xffffff, fade);
        glow.add(to[0], to[1], to[2], 8 * big, 0xffd9a0, fade * 0.6);
      }
    };
    if (campOn) {
      bolt(27.55, [B2[0], 1.6, B2[1]], 1.5);
      for (const tb of [28.05, 28.3, 28.52, 28.72]) bolt(tb, [b2.x, 1.4, b2.z], 1.1);
    }
    // The hot mask crosses at frame 623 and stays through 638, which is the fire's brightness in the reference.
    if (t >= 623 / 30 && t < 639 / 30) {
      const fade = 1 - ramp(t, 21.24, 639 / 30);
      const u = Math.max(0.5, ramp(t, 623 / 30, 20.93));
      const from = [b2.x - 16, 2.2, b2.z + 1.8];
      const to = [b2.x - 0.5, 1.8, b2.z];
      const head = from.map((v, k) => lerp(v, to[k], u));
      this.fx.beam(from, head, fade, 2.95);
      glow.add(b2.x, 1.8, b2.z, 2.4, 0xfff6d0, fade * 0.7);
    }

    /* ------------------------------------------------ debris ---------- */
    this.updateSticks(t);
    this.updateMeat(t, b2);

    /* ------------------------------------------------ town ------------ */
    this.town.visible = townOn;
    this.town.children.forEach((ch, i) => {
      if (!ch.userData.baseScale) ch.userData.baseScale = ch.scale.clone();
      const show = i === 0 ? wallOn : i === 1 ? domeOn : cabinsOn;
      const k = i === 0 ? smooth(ramp(t, 31.2, 31.45)) : i === 1 ? smooth(ramp(t, 30.7333, 30.96)) : smooth(ramp(t, 30.84, 30.98));
      ch.visible = show && k > 0.02;
      const s = ch.userData.baseScale;
      const kk = Math.max(0.04, k);
      ch.scale.set(s.x * kk, s.y * kk, s.z * kk);
      if (ch.userData.winMat) ch.userData.winMat.color.setHex(0xfff0bc);
    });
    const groundK = smooth(ramp(t, 30.8333, 30.88));
    const townGround = groundK > 0.04 && !endCard;
    this.lightTown.intensity = endCard ? 0 : 40 * groundK;
    this.lightTown.decay = 1;
    if (wallOn) {
      for (let i = 0; i < 8; i++) {
        const a = -Math.PI / 2 + ((i + 0.5) / 8) * Math.PI * 2;
        const mx = Math.cos(a) * 21.6;
        const mz = Math.sin(a) * 21.6;
        glow.add(mx, 3.2, mz, 2.4, 0xffe0a0, 0.9);
        glow.add(mx, 4.8, mz, 1.6, 0xfff1c4, 0.75);
        const b = a + Math.PI / 8;
        glow.add(Math.cos(b) * 20.8, 1.8, Math.sin(b) * 20.8, 1.5, 0xffd090, 0.65);
      }
    }
    this.patchTown.visible = townGround;
    this.patchTown.scale.setScalar(20.5 * Math.max(groundK, 0.05));
    this.glowTown.visible = townGround;
    this.glowTown.scale.setScalar(13 * Math.max(groundK, 0.05));
    this.glowTown.material.opacity = 0.5 * groundK;
    this.trees.visible = !endCard;
    if (townOn) {
      // Steep on the zoom's loud frames, lighter while the camera is still moving,
      // heavy and steady on the quiet hold, then a tail through file 964.
      const k = kf(t, [
        [30.78, 0],
        [30.833, 0.14],
        [30.90, 0.62],
        [31.05, 0.62],
        [31.14, 0.40],
        [31.24, 0.76],
        [31.42, 0.76],
        [31.56, 0.48],
        [32.13, 0],
      ]);
      if (k > 0.02) this.fx.haze(-1.5, 4.2, -1.2, 60, 52, k);
    }
    // quick dust when the camp becomes the town
    const dust = pulse(t, 30.78, 31.05, 0.08, 0.05);
    if (dust > 0 && !townOn) {
      glow.add(F[0], 2, F[1], 12, 0xff8a30, dust * 0.35);
    }

    /* ------------------------------------------------ end card -------- */
    this.endSet.visible = endCard;
    this.patchEnd.visible = endCard && t > 33.8;
    if (endCard) {
      const g = easeOut(ramp(t, 33.84, 34.22));
      const pc = kf(t, [[33.84, [1.2, -2.0]], [34.22, [0, 0]]]);
      this.patchEnd.position.set(E[0] + pc[0], 0.024, E[1] + pc[1]);
      this.patchEnd.scale.set(Math.max(0.01, 12.9 * g), Math.max(0.01, 8.9 * g), 1);
      const walk = kf(t, [[33.0, -9], [34.1, 0]], easeOut);
      const dir = [0.83, -0.56];
      const gx = -7.7 + dir[0] * walk;
      const gz = 6.0 + dir[1] * walk;
      this.endGuy.position.set(gx, 0, gz);
      this.endGuy.rotation.y = Math.atan2(dir[0], dir[1]);
      this.endGuy.pose({ walk: walk * 3, amp: t < 34.1 ? 1 : 0, haul: 0.4 });
      this.trench.visible = t < 34.15;
      this.trench.scale.set(1, 1, 0.08);
      this.trench.position.set(gx - dir[0] * 1.1, 0, gz - dir[1] * 1.1);
      this.trench.rotation.y = Math.atan2(dir[0], dir[1]);
      // The disc's projected lip folds the wrong way on screen. The reference
      // snow edge is this bowl, so the overlay draws that and fills below it.
      const bowl = [[60, 561], [120, 590], [180, 630], [240, 648], [310, 656], [390, 658], [470, 650], [540, 628], [600, 590], [660, 561]];
      const rim = bowl.map(([x, y]) => [360 + (x - 360) * g, 560 + (y - 560) * g]);
      this.hud.setCliff(t > 33.9 ? rim : []);
      if (t < 34.1) {
        for (let i = 0; i < 8; i++) {
          const ph = (osc * 3 + i / 8) % 1;
          puff.add(E[0] + gx + dir[0] * (1 + ph * 2.5) + (hash(i) - 0.5), 0.6 + ph, E[1] + gz + dir[1] * (1 + ph * 2.5), 1 + ph * 1.5, 0xffffff, 0.8 * (1 - ph));
        }
      }
    }

    /* ------------------------------------------------ snow + hud ------ */
    this.snow.update(osc, this.camTarget.x, this.camTarget.z, Math.max(24, this.camDist * 0.75));
    this.updateHud(t, { ms, hs, b1, b2, balled });
    this.fx.end();
    glow.end();
    puff.end();
    hud.end_();
  }

  presentFx(renderer) {
    if (this.fxOff) return;
    presentEffects(renderer, this.scene, this.camera);
  }

  fenceFire(fence, front, vanish, t, { smoke = false, spikes = false, cover = false, ground = true, bulk = 1, smokeOpacity = 1, curtain = false, late = false } = {}) {
    const posts = fence.fire(front);
    const burnAt = fence.burnAt || 0;
    // Orange burn draws back to the breach. The far arc is thorns, not a second fire.
    // From frame 654 the near arc was about 95k pixels against 55k, so the floor comes in.
    const floor = late ? 0.14 : t >= 654 / 30 ? 0.36 : 0.38;
    const reach = curtain && (smoke || late) ? Math.max(floor, late ? floor : 1 - ramp(t, 647 / 30, 21.85)) : 1;
    posts.forEach(([x, z, flame, charred, r]) => {
      const a = Math.atan2(z - fence.cz, x - fence.cx);
      const d = Math.atan2(Math.sin(a - burnAt), Math.cos(a - burnAt));
      const u = Math.abs(d) / Math.PI;
      // Flames stay on the part the char has not covered. Charcoal and thorns take the near arc.
      // The curtain keeps a tongue at the breach after the post itself has charred, or the
      // fire mask would be the bare wood and then nothing.
      const showFlame = flame > 0.06 && (curtain ? u < reach : !(smoke && u < 0.55));
      const held = curtain && !showFlame && u < reach && front > 0.4;
      let fit = 1;
      if (curtain && late) fit = 0.55;
      else if (curtain && t >= 654 / 30) fit = 1.9 - ramp(t, 654 / 30, 672 / 30);
      if (showFlame) this.fx.flame(x, z, flame, r, t, curtain, fit);
      else if (held) this.fx.flame(x, z, 0.62, r, t, curtain, fit);
      const showSpike = spikes && (curtain ? u > reach * 0.5 : u < 0.92);
      if (showSpike) this.fx.spike(x, z, 0.9, r, a, curtain ? bulk * 0.48 : bulk);
      if (smoke && u < (curtain ? 0.8 : 0.62)) this.fx.smoke(x, z, 0.8, r, t, bulk, smokeOpacity, curtain ? 2.15 : 1.05, curtain ? 2.0 : 1);
      if (cover) {
        const op = cover === true ? 1 : cover;
        this.fx.bank(x, 1.35, z, 1.35, 2.5, op);
      }
      if (ground && vanish > 0.35 && charred > 0.25) this.fx.mist(x, z, vanish * (1 - vanish * 0.4), r);
    });
  }

  updateSticks(t) {
    const t0 = 14.12;
    const on = t >= t0 && t < 16.2;
    if (!on) {
      this.sticks.update(() => null);
      return;
    }
    const tau = t - t0;
    const flight = 0.62;
    const takers = [mainPath.at(t), h1Path.at(t), h2Path.at(t)];
    this.sticks.update((i) => {
      const gone = 15.08 + (i / 90) * 0.82;
      if (t > gone) return null;
      const a = hash(i * 1.7) * Math.PI * 2;
      const rr = 0.5 + Math.sqrt(hash(i * 3.1)) * 3.1;
      const lx = PILE[0] + Math.cos(a) * rr * 1.3;
      const lz = PILE[1] + Math.sin(a) * rr * 0.85;
      const u = clamp(tau / (flight * (0.8 + 0.2 * hash(i * 9))));
      let x = lerp(B1[0], lx, u);
      let z = lerp(B1[1] - 0.5, lz, u);
      const peak = 4.5 + hash(i * 5.3) * 3.2;
      let y = 1.5 * (1 - u) + peak * 4 * u * (1 - u) * (1 - u * 0.35) + 0.14;
      const spin = (1 - u) * 9;
      let s = clamp(tau / 0.08);
      // each stick hops to one of the collectors just before it is counted
      const v = clamp((t - (gone - 0.2)) / 0.2);
      if (v > 0) {
        const k = takers[i % 3];
        x = lerp(x, k.x, v);
        z = lerp(z, k.z - 0.5, v);
        y += Math.sin(v * Math.PI) * 2.2 + v * 1.4;
        s *= 1 - 0.4 * v;
      }
      return [x, y, z, hash(i * 2.2) * 6 + spin, hash(i * 4.4) * 6 + spin * 0.7, u < 1 ? spin * 0.5 : 0, s];
    });
  }

  updateMeat(t, b2) {
    const osc = this.osc;
    const t0 = 28.93;
    if (t < t0 || t > 30.55) {
      this.meat.update(() => null);
      return;
    }
    const tau = t - t0;
    const top = [F[0], 2.15, F[1]];
    // One ribbon: every chunk rides the same arc, staggered so they form a single stream.
    this.meat.update((i) => {
      if (i >= 18) return null;
      const leave = 28.95 + (i / 18) * 1.15;
      const rise = easeOut(clamp(tau / 0.35));
      const hx = b2.x;
      const hy = 1.15 + rise * 1.1;
      const hz = b2.z;
      const u = clamp((t - leave) / 0.55);
      if (u >= 1 || t < leave) return null;
      const e = easeIn(u) * 0.55 + u * 0.45;
      const midx = lerp(hx, top[0], 0.48);
      const midy = Math.max(hy, 1.2) + 2.05;
      const x = (1 - e) * (1 - e) * hx + 2 * e * (1 - e) * midx + e * e * top[0];
      const y = (1 - e) * (1 - e) * hy + 2 * e * (1 - e) * midy + e * e * top[1];
      const z = (1 - e) * (1 - e) * hz + 2 * e * (1 - e) * lerp(hz, top[2], 0.55) + e * e * top[2];
      const s = 0.85 * (1 - u * 0.25);
      return [x, y, z, 0.4 + i * 0.15, osc * 0.4, 0.2, s];
    });
  }

  updateHud(t, { ms, hs, b1, b2, balled }) {
    const osc = this.osc;
    const { hud } = this;
    const P = (x, y, z) => this.project(x, y, z);
    const endCard = t >= 33.0;
    const hudAlpha = 1;

    hud.setStatic({
      wood: t >= 7.7667 && !endCard ? kf(t, woodKeys, linear) : null,
      meat: t >= 28.9667 && !endCard ? kf(t, meatKeys, linear) : null,
      temp: kf(t, tempKeys, linear),
      gaugeColor: t > 31.1 ? '#16a0ff' : '#0c25f7',
      wm: { alpha: endCard ? 0 : 1, pos: t >= 16.6333 ? 1 : 0 },
      hudAlpha: endCard ? 0 : hudAlpha,
    });
    if (!endCard && t >= 7.7667 && t < 7.97) {
      const u = clamp((t - 7.7667) / 0.18);
      hud.wood.style.transform = `translateX(${(-46 * (1 - u)).toFixed(1)}px)`;
    } else hud.wood.style.transform = '';
    hud.setEnd(this.time);
    if (!endCard) hud.setCliff([]);
    if (endCard) return;

    const pop = (a, b) => {
      const o = pulse(t, a, b, 0.06, 0.08);
      return { opacity: o, scale: lerp(0.4, 1, backOut(ramp(t, a, a + 0.14))) };
    };
    const head = (s, h = 2.0) => P(s.x, h, s.z);

    /* emoji bubbles */
    if (this.main.visible) {
      const [x, y] = head(ms, 2.3);
      const bob = Math.sin(osc * 6) * 2;
      if (t > 1.233 && t < 1.733) hud.put(x, y - 46, spinner(osc), pop(1.233, 1.733));
      if (t > 1.8 && t < 2.4) hud.put(x, y - 44 + bob, BULB, pop(1.8, 2.4));
      if (t > 2.6 && t < 3.4) hud.put(x, y - 46 + bob, DEVIL, pop(2.6, 3.4));
      if (t > 5.5 && t < 6.667) hud.put(x, y - 46 + bob, STAR_O, pop(5.5, 6.667));
      if (t >= 6.733 && t < 7.267) hud.put(x, y - 46 + bob, STAR_GRIN, pop(6.733, 7.267));
      if (t > 8.8 && t < 10.033) hud.emoji(x + 14, y - 30 + bob, 'persevere', 94, pop(8.8, 10.033));
    }
    if (this.red.visible && t < 5.3) {
      const r = redPath.at(t);
      const [x, y] = head(r, 2.2);
      if (t < 0.4) hud.put(x + 6, y - 26, RAYS, { opacity: 1 - ramp(t, 0.3, 0.4) });
      if (t > 1.2 && t < 1.4) hud.emoji(x, y + 8, 'persevere', 74, pop(1.2, 1.4));
      if (t >= 1.4 && t < 1.8) hud.put(x, y + 8, ANGRY, pop(1.4, 1.8));
      if (t > 4.4 && t < 5.1) hud.emoji(x, y - 40, 'scream', 80, pop(4.4, 5.1));
    }

    /* health bars */
    if (this.bear1.visible) {
      const rearing = this.bear1.userData.tilt.rotation.x < -0.3;
      const [x, y] = P(b1.x, rearing ? 5.2 : 3.4, b1.z);
      if (t > 2.1 && t < 5.05) hud.hp(x, y, kf(t, [[2.1, 0.8], [2.9, 0.6], [3.7, 0.4], [5, 0.35]], linear), { opacity: pulse(t, 2.1, 5.05) });
      if (t > 12.88 && t < 14.22) hud.hp(x, y, kf(t, [[12.9, 0.62], [13.4, 0.4], [13.9, 0.12], [14.1, 0]], linear), { opacity: pulse(t, 12.88, 14.22) });
    }
    if (t >= 7.9 && t < 8.32) {
      const qx = kf(t, [[7.9, 348], [7.933, 360], [7.967, 382], [8.0, 383], [8.033, 384], [8.1, 387], [8.3, 384]], linear);
      const qy = kf(t, [[7.9, 148], [7.933, 144], [7.967, 138], [8.0, 128], [8.033, 126], [8.1, 132], [8.3, 132]], linear);
      const qs = kf(t, [[7.9, 0.45], [7.933, 0.6], [7.967, 0.95], [8.02, 1.08], [8.3, 1.08]], linear);
      hud.put(qx, qy, '<div class="qqq">???</div>', { opacity: 1, scale: qs });
    }
    if (t >= 16.5 && t < 29.05 && t < 31) {
      const up = balled ? 4.1 : 3.9;
      const [x, y] = P(b2.x, up, b2.z);
      let frac = 1;
      let o = 0;
      if (t < 23.4) {
        o = pulse(t, 16.5, 22.7);
        frac = 1;
      } else if (t >= 24.6 && !balled) {
        o = pulse(t, 24.6, 29.05);
        frac = kf(t, [[24.7, 0.95], [25.5, 0.8], [27.6, 0.62], [28.3, 0.3], [28.7, 0.08], [28.9, 0]], linear);
      }
      hud.hp(x, y, frac, { opacity: o });
    }

    /* loot popups */
    const plusBurst = (t0, t1, cx, cy, cz, n, spread) => {
      for (let i = 0; i < n; i++) {
        const ti = t0 + ((t1 - t0) * i) / n;
        const u = (t - ti) / 0.55;
        if (u < 0 || u > 1) continue;
        const [x, y] = P(cx + (hash(i * 3.3 + t0 - 0.1) - 0.5) * spread, cy + 0.6, cz + (hash(i * 7.1 + t0 - 0.1) - 0.5) * spread * 0.6);
        hud.plus100(x + 10, y - u * 46, { opacity: Math.min(1, u * 8, (1 - u) * 3), scale: lerp(0.7, 1, clamp(u * 5)), z: 3 });
      }
    };
    plusBurst(7.72, 8.7, RACK[0] + 0.6, 1.4, RACK[1], 13, 3.2);
    plusBurst(15.1, 16.05, PILE[0] + 0.6, 1.2, PILE[1] + 2.2, 14, 5.5);

    /* logs flying in an arc */
    const arc = (t0, t1, from, to, n, lift) => {
      for (let i = 0; i < n; i++) {
        const ti = t0 + ((t1 - t0 - 0.42) * i) / (n - 1);
        const u = (t - ti) / 0.42;
        if (u < 0 || u > 1) continue;
        const x = lerp(from[0], to[0], u);
        const z = lerp(from[2], to[2], u);
        const y = lerp(from[1], to[1], u) + Math.sin(u * Math.PI) * lift;
        const [sx, sy] = P(x, y, z);
        hud.log(sx, sy, 62, { opacity: Math.min(1, u * 6, (1 - u) * 6), rot: i * 40 + u * 120, z: 4 });
      }
    };
    arc(10.12, 11.22, [ms.x - 0.2, 2.8, ms.z - 0.4], [F[0], 0.8, F[1]], 18, 3.6);
    arc(18.78, 20.05, [ms.x, 3.4, ms.z], [T[0], 2.6, T[1]], 26, 3.4);
    arc(26.58, 27.5, [ms.x, 2.8, ms.z], [T[0], 5.2, T[1]], 18, 3.0);

    /* upgrade badge above the tower */
    if (t > 26.43 && t < 27.433) {
      const [x, y] = P(T[0], 6.0, T[1]);
      const fill = Math.round(ramp(t, 27.167, 27.433) * 100);
      const tail = fill > 85 ? '#4bff45' : '#fff';
      hud.put(x - 8, y + 13, `<div class="upg" style="background:linear-gradient(to top,#4bff45 ${fill}%,#fff ${fill}%)"><div class="logs">${LOG_SMALL}${LOG_SMALL}</div><i></i><s style="border-top-color:${tail}"></s></div>`, { opacity: 1, scale: lerp(0.4, 1, backOut(ramp(t, 26.43, 26.57))), z: 8 });
    }
    if (balled) {
      const [x, y] = P(B2[0], 1.7, B2[1]);
      hud.put(x, y, SHIELD, { opacity: 0.95, scale: 1.15, z: 6 });
    }

    /* comic text */
    if (t > 15.7667 && t < 16.5333) {
      // The reference comic grows across three frames. A one-frame slam reads as a cut.
      const sc = kf(t, [[15.8, 0.48], [15.8333, 0.64], [15.8667, 0.82], [15.9, 0.98], [15.9333, 1.12]], linear);
      const op = kf(t, [[15.8, 0.42], [15.8333, 0.55], [15.8667, 0.72], [15.9, 0.88], [15.9333, 1]], linear);
      const out = 1 - ramp(t, 16.4667, 16.5333);
      hud.put(515, 174 + Math.sin(osc * 40) * 2, AHHH, { opacity: op * (out > 0.04 ? 1 : 0), scale: sc * out, z: 5 });
    }
    if (t > 16.8 && t < 17.46) {
      const [x, y] = head(ms, 4.4);
      hud.put(x + 30, y - 20, '<div class="bang">!!</div>', { ...pop(16.8, 17.46), rot: 12 });
    }
    if (t >= 17.5 && t < 18.02 && hs.length) {
      const u = clamp((t - 17.4667) / 0.533);
      const gtext = u < 0.34 ? '@#¥#·' : u < 0.67 ? '@#¥#——' : '@#¥#——&@#';
      hud.put(248, 476, `<div class="say grawlix">${gtext}</div>`, { opacity: 1, scale: lerp(0.72, 1, backOut(ramp(t, 17.4667, 17.55))), z: 6 });
      const [x2, y2] = head(hs[0], 2.0);
      hud.put(x2 - 30, y2 + 4, '<div class="say sm">~~</div>', pop(17.6, 18.0));
      const [x3, y3] = head(hs[1], 2.0);
      hud.put(x3 + 10, y3 + 62, '<div class="say sm">·~·</div>', pop(17.7, 18.0));
    }
  }
}

function spinner(t) {
  const k = Math.floor(t * 14) % 10;
  let s = '<svg viewBox="-32 -32 64 64" width="86" height="86">';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * 360;
    const o = 0.12 + 0.88 * (((i - k + 10) % 10) / 9);
    s += `<rect x="-3" y="-28" width="6" height="13" rx="3" fill="#fff" stroke="#2c2c34" stroke-width="1.5" opacity="${o.toFixed(2)}" transform="rotate(${a})"/>`;
  }
  return s + '</svg>';
}

const BULB = `
<svg viewBox="-40 -44 80 88" width="80" height="88">
  <g stroke="#ffe23a" stroke-width="4.5" stroke-linecap="round">
    <path d="M0-40V-31M-27-28L-21-22M27-28L21-22M-36-4H-28M36-4H28M-30 18L-24 13M30 18L24 13"/>
  </g>
  <circle cx="0" cy="-5" r="19" fill="#ffe93b" stroke="#ffb400" stroke-width="2.5"/>
  <path d="M-9 11h18v10a9 7 0 0 1-18 0z" fill="#c9c9d2" stroke="#8d8d99" stroke-width="2"/>
  <path d="M-6 -2l6 8 6-8" fill="none" stroke="#ffb400" stroke-width="2.5" stroke-linecap="round"/>
  <circle cx="-7" cy="-12" r="5" fill="#fff8b8"/>
</svg>`;

const RAYS = `
<svg viewBox="-30 -30 60 40" width="62" height="42">
  <g stroke="#ffd21e" stroke-width="5.5" stroke-linecap="round">
    <path d="M-20 4L-25-12M-7 0L-9-20M7 0L10-20M20 4L27-10"/>
  </g>
</svg>`;

const LOG_SMALL = `<svg viewBox="0 0 64 64" width="30" height="30"><g transform="rotate(-24 32 32)"><rect x="9" y="18" width="40" height="28" rx="11" fill="#9a5426"/><ellipse cx="47.5" cy="32" rx="8.5" ry="13" fill="#f0cf6e"/></g></svg>`;
const SHIELD = `<svg viewBox="0 0 80 92" width="78" height="90"><path d="M40 4L72 16V42C72 64 58 80 40 88C22 80 8 64 8 42V16Z" fill="#f4e2a8" stroke="#fff" stroke-width="4"/><path d="M40 14L64 23V42C64 59 53 72 40 79C27 72 16 59 16 42V23Z" fill="#e8b84a" stroke="#fff6d8" stroke-width="2"/></svg>`;

const STAR = 'M0-11.5L2.6-3.6H11L4.2 1.2L6.8 9L0 4.6L-6.8 9L-4.2 1.2L-11-3.6H-2.6Z';
const FACE = (mouth) => `
<svg viewBox="-40 -40 80 80" width="86" height="86">
  <defs><radialGradient id="gst" cx="0.34" cy="0.3" r="0.72"><stop offset="0" stop-color="#ffe98a"/><stop offset="0.7" stop-color="#f5c518"/><stop offset="1" stop-color="#e09a10"/></radialGradient></defs>
  <circle r="34" fill="url(#gst)"/>
  <path d="${STAR}" fill="#f8e783" stroke="#daa528" stroke-width="1" transform="translate(-13 -4)"/>
  <path d="${STAR}" fill="#f8e783" stroke="#daa528" stroke-width="1" transform="translate(13 -4)"/>
  ${mouth}
</svg>`;
const STAR_O = FACE('<ellipse cx="0" cy="14" rx="7" ry="8" fill="#5a3a12"/>');
const STAR_GRIN = FACE('<path d="M-16 10 Q0 28 16 10 Q0 18 -16 10Z" fill="#5a3a12"/><path d="M-12 12 Q0 20 12 12" fill="#fff"/>');
const ANGRY = `
<svg viewBox="-36 -36 72 72" width="74" height="74">
  <defs><radialGradient id="gag" cx="0.35" cy="0.3" r="0.72"><stop offset="0" stop-color="#ffe56a"/><stop offset="1" stop-color="#e39b18"/></radialGradient></defs>
  <circle r="32" fill="url(#gag)"/>
  <path d="M-22 -12 L-14 -3 L-6 -11" fill="none" stroke="#5a3a12" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M22 -12 L14 -3 L6 -11" fill="none" stroke="#5a3a12" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M-12 8 Q-8 14 -4 9 T4 14 T12 8" fill="none" stroke="#5a3a12" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;
const DEVIL = `
<svg viewBox="-40 -48 80 90" width="88" height="98">
  <defs><radialGradient id="gdv" cx="0.35" cy="0.32" r="0.75"><stop offset="0" stop-color="#c83bff"/><stop offset="1" stop-color="#7a08c0"/></radialGradient></defs>
  <path d="M-18 -10 L-32 -42 L-8 -16 Z" fill="#5c0496"/>
  <path d="M18 -10 L32 -42 L8 -16 Z" fill="#5c0496"/>
  <circle r="28" fill="url(#gdv)"/>
  <ellipse cx="-11" cy="-2" rx="9" ry="6.5" fill="#c4ff20" transform="rotate(-18 -11 -2)"/>
  <ellipse cx="11" cy="-2" rx="9" ry="6.5" fill="#c4ff20" transform="rotate(18 11 -2)"/>
  <circle cx="-10" cy="-1" r="2.4" fill="#1a1020"/>
  <circle cx="12" cy="-1" r="2.4" fill="#1a1020"/>
  <path d="M-11 12 Q0 20 11 12" fill="none" stroke="#2a1030" stroke-width="3" stroke-linecap="round"/>
</svg>`;

const AHHH = `
<svg viewBox="0 0 300 200" width="295" height="198">
  <path d="M2 58 L145 14 L108 34 L292 2 L278 40 L150 44 L188 60 L4 66 Z" fill="#db0009" stroke="#141414" stroke-width="7" stroke-linejoin="round"/>
  <text x="8" y="150" transform="rotate(-8 80 132)" font-family="Lilita One, Impact, sans-serif" font-size="64" font-style="italic" font-weight="700" fill="#db0009" stroke="#141414" stroke-width="8" paint-order="stroke fill">AHHH</text>
  <text x="200" y="96" transform="rotate(18 220 84)" font-family="Lilita One, Impact, sans-serif" font-size="48" font-style="italic" font-weight="700" fill="#db0009" stroke="#141414" stroke-width="7" paint-order="stroke fill">!!</text>
  <path d="M248 102 L296 116 L168 198 L146 178 Z" fill="#db0009" stroke="#141414" stroke-width="7" stroke-linejoin="round"/>
</svg>`;
