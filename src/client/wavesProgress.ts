// The waves mode's progress that outlives a run (a roguelite): Cores earned in every run (the waves
// survived, the kills, the bosses, a new record), spent in the Workshop on permanent upgrades; the
// milestones of the record (starting weapons, exclusive Orbs) and the checkpoints to start from.
// Kept in this browser (madorbs.wavesProgress) and, signed in, in the account (waves_progress).
import { DEMO, DEMO_ABILITY_LEVELS, DEMO_LAST_WAVE } from './demo';
import type { CrownTier } from '../sim/crowns';
import type { Finish } from '../sim/finishes';
import { DEMO_TYPES, ORB_TYPE_PRICE, isOrbType, type OrbType } from '../sim/orbTypes';
import { WEAPON_BAZOOKA, WEAPON_CHAIN_GUN, WEAPON_DUAL_MACHINE_GUN, WEAPON_FLAME_THROWER, WEAPON_SMG } from '../sim/constants';
import { FINAL, PERM_KINDS, expectedLevel, waveSpec, type PermKind } from './waves';
import { CARDS, type CardID, type CardLevels } from './wavesCards';

export type UpgradeID =
  | 'life' | 'armor' | 'damage' | 'fire' | 'speed' | 'lives' | 'grenades' | 'luck' | 'drops' | 'breather' | 'cap' | 'dash' | 'barrier' | 'shock' | 'reroll' | 'magnet'
  // (the full game's, 13/12/2026: Upgrade.full)
  | 'crit' | 'critDamage' | 'execute' | 'regen' | 'dodge' | 'vampire' | 'rebirth' | 'overload' | 'turret' | 'startCard' | 'coreBonus' | 'explosives';

/** The Workshop's kinds of upgrade (its list, src/menu/wavesModal.ts): the last three are in the other tab. */
export type UpgradeGroup = 'attack' | 'defense' | 'survival' | 'abilities' | 'cards' | 'limits';

export interface Upgrade {
  id: UpgradeID;
  /** The price of each level (its length is the top level). */
  costs: number[];
  /** Its kind, in the Workshop's list. */
  group: UpgradeGroup;
  /** Only in the Horde's Workshop (src/client/hordeProgress.ts): the Waves' doesn't list it (none since 18/11/2026). */
  horde?: boolean;
  /**
   * The full game's (Erick, 06/12/2026 shown locked; 13/12/2026 working, "locked in the demo only"): the demo lists it
   * with a lock and never sells it (demoTop 0).
   */
  full?: boolean;
}

/** The Workshop's upgrades, in the order of its list. */
export const UPGRADES: Upgrade[] = [
  { id: 'damage', costs: [80, 150, 250, 400, 600], group: 'attack' },
  { id: 'fire', costs: [80, 150, 250, 400, 600], group: 'attack' },
  { id: 'grenades', costs: [100, 220, 400], group: 'attack' },
  // The grenades' and molotovs' damage (Erick, 22/12/2026): EXPLOSIVES_STEP a level, whole (not halved as the other bonuses)
  { id: 'explosives', costs: [100, 200, 340, 520, 750], group: 'attack' },
  { id: 'life', costs: [60, 120, 200, 320, 500], group: 'defense' },
  { id: 'armor', costs: [80, 150, 250, 400, 600], group: 'defense' },
  { id: 'lives', costs: [300, 600], group: 'defense' },
  // (28/12/2026, Erick: too many things kept the player alive, one over the other. The second wind left
  // the Workshop; whoever had it has the Cores back, `spent` counts only what is listed here. Only the Phoenix card saves
  // from a killing blow now)
  { id: 'speed', costs: [50, 100, 180, 280, 400], group: 'survival' },
  { id: 'luck', costs: [50, 100, 180, 280, 400], group: 'survival' },
  // The crates' healing (it was "life pack chance" until 23/10/2026, worth nothing once the bots dropped a fifth of the packs)
  { id: 'drops', costs: [40, 80, 140, 220, 320], group: 'survival' },
  { id: 'breather', costs: [120, 250, 450], group: 'survival' },
  // Only the Workshop gives these (Erick, 12/10/2026: its numbers got lost among the run's power-ups)
  { id: 'dash', costs: [120, 220, 350, 520, 750], group: 'abilities' },
  { id: 'barrier', costs: [250, 400, 600, 850, 1200], group: 'abilities' },
  { id: 'shock', costs: [200, 350, 550, 800, 1100], group: 'abilities' },
  // The energy pulled from farther (Erick, 15/11/2026, the Horde's; the Waves' too since 18/11/2026): MAGNET
  { id: 'magnet', costs: [100, 180, 300, 450, 650], group: 'abilities' },
  // The cards' reroll (Erick, 15/10/2026, after Vampire Survivors): 1 to 3 a run
  { id: 'reroll', costs: [250, 500, 900], group: 'cards' },
  { id: 'cap', costs: [150, 300, 500, 800, 1200, 1800, 2600, 3600], group: 'limits' },
  // The full game's (Upgrade.full; their numbers below, CRIT_STEP...)
  { id: 'crit', costs: [150, 280, 450, 700, 1000], group: 'attack', full: true },
  { id: 'critDamage', costs: [120, 240, 400, 620, 900], group: 'attack', full: true },
  { id: 'execute', costs: [100, 200, 340, 520, 750], group: 'attack', full: true },
  { id: 'regen', costs: [150, 300, 500, 750, 1100], group: 'defense', full: true },
  { id: 'dodge', costs: [120, 240, 400, 620, 900], group: 'defense', full: true },
  // (Erick, 13/12/2026: "hard to play without the Vampire card", a skill of it)
  { id: 'vampire', costs: [150, 300, 500, 750, 1100], group: 'survival', full: true },
  // (it came back the same day it left, 28/12/2026, Erick: it doesn't keep from dying, a life is lost first)
  { id: 'rebirth', costs: [200, 400, 700], group: 'survival', full: true },
  { id: 'overload', costs: [250, 400, 600, 850, 1200], group: 'abilities', full: true },
  // (Erick, 18/12/2026: the Turret card tried as a skill on its own key, the full game's)
  { id: 'turret', costs: [300, 550, 900], group: 'abilities', full: true },
  { id: 'startCard', costs: [300, 600, 1000], group: 'cards', full: true },
  // (Erick, 19/12/2026: more Cores a run, the full game's)
  { id: 'coreBonus', costs: [400, 700, 1100, 1600, 2200], group: 'cards', full: true },
];

