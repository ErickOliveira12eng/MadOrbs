// The Steam achievements (28/11/2026): what unlocks each one in the Waves. Their API names are the ones to create in
// Steamworks (App Admin > Stats & Achievements), with the names and descriptions of steam/achievements.md; the game asks
// the Steam helper to unlock them (src/client/steam.ts): only in the desktop program with Steam open, and never in a
// test run (the Esc menu's test tools) nor the Horde.
import { steamAchieve } from './steam';

/** The Workshop's Power (wavesPower, with the starting weapon chosen) that gives an achievement. */
export const POWER_ACHIEVEMENTS = [1000, 2000, 5000, 10000] as const;

/** The waves beaten (with their boss down, as for the record) that give an achievement. */
export const WAVE_ACHIEVEMENTS = [10, 20, 30, 50, 75, 100, 150, 200] as const;

/** The kills of every Waves run together that give KILLS_10000. */
export const KILLS_GOAL = 10_000;
/** The kills of the Waves runs ended so far, in this program's save (and Steam's cloud with it). */
const KILLS_KEY = 'madorbs.wavesKills';

/** The ones on Steam (Erick uploaded these: the bosses', the challenge's, the crate's and the Workshop's left, 28/11/2026). */
export const ACHIEVEMENTS = [
  ...WAVE_ACHIEVEMENTS.map((n) => `WAVE_${n}`),
  ...POWER_ACHIEVEMENTS.map((n) => `POWER_${n}`),
  'NUKE_DEFUSED',
  'MYTHIC_CARD',
  'KILLS_10000',
] as const;

/** The waves beaten so far: every achievement up to `beaten`. */
export function achieveWaves(beaten: number): void {
  for (const n of WAVE_ACHIEVEMENTS) if (beaten >= n) steamAchieve(`WAVE_${n}`);
}

/** The Workshop's Power reached: every achievement up to it. */
export function achievePower(power: number): void {
  for (const n of POWER_ACHIEVEMENTS) if (power >= n) steamAchieve(`POWER_${n}`);
}

/** The kills of the Waves runs ended so far. */
export function wavesKills(): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(KILLS_KEY)) || 0));
  } catch {
    return 0;
  }
}

/** A run's kills, added when it ends (never a test run's). */
export function addWavesKills(kills: number): void {
  if (!(kills > 0)) return;
  try {
    localStorage.setItem(KILLS_KEY, String(wavesKills() + Math.floor(kills)));
  } catch {
    /* storage unavailable */
  }
}

/** The kills so far with this run's: KILLS_10000 once they pass the goal. */
export function achieveKills(runKills: number): void {
  if (wavesKills() + runKills >= KILLS_GOAL) steamAchieve('KILLS_10000');
}

export function achieve(name: 'NUKE_DEFUSED' | 'MYTHIC_CARD'): void {
  steamAchieve(name);
}
