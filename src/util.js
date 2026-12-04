export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const linear = (t) => t;
export const easeOut = (t) => 1 - Math.pow(1 - t, 3);
export const easeIn = (t) => t * t * t;
export const backOut = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/** 0 before a, 1 after b, linear between. */
export const ramp = (t, a, b) => clamp((t - a) / (b - a));

/** 1 between a and b with fade-in / fade-out edges. */
export const pulse = (t, a, b, fin = 0.08, fout = 0.08) =>
  Math.min(ramp(t, a, a + fin), 1 - ramp(t, b - fout, b));

/** Deterministic pseudo random in [0,1) from an integer-ish seed. */
export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Keyframe interpolation. keys: [[t, v], ...] where v is a number or an array.
 * A key may carry its own easing as third element.
 */
export function kf(t, keys, ease = smooth) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 0;
  while (i < n - 2 && t >= keys[i + 1][0]) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const e = b[2] || ease;
  const u = e((t - a[0]) / (b[0] - a[0]));
  if (typeof a[1] === 'number') return lerp(a[1], b[1], u);
  return a[1].map((v, k) => lerp(v, b[1][k], u));
}

export function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/**
 * Ground path for a walking actor.
 * keys: [[t, x, z, face?], ...]. Between keys the actor moves linearly; when a
 * segment has no travel the actor keeps `face` (radians, 0 = +Z) or the last heading.
 */
export class Path {
  constructor(keys) {
    this.keys = keys;
    this.cum = [0];
    this.head = [];
    let last = 0;
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      const dx = b[1] - a[1];
      const dz = b[2] - a[2];
      const d = Math.hypot(dx, dz);
      this.cum.push(this.cum[i] + d);
      if (a[3] !== undefined) last = a[3];
      else if (d > 0.05) last = Math.atan2(dx, dz);
      this.head.push(last);
    }
    const k = keys[keys.length - 1];
    this.head.push(k[3] !== undefined ? k[3] : last);
  }

  seg(t) {
    const k = this.keys;
    const n = k.length;
    if (t <= k[0][0]) return [0, 0];
    if (t >= k[n - 1][0]) return [n - 1, 0];
    let i = 0;
    while (i < n - 2 && t >= k[i + 1][0]) i++;
    return [i, (t - k[i][0]) / (k[i + 1][0] - k[i][0])];
  }

  at(t) {
    const k = this.keys;
    const [i, u] = this.seg(t);
    if (i >= k.length - 1) {
      return { x: k[i][1], z: k[i][2], dist: this.cum[i], moving: 0 };
    }
    const a = k[i];
    const b = k[i + 1];
    const len = this.cum[i + 1] - this.cum[i];
    return {
      x: lerp(a[1], b[1], u),
      z: lerp(a[2], b[2], u),
      dist: this.cum[i] + len * u,
      moving: len > 0.05 ? len / (b[0] - a[0]) : 0,
    };
  }

  rawHeading(t) {
    const [i] = this.seg(t);
    return this.head[i];
  }

  /** Heading averaged over a short window so turns are not instant. */
  heading(t, win = 0.12) {
    const N = 8;
    let h = this.rawHeading(t - win);
    for (let j = 1; j <= N; j++) {
      h = lerpAngle(h, this.rawHeading(t - win + (2 * win * j) / N), 1 / (j + 1));
    }
    return h;
  }
}
