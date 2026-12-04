import * as THREE from 'three';
export { PAL, lam, basic, canvasTex, makePatch, makeGroundGlow, Fence, angDiff,
  makeSurvivor, makeBear, makeCampfire, makeFirePit, makeFurnace, makeFurnace2, makeBigFurnace,
  makeCabin, makeTower, makeHologram, makeRack, makeTrees, makeTownWall, Chunks,
  snowGroundMaterial, trenchMaterial } from './models.js';
import { loadTextures } from './textures.js';

export const API_VERSION = 1;

/**
 * Factories (frozen with API_VERSION 1):
 * makePatch(color), makeGroundGlow(color),
 * Fence({ cx, cz, r, band, gap, gates, seed, postH, spacing }),
 * makeSurvivor({ color, scale, beard, legs }), makeBear({ armored, scale }),
 * makeCampfire(), makeFirePit(), makeFurnace(), makeFurnace2(), makeBigFurnace(),
 * makeCabin({ style, w, d, h }), makeTower(), makeHologram(obj), makeRack(),
 * makeTrees(spots), makeTownWall(R), Chunks(n, geo, colors).
 * Additive in API 1: makeCabin({ roof: 'town' }) picks the snow-heavy town roof;
 * snowGroundMaterial(size) and trenchMaterial(length, color) texture the ground plane and end-card trench.
 * Characters expose root.pose(params) and root.userData joints.
 * Fences expose update({ open, burn, burnAt, vanish, hidden }), charAt, fire(front).
 * Campfires expose animate(t, level). Chunks exposes update(fn).
 * Cabins expose userData.roofMat / winMat, and (additive) userData.ridge, the ridge-top height. Furnaces expose userData.barrel / melt / melt2 / glowMat; the barrel furnace's base glow follows melt.visible. The dome and town furnaces expose (additive) userData.glowMat for their always-lit fire slots.
 * Towers expose setLevel(n) and userData.tier. Racks expose userData.logs.
 */
export async function loadAssets(renderer) {
  await loadTextures(renderer);
  return API_VERSION;
}
