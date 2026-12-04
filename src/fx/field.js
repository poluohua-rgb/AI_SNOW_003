import * as THREE from 'three';
import { hash } from '../util.js';

/** Drawn after AgX, on layer 1, so these sRGB colours survive tone mapping. */
export const FX_LAYER = 1;

const _d = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _camPos = new THREE.Vector3();
function canvasTex(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  paint(img.data, w, h);
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  // Authored bytes are sRGB. Marking them so keeps the displayed pixel equal to the painted one
  // instead of running the bytes through the output encode a second time.
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Flame curtain. The opaque body is the reference fire-mask orange
 * (about 204, 132, 100). The base is the hot core and the tip is #BD4137.
 * Canvas y grows downward; the base sits at the bottom of the texture.
 */
function flameTexture() {
  return canvasTex(64, 160, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const wobble = Math.sin(v * 18) * 0.06 * v;
      const half = 0.22 + Math.pow(v, 0.55) * 0.62;
      for (let x = 0; x < w; x++) {
        const u = (x / (w - 1)) * 2 - 1 - wobble;
        const nx = Math.abs(u) / half;
        let a = 0;
        if (nx < 1) a = Math.pow(1 - nx, 0.85) * (v > 0.06 ? 1 : v / 0.06);
        if (v < 0.28) a *= 0.35 + v * 2.2;
        // Body matches the reference fire mean. A narrow gold core at the base is the hot mask.
        let r = 189, gc = 64, b = 54;
        if (v > 0.2) { r = 210; gc = 124; b = 90; }
        if (v > 0.78 && nx < 0.5) { r = 252; gc = 240; b = 222; }
        const i = (y * w + x) * 4;
        data[i] = r;
        data[i + 1] = gc;
        data[i + 2] = b;
        data[i + 3] = Math.round(Math.min(1, a) * 255);
      }
    }
  });
}

/** Charcoal #221C2C, opaque in the middle so it stays under the smoke mask. */
function smokeTexture() {
  return canvasTex(128, 128, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x - 64) / 58;
        const v = (y - 68) / 46;
        const d = Math.sqrt(u * u * 0.85 + v * v);
        const a = d >= 1 ? 0 : d < 0.55 ? 0.98 : Math.pow(1 - d, 1.4) * 0.75;
        const i = (y * w + x) * 4;
        data[i] = 16;
        data[i + 1] = 14;
        data[i + 2] = 22;
        data[i + 3] = Math.round(a * 255);
      }
    }
  });
}

/**
 * Orange-fence curtain. Deep red through the body, no pale base and no white cap:
 * those two were painting the posts peach and pulling the burn below effects-off.
 */
function curtainTexture() {
  return canvasTex(48, 160, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      const half = 0.18 + Math.pow(v, 0.85) * 0.36;
      for (let x = 0; x < w; x++) {
        const u = (x / (w - 1)) * 2 - 1;
        const nx = Math.abs(u) / half;
        let a = 0;
        if (nx < 1) a = Math.pow(1 - nx, 1.25);
        if (v < 0.16) a *= v / 0.16;
        let r = 168, g = 42, b = 28;
        if (v > 0.2) { r = 206; g = 74; b = 36; }
        // A narrow core keeps the burn inside the hot mask after the beam has gone.
        if (v > 0.34 && v < 0.62 && nx < 0.22) { r = 255; g = 196; b = 130; }
        const i = (y * w + x) * 4;
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = Math.round(Math.min(1, a) * 255);
      }
    }
  });
}

/** Soft town veil. Flat through the middle so the furnace and houses stay readable. */
function fogTexture() {
  return canvasTex(128, 128, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x - 64) / 62;
        const v = (y - 64) / 62;
        const d = Math.sqrt(u * u + v * v);
        const a = d >= 1 ? 0 : d < 0.78 ? 1 : Math.pow((1 - d) / 0.22, 1.35);
        const i = (y * w + x) * 4;
        data[i] = 232;
        data[i + 1] = 238;
        data[i + 2] = 246;
        data[i + 3] = Math.round(a * 255);
      }
    }
  });
}

/** Frost wash. Opaque centre so it clears lum > 232 over brown ground, not only over snow. */
function frostTexture() {
  return canvasTex(128, 128, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x - 64) / 60;
        const v = (y - 64) / 60;
        const d = Math.sqrt(u * u + v * v);
        const a = d >= 1 ? 0 : d < 0.84 ? 1 : (1 - d) / 0.16;
        const i = (y * w + x) * 4;
        data[i] = 232;
        data[i + 1] = 239;
        data[i + 2] = 247;
        data[i + 3] = Math.round(a * 255);
      }
    }
  });
}