/**
 * The full game's upgrades (Upgrade.full), by level. Critical Hit: +4% chance of a critical hit a level (beside the
 * cards' and the Glass's: Player.critOdds). Critical Damage: a critical hit does x2, +0.15 a level (Player.critMult).
 * Execution: hits on an enemy below EXECUTE_BELOW of its life do +5% a level more (Player.executeBonus; bosses too).
 * Regeneration: REGEN_AFTER seconds unhurt, the life comes back REGEN of the bar a second. Dodge: +2% a level (beside the
 * card's, DODGE_MAX the sum). Vampire: VAMPIRE points of life a kill (beside the card's, the same rules). Reborn in Fury:
 * a respawn blasts around (REBIRTH.radius cells, REBIRTH.lives lives of an ordinary enemy of the wave, half the damage
 * bonuses) and leaves him untouchable REBIRTH.immune seconds. Overload: an ability on its own key (E):
 * OVERLOAD.seconds of OVERLOAD.rate times the attack speed, recharging OVERLOAD.cooldown. Starting Card: a choice of three
 * cards as the run begins; level 2 the card starts a level higher; level 3 two choices.
 */
export const CRIT_STEP = 0.04;
export const CRIT_DAMAGE_STEP = 0.15;
export const EXECUTE_STEP = 0.05;
/**
 * Explosives: +10% a level on the player's grenades and molotovs (their blast, their fire, the Cluster's bomblets;
 * Player.explosiveBoost), the whole of it, where the other damage bonuses reach them only by half (WAVES.grenadeBonus).
 */
export const EXPLOSIVES_STEP = 0.1;
export const EXECUTE_BELOW = 0.25;
export const REGEN = [0, 0.01, 0.015, 0.02, 0.025, 0.03];
export const REGEN_AFTER = 3;
export const DODGE_STEP = 0.02;
export const DODGE_MAX = 0.4;
// (a share of the bar, as the card's CARD_LEVELS.vampire: 0.4 to 2 points of 100 a kill)
export const VAMPIRE = [0, 0.004, 0.008, 0.012, 0.016, 0.02];
export const REBIRTH = { radius: 3.5, lives: [0, 2, 2.5, 3], immune: [0, 3, 4, 5] };
export const OVERLOAD = { seconds: 5, rate: 2, cooldown: [0, 40, 35, 31, 28, 25] };
/** Turret: an ability on its own key (C): a turret planted where he stands, shooting on its own `lasts` seconds (HORDE_ARMS.turret), recharging `cooldown`. */
/** Core Bonus: a run's Cores +CORE_BONUS a level (runCores). */
export const CORE_BONUS = 0.05;
export const TURRET = { lasts: [0, 10, 12, 15], cooldown: [0, 60, 55, 50] };

/** The Waves' Workshop's upgrades (the Horde's lists them all). */
export const WAVES_UPGRADES = UPGRADES.filter((u) => !u.horde);

/**
 * The Magnetism (the `magnet` upgrade, the Horde's and the Waves'): from how far, in cells from the player's centre, the energy on the floor
 * flies to him, by level (0: walked over).
 */
export const MAGNET = [0, 1.2, 1.8, 2.4, 3, 3.6];

/**
 * The little magnet every Orb has (Erick, 13/12/2026: as in the games of the genre, a light one from the start, so the
 * energy needn't be hit exactly; much less than the Magnetism's first level). The skill only widens it.
 */
export const MAGNET_BASE = 0.65;

