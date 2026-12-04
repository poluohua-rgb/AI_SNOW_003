// Projects the staged actors and the camp rings with the same camera the director uses.
// node tools/fidelity/project.mjs
import * as THREE from 'three';
import { readFileSync } from 'fs';
import { Path, smooth, easeIn, easeOut, lerp, ramp } from '../../src/util.js';
import { CAMERA_KEYS, FOV } from '../../src/camera-keys.js';

const D2R = Math.PI / 180;
const src = readFileSync(new URL('../../src/director.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('const F ='), src.indexOf('const woodKeys'));
const factory = new Function('Path', 'D2R', `${block}; return { F, RC, RF, RED_R, BLUE_R, RACK, O, ORANGE_R, T, B1, B2, mainPath, h1Path, h2Path, redPath, bear1Path, bear2Path };`);
const world = factory(Path, D2R);

const STEP = {
  s1: [0, 0.0565, 0.1113, 0.1628, 0.2442, 0.2964, 0.3455, 0.4259, 0.4797, 0.5304, 0.6144, 0.6694, 0.7252, 0.8131, 0.8709, 0.9314, 1],
  s2: [0, 0.1146, 0.1979, 0.2812, 0.4167, 0.4948, 0.5781, 0.7031, 0.776, 0.8385, 0.9427, 1],
  s3: [0, 0.0729, 0.1215, 0.1741, 0.2591, 0.3158, 0.3725, 0.4696, 0.5304, 0.5911, 0.6923, 0.753, 0.8097, 0.9028, 0.9514, 1],
  s4: [0, 0.0645, 0.1694, 0.2258, 0.2823, 0.371, 0.4194, 0.4677, 0.5484, 0.5968, 0.6532, 0.7339, 0.7823, 0.8306, 0.9113, 0.9597, 1],
  s5a: [0, 0.0374, 0.0981, 0.1449, 0.1916, 0.2523, 0.285, 0.3178, 0.3645, 0.3925, 0.4159, 0.4533, 0.4813, 0.5093, 0.5561, 0.5841, 0.6121, 0.6589, 0.6916, 0.7243, 0.7757, 0.8084, 0.8411, 0.9019, 0.9346, 0.9673, 1],
  s5b: [0, 0.0915, 0.1479, 0.2042, 0.2958, 0.3451, 0.4014, 0.5, 0.5634, 0.6268, 0.7465, 0.8169, 0.8873, 1],
  s6: [0, 0.07, 0.21, 0.45, 0.61, 0.73, 0.83, 0.91, 0.95, 0.97, 0.982, 0.988, 0.992, 1],
  s8: [0, 0.166, 0.223, 0.284, 0.519, 0.552, 0.582, 0.773, 0.793, 0.816, 0.977, 1],
  s9: [0, 0.0135, 0.0323, 0.053, 0.079, 0.1219, 0.1463, 0.1815, 0.2436, 0.2907, 0.3406, 0.4437, 0.4814, 0.5336, 0.6245, 0.6829, 0.7366, 0.8122, 0.8563, 0.8928, 0.9419, 0.9691, 0.9888, 1],
  s10: [0, 0.0337, 0.0674, 0.0988, 0.1564, 0.1975, 0.2417, 0.3154, 0.3632, 0.4157, 0.5061, 0.5684, 0.6374, 0.7398, 0.8081, 0.8778, 1],
  s11: [0, 0.0615, 0.1077, 0.159, 0.2154, 0.3128, 0.3744, 0.4359, 0.5231, 0.5846, 0.6462, 0.7282, 0.7795, 0.8256, 0.8872, 0.9231, 0.9538, 1],
  s12a: [0, 0.1282, 0.2564, 0.4615, 0.5897, 0.7436, 1],
  s12b: [0, 0.2692, 0.5385, 1],
  s12c: [0, 0.0796, 0.1681, 0.3097, 0.4159, 0.531, 0.708, 0.8319, 0.9646, 1],
  town: [0, 0.05, 0.11, 0.18, 0.25, 0.28, 0.31, 0.34, 0.37, 0.46, 0.57, 0.69, 0.81, 0.92, 1],
};

function stepEase(raw, c) {
  const n = c.length - 1;
  const x = Math.min(1, Math.max(0, raw)) * n;
  const i = Math.min(n - 1, Math.floor(x));
  return c[i] * (1 - (x - i)) + c[i + 1] * (x - i);
}

function shaped(raw, name) {
  if (name === 'cut') return raw >= 1 ? 1 : 0;
  if (name === 'linear') return raw;
  if (name === 'in') return easeIn(raw);
  if (name === 'in2') return raw * raw;
  if (name === 'in15') return Math.pow(raw, 1.35);
  if (name === 'out2') return 1 - (1 - raw) * (1 - raw);
  if (name === 'soft') return (1 - (1 - raw) * (1 - raw)) * 0.4 + smooth(raw) * 0.6;
  if (STEP[name]) return stepEase(raw, STEP[name]);
  if (name === 'start') return (1 - (1 - raw) * (1 - raw)) * 0.45 + smooth(raw) * 0.55;
  if (name === 'in12') return Math.pow(raw, 1.3);
  if (name === 'whip') return raw * 0.4 + smooth(raw) * 0.6;
  if (name === 'out') return easeOut(raw);
  return smooth(raw);
}

let camI = 0;
const cam = new THREE.PerspectiveCamera(FOV, 720 / 900, 0.1, 800);
function poseAt(t) {
  const K = CAMERA_KEYS;
  while (camI < K.length - 2 && t >= K[camI + 1][0]) camI++;
  while (camI > 0 && t < K[camI][0]) camI--;
  const a = K[camI];
  const b = K[camI + 1];
  const span = b[0] - a[0];
  const raw = t >= b[0] ? 1 : t <= a[0] || span <= 0 ? 0 : (t - a[0]) / span;
  const name = typeof b[6] === 'string' ? b[6] : 'smooth';
  const u = shaped(raw, name);
  const p = [0, 1, 2, 3, 4, 5].map((k) => lerp(a[k], b[k], u));
  const [, tx, tz, dist, pitch, yaw] = p;
  const ph = pitch * D2R;
  const yw = yaw * D2R;
  cam.position.set(tx + dist * Math.sin(yw) * Math.cos(ph), dist * Math.sin(ph), tz + dist * Math.cos(yw) * Math.cos(ph));
  cam.up.set(0, 1, 0);
  cam.lookAt(tx, 0, tz);
  cam.updateMatrixWorld();
  return { tx, tz, dist, pitch, yaw };
}

const v = new THREE.Vector3();
function project(x, y, z) {
  v.set(x, y, z).project(cam);
  return [(v.x * 0.5 + 0.5) * 100, (-v.y * 0.5 + 0.5) * 100];
}

function boxOf(pts) {
  const on = pts.filter((p) => p[0] > -5 && p[0] < 105 && p[1] > -5 && p[1] < 105);
  const use = on.length >= 3 ? on : pts;
  const xs = use.map((p) => p[0]);
  const ys = use.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  return { cx: round((x0 + x1) / 2), cy: round((y0 + y1) / 2), w: round(x1 - x0), h: round(y1 - y0) };
}

function actor(path, t, height, body) {
  const p = path.at(t);
  if (!body) {
    const feet = project(p.x, 0.05, p.z);
    const head = project(p.x, height, p.z);
    return {
      cx: round((feet[0] + head[0]) / 2),
      cy: round((feet[1] + head[1]) / 2),
      h: round(Math.abs(head[1] - feet[1])),
      w: null,
      feet: [round(feet[0]), round(feet[1])],
    };
  }
  const yaw = path.heading(t);
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const rx = Math.cos(yaw);
  const rz = -Math.sin(yaw);
  const pts = [];
  for (const s of [-1, 1]) {
    for (const u of [-1, 1]) {
      for (const y of [0.15, height]) {
        pts.push(project(
          p.x + fx * s * body.l / 2 + rx * u * body.w / 2,
          y,
          p.z + fz * s * body.l / 2 + rz * u * body.w / 2,
        ));
      }
    }
  }
  const b = boxOf(pts);
  const feet = project(p.x, 0.05, p.z);
  b.feet = [round(feet[0]), round(feet[1])];
  return b;
}

function ring(cx, cz, r) {
  const pts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    pts.push(project(cx + Math.cos(a) * r, 0.6, cz + Math.sin(a) * r));
  }
  return boxOf(pts);
}

const round = (n) => Math.round(n * 10) / 10;

// Standing heights in metres, from the model (chief ~2 m; bears are the back line, not reared).
const BEAR1_S = Number((src.match(/const BEAR1_S = ([0-9.]+)/) || [])[1]);
const BEAR2_S = Number((src.match(/const BEAR2_S = ([0-9.]+)/) || [])[1]);
const FIGHT_S = Number((src.match(/const FIGHT_S = ([0-9.]+)/) || [])[1]);
function sizeK(id, t) {
  if (id === 'bear1') {
    const rearFit = smooth(ramp(t, 13.78, 13.95)) * (1 - smooth(ramp(t, 14.12, 14.28)));
    return (BEAR1_S / 1.02) * (1 - 0.14 * rearFit);
  }
  if (id === 'bear2') return BEAR2_S / 1.25;
  if (id === 'main' || id === 'h1' || id === 'h2') {
    const up = smooth(ramp(t, 12.15, 12.4)) * (1 - smooth(ramp(t, 15.85, 16.25)));
    // Recruits' constructor body is 1.16/1.04 tall, and the fight scale on them is 1.40, not FIGHT_S.
    const body = id === 'main' ? 1 : 1.16 / 1.04;
    const fight = id === 'main' ? FIGHT_S : 1.4;
    return body * (1 + (fight - 1) * up);
  }
  return 1;
}
const H = { main: 2.05, h1: 1.68, h2: 1.68, red: 1.9, bear1: 1.7, bear2: 1.85 };
// Length and width of the body on the ground, so a bear's on-screen box includes its length.
const BODY = {
  bear1: { l: 3.1, w: 1.35 },
  bear2: { l: 3.6, w: 1.55 },
};

const CHECKS = [
  { shot: 'S1', file: 1, id: 'bear1', ref: [72, 22, null, 15] },
  { shot: 'S1', file: 1, id: 'main', ref: [36, 73, null, 18] },
  { shot: 'S1', file: 31, id: 'bear1', ref: [60, 34, null, 19] },
  { shot: 'S1', file: 31, id: 'main', ref: [60, 75, null, 18] },
  { shot: 'S1', file: 39, id: 'bear1', ref: [null, null, null, 28], reared: true },
  { shot: 'S2', file: 75, id: 'main', ref: [56, 60, null, 17] },
  { shot: 'S4', file: 221, id: 'arc', ref: [58, 80, null, null] },
  { shot: 'S4', file: 221, id: 'bear1', ref: [50, 22, null, null] },
  { shot: 'S4', file: 221, id: 'rack', ref: [14, 58, null, null] },
  { shot: 'S4', file: 221, id: 'fire', ref: [17, 75, null, null] },
  { shot: 'S4', file: 240, id: 'bear1', ref: [50, 22, null, null] },
  { shot: 'S4', file: 240, id: 'main', ref: [28, 72, null, null] },
  { shot: 'S5', file: 286, id: 'main', ref: [48, 70, null, null] },
  { shot: 'S5', file: 286, id: 'bear1', ref: [24, 22, null, null] },
  { shot: 'S7', file: 420, id: 'bear1', ref: [30, 40, 27, 30], reared: true },
  { shot: 'S7', file: 420, id: 'h1', ref: [null, null, 11, 14] },
  { shot: 'S6', file: 366, id: 'bluecamp', ref: [48, 61, null, null] },
  { shot: 'S6', file: 366, id: 'bear1', ref: [16, 26, null, null] },
  { shot: 'S7', file: 406, id: 'bear1', ref: [30, 43, 27, 25] },
  { shot: 'S7', file: 406, id: 'main', ref: [null, null, 14, 17] },
  { shot: 'S7', file: 406, id: 'h1', ref: [null, null, 11, 14] },
  { shot: 'S9', file: 511, id: 'bear2', ref: [60, 46, 30, 16] },
  { shot: 'S10', file: 593, id: 'furnace', ref: [31, 82, null, null] },
  { shot: 'S12', file: 737, id: 'bear2', ref: [null, null, 24, 28] },
  { shot: 'S12', file: 751, id: 'bear2', ref: [null, null, 24, 28], reared: true },
  { shot: 'S12', file: 737, id: 'bluecamp', ref: [null, null, null, null] },
];

const paths = {
  main: world.mainPath, h1: world.h1Path, h2: world.h2Path, red: world.redPath,
  bear1: world.bear1Path, bear2: world.bear2Path,
};

function visibleArc() {
  // Posts of the red palisade that actually fall in the lower frame. The ring's
  // bounding box was mostly off screen and reported the camp twenty percent off.
  const pts = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const p = project(world.RC[0] + Math.cos(a) * world.RED_R, 0.8, world.RC[1] + Math.sin(a) * world.RED_R);
    if (p[0] > 0 && p[0] < 100 && p[1] > 55 && p[1] < 100) pts.push(p);
  }
  if (pts.length < 2) return { cx: null, cy: null };
  return {
    cx: round(pts.reduce((s, p) => s + p[0], 0) / pts.length),
    cy: round(pts.reduce((s, p) => s + p[1], 0) / pts.length),
  };
}