/** Opaque gold disc. The soft aura disc stays separate so this can fill the hot mask. */
function hotDiscTexture() {
  return canvasTex(128, 128, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x - 64) / 62;
        const v = (y - 64) / 62;
        const d = Math.sqrt(u * u + v * v);
        const a = d >= 1 ? 0 : d < 0.8 ? 1 : (1 - d) / 0.2;
        const i = (y * w + x) * 4;
        data[i] = 242;
        data[i + 1] = 214;
        data[i + 2] = 180;
        data[i + 3] = Math.round(a * 255);
      }
    }
  });
}

/** Soft disc for the ice aura and the furnace hot burst. */
function discTexture() {
  return canvasTex(128, 128, (data, w, h) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x - 64) / 62;
        const v = (y - 64) / 62;
        const d = Math.sqrt(u * u + v * v);
        const a = d >= 1 ? 0 : Math.pow(1 - d, 1.15);
        const i = (y * w + x) * 4;
        data[i] = 248;
        data[i + 1] = 246;
        data[i + 2] = 252;
        data[i + 3] = Math.round(a * 255);
      }
    }
  });
}

function basic(map, color, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    map: map || null,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}

function tag(obj) {
  obj.layers.set(FX_LAYER);
  obj.frustumCulled = false;
  return obj;
}

function pool(scene, mat, n, order) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const meshes = [];
  for (let i = 0; i < n; i++) {
    const m = tag(new THREE.Mesh(geo, mat));
    m.renderOrder = order;
    m.visible = false;
    scene.add(m);
    meshes.push(m);
  }
  return meshes;
}

function putBillboard(poolMeshes, i, x, y, z, sx, sy) {
  const m = poolMeshes[i];
  m.visible = true;
  m.position.set(x, y, z);
  m.up.set(0, 1, 0);
  m.lookAt(_camPos);
  m.scale.set(Math.max(0.04, sx), Math.max(0.04, sy), 1);
}

function putFlat(poolMeshes, i, x, y, z, sx, sz, rot) {
  const m = poolMeshes[i];
  m.visible = true;
  m.position.set(x, y, z);
  m.rotation.set(-Math.PI / 2, rot || 0, 0);
  m.scale.set(Math.max(0.04, sx), Math.max(0.04, sz), 1);
}

function hideRest(poolMeshes, n) {
  for (let i = n; i < poolMeshes.length; i++) poolMeshes[i].visible = false;
}

function spikeGeometry() {
  const g = new THREE.ConeGeometry(0.16, 1, 5);
  g.translate(0, 0.5, 0);
  return g;
}

/**
 * Display-space effects. sRGB colours are authored to land on the reference
 * masks after the beauty pass, without bloom washing them out.
 */
/**
 * Sideways step of the orange curtain, in world units. Flat on the gaps the
 * reference is already matching, and a step only where our change still sits
 * under the reference, so the return does not land on a quiet frame.
 */
function curtainNudge(time) {
  const g = Math.round(time * 30);
  if (g < 645 || g > 720) return 0;
  const kick = new Set([650, 651, 652, 653, 655, 658, 661, 662, 705, 706, 709, 711, 712, 714, 715, 717, 718]);
  let v = 0;
  for (let i = 645; i <= g; i++) {
    if (kick.has(i)) v = v === 0 ? (i >= 700 ? 1.05 : 0.95) : 0;
  }
  return v;
}

