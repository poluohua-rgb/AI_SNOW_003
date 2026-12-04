import * as THREE from 'three';
import { hash, clamp, smooth } from '../util.js';
import { tex } from './textures.js';

export const PAL = {
  snow: 0xf1f5fb,
  brown: 0xbf8478,
  bark: 0x6e4a48,
  barkTop: 0xb48c80,
  blue: 0x2f62c4,
  red: 0xb23a4a,
  orange: 0xe08a3a,
  cream: 0xf3ead8,
  skin: 0xe9b99a,
  navy: 0x26406e,
  parka: 0x2f77b8,
  parkaRed: 0xc0343a,
  bear: 0xf4f5f7,
  bearGrey: 0xc4cbd6,
  wood: 0x8a5a3c,
  woodDark: 0x5c3528,
  plank: 0xa86a42,
  stone: 0x7c7480,
  metal: 0x55565f,
  roofBlue: 0x2c6ad6,
  roofGold: 0xe0a248,
  wall: 0x5a3c3a,
  stick: 0xe8b7a8,
  meat: 0xe2798c,
};

const mats = new Map();
export function lam(color, extra) {
  if (extra) return new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  if (!mats.has(color)) mats.set(color, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  return mats.get(color);
}
export function basic(color, extra = {}) {
  return new THREE.MeshBasicMaterial({ color, ...extra });
}

const tmats = new Map();
/**
 * Lambert material over a baked texture (adds <name>_n / <name>_e when the set has them).
 * Returns the flat-colour fallback when the set has no such texture.
 */
function texMat(name, { repeat = [1, 1], color = 0xffffff, normal = 0.6, fallback = color, shared = true, ...extra } = {}) {
  const key = shared ? `${name}|${repeat}|${color}|${normal}|${JSON.stringify(extra)}` : null;
  if (key && tmats.has(key)) return tmats.get(key);
  const map = tex(name, repeat);
  if (!map) return lam(fallback);
  const m = new THREE.MeshLambertMaterial({ color, map, ...extra });
  const n = tex(`${name}_n`, repeat);
  if (n) {
    m.normalMap = n;
    m.normalScale.set(normal, normal);
  }
  const e = tex(`${name}_e`, repeat);
  if (e) {
    m.emissiveMap = e;
    m.emissive.set(0xffffff);
  }
  if (key) tmats.set(key, m);
  return m;
}

/** Snow ground material; size is the plane's edge length in world units. */
const SNOW_LIFT = 0x2e3a50;
const FUR_LIFT = 0x807a76;
export function snowGroundMaterial(size = 1600) {
  const map = tex('snow', [size / 24, size / 24]);
  if (!map) return new THREE.MeshLambertMaterial({ color: PAL.snow });
  // Under the AgX baseline a lit white albedo tops out below the reference snow; a cool self-lift closes it.
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, map, emissive: SNOW_LIFT, emissiveMap: map });
  const n = tex('snow_n', [size / 24, size / 24]);
  if (n) {
    m.normalMap = n;
    m.normalScale.set(0.35, 0.35);
  }
  return m;
}

/** Packed-snow trench strip (u across, v along); length in world units. */
export function trenchMaterial(length = 40, color = 0xffffff) {
  const map = tex('trench', [1, length / 2]);
  return map ? new THREE.MeshBasicMaterial({ color, map }) : new THREE.MeshBasicMaterial({ color: 0x8fa9dc });
}

