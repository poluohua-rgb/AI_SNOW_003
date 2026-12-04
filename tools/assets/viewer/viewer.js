// Lays out every factory model on a 1 m grid and reports world bounding boxes (window.__dims).
// Served by Vite at /tools/assets/viewer/. ?view=front|side|top|game, ?only=name1,name2
import * as THREE from 'three';
import * as A from '/src/assets/index.js';

const params = new URLSearchParams(location.search);
const view = params.get('view') || 'front';
const only = params.get('only') ? params.get('only').split(',') : null;
const W = Number(params.get('w') || 1600);
const H = Number(params.get('h') || 700);

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.setPixelRatio(1);
await A.loadAssets(renderer);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd4dfed);
scene.add(new THREE.HemisphereLight(0xbddaff, 0x9fb4dc, 2.39));
const sun = new THREE.DirectionalLight(0xffe5a1, 1.57);
sun.position.set(-8, 12, 10);
scene.add(sun);

const fence = (band, postH) => {
  const f = new A.Fence({ cx: 0, cz: 0, r: 2.2, band, seed: 1, postH });
  return f.group;
};
const charredFence = () => {
  const f = new A.Fence({ cx: 0, cz: 0, r: 2.2, band: A.PAL.orange, seed: 3, postH: 1.35 });
  f.update({ burn: 1, burnAt: 0 });
  return f.group;
};
const MODELS = {
  chief: () => A.makeSurvivor({ beard: true, scale: 1.0 }),
  recruit: () => A.makeSurvivor({ scale: 0.82 }),
  red: () => A.makeSurvivor({ color: A.PAL.parkaRed, scale: 0.95, legs: 0x5a2a2a }),
  orangeFolk: () => A.makeSurvivor({ color: 0xd2452f, scale: 0.75, legs: 0x5a2a22 }),
  endGuy: () => A.makeSurvivor({ color: 0xb9895e, scale: 1.25, legs: 0x6a4a3a }),
  bearWhite: () => A.makeBear({ scale: 1.02 }),
  bearArmor: () => A.makeBear({ armored: true, scale: 1.25 }),
  fenceBlue: () => fence(A.PAL.blue, 1.15),
  fenceOrange: () => fence(A.PAL.orange, 1.35),
  fenceCharred: charredFence,
  cabinBlue: () => A.makeCabin({ style: 'blue' }),
  cabinGold: () => {
    const c = A.makeCabin({ style: 'gold', w: 4.0, d: 3.2 });
    c.scale.setScalar(0.85);
    return c;
  },
  cabinTown: () => {
    const c = A.makeCabin({ style: 'blue', w: 4.5, d: 3.4, roof: 'town' });
    c.scale.setScalar(0.66);
    return c;
  },
  tower: () => A.makeTower(),
  tower2: () => {
    const t = A.makeTower();
    t.setLevel(2);
    return t;
  },
  furnace: () => A.makeFurnace(),
  furnace2: () => A.makeFurnace2(),
  bigFurnace: () => {
    const f = A.makeBigFurnace();
    f.scale.set(0.8, 1.2, 0.8);
    return f;
  },
  campfire: () => A.makeCampfire(),
  rack: () => A.makeRack(),
  townWall: () => A.makeTownWall(20),
};

const names = Object.keys(MODELS).filter((k) => !only || only.includes(k));
const dims = {};
let x = 0;
const box = new THREE.Box3();
const _b = new THREE.Box3();
function visibleBox(root, out) {
  out.makeEmpty();
  root.traverseVisible((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    o.geometry.computeBoundingBox();
    out.union(_b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
  });
  root.traverseVisible((o) => {
    if (!o.isInstancedMesh) return;
    const m = new THREE.Matrix4();
    o.geometry.computeBoundingBox();
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      if (m.determinant() === 0) continue;
      out.union(_b.copy(o.geometry.boundingBox).applyMatrix4(m).applyMatrix4(o.matrixWorld));
    }
  });
  return out;
}
const size = new THREE.Vector3();
const placed = [];
for (const name of names) {
  const o = MODELS[name]();
  o.updateMatrixWorld(true);
  visibleBox(o, box);
  box.getSize(size);
  dims[name] = { w: +size.x.toFixed(2), h: +size.y.toFixed(2), d: +size.z.toFixed(2), minY: +box.min.y.toFixed(2) };
  if (name === 'townWall') continue;
  const cx = (box.min.x + box.max.x) / 2;
  o.position.x = x - cx + size.x / 2;
  x += size.x + 1;
  scene.add(o);
  placed.push(name);
}
const grid = new THREE.GridHelper(Math.ceil(x) * 2 + 4, Math.ceil(x) * 2 + 4, 0x6080a0, 0x9ab0c8);
grid.position.x = x / 2;
scene.add(grid);
const span = Math.max(x, 4);
const aspect = W / H;
const halfH = Math.max(span / aspect / 2 + 0.5, Number(params.get('minh') || 4));
const cam = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, -200, 200);
if (view === 'front') cam.position.set(x / 2, halfH - 0.5, 50);
else if (view === 'side') {
  cam.position.set(x / 2 + 50, halfH - 0.5, 0);
}
// 'game': the ad's raised three-quarter camera (about 35 degrees down, 30 degrees off the front)
else if (view === 'game') cam.position.set(x / 2 + 25, halfH - 0.5 + 35, 43);
else cam.position.set(x / 2, 50, 0.01);
cam.lookAt(x / 2, view === 'top' ? 0 : halfH - 0.5, 0);
scene.add(cam);
renderer.render(scene, cam);
document.getElementById('dims').textContent = Object.entries(dims).map(([k, d]) => `${k.padEnd(12)} w ${d.w}  h ${d.h}  d ${d.d}`).join('\n');
window.__dims = dims;
window.__ready = true;