function place(id, t, reared) {
  if (id === 'arc') return visibleArc();
  if (id === 'redcamp') return ring(world.RC[0], world.RC[1], world.RED_R);
  if (id === 'bluecamp') return ring(0, 0, world.BLUE_R);
  if (id === 'rack' || id === 'fire') {
    const pnt = id === 'rack' ? world.RACK : world.RF;
    const p = project(pnt[0], 1.2, pnt[1]);
    return { cx: round(p[0]), cy: round(p[1]) };
  }
  if (id === 'furnace') {
    // The reference mark is the molten mouth (barrel group y=0.5, scale 0.88, height 2.3),
    // not the foot at y=1.2. Fitting the foot lifted the barrel off the mark.
    const p = project(world.F[0], 0.5 + 2.3 * 0.88, world.F[1]);
    return { cx: round(p[0]), cy: round(p[1]) };
  }
  const height = H[id] * (reared && id.startsWith('bear') ? 1.85 : 1);
  let body = BODY[id];
  if (id === 'bear1' && body) {
    const rearFit = smooth(ramp(t, 13.78, 13.95)) * (1 - smooth(ramp(t, 14.12, 14.28)));
    if (rearFit > 0) body = { l: body.l, w: body.w * (1 + 0.32 * rearFit) };
  }
  const box = actor(paths[id], t, height, body);
  const k = sizeK(id, t);
  if (k !== 1 && box.h) {
    const dh = box.h * (k - 1);
    box.h = round(box.h * k);
    box.cy = round(box.cy - dh / 2);
    if (box.w) box.w = round(box.w * k);
  }
  // The standing return bear grows in height only. A uniform scale would blow his length past the reference.
  if (id === 'bear2' && box.h) {
    const stand = smooth(ramp(t, 24.22, 24.46)) * (1 - smooth(ramp(t, 24.55, 24.75)));
    const hk = 1 + 0.6 * stand;
    if (hk !== 1) {
      const dh = box.h * (hk - 1);
      box.h = round(box.h * hk);
      box.cy = round(box.cy - dh / 2);
    }
  }
  return box;
}