function M(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const G = (x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  return g;
};

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function radialTex(stops, size = 128) {
  return canvasTex(size, size, (g) => {
    const r = size / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    for (const [o, c] of stops) grd.addColorStop(o, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
  });
}

const softDisc = () =>
  radialTex([
    [0, 'rgba(255,255,255,1)'],
    [0.72, 'rgba(255,255,255,1)'],
    [0.9, 'rgba(255,255,255,0.55)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
let softDiscTex;

/** Soft-edged ground patch (thawed earth). Scale x/z to size it. */
export function makePatch(color = PAL.brown) {
  const dirt = tex('dirt_patch');
  let mat;
  if (dirt) {
    // The baked dirt already carries the brown; other colours tint relative to it.
    const c = new THREE.Color(color);
    const b = new THREE.Color(PAL.brown);
    mat = new THREE.MeshLambertMaterial({ color: new THREE.Color(c.r / b.r, c.g / b.g, c.b / b.b), map: dirt, transparent: true, depthWrite: false });
    mat.normalMap = tex('dirt_patch_n');
    mat.normalScale.set(0.5, 0.5);
  } else {
    softDiscTex ||= softDisc();
    mat = new THREE.MeshLambertMaterial({ color, map: softDiscTex, transparent: true, depthWrite: false });
  }
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 48), mat);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  m.renderOrder = 1;
  return m;
}

let glowTex;
export function glowTexture() {
  glowTex ||= radialTex([
    [0, 'rgba(255,255,255,1)'],
    [0.25, 'rgba(255,255,255,0.75)'],
    [0.6, 'rgba(255,255,255,0.22)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
  return glowTex;
}

/** Additive glow lying on the ground (firelight). */
export function makeGroundGlow(color = 0xff7a20) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({
      color,
      map: glowTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 2;
  return m;
}

/* ------------------------------------------------------------------ fence */

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export class Fence {
  /**
   * @param o.gap    {a, w} static opening (radians) or null
   * @param o.gate   {a, w} opening closed by two swinging halves or null
   */
  constructor({ cx, cz, r, band, gap = null, gates = [], seed = 1, postH = 1.15, spacing = 0.3 }) {
    Object.assign(this, { cx, cz, r, gap, gates });
    const n = Math.round((2 * Math.PI * r) / spacing);
    // Reference palisades: slim logs packed edge to edge, nearly level tops, a taller marker log every ~7.
    const stakes = band === PAL.orange;
    this.posts = [];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI + (i / n) * Math.PI * 2;
      if (gap && Math.abs(angDiff(a, gap.a)) < gap.w / 2) continue;
      const marker = !stakes && i % 7 === 3;
      this.posts.push({
        a,
        h: postH * (marker ? 1.13 : 0.96 + 0.08 * hash(seed * 31 + i)),
        r1: hash(seed * 57 + i * 3),
        r2: hash(seed * 91 + i * 7),
        r3: hash(seed * 13 + i * 11),
      });
    }
    const N = this.posts.length;
    const R = spacing * 0.52;
    const postGeo = stakes
      ? new THREE.LatheGeometry([0, 0.2, 0.4, 0.6, 0.8, 0.86, 0.93, 1].map((y, k, a) => new THREE.Vector2(k === a.length - 1 ? 0.002 : y <= 0.86 ? R * (1 - 0.06 * y) : R * 0.95 * ((1 - y) / 0.14), y)), 12)
      : new THREE.CylinderGeometry(R * 0.96, R, 1, 12).translate(0, 0.5, 0);
    const bandGeo = new THREE.CylinderGeometry(R * 1.03, R * 1.05, 1, 12, 1, true).translate(0, 0.5, 0);
    // Stakes wear a snow tip instead of an end-grain cap.
    const capGeo = stakes
      ? new THREE.ConeGeometry(R * 0.42, 0.075, 10).translate(0, -0.012 - 0.0375 + 0.002, 0)
      : new THREE.CylinderGeometry(R * 0.94, R * 0.94, 0.03, 12);
    const postMat = barkPostMaterial(stakes ? 'stake' : 'bark');
    this.post = new THREE.InstancedMesh(postGeo, postMat, N);
    this.band = new THREE.InstancedMesh(bandGeo, bandMaterial(band), N);
    const capMat = stakes
      ? texMat('snow', { fallback: 0xeef3fb })
      : postMat.map ? [texMat('bark', { repeat: [2, 0.05] }), texMat('endgrain'), texMat('endgrain')] : lam(PAL.barkTop);
    this.cap = new THREE.InstancedMesh(capGeo, capMat, N);
    this.group = new THREE.Group();
    for (const m of [this.post, this.band, this.cap]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
    // With the bark texture the instance colour only varies brightness; update() still darkens burnt posts,
    // which barkPostMaterial reads to switch to the charred texture.
    this.barkColors = this.posts.map((p) => new THREE.Color(postMat.map ? 0xffffff : PAL.bark).offsetHSL(0, 0, (p.r1 - 0.5) * 0.06));
    this.state = null;
    this.update({});
  }

  pointAt(a, rr = this.r) {
    return [this.cx + rr * Math.cos(a), this.cz + rr * Math.sin(a)];
  }

  /**
   * open: gate swing 0..1. burn: fire front progress 0..1 (from burnAt, both ways),
   * char: 0..1 how far burnt posts have turned into spikes, vanish: 0..1 spikes sinking away.
   */
  update({ open = [], burn = 0, burnAt = 0, vanish = 0, hidden = false, slide = null }) {
    const slideKey = slide ? `${slide.a.toFixed(3)}|${slide.w.toFixed(3)}|${slide.u.toFixed(3)}` : '';
    const key = `${open.map((o) => o.toFixed(3)).join(',')}|${burn.toFixed(3)}|${burnAt}|${vanish.toFixed(3)}|${hidden}|${slideKey}`;
    if (key === this.state) return;
    this.state = key;
    this.group.visible = !hidden;
    if (hidden) return;
    this.burn = burn;
    this.burnAt = burnAt;
    this.posts.forEach((p, i) => {
      let x = this.cx + this.r * Math.cos(p.a);
      let z = this.cz + this.r * Math.sin(p.a);
      // Opening gate: the posts slide along the facet from a two-deep bunch at the
      // west jamb to a single row. u = 0 is bunched, u = 1 is the closed ring.
      if (slide && slide.u < 0.999) {
        const d = angDiff(p.a, slide.a);
        if (Math.abs(d) < slide.w / 2) {
          const u = clamp(slide.u);
          const frac = d / slide.w;
          const packed = -0.5 + (frac + 0.5) * (0.16 + 0.84 * u);
          const peek = 1 - smooth(clamp((u - 0.35) / 0.4));
          const back = i % 2 === 0;
          // The inner log sits in and a little along the fence so both end-grains show.
          const ang = slide.a + packed * slide.w + (back ? 0.018 * peek : 0);
          const depth = peek * (back ? 0.38 : 0);
          const rr = this.r - depth;
          x = this.cx + rr * Math.cos(ang);
          z = this.cz + rr * Math.sin(ang);
        }
      }
      this.gates.forEach((gate, gi) => {
        const o = open[gi] || 0;
        if (o <= 0) return;
        const d = angDiff(p.a, gate.a);
        if (Math.abs(d) < gate.w / 2) {
          const side = d < 0 ? -1 : 1;
          const ha = gate.a + (side * gate.w) / 2;
          const hx = this.cx + this.r * Math.cos(ha);
          const hz = this.cz + this.r * Math.sin(ha);
          const phi = side * o * 1.35;
          const dx = x - hx;
          const dz = z - hz;
          x = hx + dx * Math.cos(phi) - dz * Math.sin(phi);
          z = hz + dx * Math.sin(phi) + dz * Math.cos(phi);
        }
      });
      const burnt = this.charAt(p, burn, burnAt);
      // A scale of exactly 0 on a leaned instance makes SwiftShader drop the whole frame to black.
      const sunk = clamp((vanish - p.r3 * 0.55) / 0.55);
      const sink = 1 - sunk * 0.96;
      if (burnt > 0) {
        const lean = burnt * (1.35 + 0.7 * p.r2);
        const dir = p.a + (p.r3 - 0.5) * 2.4;
        _e.set(Math.sin(dir) * lean, 0, -Math.cos(dir) * lean);
        _q.setFromEuler(_e);
        const w = 1 + burnt * (0.1 + 0.2 * p.r2);
        _s.set(w, Math.max(0.04, p.h * (1 + burnt * (p.r2 * 0.5 - 0.05)) * sink), w);
      } else {
        _q.identity();
        _s.set(1, p.h, 1);
      }
      _v.set(x, -sunk * (p.h + 0.6), z);
      _m4.compose(_v, _q, _s);
      this.post.setMatrixAt(i, _m4);
      _c.copy(this.barkColors[i]).lerp(_c2.set(0x15131a), burnt);
      this.post.setColorAt(i, _c);
      const hideTrim = burnt > 0.3 ? 0 : 1;
      _s.set(hideTrim, p.h * 0.36 * hideTrim, hideTrim);
      _v.set(x, p.h * 0.34, z);
      _m4.compose(_v, _q.identity(), _s);
      this.band.setMatrixAt(i, _m4);
      _s.set(hideTrim, hideTrim, hideTrim);
      _v.set(x, p.h + 0.012, z);
      _m4.compose(_v, _q, _s);
      this.cap.setMatrixAt(i, _m4);
    });
    this.post.instanceMatrix.needsUpdate = true;
    this.post.instanceColor.needsUpdate = true;
    this.band.instanceMatrix.needsUpdate = true;
    this.cap.instanceMatrix.needsUpdate = true;
  }

  /** 0..1 how charred a post is when the char front (0..1, spreading both ways from burnAt) has got this far. */
  charAt(p, burn, burnAt) {
    const u = Math.abs(angDiff(p.a, burnAt)) / Math.PI;
    return clamp((burn * 1.14 - u) / 0.12);
  }

  /** Per post: [x, z, flame 0..1, charred 0..1, random] for a fire front 0..1 that runs ahead of the char front. */
  fire(front) {
    const out = [];
    this.posts.forEach((p) => {
      const u = Math.abs(angDiff(p.a, this.burnAt)) / Math.PI;
      const lit = clamp((front * 1.1 - u) / 0.08);
      const charred = this.charAt(p, this.burn, this.burnAt);
      if (lit > 0) out.push([this.cx + this.r * Math.cos(p.a), this.cz + this.r * Math.sin(p.a), lit * (1 - charred), charred, p.r1]);
    });
    return out;
  }
}
const _c2 = new THREE.Color();

/**
 * Fence post material: bark, blending to charred spikes with glowing embers as Fence.update() darkens the
 * instance colour towards 0x15131a.
 */
function barkPostMaterial(name = 'bark') {
  const map = tex(name, [2, 1]);
  if (!map) return new THREE.MeshLambertMaterial({ flatShading: true });
  const m = new THREE.MeshLambertMaterial({ map, normalMap: tex(`${name}_n`, [2, 1]) });
  m.normalScale.set(0.6, 0.6);
  const charMap = tex('charred');
  const emberMap = tex('charred_e');
  if (!charMap || !emberMap) return m;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.charMap = { value: charMap };
    sh.uniforms.emberMap = { value: emberMap };
    sh.fragmentShader = `uniform sampler2D charMap;\nuniform sampler2D emberMap;\n${sh.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `float burnt = 0.0;
        #ifdef USE_COLOR
          burnt = smoothstep( 0.1, 0.9, 1.0 - dot( vColor.rgb, vec3( 0.3333 ) ) );
        #endif
        diffuseColor *= mix( texture2D( map, vMapUv ), texture2D( charMap, vMapUv * vec2( 0.5, 1.0 ) ), burnt );`,
      )
      .replace(
        '#include <color_fragment>',
        `#ifdef USE_COLOR
          diffuseColor.rgb *= mix( vColor.rgb, vec3( 1.0 ), burnt );
        #endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += texture2D( emberMap, vMapUv * vec2( 0.5, 1.0 ) ).rgb * burnt * 0.8;',
      );
  };
  m.customProgramCacheKey = () => 'barkPost';
  return m;
}

const BAND_TEX = { [PAL.blue]: 'band_blue', [PAL.red]: 'band_red', [PAL.orange]: 'band_orange' };
function bandMaterial(color) {
  if (BAND_TEX[color] && tex(BAND_TEX[color])) return texMat(BAND_TEX[color], { repeat: [2, 1] });
  return texMat('band', { repeat: [2, 1], color, fallback: color });
}

export function angDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* --------------------------------------------------------------- survivor */

/** Baked parka for the survivor colours the timeline uses; null keeps the flat colour. */
function coatVariant(color, beard) {
  if (color === PAL.parka) return beard ? 'chief' : 'recruit';
  return { [PAL.parkaRed]: 'red', 0xd2452f: 'orange', 0xb9895e: 'end' }[color] || null;
}

export function makeSurvivor({ color = PAL.parka, scale = 1, beard = false, legs = PAL.navy } = {}) {
  const root = G();
  const body = G();
  root.add(body);
  const variant = coatVariant(color, beard);
  const coat = variant ? texMat(`parka_${variant}`) : lam(color);
  const sleeve = variant && tex(`parka_${variant}_sleeve`) ? texMat(`parka_${variant}_sleeve`) : coat;
  const fur = texMat('fur_trim', { repeat: [2, 1], fallback: PAL.cream });
  const dark = lam(0x2b2b36);
  const legMat = lam(legs);
  const leather = texMat('leather', { repeat: [4, 1], fallback: 0x894433 });
  const recruit = variant === 'recruit';
  const harness = variant === 'chief' || variant === 'red';
  const bearded = beard || variant === 'red';
  const mitten = lam({ chief: 0x473035, red: 0x51353a, recruit: 0xd6cccd }[variant] ?? 0x2b2b36);

  // Proportions from the reference (scale 1 is the chief): ~2 m tall, legs ~30 %, hood + head ~32 %,
  // parka about a third of the height wide.
  const mkLeg = (x) => {
    const g = G(x, 0.6, 0);
    g.add(M(new THREE.CylinderGeometry(0.125, 0.115, 0.44, 8), legMat, 0, -0.22, 0));
    g.add(M(new THREE.BoxGeometry(0.21, 0.15, 0.32), lam(0x3b2b2e), 0, -0.525, 0.05));
    body.add(g);
    return g;
  };
  const legL = mkLeg(-0.15);
  const legR = mkLeg(0.15);

  const torso = G(0, 0.55, 0);
  body.add(torso);
  torso.add(M(new THREE.CylinderGeometry(0.33, 0.4, 0.8, 12), coat, 0, 0.4, 0));
  torso.add(M(new THREE.CylinderGeometry(0.425, 0.425, 0.13, 12), fur, 0, 0.04, 0));
  torso.add(M(new THREE.BoxGeometry(0.11, 0.66, 0.05), fur, 0, 0.42, 0.36));
  torso.add(M(new THREE.CylinderGeometry(0.375, 0.385, 0.08, 12), leather, 0, 0.33, 0));
  if (recruit) {
    // ammunition pouches on the belt
    const pouchGeo = new THREE.BoxGeometry(0.13, 0.12, 0.08);
    for (const a of [-0.5, 0.5]) {
      const p = M(pouchGeo, leather, Math.sin(a) * 0.39, 0.29, Math.cos(a) * 0.39);
      p.rotation.y = a;
      torso.add(p);
    }
  }
  if (harness) {
    // Cross-chest harness: two tilted open bands read as an X on the chest and on the back.
    const bandGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.075, 16, 1, true);
    for (const z of [-0.6, 0.6]) {
      const b = M(bandGeo, leather, 0, 0.5, 0);
      b.rotation.z = z;
      torso.add(b);
    }
    const pouch = new THREE.BoxGeometry(0.15, 0.14, 0.09);
    for (const [x, zz, ry] of [[-0.2, 0.31, -0.55], [0.2, 0.31, 0.55], [0, -0.39, 0]]) {
      const p = M(pouch, leather, x, 0.27, zz);
      p.rotation.y = ry;
      torso.add(p);
    }
  }

  const mkArm = (x) => {
    const g = G(x, 0.7, 0);
    g.add(M(new THREE.CylinderGeometry(0.125, 0.115, 0.48, 8), sleeve, 0, -0.24, 0));
    g.add(M(new THREE.CylinderGeometry(0.145, 0.145, 0.1, 8), fur, 0, -0.45, 0));
    g.add(M(new THREE.SphereGeometry(0.115, 8, 6), mitten, 0, -0.56, 0));
    torso.add(g);
    return g;
  };
  const armL = mkArm(-0.42);
  const armR = mkArm(0.42);

  const head = G(0, 0.99, 0);
  torso.add(head);
  head.add(M(new THREE.SphereGeometry(0.24, 12, 9), texMat(beard ? 'face_beard' : 'face', { fallback: PAL.skin }), 0, 0, 0.03));
  if (recruit) {
    // Knit cap over the crown and back of the head, and a pale fur collar on the shoulders instead of a hood.
    const cap = M(new THREE.SphereGeometry(0.275, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), texMat('knit', { repeat: [1, 1], fallback: 0x385689 }), 0, 0.02, -0.01);
    cap.rotation.x = -0.42;
    head.add(cap);
    const collar = M(new THREE.TorusGeometry(0.27, 0.09, 8, 18), fur, 0, -0.26, 0);
    collar.rotation.x = Math.PI / 2;
    head.add(collar);
  } else {
    head.add(M(new THREE.SphereGeometry(0.34, 12, 9), sleeve, 0, 0.04, -0.08));
    head.add(M(new THREE.TorusGeometry(0.27, 0.105, 8, 18), fur, 0, 0.02, 0.1));
  }
  if (bearded) {
    const b = M(new THREE.SphereGeometry(0.2, 10, 7), fur, 0, -0.16, 0.2);
    b.scale.set(1.1, 0.95, 0.8);
    head.add(b);
    for (const x of [-1, 1]) {
      const m = M(new THREE.SphereGeometry(0.075, 8, 6), fur, x * 0.07, -0.05, 0.27);
      m.scale.set(1.5, 0.6, 0.7);
      m.rotation.z = x * 0.35;
      head.add(m);
      const brow = M(new THREE.BoxGeometry(0.1, 0.035, 0.04), lam(0x6b4a3e), x * 0.088, 0.095, 0.235);
      brow.rotation.z = -x * 0.2;
      head.add(brow);
    }
  }
  for (const x of [-0.086, 0.086]) {
    const eye = M(new THREE.SphereGeometry(0.029, 6, 5), dark, x, 0.038, 0.255);
    eye.castShadow = false;
    head.add(eye);
  }

  // Rifle held along the right arm.
  const rifle = G(0, -0.6, 0);
  rifle.add(M(new THREE.CylinderGeometry(0.03, 0.035, 1.15, 6), texMat('dark_iron', { repeat: [0.25, 1], fallback: 0x2a2226 }), 0, -0.4, 0));
  rifle.add(M(new THREE.BoxGeometry(0.09, 0.4, 0.12), texMat('planks', { color: 0xa06a4a, repeat: [0.3, 0.5], fallback: PAL.woodDark }), 0, 0.05, -0.02));
  rifle.add(M(new THREE.BoxGeometry(0.1, 0.05, 0.08), texMat('dark_iron', { repeat: [0.2, 0.2], fallback: 0x2a2226 }), 0, -0.18, -0.01));
  // leather sling from the stock to the barrel band
  const sling = M(new THREE.BoxGeometry(0.03, 0.62, 0.012), leather, 0, -0.16, -0.075);
  sling.rotation.x = -0.08;
  rifle.add(sling);
  rifle.visible = false;
  armR.add(rifle);

  // Stack of planks carried on the back.
  const stack = G(0, 0.2, -0.5);
  stack.rotation.x = -0.12;
  torso.add(stack);
  const planks = [];
  const PLANK = 0.16;
  const plankGeo = new THREE.BoxGeometry(0.66, 0.14, 0.26);
  const plankMat = lam(PAL.plank);
  const plankMat2 = lam(0x8f5636);
  for (let i = 0; i < 20; i++) {
    const p = M(plankGeo, i % 2 ? plankMat : plankMat2, (hash(i * 3.1) - 0.5) * 0.08, 0.08 + i * PLANK, 0);
    p.rotation.y = (hash(i * 7.7) - 0.5) * 0.12;
    p.visible = false;
    stack.add(p);
    planks.push(p);
  }
  const rails = [-0.25, 0.25].map((x) => {
    const r = M(new THREE.BoxGeometry(0.07, 1, 0.07), lam(PAL.woodDark), x, 0, 0.15);
    r.visible = false;
    stack.add(r);
    return r;
  });

  // Reference f0420 riflemen: recruits are taller and slimmer than the chief, with smaller heads.
  if (recruit) {
    body.scale.set(1.0, 1.16, 1.0);
    const hk = 0.84;
    for (const c of head.children) {
      c.position.multiplyScalar(hk);
      c.scale.multiplyScalar(hk);
      c.position.y /= 1.16 / 1.04;
      c.scale.y /= 1.16 / 1.04;
    }
  } else body.scale.set(1.06, 1.04, 1.06);
  root.scale.setScalar(scale);
  const parts = { body, torso, legL, legR, armL, armR, head, rifle, stack, planks, rails };
  root.userData = parts;

  root.setCarry = (n) => {
    const k = Math.round(clamp(n, 0, planks.length));
    planks.forEach((p, i) => (p.visible = i < k));
    rails.forEach((r) => {
      r.visible = k > 0;
      r.scale.y = Math.max(0.01, k * PLANK);
      r.position.y = k * PLANK * 0.5;
    });
  };

  /**
   * walk: gait phase (radians), amp: gait strength 0..1, aim: rifle raised 0..1,
   * cheer: arms up 0..1, lie: fallen on the back 0..1, haul: leaning forward under a load 0..1.
   */
  root.pose = ({ walk = 0, amp = 0, aim = 0, cheer = 0, lie = 0, haul = 0, gun = false } = {}) => {
    const s = Math.sin(walk) * amp;
    legL.rotation.x = s * 0.8;
    legR.rotation.x = -s * 0.8;
    let aL = -s * 0.7;
    let aR = s * 0.7;
    aL = aL * (1 - aim) + -1.2 * aim;
    aR = aR * (1 - aim) + -1.5 * aim;
    aL = aL * (1 - cheer) + -2.7 * cheer;
    aR = aR * (1 - cheer) + -2.7 * cheer;
    const push = clamp((haul - 0.7) / 0.3);
    aL = aL * (1 - push) - 1.05 * push;
    aR = aR * (1 - push) - 1.05 * push;
    armL.rotation.x = aL;
    armR.rotation.x = aR;
    armL.rotation.z = -0.15 - aim * 0.5 + cheer * 0.35;
    armR.rotation.z = 0.15 - cheer * 0.35;
    rifle.visible = gun;
    body.position.y = Math.abs(Math.cos(walk)) * 0.06 * amp + lie * 0.25 - haul * 0.04;
    body.rotation.x = haul * 0.4 - lie * (Math.PI / 2);
    torso.rotation.z = s * 0.06;
  };
  root.pose();
  return root;
}

/* ------------------------------------------------------------------- bear */

function scaleTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#c9cfd9';
    g.fillRect(0, 0, w, h);
    const R = 22;
    for (let row = -1; row < h / (R * 0.8) + 1; row++) {
      for (let col = -1; col < w / (R * 1.6) + 1; col++) {
        const x = col * R * 1.6 + (row % 2 ? R * 0.8 : 0);
        const y = row * R * 0.8;
        const grd = g.createLinearGradient(0, y - R, 0, y + R);
        grd.addColorStop(0, '#eef1f6');
        grd.addColorStop(1, '#a9b1c0');
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, R, 0, Math.PI);
        g.fill();
        g.strokeStyle = '#8f98a8';
        g.lineWidth = 2.5;
        g.stroke();
      }
    }
  });
}