/**
 * What a level does: life +20 points (a bigger bar, 100 to 200: Player.lifeMax; until 15/10/2026 it only
 * shrank the damage taken, like the defence, and the bar stayed at 100), defence 12% less damage taken, damage
 * +25%, attack speed +20%, moving speed +10%. 18/10/2026, Erick: dying, buying a level and going past where the run
 * ended must work; around waves 8 to 12 a wave asks ~11-15% more firepower and ~15-22% more toughness than the one
 * before (bots x toughness, bots x damage x skill), and a level gave +10% (defence 6%, speed 6%). On 15/10/2026 they
 * were raised once already (from life +10%, defence 4%, damage and attack speed 5%, speed 4%). One more
 * life, one more grenade at each spawn,
 * +10% chance that a crate drops a permanent power-up, +1 point on the chance a fallen bot drops a
 * life pack (WAVES.lifePackChance; +5 until 19/10/2026, a fifth like the chance itself), life back between waves (20%, 35%, 50%), and once a run a blow
 * that would kill leaves half the life.
 */
/**
 * 23/10/2026 (Erick: "improve the Workshop's false choices"): tools/waves-sim.ts measured the waves each upgrade adds per
 * 100 Cores on a mid profile: life 0.28, defence 0.24, the shield 0.23, lives 0.21, attack speed 0.16, damage 0.14, speed
 * 0.12, grenades 0.11; and far behind the life pack chance ~0 (a fifth of the packs since 19/10), luck 0.06, the shock wave
 * 0.05, the breather 0.04, the dash 0.04, the second wind 0.03 (1,500 Cores). Those got cheaper and/or stronger: `drops`
 * is now the crates' healing (their life power heals 50% + this a level), the breather gives 30/50/70%, the dash leaves
 * you untouchable while it lasts (Player.hitSV), the shock wave hits by the wave's toughness (SHOCK.lives) and recharges
 * sooner, the second wind has two levels (one save each).
 */
// (speed 0.1 until 01/11/2026: Erick, the moving speed effects at 60% of what they were)
// (the damage 0.25 until 04/11/2026, Erick: the Workshop's damage should be felt more; x2.5 at its top, was x2.25)
export const UPGRADE_STEP = { life: 0.2, armor: 0.12, damage: 0.3, fire: 0.2, speed: 0.06, luck: 0.1, drops: 0.1 };
/**
 * The Workshop's mastery (Erick, 01/11/2026: no wave the player can never pass): past their top level these go on
 * without end, each level times this (damage, attack speed, life up; the damage taken down), each one MASTERY_GROW
 * dearer than the one before (the first, the top level's price times it).
 */
// (04/11/2026, Erick: the damage +10% a purchase, the others 5%; 1.04 and the defence's 0.97 until then. Not 10% on
// the defence: it compounds, 0.9^20 is 12% of the damage taken left, unhurt while the bots' hits grow 4% a wave)
export const MASTERY: Partial<Record<UpgradeID, number>> = { damage: 1.1, fire: 1.05, life: 1.05, armor: 0.95 };
export const MASTERY_GROW = 1.12;
/** Levels past the top kept at most (the account's table takes up to 1,000 a level since 20261101160000_waves_mastery.sql). */
const MASTERY_MAX = 900;

/** What the Workshop's damage, attack speed, life or defence multiply at a level (its steps, then its mastery). */
export function workshopFactor(id: 'damage' | 'fire' | 'life' | 'armor', level: number): number {
  const top = UPGRADES.find((u) => u.id === id)!.costs.length;
  const base = Math.min(level, top);
  const mastery = (MASTERY[id] ?? 1) ** Math.max(0, level - top);
  return (id === 'armor' ? 1 - UPGRADE_STEP.armor * base : 1 + UPGRADE_STEP[id] * base) * mastery;
}

/** The levels an upgrade can reach: its prices, or no end with a mastery. */
export const topLevel = (u: Upgrade): number => (MASTERY[u.id] ? u.costs.length + MASTERY_MAX : u.costs.length);

/** The price of an upgrade's level `i + 1` (0-based `i`): its list, then its mastery's. */
export function levelCost(u: Upgrade, i: number): number {
  if (i < u.costs.length) return u.costs[i];
  return Math.round(u.costs[u.costs.length - 1] * MASTERY_GROW ** (i - u.costs.length + 1));
}

export const BREATHER = [0, 0.3, 0.5, 0.7];

export type Levels = Record<UpgradeID, number>;

export const NO_LEVELS: Levels = { life: 0, armor: 0, damage: 0, fire: 0, speed: 0, lives: 0, grenades: 0, luck: 0, drops: 0, breather: 0, cap: 0, dash: 0, barrier: 0, shock: 0, reroll: 0, magnet: 0, crit: 0, critDamage: 0, execute: 0, regen: 0, dodge: 0, vampire: 0, rebirth: 0, overload: 0, turret: 0, startCard: 0, coreBonus: 0, explosives: 0 };

/**
 * What only the Workshop gives. The run's limits: each permanent power-up of a run stops at
 * PERM_CAP_BASE levels, PERM_CAP_STEP more a level of 'cap' (5 up to 21). The abilities: a dash (Shift)
 * and a shock wave (Q), their cooldowns (seconds) by level; a recharging shield that takes this share of
 * a life before the life does (Player.barrier).
 */
