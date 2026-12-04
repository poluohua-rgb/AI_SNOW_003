import * as THREE from 'three';
import { glowTexture, radialTex } from '../assets/models.js';
import { hash } from '../util.js';

export { EffectField, timberOutline, iceShieldMaterial, presentEffects, FX_LAYER } from './field.js';

/** Fixed pool of camera-facing sprites that is refilled every frame. */
export class SpritePool {
  constructor(scene, n, { additive = true, texture = glowTexture(), depthTest = true } = {}) {
    this.sprites = [];
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
          transparent: true,
          depthWrite: false,
          depthTest,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        }),
      );
      s.visible = false;
      s.renderOrder = additive ? 6 : 5;
      scene.add(s);
      this.sprites.push(s);
    }
    this.k = 0;
  }

  begin() {
    this.k = 0;
  }

  add(x, y, z, size, color, opacity = 1, sy = size) {
    if (this.k >= this.sprites.length || opacity <= 0.005) return;
    const s = this.sprites[this.k++];
    s.visible = true;
    s.position.set(x, y, z);
    s.scale.set(size, sy, 1);
    s.material.color.set(color);
    s.material.opacity = opacity;
  }

  /** String of glows between two points (tracers, trails). */
  line(a, b, n, size, color, opacity = 1, taper = 0) {
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      this.add(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, size * (1 - taper * (1 - u)), color, opacity * (1 - taper * (1 - u)));
    }
  }

  end() {
    for (let i = this.k; i < this.sprites.length; i++) this.sprites[i].visible = false;
  }
}

export function puffTexture() {
  return radialTex([
    [0, 'rgba(255,255,255,0.95)'],
    [0.5, 'rgba(255,255,255,0.6)'],
    [1, 'rgba(255,255,255,0)'],
  ]);
}

/** Sparse wind-blown snow, a pure function of time. */
export class Snowfall {
  constructor(scene, n = 420) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, map: glowTexture(), transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    scene.add(this.points);
  }

  update(t, cx, cz, span) {
    const p = this.pos;
    const H = span * 0.5;
    for (let i = 0; i < this.n; i++) {
      const bx = hash(i * 1.37) * span;
      const bz = hash(i * 2.91) * span;
      const by = hash(i * 4.53) * H;
      const x = (((bx + t * (2.5 + hash(i) * 2)) % span) + span) % span;
      const z = (((bz + t * 1.2) % span) + span) % span;
      const y = (((by - t * (2.2 + hash(i * 7) * 1.5)) % H) + H) % H;
      p[i * 3] = cx - span / 2 + x;
      p[i * 3 + 1] = y;
      p[i * 3 + 2] = cz - span / 2 + z;
    }
    this.points.material.size = span * 0.0055;
    this.points.material.opacity = 0.92;
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