export function makeBear({ armored = false, scale = 0.8 } = {}) {
  const root = G();
  const inner = G();
  root.add(inner);
  // Reference: white bear length:height ~1.45 and about two thirds as wide as tall from the front;
  // the armoured bear is longer and lower (w:h ~1.9 crouched).
  const k = armored ? 1 : 1.12;
  inner.scale.set(scale * k * (armored ? 1.0 : 0.92), scale * k * 1.04, scale * k * (armored ? 0.82 : 0.72));
  let fur;
  const baked = tex(armored ? 'bear_scales' : 'bear_fur', [2, 1]);
  if (baked) {
    fur = new THREE.MeshLambertMaterial({ color: 0xffffff, map: baked, emissive: armored ? 0x000000 : FUR_LIFT, emissiveMap: baked });
    fur.normalMap = tex(armored ? 'bear_scales_n' : 'bear_fur_n', [2, 1]);
    fur.normalScale.set(armored ? 0.7 : 0.3, armored ? 0.7 : 0.3);
  } else if (armored) {
    const t = scaleTexture();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 3);
    fur = new THREE.MeshLambertMaterial({ color: 0xffffff, map: t });
  } else {
    fur = new THREE.MeshLambertMaterial({ color: PAL.bear });
  }
  const dark = lam(0x22222a);
  // Armoured bear: scales on back and flanks only; legs, head and snout are smooth cool-grey fur.
  const soft = armored && baked ? texMat('bear_belly', { repeat: [2, 2], fallback: 0x9aa3ba }) : fur;
  const legGeo = new THREE.CylinderGeometry(armored ? 0.48 : 0.44, armored ? 0.42 : 0.38, 1.3, 8).translate(0, -0.65, 0);

  const hind = [-0.62, 0.62].map((x) => {
    const l = M(legGeo, soft, x, 1.3, -1.15);
    inner.add(l);
    return l;
  });

  const tilt = G(0, 1.3, -1.1);
  inner.add(tilt);
  // Reference f0240/f0420/f0736: a long smooth body carried high on thick legs (belly at about 40 % of the
  // shoulder height) and a small head; the armoured bear is broader and taller through the chest.
  const T = armored ? { w: 1.24, h: 1.12, y: 0.5 } : { w: 1.08, h: 0.9, y: 0.56 };
  const torso = M(new THREE.SphereGeometry(1, 12, 9), fur, 0, T.y, 1.2);
  torso.scale.set(T.w, T.h, 1.95);
  tilt.add(torso);
  const hump = M(new THREE.SphereGeometry(0.88, 10, 8), fur, 0, T.y + 0.3, 2.0);
  hump.scale.set(T.w * 0.92, armored ? 1.05 : 0.9, 1);
  tilt.add(hump);
  const rump = M(new THREE.SphereGeometry(0.95, 10, 8), fur, 0, T.y, 0.0);
  rump.scale.set(T.w * 0.95, T.h * 0.95, 1);
  tilt.add(rump);
  const tail = M(new THREE.SphereGeometry(0.2, 6, 5), soft, 0, T.y + 0.3, -0.9);
  tilt.add(tail);

  const head = G(0, 0.62, 3.0);
  tilt.add(head);
  const hs = G(0, armored ? -0.12 : -0.02, 0.05);
  hs.scale.setScalar(armored ? 0.78 : 0.8);
  head.add(hs);
  const skull = M(new THREE.SphereGeometry(0.54, 14, 10), soft, 0, 0, 0.1);
  skull.scale.set(0.92, 0.86, 1.2);
  hs.add(skull);
  const snout = M(new THREE.CylinderGeometry(0.2, 0.32, 0.8, 10), soft, 0, -0.14, 0.86);
  snout.rotation.x = Math.PI / 2;
  hs.add(snout);
  hs.add(M(new THREE.SphereGeometry(0.11, 8, 6), dark, 0, -0.1, 1.27));
  for (const x of [-0.34, 0.34]) {
    const ear = M(new THREE.SphereGeometry(0.1, 8, 6), soft, x, 0.38, -0.06);
    ear.scale.set(1, 0.85, 0.6);
    hs.add(ear);
    const eye = M(new THREE.SphereGeometry(0.05, 6, 5), dark, x * 0.6, 0.14, 0.6);
    eye.castShadow = false;
    hs.add(eye);
  }
  if (armored) {
    // Spine ridge sitting on the torso / rump / hump surfaces.
    const top = (z) => Math.max(
      T.y + T.h * Math.sqrt(Math.max(0, 1 - ((z - 1.2) / 1.95) ** 2)),
      T.y + T.h * 0.95 * Math.sqrt(Math.max(0, 1 - (z / 0.95) ** 2)),
      T.y + 0.3 + 1.05 * Math.sqrt(Math.max(0, 0.88 ** 2 - (z - 2.0) ** 2)),
    );
    for (let i = 0; i < 7; i++) {
      const z = -0.7 + i * 0.36;
      const spike = M(new THREE.ConeGeometry(0.15, 0.34, 6), fur, 0, top(z) + 0.08, z);
      spike.rotation.x = -0.5;
      tilt.add(spike);
    }
  }
  const jaw = M(new THREE.BoxGeometry(0.32, 0.1, 0.55), lam(0x7a2a2a), 0, -0.36, 0.95);
  jaw.visible = false;
  hs.add(jaw);

  const front = [-0.64, 0.64].map((x) => {
    const l = M(legGeo, soft, x, 0.05, 2.25);
    tilt.add(l);
    return l;
  });

  root.userData = { inner, tilt, head, hind, front, jaw, fur };

  /** walk: gait phase, amp 0..1, rear: standing on hind legs 0..1, roar: 0..1, lie: collapsed on its side 0..1, curl: tucked into a ball 0..1 */
  root.pose = ({ walk = 0, amp = 0, rear = 0, roar = 0, lie = 0, curl = 0 } = {}) => {
    const s = Math.sin(walk) * amp;
    const c = Math.cos(walk) * amp;
    const up = rear * (1 - lie) * (1 - curl);
    hind[0].rotation.x = s * 0.55 + up * 0.15 + curl * 0.9;
    hind[1].rotation.x = -s * 0.55 + up * 0.15 + curl * 0.9;
    // Rearing presents the chest. Fold the forelegs up against it and shorten them
    // a little; a full fold turned the bear into a column.
    front[0].rotation.x = -s * 0.55 * (1 - up) + up * 1.55 - curl * 1.3;
    front[1].rotation.x = s * 0.55 * (1 - up) + up * 1.55 - curl * 1.3;
    front[0].rotation.z = up * 0.28;
    front[1].rotation.z = -up * 0.28;
    const shortLeg = 1 - up * 0.2;
    front[0].scale.set(1 + up * 0.12, shortLeg, 1 + up * 0.1);
    front[1].scale.set(1 + up * 0.12, shortLeg, 1 + up * 0.1);
    tilt.rotation.x = -up * 1.05 + curl * 0.65 + c * 0.03;
    head.rotation.x = up * 0.5 - roar * 0.35 * (1 - lie) - curl * 0.7 + s * 0.05;
    head.rotation.y = Math.sin(walk * 0.5) * 0.12 * amp * (1 - lie);
    jaw.visible = roar > 0.3 && lie < 0.5;
    jaw.rotation.x = roar * 0.5;
    inner.position.y = Math.abs(c) * 0.06 + lie * 0.55 * scale + curl * 0.15 * scale - (armored ? 0.72 : 0.42) * scale * (1 - 0.5 * up);
    inner.rotation.z = lie * 1.6;
    inner.rotation.y = lie * 0.35;
  };
  root.pose();
  return root;
}