const rows = CHECKS.map((c) => {
  const t = (c.file - 1) / 30;
  poseAt(t);
  const ours = place(c.id, t, c.reared);
  const ref = { cx: c.ref[0], cy: c.ref[1], w: c.ref[2], h: c.ref[3] };
  const err = {};
  for (const k of ['cx', 'cy', 'w', 'h']) {
    if (ref[k] != null && ours[k] != null) err[k] = round(ours[k] - ref[k]);
  }
  let size = null;
  if (ref.h && ours.h) size = round(100 * (ours.h - ref.h) / ref.h);
  const err_px = {};
  if (err.cx != null) err_px.cx = round(err.cx * 7.2);
  if (err.cy != null) err_px.cy = round(err.cy * 9);
  if (err.w != null) err_px.w = round(err.w * 7.2);
  if (err.h != null) err_px.h = round(err.h * 9);
  return { shot: c.shot, file: c.file, id: c.id, ref, ours, err, err_px, size_err_h_pct: size };
});

// Path: feet error against the gap keyframes we have, plus a dense sample is only
// meaningful where a reference position exists. Report our feet track for the shots
// that have two or more reference centres, as the step between them.
const pathShots = ['S1', 'S4', 'S7', 'S12'];
const pathRows = [];
for (const shot of pathShots) {
  const mine = rows.filter((r) => r.shot === shot && r.err.cx != null);
  for (const r of mine) {
    pathRows.push({ shot, id: r.id, file: r.file, dx: r.err.cx, dy: r.err.cy });
  }
}