export const PERM_CAP_BASE = 5;
export const PERM_CAP_STEP = 2;
export const DASH_COOLDOWN = [0, 6, 5, 4, 3, 2.2];
export const SHOCK_COOLDOWN = [0, 15, 12, 10, 8, 6];
export const BARRIER_SIZE = [0, 0.15, 0.25, 0.35, 0.45, 0.6];
/** The shock wave: its reach, its damage in the middle in lives of an ordinary enemy of the wave (falling off), its push. */
export const SHOCK = { radius: 3.5, lives: 1.6, push: 7 };

// ------------------------------------------------------------------ milestones and checkpoints

export type Milestone = { wave: number; weapon: number } | { wave: number; skin: string } | { wave: number; crown: CrownTier } | { wave: number; finish: Finish };

/**
 * Reach the wave once and the prize stays: a weapon to start with, an Orb style, a crown (src/sim/crowns.ts) or a finish
 * (src/sim/finishes.ts). Since 31/12/2026 (Erick, the skins gone over) the prizes are the striking styles and the simple
 * ones are free, the other way round until then (stripes and bricks were won, the skull and the world map free): whoever
 * played before keeps the three that stopped being free (KEPT_SKINS), and no style is won later than it was. Wave 20's
 * is the demo's last, wave 90's the full game's last (the ALL_SKINS achievement, src/client/achievements.ts).
 */
export const MILESTONES: Milestone[] = [
  { wave: 3, skin: 'skin11' },
  { wave: 5, skin: 'skin30' },
  { wave: 8, skin: 'skin27' },
  // (the shotgun until 23/10/2026: the dual machine gun in its place, Erick)
  { wave: 10, weapon: WEAPON_DUAL_MACHINE_GUN },
  { wave: 12, skin: 'skin36' },
  { wave: 15, skin: 'skin24' },
  { wave: 18, skin: 'skin34' },
  { wave: 20, weapon: WEAPON_CHAIN_GUN },
  { wave: 20, skin: 'skin29' },
  { wave: 22, skin: 'skin15' },
  { wave: 25, skin: 'skin25' },
  { wave: 25, crown: 'bronze' },
  { wave: 28, skin: 'skin32' },
  { wave: 30, weapon: WEAPON_BAZOOKA },
  { wave: 32, skin: 'skin28' },
  { wave: 35, skin: 'skin35' },
  { wave: 40, weapon: WEAPON_FLAME_THROWER },
  { wave: 45, skin: 'skin31' },
  { wave: 50, crown: 'silver' },
  { wave: 55, skin: 'skin06' },
  { wave: 60, skin: 'skin38' },
  { wave: 65, skin: 'skin37' },
  { wave: 75, skin: 'skin16' },
  { wave: 80, skin: 'skin33' },
  { wave: 90, skin: 'skin14' },
  { wave: 100, crown: 'gold' },
  { wave: 100, finish: 'gold' },
  { wave: 150, finish: 'chrome' },
  // (Erick, 02/11/2026: a little bigger than the others)
  { wave: 200, crown: 'platinum' },
  { wave: 200, finish: 'neon' },
];

/** The styles that were free until 31/12/2026 and are won now: whoever played before that keeps them (isVeteran). */
export const KEPT_SKINS = ['skin06', 'skin11', 'skin29'];

/**
 * Who played before the prizes changed: '1' when this browser had a saved Orb by then (src/menu/settings.ts loadSettings,
 * once) or the account is older (its keepVeteran), '0' for anyone newer.
 */
export const VETERAN_KEY = 'madorbs.veteran';
export function isVeteran(): boolean {
  try {
    return localStorage.getItem(VETERAN_KEY) === '1';
  } catch {
    return false;
  }
}
/** A style this player has from when it was free: no prize for them. */
const keptStyle = (m: Milestone): boolean => 'skin' in m && KEPT_SKINS.includes(m.skin) && isVeteran();

/** The Orbs only the waves give (src/menu/settings.ts keeps them out of the others' reach). */
export const WAVES_SKINS = MILESTONES.flatMap((m) => ('skin' in m ? [m.skin] : []));

/** The weapons to start a run with, the SMG and those of the milestones reached. */
export function startWeapons(record: number): number[] {
  // (the demo: only the milestones before its last wave, the dual machine gun)
  return [WEAPON_SMG, ...MILESTONES.flatMap((m) => ('weapon' in m && record >= m.wave && (!DEMO || m.wave < DEMO_LAST_WAVE) ? [m.weapon] : []))];
}

/** Whether an exclusive Orb was won (any other skin: always); `veteran`: who played before the prizes changed (KEPT_SKINS). */
export function skinUnlocked(skin: string, record: number, veteran = false): boolean {
  const m = MILESTONES.find((x) => 'skin' in x && x.skin === skin);
  return !m || record >= m.wave || (veteran && KEPT_SKINS.includes(skin));
}

/** The wave that gives an exclusive Orb, or null for the others. */
export function skinWave(skin: string): number | null {
  return MILESTONES.find((x) => 'skin' in x && x.skin === skin)?.wave ?? null;
}