/* ----------------------------------------------------------------- props */

export function makeCampfire() {
  const g = G();
  const stone = texMat('stones', { color: 0xc8c0c6, fallback: 0x6c5c62 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const s = M(new THREE.DodecahedronGeometry(0.2 + hash(i) * 0.06, 0), stone, Math.cos(a) * 0.86, 0.08, Math.sin(a) * 0.86);
    s.rotation.set(hash(i * 3) * 3, hash(i * 5) * 3, 0);
    s.scale.y = 0.6;
    g.add(s);
  }
  const logMat = texMat('timber', { fallback: 0x5a3324 });
  const logs = G();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const l = M(new THREE.CylinderGeometry(0.09, 0.11, 1.0, 5), logMat, Math.cos(a) * 0.25, 0.32, Math.sin(a) * 0.25);
    l.rotation.set(Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75);
    logs.add(l);
  }
  g.add(logs);
  const flames = [];
  const fcol = [0xf0401a, 0xff6a1c, 0xff9a28, 0xffd050];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.3 - i * 0.06, 0.85 - i * 0.14, 6).translate(0, 0.42 - i * 0.07, 0), basic(fcol[i]));
    f.position.set((hash(i * 9) - 0.5) * 0.18, 0.2, (hash(i * 4) - 0.5) * 0.18);
    g.add(f);
    flames.push(f);
  }
  const embers = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), basic(0xd8381a));
  embers.rotation.x = -Math.PI / 2;
  embers.position.y = 0.06;
  g.add(embers);
  g.userData = { flames, logs, embers };
  /** level 0..1 scales the flames; t animates the flicker. */
  g.animate = (t, level = 1) => {
    flames.forEach((f, i) => {
      const k = 0.85 + 0.25 * Math.sin(t * (11 + i * 3.3) + i * 2);
      f.scale.set(level * (0.9 + 0.12 * Math.sin(t * 17 + i)), Math.max(0.001, level * k), level);
      f.rotation.y = t * 2 + i;
      f.visible = level > 0.02;
    });
  };
  return g;
}