function rms(vals) {
  if (!vals.length) return null;
  return round(Math.sqrt(vals.reduce((s, v) => s + v * v, 0) / vals.length));
}
const byShot = {};
for (const r of rows) {
  const s = byShot[r.shot] || (byShot[r.shot] = { pos: [], size: [] });
  if (r.err_px.cx != null && r.err_px.cy != null) s.pos.push(r.err_px.cx ** 2 + r.err_px.cy ** 2);
  if (r.size_err_h_pct != null) s.size.push(r.size_err_h_pct);
}
const shots = Object.entries(byShot).map(([id, s]) => ({
  id,
  layout_rms_px: rms(s.pos.map(Math.sqrt)),
  size_err_h_pct_rms: rms(s.size),
}));

function report() {
  return {
    note: 'Projected through the director camera. cx,cy,w are percent of frame width, h of frame height. err_px uses 720x900. Chief height is calibrated to the file-31 gap box.',
    checks: rows,
    paths: pathRows,
    shots,
  };
}

function applyPose(pose) {
  const [tx, tz, dist, pitch, yaw = 0] = pose;
  const ph = pitch * D2R;
  const yw = yaw * D2R;
  cam.position.set(tx + dist * Math.sin(yw) * Math.cos(ph), dist * Math.sin(ph), tz + dist * Math.cos(yw) * Math.cos(ph));
  cam.up.set(0, 1, 0);
  cam.lookAt(tx, 0, tz);
  cam.updateMatrixWorld();
}

