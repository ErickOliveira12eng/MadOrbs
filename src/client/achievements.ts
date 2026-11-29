// The Steam achievements (28/11/2026): what unlocks each one in the Waves. Their API names are the ones to create in
// Steamworks (App Admin > Stats & Achievements), with the names and descriptions of steam/achievements.md; the game asks
// the Steam helper to unlock them (src/client/steam.ts): only in the desktop program with Steam open, and never in a
// test run (the Esc menu's test tools) nor the Horde.
import { steamAchieve } from './steam';
import type { BossKind } from './waves';

/** The Workshop's Power (wavesPower, with the starting weapon chosen) that gives an achievement. */
export const POWER_ACHIEVEMENTS = [1000, 2000, 5000, 10000] as const;

/** The waves beaten (with their boss down, as for the record) that give an achievement. */
export const WAVE_ACHIEVEMENTS = [10, 20, 30, 50, 75, 100, 150, 200] as const;

export const ACHIEVEMENTS = {
  ...Object.fromEntries(WAVE_ACHIEVEMENTS.map((n) => [`WAVE_${n}`, n])),
  ...Object.fromEntries(POWER_ACHIEVEMENTS.map((n) => [`POWER_${n}`, n])),
  BOSS_EYE: 'eye',
  BOSS_GUNNER: 'gunner',
  BOSS_PYRO: 'pyro',
  BOSS_BULL: 'bull',
  BOSS_SUMMONER: 'summoner',
  MINI_BOSS: 'mini',
  NUKE_DEFUSED: 'nuke',
  CHALLENGE: 'goal',
  METAL_CRATE: 'metal',
  MYTHIC_CARD: 'mythic',
  WORKSHOP: 'workshop',
  MASTERY: 'mastery',
} as const;

/** The waves beaten so far: every achievement up to `beaten`. */
export function achieveWaves(beaten: number): void {
  for (const n of WAVE_ACHIEVEMENTS) if (beaten >= n) steamAchieve(`WAVE_${n}`);
}

/** The Workshop's Power reached: every achievement up to it. */
export function achievePower(power: number): void {
  for (const n of POWER_ACHIEVEMENTS) if (power >= n) steamAchieve(`POWER_${n}`);
}

/** A boss of this kind down. */
export function achieveBoss(kind: BossKind): void {
  steamAchieve(`BOSS_${kind.toUpperCase()}`);
}

export function achieve(name: 'MINI_BOSS' | 'NUKE_DEFUSED' | 'CHALLENGE' | 'METAL_CRATE' | 'MYTHIC_CARD' | 'WORKSHOP' | 'MASTERY'): void {
  steamAchieve(name);
}