/** Stone-ringed fire pit that the campfire turns into just before the furnace arrives. */
export function makeFirePit() {
  const g = G();
  const stone = texMat('stones', { repeat: [1, 1], fallback: 0x6b6570 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const s = M(new THREE.BoxGeometry(0.62, 0.6, 0.48), stone, Math.cos(a) * 1.15, 0.3, Math.sin(a) * 1.15);
    s.rotation.y = -a + Math.PI / 2;
    g.add(s);
  }
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.92, 20), basic(0xd8461e));
  core.rotation.x = -Math.PI / 2;
  core.position.y = 0.1;
  g.add(core);
  const core2 = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), basic(0xff9a3a));
  core2.rotation.x = -Math.PI / 2;
  core2.position.y = 0.12;
  g.add(core2);
  return g;
}

export function makeFurnace() {
  const g = G();
  // Reference T1: a stave bucket that flares towards its molten mouth (height ~1.2x its top
  // diameter) over a glowing fire chamber.
  const S = 0.88;
  // the hearth stones are lit by the fire inside them, hence the warm albedo and emissive (reference f0880 reads ~#bd7c45)
  const stone = texMat('stones', { repeat: [1, 1], color: 0xf0a038, emissive: 0x7a3a04, fallback: 0x6f6068, shared: false });
  const hearth = [];
  // Reference f0365-f0880: the barrel floats on a wide ring of pillow-shaped stone struts; from the raised
  // camera the fire chamber inside the ring glows orange around the barrel's foot and through the arched
  // openings between the stones, with log ends silhouetted in it.
  // No blue in the glow colours: under AgX and bloom any blue component turns the fire cream.
  const glowMat = basic(0xff4a00, { fog: false, side: THREE.DoubleSide });
  const coreMat = basic(0xffb000, { fog: false });
  // no solid course: a glowing chamber floor and wall sit inside the stone ring and show through its gaps
  const chamber = new THREE.Mesh(new THREE.CylinderGeometry(1.34 * S, 1.34 * S, 0.06, 16), glowMat);
  chamber.position.y = 0.03;
  g.add(chamber);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.2 * S, 1.2 * S, 0.5, 16, 1, true), glowMat);
  wall.position.y = 0.25;
  g.add(wall);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.98 * S, 0.98 * S, 0.02, 16), coreMat);
  core.position.y = 0.07;
  g.add(core);
  // Reference f0880: logs radiate from the core and their ends poke out through the arches.
  const logMat = lam(0x5a2a1c, { emissive: 0x3a1004 });
  const logGeo = new THREE.CylinderGeometry(0.075, 0.075, 1.25 * S, 6).rotateZ(Math.PI / 2);
  for (let i = 0; i < 7; i++) {
    const spoke = G(0, 0.13, 0);
    spoke.rotation.y = -(((i + 0.5) / 7) * Math.PI * 2 + 0.2);
    const log = M(logGeo, logMat, 1.05 * S, 0, 0);
    log.rotation.z = 0.08;
    spoke.add(log);
    g.add(spoke);
  }
  // Reference f0880: seven tall box-arch stones with firelit tops stand around the chamber, the wide
  // arches between them open onto the glow.
  const N = 7;
  const capStone = texMat('stones', { repeat: [1, 1], color: 0xffc070, emissive: 0xa05010, fallback: 0x9a8070, shared: false });
  const slabGeo = new THREE.BoxGeometry(0.9 * S, 0.55, 0.4 * S).translate(0, 0.275, 0);
  const capGeo = new THREE.CylinderGeometry(0.45 * S, 0.45 * S, 0.4 * S, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + 0.2;
    const st = G(Math.cos(a) * 1.4 * S, 0, Math.sin(a) * 1.4 * S);
    st.rotation.y = -a + Math.PI / 2;
    const slab = M(slabGeo, stone, 0, 0, 0);
    const cap = M(capGeo, capStone, 0, 0.55, 0);
    cap.scale.y = 0.6;
    st.add(slab, cap);
    g.add(st);
    hearth.push(slab, cap);
  }
  // Glow follows the furnace's existing heat state: the director hides the molten mouth when a furnace is
  // smashed or cold, and the chamber and the firelight on the stones go out with it.
  const lit = new THREE.Color(0xff4a00);
  const litCore = new THREE.Color(0xffb000);
  const cold = new THREE.Color(0x2a1c20);
  const barrel = G(0, 0.5, 0);
  barrel.scale.setScalar(S);
  g.add(barrel);
  const metal = texMat('metal', { fallback: PAL.metal });
  const BH = 2.3;
  barrel.add(M(new THREE.CylinderGeometry(1.0, 0.84, BH, 8), metal, 0, BH / 2, 0));
  barrel.add(M(new THREE.CylinderGeometry(1.07, 1.07, 0.2, 12), lam(0x6a6b76), 0, BH - 0.06, 0));
  const hoopMat = lam(0x3c3d46);
  barrel.add(M(new THREE.CylinderGeometry(0.93, 0.93, 0.14, 12), hoopMat, 0, 0.75, 0));
  // Reference f0880: an octagonal bucket with faint seams on its corners and a few dark rivets on the rims.
  const ribs = 8;
  const lean = Math.atan2(0.16, BH);
  const ribGeo = new THREE.CylinderGeometry(0.03, 0.03, BH - 0.2, 4);
  for (let i = 0; i < ribs; i++) {
    const pivot = G(0, 0, 0);
    pivot.rotation.y = -(i / ribs) * Math.PI * 2;
    const rib = M(ribGeo, hoopMat, 0.935, BH / 2 - 0.05, 0);
    rib.rotation.z = -lean;
    pivot.add(rib);
    barrel.add(pivot);
  }
  const hoops = [[0.75, 0.93], [BH - 0.06, 1.07]];
  const rivets = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.05, 0.05, 0.05, 6).rotateZ(Math.PI / 2),
    lam(0x55565f),
    ribs * hoops.length,
  );
  hoops.forEach(([y, r], h) => {
    for (let i = 0; i < ribs; i++) {
      const a = ((i + 0.5) / ribs) * Math.PI * 2;
      _q.setFromEuler(_e.set(0, -a, 0));
      _m4.compose(_v.set(Math.cos(a) * (r + 0.01), y, Math.sin(a) * (r + 0.01)), _q, _s.set(1, 1, 1));
      rivets.setMatrixAt(h * ribs + i, _m4);
    }
  });
  rivets.castShadow = true;
  rivets.frustumCulled = false;
  barrel.add(rivets);
  const moltenMap = tex('molten');
  const melt = new THREE.Mesh(new THREE.CircleGeometry(0.94, 16), moltenMap ? basic(0xffffff, { map: moltenMap }) : basic(0xffd23a));
  melt.rotation.x = -Math.PI / 2;
  melt.position.y = BH + 0.06;
  barrel.add(melt);
  const melt2 = new THREE.Mesh(new THREE.CircleGeometry(0.6, 12), basic(0xfff3a8));
  melt2.rotation.x = -Math.PI / 2;
  melt2.position.y = BH + 0.07;
  barrel.add(melt2);
  const heat = () => {
    const hot = melt.visible;
    glowMat.color.copy(hot ? lit : cold);
    coreMat.color.copy(hot ? litCore : cold);
    if (stone.emissive) stone.emissive.setHex(hot ? 0x7a3a04 : 0x000000);
    if (capStone.emissive) capStone.emissive.setHex(hot ? 0xa05010 : 0x000000);
    logMat.emissive.setHex(hot ? 0x3a1004 : 0x000000);
  };
  for (const m of [chamber, wall, core, ...hearth]) m.onBeforeRender = heat;
  g.userData = { barrel, melt, melt2, glowMat };
  return g;
}