/** The next prize above the record, or null when all were won. */
export function nextMilestone(record: number): Milestone | null {
  // (none past the last wave of the full game, FINAL, before it was won: the endless waves after it bring them)
  return MILESTONES.find((m) => m.wave > record && demoGives(m) && !keptStyle(m) && (DEMO || m.wave <= FINAL.wave || record >= FINAL.wave)) ?? null;
}

/** This player has the milestone's prize, with this record. */
export const prizeOwned = (m: Milestone, record: number): boolean => (record >= m.wave && demoGives(m)) || keptStyle(m);

/** The prizes won by taking the record from `before` to `now`. */
export const prizesWon = (before: number, now: number): Milestone[] => MILESTONES.filter((m) => m.wave > before && m.wave <= now && demoGives(m) && !keptStyle(m));

/** The demo gives this milestone: a weapon before its last wave, a look up to it (the rest: the full game). */
export const demoGives = (m: Milestone): boolean => !DEMO || ('weapon' in m ? m.wave < DEMO_LAST_WAVE : m.wave <= DEMO_LAST_WAVE);

/**
 * Every CHECKPOINT waves a run can start from, once that wave was finished (the next one began: the record is past
 * it): beating wave 10 opens wave 10 (Erick, 27/10/2026; from 12/10/2026 the record had to be 10 waves past it, wave 20
 * opened wave 10).
 */
export const CHECKPOINT = 10;

/** The highest checkpoint there is (the full game's last wave): a run never starts further on. */
export const lastCheckpoint = (open: number[]): boolean => !DEMO && open[open.length - 1] >= FINAL.wave;

/** The waves a run can start from: the first, and each checkpoint the record went past. */
export function checkpoints(record: number): number[] {
  const out = [1];
  // (the demo: never its last wave nor past it, the checkpoint of wave 10 only; the full game: up to the last wave, FINAL,
  // never past it, whatever a record from after it (Erick, 15/12/2026: a run can start on wave 100 at the most and go as far as it
  // gets); that one opens with the Core down, the record then being 100 itself)
  const last = DEMO ? DEMO_LAST_WAVE - 1 : FINAL.wave;
  for (let w = CHECKPOINT; w <= last; w += CHECKPOINT) if (w < record || (!DEMO && w === FINAL.wave && record >= w)) out.push(w);
  return out;
}

/** A run started further on with no saved build there (a checkpoint from before 27/10/2026) gets a permanent power-up of the run for every two waves skipped. */
export function headStartPowers(startWave: number): number {
  return Math.floor((startWave - 1) / 2);
}

// ------------------------------------------------------------------ Cores of a run

/**
 * A wave survived (the next one began): WAVE_CORES_BASE Cores plus one for every two waves of its number, times
 * WAVE_CORES_SCALE: 17 for the first, 30 for the 10th, 44 for the 20th, 72 for the 40th. Raised four times at
 * Erick's asking: 30% more on 12/10/2026 (scale 1.3); about 23% more on a whole run on 14/10/2026 (scale 1.6, a
 * Core every 4 kills instead of 5, 30 for a boss instead of 25); and the same day, the start found hard, a base
 * of 6 instead of 3, which weighs most on the first waves: a run dying on wave 8 gives 96 instead of 63, on wave
 * 11 184 instead of 136, on 21 476 instead of 380, on 41 1407 instead of 1215 (every enemy killed, no record);
 * on 15/10/2026 about 22% more again (scale 1.9, a Core every 3 kills, 40 for a boss): 224, 585, 1729; on 25/10/2026
 * about 25% more (scale 2.4, 2 Cores every 5 kills, 50 for a boss, 40 for a record): 14 for the first wave, 26 for the
 * 10th, 38 for the 20th, 62 for the 40th; on 26/10/2026 about 15% more (scale 2.75, 60 for a boss, 45 for a record): 17,
 * 30, 44, 72; and the same day a Core every 2 kills.
 */
export const WAVE_CORES_BASE = 6;
export const WAVE_CORES_SCALE = 2.75;
export const waveCores = (n: number): number => Math.round(WAVE_CORES_SCALE * (WAVE_CORES_BASE + Math.floor(n / 2)));
export const KILLS_PER_CORE = 2;
export const BOSS_CORES = 60;
export const RECORD_CORES = 45;

export interface RunCores {
  /** Waves survived in the run (from the one it began on), and their Cores. */
  waves: number;
  waveCores: number;
  kills: number;
  killCores: number;
  bosses: number;
  bossCores: number;
  /** The run beat the record. */
  recordCores: number;
  /** The challenges done and the modifiers' waves gone by (src/client/wavesEvents.ts). */
  challengeCores: number;
  /** The Workshop's Core Bonus on all the rest (the full game's). */
  bonusCores: number;
  /** The Ascension's level on all the rest (src/client/ascension.ts: ASCEND.cores a level). */
  ascendCores: number;
  total: number;
}

/**
 * What a run earns: it began on `startWave`, ended on `wave` (the one being fought). `challenge`: the Cores of the challenges done and the modifiers' waves gone by (src/client/wavesEvents.ts).
 */
/** The Ascension's Cores, a level (src/client/ascension.ts ASCEND.cores; here to keep this file's imports light). */
export const ASCEND_CORES = 0.1;