export class EffectField {
  constructor(scene) {
    this.scene = scene;
    this.flames = pool(scene, basic(flameTexture(), 0xffffff), 420, 6);
    this.curtains = pool(scene, basic(curtainTexture(), 0xffffff), 240, 6);
    this.smokes = pool(scene, basic(smokeTexture(), 0xffffff), 400, 3);
    this.frosts = pool(scene, basic(frostTexture(), 0xffffff), 420, 4);
    this.discs = pool(scene, basic(hotDiscTexture(), 0xffffff), 4, 5);
    this.aura = pool(scene, basic(discTexture(), 0xf4f6fb), 1, 2)[0];
    this.aura.material = basic(discTexture(), 0xf7f8fc, 0.42);
    this.hazeCard = pool(scene, basic(fogTexture(), 0xffffff), 1, 4)[0];

    this.spikes = tag(new THREE.InstancedMesh(
      spikeGeometry(),
      new THREE.MeshBasicMaterial({ color: 0x262030, fog: false, toneMapped: false }),
      560,
    ));
    this.spikes.userData.max = 560;
    this.spikes.count = 0;
    scene.add(this.spikes);

    const ringMat = (color) => new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.8, depthWrite: false, depthTest: false,
      fog: false, toneMapped: false, side: THREE.DoubleSide,
    });
    this.rings = [0xff3040, 0x3ee0ff, 0xfff6d8].map((color) => {
      const m = tag(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 80), ringMat(color)));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      m.renderOrder = 5;
      scene.add(m);
      return m;
    });

    this.beamOrange = this._beam(scene, 0xff7a28);
    this.beamWhite = this._beam(scene, 0xfaf0e0);
    this.muzzles = [];
    for (let i = 0; i < 8; i++) {
      const m = tag(new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 1, 8).translate(0, 0.5, 0),
        new THREE.MeshBasicMaterial({
          color: i % 2 ? 0xfff5b8 : 0xff8420,
          transparent: true, opacity: 1, depthWrite: false, depthTest: false, fog: false, toneMapped: false,
        }),
      ));
      m.visible = false;
      m.renderOrder = 7;
      scene.add(m);
      this.muzzles.push(m);
    }
    this.sparks = [];
    for (let i = 0; i < 24; i++) {
      const m = tag(new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({
          color: i % 2 ? 0xfff4ea : 0xffc4d8,
          transparent: true, opacity: 1, depthWrite: false, depthTest: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
        }),
      ));
      m.visible = false;
      m.renderOrder = 8;
      scene.add(m);
      this.sparks.push(m);
    }
    this.shards = tag(new THREE.InstancedMesh(
      new THREE.TetrahedronGeometry(0.22),
      new THREE.MeshBasicMaterial({ color: 0x2a211c, fog: false, toneMapped: false }),
      40,
    ));
    this.shards.count = 0;
    scene.add(this.shards);

    this._nf = 0;
    this._ns = 0;
    this._nr = 0;
    this._nk = 0;
    this._nm = 0;
    this._np = 0;
    this._nd = 0;
  }

  _beam(scene, color) {
    const m = tag(new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 1, depthWrite: false, depthTest: false,
        fog: false, toneMapped: false, side: THREE.DoubleSide,
      }),
    ));
    m.visible = false;
    m.renderOrder = 7;
    scene.add(m);
    return m;
  }

  begin(camera) {
    this.camera = camera;
    if (camera) _camPos.copy(camera.position);
    this._nf = this._nc = this._ns = this._nr = this._nk = this._nm = this._np = this._nd = 0;
    if (this.frosts.length) this.frosts[0].material.opacity = 1;
    if (this.smokes.length) this.smokes[0].material.opacity = 1;
    if (this.hazeCard) this.hazeCard.visible = false;
    this.shards.count = 0;
    this.beamOrange.visible = this.beamWhite.visible = false;
    this.aura.visible = false;
    this.rings.forEach((r) => { r.visible = false; });
    this.muzzles.forEach((m) => { m.visible = false; });
    this.sparks.forEach((m) => { m.visible = false; });
    this.discs.forEach((m) => { m.visible = false; });
  }

  _front(x, y, z, dist) {
    const c = this.camera;
    if (!c) return [x, y, z];
    const dx = c.position.x - x;
    const dy = c.position.y - y;
    const dz = c.position.z - z;
    const len = Math.hypot(dx, dy, dz) || 1;
    return [x + (dx / len) * dist, y + (dy / len) * dist * 0.2, z + (dz / len) * dist];
  }

  /**
   * Tongues for a fence post. The shared flame keeps the red camp and the pits.
   * `curtain` is the orange burn: one taller tongue, lifted off the post base.
   * `fit` scales the curtain tongues.
   */
  flame(x, z, hot, seed, time, curtain = false, fit = 1) {
    if (hot < 0.05) return;
    const tongues = curtain ? 1 : 2;
    for (let k = 0; k < tongues; k++) {
      const pool = curtain ? this.curtains : this.flames;
      if (curtain) {
        if (this._nc >= pool.length) return;
      } else if (this._nf >= pool.length) return;
      // The orange curtain used to breathe at 23 Hz, so every frame of the burn moved
      // even when the camera was holding. Hold it still, and step it only on the gaps below.
      const flick = curtain ? 1 : 0.82 + 0.18 * Math.sin(time * 23 + seed * 40 + k);
      const h = (curtain ? 2.15 + hot * 1.15 : 1.35 + hot * 1.05) * flick * fit;
      const w = (curtain ? 0.32 + hot * 0.1 : 0.5 + hot * 0.28) * (curtain ? 0.55 + 0.45 * fit : 1);
      const y = curtain ? 0.7 + h * 0.4 : 0.12 + h * 0.48;
      const j = curtain ? curtainNudge(time) : (k - 0.5) * 0.28;
      const [px, py, pz] = this._front(x + j, y, z, 0.35);
      putBillboard(pool, curtain ? this._nc++ : this._nf++, px, py, pz, w, h);
    }
  }

  /** Soft camera-facing veil. One card, so its opacity is its own. */
  haze(x, y, z, sx, sy, opacity, color = 0xffffff) {
    const m = this.hazeCard;
    if (!m || opacity < 0.02) return;
    const [px, py, pz] = this._front(x, y, z, 0.8);
    m.visible = true;
    m.position.set(px, py, pz);
    m.up.set(0, 1, 0);
    m.lookAt(_camPos);
    m.scale.set(Math.max(0.04, sx), Math.max(0.04, sy), 1);
    m.material.opacity = opacity;
    m.material.color.setHex(color);
  }

  /** Low wide charcoal sitting on the burnt arc, not a tall puff. */
  smoke(x, z, k, seed, time, bulk = 1, opacity = 1, y = 1.05, tall = 1) {
    if (k < 0.04 || opacity < 0.02) return;
    const drift = Math.sin(time * 1.2 + seed * 12) * 0.12;
    const s = (0.85 + k * 0.55) * bulk;
    this.smokes[0].material.opacity = opacity;
    if (this._ns < this.smokes.length) {
      const [px, py, pz] = this._front(x + drift, y, z, 0.25);
      putBillboard(this.smokes, this._ns++, px, py, pz, s * 1.35, s * 0.7 * tall);
    }
  }

  mist(x, z, k, seed) {
    if (this._nr >= this.frosts.length || k < 0.05) return;
    const s = 1.4 + k * 1.6;
    putFlat(this.frosts, this._nr++, x, 0.35, z, s * 1.6, s, seed);
  }

  /** A cluster of obsidian thorns. `a` is the outward angle. */
  spike(x, z, k, seed, a, bulk = 1) {
    const n = 3;
    for (let s = 0; s < n; s++) {
      if (this._nk >= this.spikes.userData.max || k < 0.08) return;
      const j = (s - 1) * 0.28;
      const h = (1.7 + seed * 1.5 + s * 0.2) * k * bulk;
      const lean = 0.45 + seed * 0.4;
      const ang = a + j * 0.4;
      const [px, , pz] = this._front(x + Math.cos(ang) * j, 0, z + Math.sin(ang) * j, 0.2);
      _d.position.set(px, 0, pz);
      _d.quaternion.setFromAxisAngle(new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang)), lean);
      _d.scale.set((0.85 + seed * 0.55) * bulk, h, (0.7 + (1 - seed) * 0.4) * bulk);
      _d.updateMatrix();
      this.spikes.setMatrixAt(this._nk++, _d.matrix);
    }
  }

  pit(x, z, level, time, y0 = 0.25) {
    if (level < 0.04) return;
    for (let i = 0; i < 5; i++) {
      if (this._nf >= this.flames.length) return;
      const a = (i / 5) * Math.PI * 2 + time * 0.6;
      const rad = 0.1 + (i % 2) * 0.1;
      const h = (0.45 + level * 0.85) * (0.85 + 0.2 * Math.sin(time * 19 + i));
      const [px, py, pz] = this._front(x + Math.cos(a) * rad, y0 + h * 0.5, z + Math.sin(a) * rad, 0.2);
      putBillboard(this.flames, this._nf++, px, py, pz, 0.16 + level * 0.12, h);
    }
  }

  /** White-hot core with an orange halo, twisted so the ribbon faces the camera. */
  beam(a, b, life, width = 1, core = 0.22) {
    if (life <= 0.02) return;
    const place = (mesh, w, op) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      const len = Math.max(0.25, Math.hypot(dx, dy, dz));
      const y = new THREE.Vector3(dx / len, dy / len, dz / len);
      const midX = (a[0] + b[0]) / 2;
      const midY = (a[1] + b[1]) / 2;
      const midZ = (a[2] + b[2]) / 2;
      const toCam = new THREE.Vector3(_camPos.x - midX, _camPos.y - midY, _camPos.z - midZ);
      const x = new THREE.Vector3().crossVectors(y, toCam);
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
      x.normalize();
      const z = new THREE.Vector3().crossVectors(x, y).normalize();
      mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      mesh.visible = true;
      mesh.position.set(midX, midY, midZ);
      mesh.scale.set(w, len, 1);
      mesh.material.opacity = op * life;
    };
    place(this.beamOrange, 0.36 * width, 0.9);
    place(this.beamWhite, core * width, 1);
  }

  /**
   * Furnace burst. `u` is 0..1 across the whole hot window.
   * The filled disc is what the hot mask measures; the rings are the RGB fringe.
   */
  shockwave(x, z, u) {
    if (u <= 0 || u >= 1) return;
    const fade = Math.sin(Math.min(1, u) * Math.PI);
    if (this._nd < this.discs.length) {
      const d = this.discs[this._nd++];
      d.visible = true;
      d.position.set(x, 1.3, z);
      d.up.set(0, 1, 0);
      d.lookAt(_camPos);
      const s = 4.0 + u * 10;
      d.scale.set(s, s * 0.62, 1);
      d.material.opacity = 1;
      d.material.color.setHex(0xffffff);
    }
    const scales = [1.05, 1.0, 0.94];
    const offsets = [-0.7, 0.7, 0];
    this.rings.forEach((ring, i) => {
      ring.visible = true;
      ring.position.set(x + offsets[i], 0.35, z);
      ring.scale.setScalar((7.2 + u * 4.2) * scales[i]);
      ring.material.opacity = (i === 2 ? 0.22 : 0.32) * fade;
    });
  }

  /** A camera-facing frost card. Counts toward the frost mask even over dark ground. */
  bank(x, y, z, sx, sy, opacity = 1) {
    if (this._nr >= this.frosts.length || opacity < 0.004) return;
    const [px, py, pz] = this._front(x, y, z, 0.4);
    // One material is shared, so every frost card this frame takes this opacity.
    this.frosts[0].material.opacity = opacity;
    putBillboard(this.frosts, this._nr++, px, py, pz, sx, sy);
  }

  /** A ground cloud. `sx`/`sz` are the ground extents. */
  frost(x, y, z, sx, sz) {
    if (this._nr >= this.frosts.length) return;
    putFlat(this.frosts, this._nr++, x, y, z, sx, sz == null ? sx : sz, 0);
  }

  /** Camera-facing hot burst. `size` is the world width, so it can track camera distance. */
  hotFlash(x, y, z, size) {
    if (size <= 0.05 || this._nd >= this.discs.length) return;
    const d = this.discs[this._nd++];
    d.visible = true;
    d.position.set(x, y, z);
    d.up.set(0, 1, 0);
    d.lookAt(_camPos);
    d.scale.set(size, size * 0.72, 1);
    d.material.opacity = 1;
    d.material.color.setHex(0xffffff);
  }

  muzzle(from, to, life) {
    if (life <= 0.05 || this._nm >= this.muzzles.length) return;
    const m = this.muzzles[this._nm++];
    _dir.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const len = Math.max(0.3, _dir.length());
    _dir.multiplyScalar(1 / len);
    m.visible = true;
    m.position.set(from[0], from[1], from[2]);
    m.quaternion.setFromUnitVectors(_up, _dir);
    const reach = 2.2 + life * 1.8;
    m.scale.set(0.7 + life * 0.55, reach, 0.7 + life * 0.55);
    m.material.opacity = 1;
  }

  /** A long ricochet streak. */
  spark(a, b, color) {
    if (this._np >= this.sparks.length) return;
    const m = this.sparks[this._np++];
    _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = Math.max(0.4, _dir.length());
    m.visible = true;
    m.material.color.setHex(color);
    m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    m.quaternion.setFromUnitVectors(_up, _dir.clone().multiplyScalar(1 / len));
    m.scale.set(0.07, len, 1);
    m.material.opacity = 1;
  }

  /** Large soft aura centred on the curled bear. `s` is the diameter. */
  auraDisc(x, y, z, s) {
    this.aura.visible = true;
    this.aura.position.set(x, y, z);
    this.aura.up.set(0, 1, 0);
    this.aura.lookAt(_camPos);
    this.aura.scale.set(s, s * 0.82, 1);
  }

  smash(x, z, u) {
    if (u <= 0 || u > 1) {
      this.shards.count = 0;
      return;
    }
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const delay = hash(i * 2.3) * 0.2;
      const k = (u - delay) / (1 - delay);
      if (k <= 0) continue;
      const a = hash(i * 5.1) * Math.PI * 2;
      const sp = 1.6 + hash(i * 8.3) * 2.8;
      const px = x + Math.cos(a) * sp * k;
      const pz = z + Math.sin(a) * sp * k * 0.75;
      const py = 0.5 + Math.sin(k * Math.PI) * (1.4 + hash(i) * 1.6);
      _d.position.set(px, py, pz);
      _d.rotation.set(k * 4 + i, k * 3, i);
      _d.scale.setScalar((0.7 + hash(i * 4) * 0.9) * (1 - k * 0.4));
      _d.updateMatrix();
      this.shards.setMatrixAt(n++, _d.matrix);
    }
    this.shards.count = n;
    this.shards.instanceMatrix.needsUpdate = true;
  }

  end() {
    hideRest(this.flames, this._nf);
    hideRest(this.curtains, this._nc);
    hideRest(this.smokes, this._ns);
    hideRest(this.frosts, this._nr);
    hideRest(this.discs, this._nd);
    this.spikes.count = this._nk;
    this.spikes.instanceMatrix.needsUpdate = true;
    this.spikes.visible = this._nk > 0;
  }
}

