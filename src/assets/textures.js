import * as THREE from 'three';
import manifest from './texture-manifest.json';

// Factories run synchronously before loadAssets() resolves, so tex() hands out textures at once and
// fills in their images when the files arrive. loadTextures() resolves once every file has loaded.
// manifest.sources.crops switches entries that carry a "crop" file to reference-derived art; it stays
// false until the user confirms rights to the in-game art.

const BASE = `${import.meta.env.BASE_URL}assets/textures/`;
const useCrops = !!manifest.sources.crops;
const sources = new Map();
let anisotropy = 4;

function source(name) {
  let s = sources.get(name);
  if (s) return s;
  const e = manifest.textures[name];
  s = { image: null, users: [], promise: null };
  sources.set(name, s);
  if (typeof Image === 'undefined') {
    s.promise = Promise.resolve(false);
    return s;
  }
  const img = new Image();
  s.promise = new Promise((resolve) => {
    img.onload = () => {
      s.image = img;
      for (const t of s.users) {
        t.image = img;
        t.needsUpdate = true;
      }
      s.users.length = 0;
      resolve(true);
    };
    img.onerror = () => {
      console.warn(`texture ${name} failed to load`);
      resolve(false);
    };
  });
  img.src = BASE + (useCrops && e.crop ? e.crop : e.file);
  return s;
}

export function hasTexture(name) {
  return name in manifest.textures;
}

/** A texture from the baked set, or null if the set has no such entry. repeat: [u, v]. */
export function tex(name, repeat = [1, 1]) {
  const e = manifest.textures[name];
  if (!e) return null;
  const s = source(name);
  const t = new THREE.Texture();
  t.colorSpace = e.colorSpace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = e.wrap === 'repeat' ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = anisotropy;
  if (s.image) {
    t.image = s.image;
    t.needsUpdate = true;
  } else s.users.push(t);
  return t;
}

/** Starts loading every texture in the set and resolves when all have loaded (or failed). */
export async function loadTextures(renderer) {
  if (renderer && renderer.capabilities) anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const name of Object.keys(manifest.textures)) source(name);
  const ok = await Promise.all([...sources.values()].map((s) => s.promise));
  return ok.every(Boolean);
}

export { manifest as textureManifest };