function standAt(x, z, height, body) {
  if (!body) {
    const feet = project(x, 0.05, z);
    const head = project(x, height, z);
    return { cx: (feet[0] + head[0]) / 2, cy: (feet[1] + head[1]) / 2, h: Math.abs(head[1] - feet[1]), w: 0 };
  }
  const fake = { at: () => ({ x, z }), heading: () => 0 };
  return actor(fake, 0, height, body);
}

function fit() {
  const bear0 = world.bear1Path.at(0);
  let bestOpen = null;
  for (let tx = -12; tx <= -4; tx += 1) {
    for (let tz = -18; tz <= -10; tz += 1) {
      for (let dist of [18, 20, 22, 24, 27]) {
        for (let pitch of [16, 20, 24, 28]) {
          applyPose([tx, tz, dist, pitch, 16]);
          let chief = null;
          let chiefCost = 1e9;
          for (let x = -12; x <= -3; x += 0.8) {
            for (let z = -14; z <= -5; z += 0.8) {
              const o = standAt(x, z, H.main);
              const c = (o.cx - 36) ** 2 + (o.cy - 73) ** 2 + 0.8 * (o.h - 18) ** 2;
              if (c < chiefCost) { chiefCost = c; chief = { x, z, cx: round(o.cx), cy: round(o.cy), h: round(o.h) }; }
            }
          }
          const bear = standAt(bear0.x, bear0.z, H.bear1, BODY.bear1);
          const cost = chiefCost + 0.8 * ((bear.cx - 72) ** 2 + (bear.cy - 22) ** 2 + 0.5 * (bear.h - 15) ** 2);
          if (!bestOpen || cost < bestOpen.cost) bestOpen = { cost: round(cost), tx, tz, dist, pitch, chief, bear: { cx: round(bear.cx), cy: round(bear.cy), h: round(bear.h), w: bear.w } };
        }
      }
    }
  }
  console.log('S1 open', JSON.stringify(bestOpen));

  const t4 = (221 - 1) / 30;
  const chief4 = world.mainPath.at(t4);
  const bear4 = world.bear1Path.at(t4);
  console.log('S4 world', 'chief', round(chief4.x), round(chief4.z), 'bear', round(bear4.x), round(bear4.z));
  const top4 = [];
  for (let tx = -14; tx <= 2; tx += 4) {
    for (let tz = -26; tz <= -14; tz += 3) {
      for (let dist of [16, 20, 24]) {
        for (let pitch of [40, 48, 56]) {
          for (let yaw of [-40, -25, -12, 0, 15]) {
          applyPose([tx, tz, dist, pitch, yaw]);
          const camp = ring(world.RC[0], world.RC[1], world.RED_R);
          const bear = actor(world.bear1Path, t4, H.bear1, BODY.bear1);
          const rack = project(world.RACK[0], 1.2, world.RACK[1]);
          const cost = (camp.cx - 16) ** 2 + (camp.cy - 73) ** 2
            + 0.8 * ((bear.cx - 50) ** 2 + (bear.cy - 22) ** 2)
            + 0.45 * ((rack[0] - 14) ** 2 + (rack[1] - 58) ** 2);
          const row = { cost: round(cost), tx, tz, dist, pitch, yaw, camp, bear: { cx: round(bear.cx), cy: round(bear.cy), w: bear.w, h: bear.h }, rack: [round(rack[0]), round(rack[1])] };
          top4.push(row);
        }
      }
    }
    }
  }
  top4.sort((a, b) => a.cost - b.cost);
  console.log('S4 top', JSON.stringify(top4.slice(0, 3)));
  let fine = null;
  for (let tx = -8; tx <= -2; tx += 1) {
    for (let tz = -24; tz <= -16; tz += 1) {
      for (let dist of [18, 21, 24]) {
        for (let pitch of [46, 50, 54]) {
          for (let yaw of [8, 14, 20, 26]) {
            applyPose([tx, tz, dist, pitch, yaw]);
            const camp = ring(world.RC[0], world.RC[1], world.RED_R);
            const bear = actor(world.bear1Path, t4, H.bear1, BODY.bear1);
            const rack = project(world.RACK[0], 1.2, world.RACK[1]);
            const cost = (camp.cx - 16) ** 2 + (camp.cy - 73) ** 2
              + 0.9 * ((bear.cx - 50) ** 2 + (bear.cy - 22) ** 2)
              + 0.4 * ((rack[0] - 14) ** 2 + (rack[1] - 58) ** 2);
            if (!fine || cost < fine.cost) fine = { cost: round(cost), tx, tz, dist, pitch, yaw, camp, bear: { cx: round(bear.cx), cy: round(bear.cy), w: bear.w, h: bear.h }, rack: [round(rack[0]), round(rack[1])] };
          }
        }
      }
    }
  }
  console.log('S4 fine', JSON.stringify(fine));
  applyPose([fine.tx, fine.tz, fine.dist, fine.pitch, fine.yaw]);
  let bearX = null;
  for (let x = -14; x <= 2; x += 0.5) {
    const o = standAt(x, bear4.z, H.bear1, BODY.bear1);
    const c = (o.cx - 50) ** 2 + (o.cy - 22) ** 2;
    if (!bearX || c < bearX.cost) bearX = { cost: round(c), x, cx: round(o.cx), cy: round(o.cy), h: round(o.h), w: o.w };
  }
  console.log('S4 bear x', JSON.stringify(bearX), 'rack stays', fine.rack);
  const pose4 = top4[0];
  applyPose([pose4.tx, pose4.tz, pose4.dist, pose4.pitch, pose4.yaw]);
  let bestChief4 = null;
  for (let x = -16; x <= 0; x += 0.6) {
    for (let z = -20; z <= -8; z += 0.6) {
      const o = standAt(x, z, H.main);
      const c = (o.cx - 56) ** 2 + (o.cy - 74) ** 2 + 0.5 * (o.h - 14) ** 2;
      if (!bestChief4 || c < bestChief4.cost) bestChief4 = { cost: round(c), x, z, cx: round(o.cx), cy: round(o.cy), h: round(o.h) };
    }
  }
  console.log('S4 chief place', JSON.stringify(bestChief4), 'was', round(chief4.x), round(chief4.z));

  const t7 = (406 - 1) / 30;
  const chief7 = world.mainPath.at(t7);
  const h17 = world.h1Path.at(t7);
  const bear7 = world.bear1Path.at(t7);
  console.log('S7 world', 'chief', round(chief7.x), round(chief7.z), 'h1', round(h17.x), round(h17.z), 'bear', round(bear7.x), round(bear7.z));
  let best7 = null;
  for (let tx = -10; tx <= 2; tx += 1.5) {
    for (let tz = -18; tz <= -6; tz += 1.5) {
      for (let dist = 14; dist <= 26; dist += 2) {
        for (let pitch of [28, 33, 38, 44]) {
          applyPose([tx, tz, dist, pitch, 0]);
          const bear = actor(world.bear1Path, t7, H.bear1, BODY.bear1);
          const chief = standAt(chief7.x, chief7.z, H.main);
          const h1 = standAt(h17.x, h17.z, H.h1);
          const furn = project(world.F[0], 1.2, world.F[1]);
          const cost = (bear.cx - 30) ** 2 + (bear.cy - 43) ** 2
            + 1.2 * ((bear.h - 25) ** 2 + (bear.w - 27) ** 2)
            + 1.4 * (chief.h - 17) ** 2
            + 0.8 * (h1.h - 14) ** 2
            + 0.4 * ((furn[0] - 91) ** 2 + (furn[1] - 86) ** 2);
          if (!best7 || cost < best7.cost) best7 = {
            cost: round(cost), tx, tz, dist, pitch,
            bear: { cx: round(bear.cx), cy: round(bear.cy), w: bear.w, h: bear.h },
            chief: { cx: round(chief.cx), cy: round(chief.cy), h: round(chief.h) },
            h1: { h: round(h1.h), cx: round(h1.cx), cy: round(h1.cy) },
            furn: [round(furn[0]), round(furn[1])],
          };
        }
      }
    }
  }
  console.log('S7 coarse', JSON.stringify(best7));

  const t5 = (286 - 1) / 30;
  poseAt(t5);
  const c5 = world.mainPath.at(t5);
  const b5 = world.bear1Path.at(t5);
  console.log('S5 now', 't', round(t5), 'chief world', round(c5.x), round(c5.z), 'screen', JSON.stringify(standAt(c5.x, c5.z, H.main) && { cx: round(standAt(c5.x, c5.z, H.main).cx), cy: round(standAt(c5.x, c5.z, H.main).cy), h: round(standAt(c5.x, c5.z, H.main).h) }),
    'bear world', round(b5.x), round(b5.z), JSON.stringify(actor(world.bear1Path, t5, H.bear1, BODY.bear1)));
}