export function runCores(startWave: number, wave: number, kills: number, bosses: number, isBest: boolean, challenge = 0, bonusLevel = 0, heat = 0): RunCores {
  let wc = 0;
  for (let n = startWave; n < wave; n++) wc += waveCores(n);
  const killCores = Math.floor(Math.max(0, kills) / KILLS_PER_CORE);
  const bossCores = bosses * BOSS_CORES;
  const recordCores = isBest ? RECORD_CORES : 0;
  return {
    waves: Math.max(0, wave - startWave),
    waveCores: wc,
    kills,
    killCores,
    bosses,
    bossCores,
    recordCores,
    challengeCores: challenge,
    bonusCores: Math.round((wc + killCores + bossCores + recordCores + challenge) * CORE_BONUS * bonusLevel),
    ascendCores: Math.round((wc + killCores + bossCores + recordCores + challenge) * ASCEND_CORES * heat),
    total: Math.round((wc + killCores + bossCores + recordCores + challenge) * (1 + CORE_BONUS * bonusLevel + ASCEND_CORES * heat)),
  };
}

// ------------------------------------------------------------------ saved progress

const KEY = 'madorbs.wavesProgress';

export interface WavesProgress {
  /** Every Core ever earned; the balance is what the levels bought didn't spend. */
  earned: number;
  levels: Levels;
  /** The Workshop's last choices: the wave to start from, the weapon. */
  startWave: number;
  startWeapon: number;
  /** The daily reward: the day it was last taken (YYYY-MM-DD, this computer's date) and the days in a row. */
  daily: { last: string; streak: number };
  /** What a run had as it beat each checkpoint wave (the last one that did): a run begun there starts with it. */
  builds: Record<number, CheckpointBuild>;
  /** The Orb types bought (src/sim/orbTypes.ts, 06/12/2026): paid out of the Cores, never given back by the reset. */
  types: OrbType[];
}

/**
 * A checkpoint's saved build (Erick, 27/10/2026: "isso sim é um checkpoint"): the crates' permanent power-ups and the
 * cards (with their levels) the run had when it beat that wave, and when (ms, the newer one wins between devices).
 */
export interface CheckpointBuild {
  perms: Partial<Record<PermKind, number>>;
  cards: Partial<Record<CardID, number>>;
  at: number;
}

/** A saved build as it should be (anything else dropped), or null. */
export function cleanBuild(raw: unknown): CheckpointBuild | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { perms?: Record<string, unknown>; cards?: Record<string, unknown>; at?: unknown };
  const perms: Partial<Record<PermKind, number>> = {};
  const cards: Partial<Record<CardID, number>> = {};
  for (const k of PERM_KINDS) {
    const v = r.perms?.[k];
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) perms[k] = Math.min(50, v);
  }
  for (const c of CARDS) {
    const v = r.cards?.[c.id];
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) cards[c.id] = Math.min(c.max, 999, v);
  }
  const at = typeof r.at === 'number' && Number.isFinite(r.at) ? r.at : 0;
  return { perms, cards, at };
}

/** The saved builds by checkpoint wave. */
export function cleanBuilds(raw: unknown): Record<number, CheckpointBuild> {
  const out: Record<number, CheckpointBuild> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 1000)) {
    const w = Number(k);
    const b = cleanBuild(v);
    if (Number.isInteger(w) && w > 0 && w % CHECKPOINT === 0 && b) out[w] = b;
  }
  return out;
}

/** A run beat checkpoint wave `wave` with this build: kept here (the account gets it from the caller). */
/**
 * The most card levels a run can hold as wave `wave` begins: a choice after each boss before it, each level up and an
 * epic crate's, two levels at most each (an offer's "+2").
 */
export function maxCardLevels(wave: number): number {
  let picks = 0;
  for (let w = 1; w < wave; w++) if (waveSpec(w).boss) picks++;
  // The level ups (since 18/11/2026: the common cards of waves 5, 15, 25... before) with all the energy taken, and an epic
  // crate's offer every ten waves
  picks += expectedLevel(wave - 1) - 1 + Math.floor(wave / 10);
  return 2 * picks;
}

/**
 * The cards a run begun on checkpoint `wave` gets from its build: each at most its top level, and no more levels in
 * all than a run can have by then (maxCardLevels), the highest ones going down first. Until 01/11/2026 a checkpoint
 * kept the card of its own wave's boss (Erick: beat the boss of 70, take its card, leave on wave 71, start on 70
 * again, one more card each time); the builds made so are trimmed here.
 */
export function buildCards(build: CheckpointBuild, wave: number): CardLevels {
  const cards: CardLevels = {};
  for (const c of CARDS) if (build.cards[c.id]) cards[c.id] = Math.min(c.max, build.cards[c.id]!);
  let extra = Object.values(cards).reduce((a, b) => a + (b ?? 0), 0) - maxCardLevels(wave);
  while (extra-- > 0) {
    const ids = Object.keys(cards) as CardID[];
    const top = ids.reduce((a, b) => (cards[b]! > cards[a]! ? b : a));
    if (--cards[top]! <= 0) delete cards[top];
  }
  return cards;
}