/** Heavy second-stage furnace that pops in right before the town reveal. */
export function makeFurnace2() {
  const g = G();
  const blk = texMat('dark_iron', { fallback: 0x25232b });
  const s = M(new THREE.SphereGeometry(2.1, 10, 8), blk, 0, 1.6, 0);
  s.scale.set(1.15, 0.8, 1.15);
  g.add(s);
  g.add(M(new THREE.CylinderGeometry(2.6, 2.8, 0.5, 12), lam(0x1c1a22), 0, 0.25, 0));
  const red = basic(0xff3a2a);
  const band = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.12, 6, 20), red);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.9;
  g.add(band);
  g.add(M(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 8), blk, 1.3, 2.4, -0.2));
  // Fire slots in the dome's lower skirt, between the footing beams; lit whenever the furnace is shown.
  const glowMat = basic(0xff5a1e, { fog: false });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = M(new THREE.BoxGeometry(0.5, 0.25, 1.6), lam(0x1c1a22), Math.cos(a) * 2.9, 0.3, Math.sin(a) * 2.9);
    b.rotation.y = -a + Math.PI / 2;
    g.add(b);
    const as = a + Math.PI / 6;
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.32, 0.14), glowMat);
    slot.position.set(Math.cos(as) * 2.3, 0.66, Math.sin(as) * 2.3);
    slot.rotation.y = -as + Math.PI / 2;
    slot.rotateX(-0.35);
    g.add(slot);
  }
  g.userData = { glowMat };
  return g;
}

/** Tall town-hall furnace for the final wide shot. */
export function makeBigFurnace() {
  const g = G();
  const dk = texMat('dark_iron', { repeat: [3, 1], fallback: 0x2c2a34 });
  g.add(M(new THREE.CylinderGeometry(3.4, 3.8, 0.9, 12), texMat('stone_blocks', { repeat: [4, 0.3], color: 0x9a98b0, fallback: 0x3a3844 }), 0, 0.45, 0));
  g.add(M(new THREE.CylinderGeometry(2.4, 2.9, 1.6, 12), dk, 0, 1.7, 0));
  const glow = basic(0xffa23a, { fog: false });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.35, 0.5, 12, 1, true), glow);
  band.position.y = 2.75;
  g.add(band);
  g.add(M(new THREE.CylinderGeometry(1.9, 2.3, 3.2, 12), dk, 0, 4.6, 0));
  g.add(M(new THREE.CylinderGeometry(2.1, 2.1, 0.35, 12), lam(0x4a4854), 0, 6.3, 0));
  g.add(M(new THREE.CylinderGeometry(1.1, 1.5, 1.6, 10), dk, 0, 7.2, 0));
  const top = new THREE.Mesh(new THREE.CircleGeometry(1.0, 12), basic(0xffd23a));
  top.rotation.x = -Math.PI / 2;
  top.position.y = 8.02;
  g.add(top);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const b = M(new THREE.BoxGeometry(0.5, 2.6, 0.5), lam(0x3a3844), Math.cos(a) * 3.0, 1.3, Math.sin(a) * 3.0);
    b.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(b);
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.1), glow);
    w.position.set(Math.cos(a + 0.4) * 2.12, 4.4, Math.sin(a + 0.4) * 2.12);
    w.rotation.y = -(a + 0.4) + Math.PI / 2;
    g.add(w);
    // fire openings low on the body, between the struts
    const ao = a + Math.PI / 8;
    const o = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.12), glow);
    o.position.set(Math.cos(ao) * 2.78, 1.3, Math.sin(ao) * 2.78);
    o.rotation.y = -ao + Math.PI / 2;
    o.rotateX(-0.3);
    g.add(o);
  }
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(3.45, 3.45, 0.14, 24, 1, true), glow);
  ring.position.y = 0.92;
  g.add(ring);
  g.userData = { glowMat: glow };
  return g;
}

function roofTexture(base, line, frost) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = line;
    g.lineWidth = 3;
    for (let x = 0; x <= w; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    if (frost) {
      g.fillStyle = frost;
      for (let i = 0; i < 26; i++) {
        const x = hash(i * 3.3) * w;
        const y = hash(i * 9.1) * h;
        g.globalAlpha = 0.35 + hash(i) * 0.5;
        g.fillRect(x, y, 6 + hash(i * 2) * 18, 2 + hash(i * 5) * 4);
      }
      g.globalAlpha = 0.9;
      g.fillRect(0, 0, w, 7);
      g.fillRect(0, h - 9, w, 9);
    }
  });
}
let roofBlueTex;
let roofGoldTex;

/**
 * Gabled cabin. style: 'blue' (frosted metal roof) or 'gold' (warm plank roof).
 * userData.roofMat / winMat let the timeline freeze it.
 */
