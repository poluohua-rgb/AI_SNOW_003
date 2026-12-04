// Fit camera params [tx,tz,dist,pitch,yaw] so world points land on given pixels.
// node tools/fitcam.mjs '<json>'  where json = {fov, init:[...], free:[0,1,2,3,4], pts:[[x,y,z,px,py,w?],...]}
const inp = JSON.parse(process.argv[2]);
const FOV = inp.fov ?? 42;
const D2R = Math.PI / 180;
function project(p, [tx, tz, dist, pitch, yaw]) {
  const ph = pitch * D2R, yw = yaw * D2R;
  const c = [tx + dist * Math.sin(yw) * Math.cos(ph), dist * Math.sin(ph), tz + dist * Math.cos(yw) * Math.cos(ph)];
  let f = [tx - c[0], -c[1], tz - c[2]];
  const fl = Math.hypot(...f); f = f.map((v) => v / fl);
  let r = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]; // f x up(0,1,0)
  r = [-f[2], 0, f[0]];
  const rl = Math.hypot(...r); r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  const th = Math.tan((FOV * D2R) / 2);
  const x = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / (z * th * 0.8);
  const y = (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / (z * th);
  return [(x * 0.5 + 0.5) * 720, (-y * 0.5 + 0.5) * 900];
}
function cost(q) {
  let s = 0;
  for (const [x, y, z, px, py, w = 1] of inp.pts) {
    const [a, b] = project([x, y, z], q);
    s += w * ((a - px) ** 2 + (b - py) ** 2);
  }
  return s;
}
let q = inp.init.slice();
const free = inp.free ?? [0, 1, 2, 3, 4];
let step = [2, 2, 4, 5, 5];
let best = cost(q);
for (let it = 0; it < 4000; it++) {
  let improved = false;
  for (const k of free) {
    for (const s of [1, -1]) {
      const n = q.slice(); n[k] += s * step[k];
      if (n[2] < 3 || n[3] < 8 || n[3] > 89) continue;
      const c = cost(n);
      if (c < best) { best = c; q = n; improved = true; }
    }
  }
  if (!improved) { step = step.map((v) => v * 0.6); if (step[0] < 1e-4) break; }
}
console.log('params', q.map((v) => +v.toFixed(2)).join(', '), ' rms px', Math.sqrt(best / inp.pts.length).toFixed(1));
for (const p of inp.pts) console.log('  ', p.slice(0, 3).join(','), '->', project(p, q).map((v) => v.toFixed(0)).join(','), 'want', p[3], p[4]);
if (inp.show) for (const p of inp.show) console.log('  show', p.join(','), '->', project(p, q).map((v) => v.toFixed(0)).join(','));