export function saveBuild(wave: number, build: CheckpointBuild): void {
  const p = loadProgress();
  p.builds[wave] = build;
  saveProgress(p);
}

/** The account's builds and this browser's: the newer of each wave in both; `upload`: the waves this one has newer. */
export function mergeBuilds(remote: Record<number, CheckpointBuild>): { builds: Record<number, CheckpointBuild>; upload: number[] } {
  const p = loadProgress();
  const upload: number[] = [];
  for (const [k, b] of Object.entries(remote)) {
    const w = Number(k);
    if (!p.builds[w] || p.builds[w].at < b.at) p.builds[w] = b;
  }
  for (const [k, b] of Object.entries(p.builds)) if (!remote[Number(k)] || remote[Number(k)].at < b.at) upload.push(Number(k));
  saveProgress(p);
  return { builds: p.builds, upload };
}

const MAX_CORES = 100_000_000;

/** The levels' cost: every level bought, at its price. */
export function spent(levels: Levels): number {
  let s = 0;
  for (const u of UPGRADES) for (let i = 0; i < Math.min(levels[u.id], topLevel(u)); i++) s += levelCost(u, i);
  return s;
}

/** Cores to spend (never below zero: two devices may have spent the same ones before syncing). */
export function balance(p: WavesProgress): number {
  return Math.max(0, p.earned - spent(p.levels) - p.types.reduce((a, t) => a + ORB_TYPE_PRICE[t], 0));
}

/** The type is this player's to wear: the default, or bought. */
export const ownsType = (p: WavesProgress, type: OrbType): boolean => type === 'default' || p.types.includes(type);

/** The demo doesn't sell this type (the full game's). */
export const typeFullOnly = (type: OrbType): boolean => DEMO && !DEMO_TYPES.includes(type);

/** Buys a type when the Cores reach (and the demo sells it); the new progress, or null. */
export function buyType(type: OrbType): WavesProgress | null {
  const p = loadProgress();
  if (ownsType(p, type) || typeFullOnly(type) || balance(p) < ORB_TYPE_PRICE[type]) return null;
  p.types.push(type);
  saveProgress(p);
  return p;
}

/** Levels from anything (storage, the account): known upgrades, whole numbers within their range. */
export function cleanLevels(raw: unknown): Levels {
  const out = { ...NO_LEVELS };
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const u of UPGRADES) {
    const v = r[u.id];
    if (typeof v === 'number' && Number.isFinite(v)) out[u.id] = Math.max(0, Math.min(topLevel(u), Math.floor(v)));
  }
  return out;
}

export function loadProgress(): WavesProgress {
  const p: WavesProgress = { earned: 0, levels: { ...NO_LEVELS }, startWave: 1, startWeapon: WEAPON_SMG, daily: { last: '', streak: 0 }, builds: {}, types: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!raw) return p;
    if (typeof raw.earned === 'number' && Number.isFinite(raw.earned)) p.earned = Math.max(0, Math.min(MAX_CORES, Math.floor(raw.earned)));
    p.levels = cleanLevels(raw.levels);
    if (typeof raw.startWave === 'number' && Number.isInteger(raw.startWave)) p.startWave = raw.startWave;
    if (typeof raw.startWeapon === 'number' && Number.isInteger(raw.startWeapon)) p.startWeapon = raw.startWeapon;
    const d = raw.daily as { last?: unknown; streak?: unknown } | undefined;
    if (d && typeof d.last === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.last) && typeof d.streak === 'number' && Number.isInteger(d.streak))
      p.daily = { last: d.last, streak: Math.max(0, Math.min(10000, d.streak)) };
    p.builds = cleanBuilds(raw.builds);
    if (Array.isArray(raw.types)) p.types = [...new Set(raw.types.filter((x): x is OrbType => isOrbType(x) && x !== 'default'))];
  } catch {
    /* storage unavailable or corrupt: a fresh start */
  }
  return p;
}

export function saveProgress(p: WavesProgress): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: the progress lasts for this page */
  }
}

// ------------------------------------------------------------------ the daily reward

/**
 * Cores for coming back each day (in the Workshop): more each day in a row, up to the 7th, then the
 * week starts again; a day missed starts it over. Raised twice at Erick's asking: 20 to 100 at first, 30 to 150
 * on 12/10/2026, 50 to 200 on 14/10/2026 (725 a week; the first day's buys a first upgrade).
 */
export const DAILY_CORES = [50, 60, 75, 90, 110, 140, 200];

/** A date as YYYY-MM-DD, by this computer's clock (the reward turns at its midnight). */
function dayOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface DailyState {
  /** Today's reward is still there to take. */
  ready: boolean;
  /** The day of the week of rewards: the one to take now, or the one taken today (1..7). */
  day: number;
  cores: number;
}

export function dailyState(p: WavesProgress, now = new Date()): DailyState {
  const today = dayOf(now);
  if (p.daily.last === today) {
    const day = ((p.daily.streak - 1) % DAILY_CORES.length) + 1;
    return { ready: false, day, cores: DAILY_CORES[day - 1] };
  }
  const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const streak = p.daily.last === yesterday ? p.daily.streak + 1 : 1;
  const day = ((streak - 1) % DAILY_CORES.length) + 1;
  return { ready: true, day, cores: DAILY_CORES[day - 1] };
}