export function makeCabin({ style = 'blue', w = 2.9, d = 2.2, h = 1.3, roof } = {}) {
  const roofName = style === 'blue' ? (roof === 'town' ? 'roof_town' : 'roof_blue') : 'roof_gold';
  const roofMap = tex(roofName);
  if (!roofMap) {
    roofBlueTex ||= roofTexture('#2f6fdc', '#1d4fae', '#dfeeff');
    roofGoldTex ||= roofTexture('#e6a84c', '#b87a2c', null);
  }
  const g = G();
  const town = roof === 'town';
  // Reference f0967: the town houses stand taller, their log walls and lit windows showing under the roofs.
  if (town) h *= 1.45;
  const wallColor = style === 'blue' ? 0x4a3440 : 0x6b4a3a;
  const wall = texMat('logwall', { color: style === 'blue' ? 0xffffff : 0xc8a49a, fallback: wallColor });
  g.add(M(new THREE.BoxGeometry(w, h, d), wall, 0, h / 2, 0));
  g.add(M(new THREE.BoxGeometry(w + 0.14, 0.32, d + 0.14), texMat('stones', { repeat: [3, 0.4], fallback: 0x6c6470 }), 0, 0.16, 0));
  // Reference cabins: ~45 degree roof about as tall as the walls, deep eaves, riveted metal trim on every edge.
  const rise = d * 0.42;
  const eave = Math.min(0.45, d * 0.14);
  const run = d / 2 + eave;
  const slope = Math.hypot(run, rise * (run / (d / 2)));
  const ang = Math.atan2(rise, d / 2);
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: roofMap || (style === 'blue' ? roofBlueTex : roofGoldTex) });
  if (roofMap) {
    roofMat.normalMap = tex(`${roofName}_n`);
    roofMat.normalScale.set(0.6, 0.6);
  }
  const trim = texMat('metal', { color: 0x7c8fc0, repeat: [3, 0.2], fallback: 0x3f4c6c });
  const RW = w + 0.8;
  const snowMat = style === 'blue' ? texMat('snow', { repeat: [0.3, 0.3], fallback: 0xeef2fa }) : null;
  const rollGeo = new THREE.CylinderGeometry(0.11, 0.11, RW - 0.1, 8).rotateZ(Math.PI / 2);
  const y0 = h + rise - (rise / (d / 2)) * run;
  for (const s of [-1, 1]) {
    const cz = (s * run) / 2;
    const cy = (h + rise + y0) / 2;
    const r = M(new THREE.BoxGeometry(RW, 0.18, slope), roofMat, 0, cy, cz);
    r.rotation.x = s * ang;
    g.add(r);
    // snow rolled over the eave; the snow on the slopes is in the roof texture
    if (snowMat) {
      const roll = M(rollGeo, snowMat, 0, 0.1, s * (slope / 2 - 0.04));
      roll.scale.set(1, town ? 1 : 0.7, town ? 1 : 0.7);
      r.add(roll);
    }
    const e = M(new THREE.BoxGeometry(RW + 0.06, 0.24, 0.24), trim, 0, y0 + 0.02, s * run);
    e.rotation.x = s * ang;
    g.add(e);
    for (const sx of [-1, 1]) {
      const k = M(new THREE.BoxGeometry(0.22, 0.24, slope + 0.1), trim, (sx * RW) / 2, cy + 0.03, cz);
      k.rotation.x = s * ang;
      g.add(k);
    }
  }
  // gable ends
  const shape = new THREE.Shape();
  shape.moveTo(-d / 2, 0);
  shape.lineTo(d / 2, 0);
  shape.lineTo(0, rise);
  const gableGeo = new THREE.ShapeGeometry(shape);
  for (const s of [-1, 1]) {
    const gm = new THREE.Mesh(gableGeo, wall.map ? texMat('logwall', { color: wall.color.getHex(), repeat: [0.3, 0.6], side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color: wall.color, side: THREE.DoubleSide }));
    gm.position.set((s * w) / 2, h, 0);
    gm.rotation.y = Math.PI / 2;
    gm.castShadow = true;
    g.add(gm);
  }
  const ridge = M(new THREE.BoxGeometry(RW + 0.06, 0.26, 0.34), trim, 0, h + rise + 0.1, 0);
  g.add(ridge);
  if (town) g.add(M(rollGeo, snowMat, 0, h + rise + 0.26, 0));
  const winMat = basic(0xffd36a, { map: tex('window') });
  const wins = [
    [-w * 0.26, h * 0.56, d / 2 + 0.02, 0],
    [w * 0.26, h * 0.56, d / 2 + 0.02, 0],
    [w / 2 + 0.02, h * 0.56, 0, Math.PI / 2],
  ];
  if (town) wins.push([-w / 2 - 0.02, h * 0.56, 0, -Math.PI / 2], [0, h * 0.56, -d / 2 - 0.02, Math.PI]);
  const frameMat = lam(0x3a2622);
  const frameGeo = new THREE.BoxGeometry(0.8, 0.74, 0.05);
  const sillGeo = new THREE.BoxGeometry(0.86, 0.07, 0.14);
  for (const [x, y, z, ry] of wins) {
    const wn = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.6), winMat);
    wn.position.set(x, y, z);
    wn.rotation.y = ry;
    g.add(wn);
    // timber frame behind the pane and a snow-capped sill under it
    const fr = G(x, y, z);
    fr.rotation.y = ry;
    fr.add(M(frameGeo, frameMat, 0, 0, -0.015));
    fr.add(M(sillGeo, frameMat, 0, -0.38, 0.04));
    if (snowMat) fr.add(M(new THREE.BoxGeometry(0.84, 0.04, 0.12), snowMat, 0, -0.33, 0.05));
    g.add(fr);
  }
  // dark corner timbers
  const cornerGeo = new THREE.CylinderGeometry(0.11, 0.11, h, 6);
  const cornerMat = texMat('tower_log', { repeat: [0.5, 1], fallback: 0x3a2a30 });
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(M(cornerGeo, cornerMat, (x * w) / 2, h / 2, (z * d) / 2));
  if (town) {
    // stone chimney through the back slope with a snow cap
    const cx = w * 0.28;
    const chim = M(new THREE.BoxGeometry(0.42, rise + 0.7, 0.42), texMat('stone_blocks', { repeat: [0.4, 0.6], fallback: 0x62799f }), cx, h + (rise + 0.7) / 2, -d * 0.2);
    g.add(chim);
    g.add(M(new THREE.BoxGeometry(0.52, 0.08, 0.52), snowMat, cx, h + rise + 0.74, -d * 0.2));
  }
  g.add(M(new THREE.BoxGeometry(0.7, 1.05, 0.08), lam(0x3a2622), 0, 0.53, d / 2 + 0.03));
  g.userData = { roofMat, winMat, ridge: h + rise + 0.23 };
  return g;
}

/**
 * Log watchtower: four splayed log legs with X-bracing carrying a log-crib cabin (courses of round logs
 * crossing at the corners), a plank deck and the ballista. Level 2 stacks a second crib.
 */
export function makeTower() {
  const g = G();
  const wood = texMat('planks', { fallback: 0x9a5c3e });
  const log = texMat('tower_log', { repeat: [1, 2], fallback: 0x4a3240 });
  const dk = log;
  const H = 4.6;
  const B = 0.8;
  const LR = 0.13;
  const logBetween = (parent, a, b, r = LR) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const m = M(new THREE.CylinderGeometry(r, r, d.length(), 8), log, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    parent.add(m);
    return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const top = H - 1.35;
  for (const [sx, sz] of corners) logBetween(g, V(sx * (B + 0.3), 0, sz * (B + 0.3)), V(sx * B, top + 0.1, sz * B), 0.14);
  // X braces on each face, two storeys
  const legAt = (sx, sz, y) => {
    const k = y / (top + 0.1);
    return V(sx * (B + 0.3 * (1 - k)), y, sz * (B + 0.3 * (1 - k)));
  };
  for (let f = 0; f < 4; f++) {
    const [ax, az] = corners[f];
    const [bx, bz] = corners[(f + 1) % 4];
    for (const [y0, y1] of [[0.25, 1.65], [1.65, top]]) {
      logBetween(g, legAt(ax, az, y0), legAt(bx, bz, y1), 0.07);
      logBetween(g, legAt(bx, bz, y0), legAt(ax, az, y1), 0.07);
    }
    logBetween(g, legAt(ax, az, 1.65), legAt(bx, bz, 1.65), 0.08);
  }
  g.add(M(new THREE.BoxGeometry(2.0, 0.14, 2.0), wood, 0, top, 0));
  // log crib: alternating courses, ends overhanging the corners
  const crib = (parent, y0, courses, half, len) => {
    for (let c = 0; c < courses; c++) {
      const y = y0 + LR + c * LR * 1.7;
      for (const s of [-1, 1]) {
        const alongX = c % 2 === 0;
        const m = M(new THREE.CylinderGeometry(LR, LR, len, 8), log, alongX ? 0 : s * half, y, alongX ? s * half : 0);
        m.rotation.set(alongX ? 0 : Math.PI / 2, 0, alongX ? Math.PI / 2 : 0);
        parent.add(m);
      }
    }
    return y0 + LR * 2 + (courses - 1) * LR * 1.7;
  };
  crib(g, top + 0.07, 6, B + 0.05, 2 * B + 0.65);
  g.add(M(new THREE.BoxGeometry(2.3, 0.2, 2.3), wood, 0, H + 0.15, 0));
  // second tier, shown after the upgrade
  const tier = G(0, H + 0.25, 0);
  crib(tier, 0, 4, B + 0.15, 2 * B + 0.85);
  tier.add(M(new THREE.BoxGeometry(2.6, 0.22, 2.6), wood, 0, 0.95, 0));
  g.add(tier);
  // ballista on top
  const gun = G(0, H + 0.45, 0);
  gun.add(M(new THREE.BoxGeometry(0.22, 0.18, 1.9), dk, 0, 0.2, 0.2));
  const bow = M(new THREE.TorusGeometry(0.85, 0.07, 5, 10, Math.PI), wood, 0, 0.22, 0.75);
  bow.rotation.x = -Math.PI / 2;
  gun.add(bow);
  gun.add(M(new THREE.CylinderGeometry(0.12, 0.2, 0.4, 6), dk, 0, 0, 0));
  g.add(gun);
  g.userData = { tier, gun, H };
  g.setLevel = (lv) => {
    tier.visible = lv >= 2;
    gun.position.y = H + 0.45 + (lv >= 2 ? 1.0 : 0);
  };
  g.setLevel(1);
  return g;
}

/** Green wireframe "blueprint" of an object. */
export function makeHologram(obj) {
  const g = G();
  const line = new THREE.LineBasicMaterial({ color: 0x3dff5c });
  const fill = new THREE.MeshBasicMaterial({ color: 0x35f05a, transparent: true, opacity: 0.16, depthWrite: false });
  obj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
  obj.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    let vis = true;
    o.traverseAncestors((a) => {
      if (!a.visible) vis = false;
    });
    if (!vis) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 30), line);
    e.applyMatrix4(m);
    g.add(e);
    const f = new THREE.Mesh(o.geometry, fill);
    f.applyMatrix4(m);
    g.add(f);
  });
  return g;
}

