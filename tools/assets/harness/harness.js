// Renders the scene exactly as src/ builds it (textures come from src/assets), plus a category-ID pass
// for tools/assets/score.py. Served by Vite at /tools/assets/harness/.
// The beauty pass goes through the frozen render baseline (src/render/pipeline.js createPost);
// the ID pass renders raw. window.__ready, window.__seek(t), window.__id(on): on renders flat category colours (CATS).
import * as THREE from 'three';
import { Director } from '/src/director.js';
import { loadAssets } from '/src/assets/index.js';
import { createRenderer, createPost } from '/src/render/pipeline.js';

export const CATS = [
  'ground', 'patch', 'post', 'band', 'cap', 'roofBlue', 'roofGold', 'townRoof', 'townWall', 'tower',
  'furnace', 'tree', 'bearWhite', 'bearArmor', 'parka', 'meat', 'sticks', 'cabinWall', 'fur', 'face',
  'furnaceBase',
];
const idColor = (i) => new THREE.Color().setRGB(((i * 67 + 40) % 256) / 255, ((i * 151 + 90) % 256) / 255, ((i * 211 + 170) % 256) / 255, THREE.SRGBColorSpace);
window.__cats = CATS.map((c, i) => [c, '#' + idColor(i).getHexString(THREE.SRGBColorSpace)]);

const params = new URLSearchParams(location.search);
const renderer = createRenderer(document.getElementById('gl'), { capture: true });
const noop = new Proxy(function () {}, { get: () => noop, apply: () => noop });
const assetsReady = loadAssets(renderer);
const director = new Director(renderer, noop);
const { scene } = director;
await assetsReady;
const images = { dirt_patch: { image: await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = '/assets/textures/dirt_patch.webp'; }) } };

const catOf = new Map();
const tag = (obj, cat) => obj.traverse((o) => o.isMesh && catOf.set(o, cat));
const tagIf = (obj, pred, cat) => obj.traverse((o) => o.isMesh && pred(o) && catOf.set(o, cat));
const usesColor = (hex) => (o) => !Array.isArray(o.material) && o.material.color && o.material.color.getHex() === hex;
const replace = (obj, pred, m) => obj.traverse((o) => o.isMesh && pred(o) && (o.material = m));

const ground = scene.children.find((o) => o.isMesh && o.geometry.parameters && o.geometry.parameters.width === 1600);
tag(ground, 'ground');
const patches = ['patchBlue', 'patchRed', 'patchOrange', 'patchTown', 'patchEnd'].map((k) => director[k]);
patches.forEach((p) => tag(p, 'patch'));
const fences = [director.blueFence, director.redFence, director.orangeFence];
fences.forEach((f) => {
  catOf.set(f.post, 'post');
  catOf.set(f.band, 'band');
  catOf.set(f.cap, 'cap');
});
const allCabins = [];
const cabinKind = new Map();
director.cabins.forEach((c) => (allCabins.push(c), cabinKind.set(c, 'roofBlue')));
director.cabinsO.forEach((c) => (allCabins.push(c), cabinKind.set(c, 'roofGold')));
director.town.children.filter((c) => c.userData && c.userData.roofMat).forEach((c) => (allCabins.push(c), cabinKind.set(c, 'townRoof')));
allCabins.forEach((c) => {
  const roof = c.userData.roofMat;
  tagIf(c, (o) => o.material === roof, cabinKind.get(c));
  tagIf(c, (o) => o.geometry.type === 'BoxGeometry' && o.position.y > 0.5 && o.position.y < 1.2 && o.material !== roof, 'cabinWall');
  tagIf(c, (o) => o.geometry.type === 'ShapeGeometry', 'cabinWall');
});
const townWall = director.town.children[0];
tag(townWall, 'townWall');
tag(director.tower, 'tower');
[director.furnace, director.furnaceO].forEach((f) => {
  tagIf(f.userData.barrel, (o) => o.geometry.type === 'CylinderGeometry', 'furnace');
  // stone struts, fire chamber and logs under the barrel
  f.children.filter((c) => c !== f.userData.barrel).forEach((c) => tagIf(c, () => true, 'furnaceBase'));
});
tag(director.trees, 'tree');
director.trees.children.forEach((m, i) => i === 0 && catOf.delete(m));
const furOf = (b) => b.userData.fur;
tagIf(director.bear1, (o) => o.material === furOf(director.bear1), 'bearWhite');
tagIf(director.bear2, (o) => o.material === furOf(director.bear2), 'bearArmor');
catOf.set(director.ball, 'bearArmor');
catOf.set(director.meat.mesh, 'meat');
catOf.set(director.sticks.mesh, 'sticks');
for (const s of [director.main, director.h1, director.h2, director.red, director.endGuy, ...director.orangeFolk]) {
  const { torso, armL, head } = s.userData;
  const coat = [torso.children[0].material, armL.children[0].material];
  if (s === director.main) tagIf(s, (o) => coat.includes(o.material), 'parka');
  const fur = torso.children[1].material;
  tagIf(s, (o) => o.material === fur, 'fur');
  catOf.set(head.children[0], 'face');
}


/* --------------------------------------------------------------- ID pass */
const idMats = CATS.map((c, i) => new THREE.MeshBasicMaterial({ color: idColor(i) }));
const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
const alphaCanvas = (() => {
  const img = images.dirt_patch.image;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) d.data[i] = d.data[i + 1] = d.data[i + 2] = d.data[i + 3];
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255;
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
})();
const patchId = new THREE.MeshBasicMaterial({ color: idColor(CATS.indexOf('patch')), alphaMap: alphaCanvas, alphaTest: 0.5 });