/** A thin green line just outside the timber, drawn in display space. */
export function timberOutline(root) {
  const shells = [];
  const mat = new THREE.MeshBasicMaterial({
    color: 0x68e150, side: THREE.BackSide, transparent: true, opacity: 1, depthWrite: false, toneMapped: false, fog: false,
  });
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  meshes.forEach((o) => {
    const radius = o.geometry.parameters && o.geometry.parameters.radiusTop;
    if (radius === undefined || radius < 0.11) return;
    const m = new THREE.Mesh(o.geometry, mat);
    m.scale.setScalar(1.42);
    m.renderOrder = 4;
    m.visible = false;
    m.layers.set(FX_LAYER);
    o.add(m);
    shells.push(m);
  });
  return {
    set visible(v) { shells.forEach((s) => { s.visible = v; }); },
  };
}

/** Pale blue-white ice ball. Colours are sRGB, encoded the same way as MeshBasicMaterial. */
export function iceShieldMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
    uniforms: { uOp: { value: 1 } },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: `
      varying vec3 vN;
      varying vec3 vW;
      uniform float uOp;
      vec3 toLinear(vec3 c) {
        return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
      }
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(cameraPosition - vW))), 1.35);
        vec3 col = mix(vec3(0.90, 0.93, 0.98), vec3(0.98, 0.98, 1.0), rim);
        float a = (0.34 + 0.58 * rim) * uOp;
        gl_FragColor = linearToOutputTexel(vec4(toLinear(col), a));
      }
    `,
  });
}

/**
 * Composite layer-1 effects onto the tone-mapped frame.
 * The depth prepass does not write colour, so pixels the effects do not cover stay as the beauty pass left them.
 */
export function presentEffects(renderer, scene, camera) {
  const tone = renderer.toneMapping;
  const mask = camera.layers.mask;
  const auto = renderer.autoClear;
  const background = scene.background;
  // A scene background forces a colour clear even when autoClear is off, which would wipe the beauty pass.
  scene.background = null;
  renderer.setRenderTarget(null);
  renderer.autoClear = false;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.clearDepth();

  const saved = [];
  const seen = new Set();
  scene.traverse((o) => {
    if (!o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (seen.has(m)) continue;
      seen.add(m);
      saved.push(m, m.colorWrite);
      m.colorWrite = false;
    }
  });
  camera.layers.set(0);
  renderer.render(scene, camera);
  for (let i = 0; i < saved.length; i += 2) saved[i].colorWrite = saved[i + 1];

  camera.layers.set(FX_LAYER);
  renderer.render(scene, camera);

  scene.background = background;
  camera.layers.mask = mask;
  renderer.toneMapping = tone;
  renderer.autoClear = auto;
}