/** Wood rack / workbench in the neighbour camp. */
export function makeRack() {
  const g = G();
  const wood = texMat('planks', { color: 0xe0c8c0, fallback: 0x7a4a30 });
  const dk = texMat('planks', { color: 0xa89098, fallback: 0x4f2e22 });
  g.add(M(new THREE.BoxGeometry(3.4, 0.22, 1.1), wood, 0, 1.0, 0));
  g.add(M(new THREE.BoxGeometry(3.4, 0.5, 0.14), dk, 0, 1.3, -0.5));
  for (const x of [-1.5, 1.5]) {
    for (const s of [-1, 1]) {
      const l = M(new THREE.BoxGeometry(0.16, 1.3, 0.16), dk, x, 0.55, s * 0.35);
      l.rotation.x = s * -0.3;
      g.add(l);
    }
  }
  const logs = [];
  for (let i = 0; i < 5; i++) {
    const l = M(new THREE.CylinderGeometry(0.16, 0.16, 1.0, 6), texMat('timber', { color: 0xf0d0c0, fallback: 0x9a6238 }), -1.1 + i * 0.55, 1.27, 0.05);
    l.rotation.x = Math.PI / 2;
    g.add(l);
    logs.push(l);
  }
  // sawhorse beside it
  const sh = G(-2.3, 0, 1.3);
  for (const s of [-1, 1]) {
    const a = M(new THREE.BoxGeometry(0.14, 1.3, 0.14), dk, 0, 0.5, s * 0.3);
    a.rotation.z = 0.5;
    sh.add(a);
    const b = M(new THREE.BoxGeometry(0.14, 1.3, 0.14), dk, 0, 0.5, s * 0.3);
    b.rotation.z = -0.5;
    sh.add(b);
  }
  g.add(sh);
  g.userData = { logs };
  return g;
}

/** Scattered snowy pines as three instanced tiers. */
export function makeTrees(spots) {
  const g = G();
  const n = spots.length;
  // Reference spruces: slender (foliage about a third as wide as the tree is tall), with the reddish trunk
  // bare for the lower third and four snow-laden tiers above it.
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.15, 1.6, 6).translate(0, 0.8, 0), lam(0x7c7078), n);
  const pine = texMat('pine', { fallback: 0xdde5f0 });
  const tiers = [[0.62, 1.0, 1.25], [0.5, 0.9, 1.85], [0.38, 0.8, 2.4], [0.24, 0.7, 2.9]].map(
    ([r, h, y]) => new THREE.InstancedMesh(new THREE.ConeGeometry(r, h, 9).translate(0, y + h / 2, 0), pine, n),
  );
  const [low, mid, top, tip] = tiers;
  spots.forEach(([x, z, s], i) => {
    _q.setFromEuler(_e.set(0, hash(i * 3.7) * 6, 0));
    _m4.compose(_v.set(x, 0, z), _q, _s.set(s, s, s));
    for (const m of [trunk, low, mid, top, tip]) m.setMatrixAt(i, _m4);
  });
  for (const m of [trunk, low, mid, top, tip]) {
    m.castShadow = true;
    m.frustumCulled = false;
    g.add(m);
  }
  return g;
}

/** Stone-and-timber town wall with towers, for the final reveal. */
export function makeTownWall(R) {
  const g = G();
  // Reference: octagonal curtain wall, blue banner panels below a dark stone parapet with merlons,
  // square crenellated towers on the corners and a twin-turret gatehouse on the north side.
  const stone = texMat('wall_banner', { fallback: 0x7f97c4 });
  const stoneDk = texMat('stone_blocks', { fallback: 0x62799f });
  const trim = texMat('stone_blocks', { color: 0xdfe6f4, repeat: [2, 0.3], fallback: 0xa9c3ea });
  const sides = 8;
  const WH = 2.5;
  const PH = 0.8;
  const merlons = [];
  const addMerlons = (cx, cz, ry, len, y, depth) => {
    const n = Math.max(2, Math.round(len / 1.7));
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n - 0.5;
      merlons.push([cx + Math.cos(ry) * u * len, y, cz - Math.sin(ry) * u * len, ry, depth]);
    }
  };
  const corner = (i) => {
    const a = -Math.PI / 2 + ((i + 0.5) / sides) * Math.PI * 2;
    return [Math.cos(a) * R, Math.sin(a) * R];
  };
  for (let i = 0; i < sides; i++) {
    const [x0, z0] = corner(i - 1);
    const [x1, z1] = corner(i);
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const ry = -Math.atan2(z1 - z0, x1 - x0);
    const north = i === 0;
    const wall = M(new THREE.BoxGeometry(len, WH, 1.0), stone, cx, WH / 2, cz);
    wall.rotation.y = ry;
    g.add(wall);
    const para = M(new THREE.BoxGeometry(len, PH, 1.15), stoneDk, cx, WH + PH / 2, cz);
    para.rotation.y = ry;
    g.add(para);
    const cap = M(new THREE.BoxGeometry(len, 0.12, 1.25), trim, cx, WH + PH + 0.06, cz);
    cap.rotation.y = ry;
    g.add(cap);
    addMerlons(cx + Math.sin(ry) * 0.45, cz + Math.cos(ry) * 0.45, ry, len, WH + PH + 0.12, 0.35);
    addMerlons(cx - Math.sin(ry) * 0.45, cz - Math.cos(ry) * 0.45, ry, len, WH + PH + 0.12, 0.35);
    // corner tower
    const TS = 2.6;
    const TH = 5.2;
    const t = M(new THREE.BoxGeometry(TS, TH, TS), stoneDk, x1, TH / 2, z1);
    t.rotation.y = ry;
    g.add(t);
    g.add(M(new THREE.BoxGeometry(TS + 0.3, 0.14, TS + 0.3), trim, x1, TH + 0.07, z1).rotateY(ry));
    for (const s of [-1, 1]) {
      addMerlons(x1 + Math.sin(ry) * s * (TS / 2), z1 + Math.cos(ry) * s * (TS / 2), ry, TS, TH + 0.14, 0.4);
      addMerlons(x1 + Math.cos(ry) * s * (TS / 2), z1 - Math.sin(ry) * s * (TS / 2), ry + Math.PI / 2, TS, TH + 0.14, 0.4);
    }
    if (north) {
      const gh = M(new THREE.BoxGeometry(len * 0.6, 4.6, 3.2), stoneDk, cx, 2.3, cz);
      gh.rotation.y = ry;
      g.add(gh);
      addMerlons(cx + Math.sin(ry) * 1.45, cz + Math.cos(ry) * 1.45, ry, len * 0.6, 4.6, 0.45);
      for (const s of [-1, 1]) {
        const tx = cx + Math.cos(ry) * s * len * 0.2;
        const tz = cz - Math.sin(ry) * s * len * 0.2;
        g.add(M(new THREE.CylinderGeometry(1.45, 1.6, 6.6, 12), stoneDk, tx, 3.3, tz));
        g.add(M(new THREE.CylinderGeometry(1.75, 1.6, 0.4, 12), trim, tx, 6.8, tz));
        g.add(M(new THREE.SphereGeometry(1.2, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x3a405a), tx, 7.0, tz));
      }
    }
  }
  const box = new THREE.BoxGeometry(0.6, 0.42, 1).translate(0, 0.21, 0);
  const mer = new THREE.InstancedMesh(box, stoneDk, merlons.length);
  merlons.forEach(([x, y, z, ry, dep], k) => {
    _q.setFromEuler(_e.set(0, ry, 0));
    _m4.compose(_v.set(x, y, z), _q, _s.set(1, 1, dep));
    mer.setMatrixAt(k, _m4);
  });
  mer.castShadow = true;
  mer.receiveShadow = true;
  g.add(mer);
  return g;
}

/** Pool of instanced boxes for debris clouds (sticks, meat). */
export class Chunks {
  constructor(n, geo, colors) {
    this.n = n;
    // Pink-red palettes are meat, pale ones split wood; the baked map carries the colour.
    const avg = colors.reduce((a, c) => a.add(_c.set(c)), new THREE.Color(0, 0, 0)).multiplyScalar(1 / colors.length);
    const map = tex(avg.g < 0.42 ? 'meat' : 'split_wood');
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, map, emissive: map ? (avg.g < 0.42 ? 0x4a3634 : 0x6a3c26) : 0x000000, emissiveMap: map }), n);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      if (map) this.mesh.setColorAt(i, _c.setRGB(1, 1, 1).offsetHSL(0, 0, (((i * 0.618) % 1) - 0.5) * 0.08));
      else this.mesh.setColorAt(i, _c.set(colors[i % colors.length]));
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = 0;
  }
  /** fn(i) -> [x, y, z, rx, ry, rz, scale] or null */
  update(fn) {
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const p = fn(i);
      if (!p) {
        _m4.makeScale(0, 0, 0);
      } else {
        _q.setFromEuler(_e.set(p[3], p[4], p[5]));
        _m4.compose(_v.set(p[0], p[1], p[2]), _q, _s.setScalar(p[6]));
        k++;
      }
      this.mesh.setMatrixAt(i, _m4);
    }
    this.mesh.count = this.n;
    this.mesh.visible = k > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
