// The Steam achievements (28/11/2026): what unlocks each one in the Waves. Their API names are the ones to create in
// Steamworks (App Admin > Stats & Achievements), with the names and descriptions of steam/achievements.md; the game asks
// the Steam helper to unlock them (src/client/steam.ts): only in the desktop program with Steam open, and never in a
// test run (the Esc menu's test tools) nor the Horde.
import { ORB_TYPES } from '../sim/orbTypes';
import { steamAchieve } from './steam';
import { WAVE_MOD_KINDS, loadWavesRecord, type WaveMod } from './waves';
import { WAVES_CARDS, type CardID } from './wavesCards';
import { UPGRADES, WAVES_SKINS, loadProgress, ownsType, skinWave } from './wavesProgress';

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
  // (20/12/2026, Erick: the collections and the easy ones; the Workshop's two)
  'ALL_WAVE_MODS',
  'ALL_CARDS',
  'ALL_ORB_TYPES',
  'ALL_SKINS',
  'METAL_CRATE',
  'FIRST_CHALLENGE',
  'WORKSHOP_MAXED',
  'WORKSHOP_COMPLETE',
] as const;

/** What the collections have seen so far (this save's, Steam's cloud with it): the special waves and the cards. */
const SEEN_KEY = 'madorbs.achSeen';
type Seen = { mods: string[]; cards: string[] };
function loadSeen(): Seen {
  try {
    const r = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null') as Partial<Seen> | null;
    return { mods: Array.isArray(r?.mods) ? r.mods : [], cards: Array.isArray(r?.cards) ? r.cards : [] };
  } catch {
    return { mods: [], cards: [] };
  }
}
function saveSeen(s: Seen): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

/** A special wave played (in a run that counts): ALL_WAVE_MODS once every kind has been. */
export function achieveMod(mod: WaveMod): void {
  const s = loadSeen();
  if (!s.mods.includes(mod)) {
    s.mods.push(mod);
    saveSeen(s);
  }
  if (WAVE_MOD_KINDS.every((m) => s.mods.includes(m))) steamAchieve('ALL_WAVE_MODS');
}

/** A card picked (in a run that counts): ALL_CARDS once every card of the Waves (WAVES_CARDS) has been. */
export function achieveCard(id: CardID): void {
  if (!WAVES_CARDS.some((c) => c.id === id)) return;
  const s = loadSeen();
  if (!s.cards.includes(id)) {
    s.cards.push(id);
    saveSeen(s);
  }
  if (WAVES_CARDS.every((c) => s.cards.includes(c.id))) steamAchieve('ALL_CARDS');
}

/** Progress the save keeps: every Orb type bought, every style won, an upgrade at its last level, all of them there. */
export function achieveProgress(): void {
  const p = loadProgress();
  if (ORB_TYPES.every((t) => ownsType(p, t))) steamAchieve('ALL_ORB_TYPES');
  const top = Math.max(...WAVES_SKINS.map((s) => skinWave(s) ?? 0));
  if ((loadWavesRecord()?.wave ?? 0) >= top) steamAchieve('ALL_SKINS');
  // (the last level of its list: the Mastery past it doesn't count)
  const maxed = UPGRADES.filter((u) => p.levels[u.id] >= u.costs.length);
  if (maxed.length) steamAchieve('WORKSHOP_MAXED');
  if (maxed.length === UPGRADES.length) steamAchieve('WORKSHOP_COMPLETE');
}

/** The waves beaten so far: every achievement up to `beaten`. */
export function achieveWaves(beaten: number): void {
  for (const n of WAVE_ACHIEVEMENTS) if (beaten >= n) steamAchieve(`WAVE_${n}`);
}

/** The Workshop's Power reached: every achievement up to it. */
export function achievePower(power: number): void {
  achieveProgress();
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

export function achieve(name: 'NUKE_DEFUSED' | 'MYTHIC_CARD' | 'METAL_CRATE' | 'FIRST_CHALLENGE'): void {
  steamAchieve(name);
}