const saved = [];
function setId(on) {
  if (on) {
    saved.length = 0;
    saved.push(['bg', scene.background, scene.fog]);
    scene.background = new THREE.Color(0x000000);
    scene.fog = null;
    scene.traverse((o) => {
      if (o.isSprite || o.isPoints || o.isLine) {
        saved.push(['vis', o, o.visible]);
        o.visible = false;
        return;
      }
      if (!o.isMesh) return;
      const cat = catOf.get(o);
      const m = o.material;
      const transparent = Array.isArray(m) ? false : m.transparent || m.blending === THREE.AdditiveBlending;
      saved.push(['mat', o, m, o.instanceColor || null]);
      if (o.isInstancedMesh) o.instanceColor = null;
      if (cat === 'patch' && m.opacity < 0.5) {
        saved.push(['vis', o, o.visible]);
        o.visible = false;
      } else if (cat === 'patch') o.material = patchId;
      else if (cat) o.material = idMats[CATS.indexOf(cat)];
      else if (transparent) {
        saved.push(['vis', o, o.visible]);
        o.visible = false;
      } else o.material = black;
    });
  } else {
    for (let i = saved.length - 1; i >= 0; i--) {
      const s = saved[i];
      if (s[0] === 'bg') [, scene.background, scene.fog] = s;
      else if (s[0] === 'vis') s[1].visible = s[2];
      else {
        s[1].material = s[2];
        if (s[3]) s[1].instanceColor = s[3];
      }
    }
    saved.length = 0;
  }
}

let lastT = 0;
const post = createPost(renderer, scene, director.camera);
const beauty = () => post.render(lastT, director.camDist);
/** Flat ID colours must bypass tone mapping and the post chain. */
function renderRaw() {
  const tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.render(scene, director.camera);
  renderer.toneMapping = tm;
}
window.__seek = (t) => {
  lastT = t;
  director.update(t);
  beauty();
  return true;
};
window.__id = (on) => {
  director.update(lastT);
  setId(on);
  if (on) renderRaw();
  else beauty();
  if (on) setId(false);
  return true;
};
window.__director = director;
window.__render = () => (beauty(), true);
const _bb = new THREE.Box3();
const _v3 = new THREE.Vector3();
const _rt = new THREE.WebGLRenderTarget(720, 900);
/** Pixel boxes [x0, y0, x1, y1, area] of named director objects (occluded parts excluded) at the last seek. */
window.__masks = (names) => {
  const objs = [];
  for (const name of names) {
    let obj = director;
    for (const k of name.split('.')) obj = obj && obj[k];
    if (obj && obj.isObject3D) objs.push([name, obj]);
  }
  director.update(lastT);
  setId(true);
  const owner = new Map();
  objs.forEach(([, obj], i) => obj.traverse((o) => o.isMesh && owner.set(o, i)));
  const mats = objs.map((_, i) => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((i + 1) / 255, 1, 0, THREE.LinearSRGBColorSpace) }));
  const swapped = [];
  scene.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    swapped.push([o, o.material]);
    o.material = owner.has(o) ? mats[owner.get(o)] : black;
  });
  const prevSize = renderer.getRenderTarget();
  renderer.setRenderTarget(_rt);
  renderRaw();
  const buf = new Uint8Array(720 * 900 * 4);
  renderer.readRenderTargetPixels(_rt, 0, 0, 720, 900, buf);
  renderer.setRenderTarget(prevSize);
  for (const [o, m] of swapped) o.material = m;
  setId(false);
  const box = objs.map(() => [Infinity, Infinity, -Infinity, -Infinity, 0]);
  for (let y = 0; y < 900; y++) for (let x = 0; x < 720; x++) {
    const i = (y * 720 + x) * 4;
    if (buf[i + 1] < 128) continue;
    const k = buf[i] - 1;
    if (k < 0 || k >= objs.length) continue;
    const b = box[k], yy = 899 - y;
    if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (yy < b[1]) b[1] = yy; if (yy > b[3]) b[3] = yy; b[4]++;
  }
  const out = {};
  objs.forEach(([n], i) => { if (box[i][4]) out[n] = box[i]; });
  return out;
};
/** Screen-space boxes [x0, y0, x1, y1] (720x900 px) of the visible meshes of named director objects at the last seek. */
window.__boxes = (names) => {
  const out = {};
  const cam = director.camera;
  for (const name of names) {
    let obj = director;
    for (const k of name.split('.')) obj = obj && obj[k];
    if (!obj || !obj.isObject3D) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    obj.updateMatrixWorld(true);
    obj.traverseVisible((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      o.geometry.computeBoundingBox();
      _bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      for (let i = 0; i < 8; i++) {
        _v3.set(i & 1 ? _bb.max.x : _bb.min.x, i & 2 ? _bb.max.y : _bb.min.y, i & 4 ? _bb.max.z : _bb.min.z).project(cam);
        const x = (_v3.x * 0.5 + 0.5) * 720, y = (-_v3.y * 0.5 + 0.5) * 900;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    });
    if (x0 < Infinity) out[name] = [x0, y0, x1, y1].map((v) => Math.round(v));
  }
  return out;
};
window.__ready = Promise.resolve(window.__seek(0));