/** Takes today's reward; null when it was already taken. */
export function claimDaily(now = new Date()): { progress: WavesProgress; day: number; cores: number } | null {
  const p = loadProgress();
  const state = dailyState(p, now);
  if (!state.ready) return null;
  const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  p.daily = { last: dayOf(now), streak: p.daily.last === yesterday ? p.daily.streak + 1 : 1 };
  p.earned = Math.min(MAX_CORES, p.earned + state.cores);
  saveProgress(p);
  return { progress: p, day: state.day, cores: state.cores };
}

/** Adds a run's Cores; returns the new progress. */
export function addCores(n: number): WavesProgress {
  const p = loadProgress();
  p.earned = Math.min(MAX_CORES, p.earned + Math.max(0, Math.floor(n)));
  saveProgress(p);
  return p;
}

/** The price of an upgrade's next level, or null at the top. */
export function nextCost(u: Upgrade, levels: Levels): number | null {
  // (the demo: no Mastery, the upgrade's last level is its top; the levels a full game's save has stay as they are)
  return levels[u.id] < (DEMO ? demoTop(u) : topLevel(u)) ? levelCost(u, levels[u.id]) : null;
}

/** Buys an upgrade's next level when the Cores reach; returns the new progress, or null. */
export function buy(id: UpgradeID): WavesProgress | null {
  const p = loadProgress();
  const u = UPGRADES.find((x) => x.id === id);
  const cost = u ? nextCost(u, p.levels) : null;
  if (!u || cost === null || balance(p) < cost) return null;
  p.levels[id]++;
  saveProgress(p);
  return p;
}

/**
 * The Workshop's reset (Erick, 29/11/2026: to play "level 1" again, for everyone): every level back to zero, and the
 * Cores spent back but RESET_FEE of them, taken out of the Cores ever earned. What it would cost now (null: nothing
 * bought), without doing it.
 */
export const RESET_FEE = 0.3;
export function resetQuote(p: WavesProgress = loadProgress()): { spent: number; fee: number; back: number } | null {
  const s = spent(p.levels);
  if (s <= 0) return null;
  const fee = Math.ceil(s * RESET_FEE);
  return { spent: s, fee, back: s - fee };
}
/** Resets the Workshop (resetQuote's numbers), the progress after it; null when nothing was bought. */
export function resetWorkshop(): (WavesProgress & { fee: number; back: number }) | null {
  const p = loadProgress();
  const q = resetQuote(p);
  if (!q) return null;
  p.levels = { ...NO_LEVELS };
  p.earned = Math.max(0, p.earned - q.fee);
  saveProgress(p);
  return { ...p, fee: q.fee, back: q.back };
}

/**
 * The demo's top level of an upgrade: no Mastery, and the abilities only to DEMO_ABILITY_LEVELS (the rest the full
 * game's, shown locked).
 */
export function demoTop(u: Upgrade): number {
  if (u.full) return 0;
  return u.group === 'abilities' ? Math.min(u.costs.length, DEMO_ABILITY_LEVELS) : u.costs.length;
}

/** The demo stops this upgrade short of what the full game has (its next level: "Full game"). */
export function demoLocked(u: Upgrade, levels: Levels): boolean {
  return DEMO && levels[u.id] >= demoTop(u) && levels[u.id] < topLevel(u);
}

/** How many upgrades the balance pays for right now (one level each): the menu's badge. */
export function affordable(p: WavesProgress): number {
  const b = balance(p);
  return WAVES_UPGRADES.filter((u) => {
    const c = nextCost(u, p.levels);
    return c !== null && c <= b;
  }).length;
}

/**
 * The account's progress merged into this browser's: the most Cores ever earned, the highest level
 * of each upgrade. Saved here; returned to be sent to the account when it has more than it.
 */
export function mergeProgress(remote: { earned: number; levels: Levels; types?: unknown } | null): { merged: WavesProgress; upload: boolean } {
  const local = loadProgress();
  if (!remote) return { merged: local, upload: local.earned > 0 || spent(local.levels) > 0 || local.types.length > 0 };
  // (the Orb types bought: both lists; 20261206120000_waves_orb_types.sql)
  const theirs = Array.isArray(remote.types) ? remote.types.filter((x): x is OrbType => isOrbType(x) && x !== 'default') : [];
  const merged: WavesProgress = { ...local, earned: Math.max(local.earned, remote.earned), levels: { ...local.levels }, types: [...new Set([...local.types, ...theirs])] };
  let upload = local.earned > remote.earned || local.types.some((x) => !theirs.includes(x));
  for (const u of UPGRADES) {
    if (remote.levels[u.id] > merged.levels[u.id]) merged.levels[u.id] = remote.levels[u.id];
    else if (merged.levels[u.id] > remote.levels[u.id]) upload = true;
  }
  saveProgress(merged);
  return { merged, upload };
}
