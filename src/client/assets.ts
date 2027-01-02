// Preloads the models/textures the game needs synchronously while rendering
// (GameVar::loadModels / loadTextures in the original).
import type * as THREE from 'three';
import { loadDko, type DkoModel } from './engine/dko';
import { loadTextureAsync } from './engine/textures';
import { weaponDefs } from '../sim/gameVar';
import { WEAPON_KNIVES, WEAPON_MINIBOT, WEAPON_SHIELD } from '../sim/constants';
import { prepareGear } from './render/gear';
import { prepareProps } from './render/props';

// What is still drawn from the original's files (the other weapons and things are made in code: render/guns.ts, props.ts)
const MODEL_WEAPONS = [WEAPON_KNIVES, WEAPON_SHIELD, WEAPON_MINIBOT];
export const MODEL_SHIELD_MAGNET = 'main/models/ShieldMagnet.DKO';
/** CTF (Map::dko_flag / dko_flagPod): [blue, red]. */
export const MODEL_FLAGS = ['main/models/BlueFlag.DKO', 'main/models/RedFlag.DKO'] as const;
export const MODEL_FLAG_PODS = ['main/models/BlueFlagPod.DKO', 'main/models/RedFlagPod.DKO'] as const;

const models = new Map<string, DkoModel>();
const textures = new Map<string, THREE.Texture>();

export const TEXTURES = {
  baboShadow: 'main/textures/BaboShadow.tga',
  baboHalo: 'main/textures/BaboHalo.tga',
  nuzzleFlash: 'main/textures/nuzzleFlash.tga',
  shotGlow: 'main/textures/shotGlow.tga',
  smoke1: 'main/textures/Smoke1.tga',
} as const;

export function getModel(path: string): DkoModel {
  const m = models.get(path);
  if (!m) throw new Error(`model not preloaded: ${path}`);
  return m;
}

export function getTexture(path: string): THREE.Texture {
  const t = textures.get(path);
  if (!t) throw new Error(`texture not preloaded: ${path}`);
  return t;
}

export async function preloadAssets(onProgress?: (done: number, total: number) => void): Promise<void> {
  const modelPaths = new Set<string>([MODEL_SHIELD_MAGNET, ...MODEL_FLAGS, ...MODEL_FLAG_PODS, ...MODEL_WEAPONS.map((id) => weaponDefs[id].model)]);
  const texPaths = Object.values(TEXTURES);
  const total = modelPaths.size + texPaths.length;
  let done = 0;
  const step = () => onProgress?.(++done, total);
  await Promise.all([
    ...[...modelPaths].map(async (p) => {
      const model = await loadDko(p);
      models.set(p, model);
      // (its pictures too: one that arrives after the match began is sent to the video card in the middle of a fight)
      await Promise.all(model.materials.map((m) => m.texDiffuse && loadTextureAsync(m.texDiffuse).catch(() => null)));
      step();
    }),
    ...texPaths.map(async (p) => {
      textures.set(p, await loadTextureAsync(p));
      step();
    }),
  ]);
  // (now, not the first time each is seen: a new crate in the middle of a fight stalled it. The weapons come with the HUD's pictures)
  prepareProps();
  prepareGear();
}