if (process.argv[2] === 'fit4') {
  const t = (221 - 1) / 30;
  const best = [];
  for (let tx = -18; tx <= -2; tx += 2) {
    for (let tz = -26; tz <= -12; tz += 2) {
      for (let dist of [16, 20, 24, 28]) {
        for (let pitch of [42, 48, 54]) {
          for (let yaw of [-20, -8, 0, 12, 24]) {
            applyPose([tx, tz, dist, pitch, yaw]);
            const fire = project(world.RF[0], 0.5, world.RF[1]);
            const rack = project(world.RACK[0], 1.2, world.RACK[1]);
            const bear = actor(world.bear1Path, t, H.bear1 * sizeK('bear1', t), BODY.bear1);
            const cost = (fire[0] - 17) ** 2 + (fire[1] - 75) ** 2
              + 0.7 * ((bear.cx - 50) ** 2 + (bear.cy - 22) ** 2)
              + 0.5 * ((rack[0] - 14) ** 2 + (rack[1] - 58) ** 2);
            best.push({ cost: round(cost), tx, tz, dist, pitch, yaw, fire: [round(fire[0]), round(fire[1])], rack: [round(rack[0]), round(rack[1])], bear: [round(bear.cx), round(bear.cy), bear.h] });
          }
        }
      }
    }
  }
  best.sort((a, b) => a.cost - b.cost);
  console.log(JSON.stringify(best.slice(0, 4), null, 2));
} else if (process.argv[2] === 'fit') fit();
else console.log(JSON.stringify(report(), null, 2));
