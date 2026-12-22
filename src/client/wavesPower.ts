// The waves' Power: one number for how strong a player starts a run, from the starting weapon and the Workshop's
// levels (Erick, 18/10/2026: "Power x2.4" on top of the Workshop, going up with each purchase, so the player feels
// it before playing; later, the ranking). 100 = a new player with the SMG and nothing bought.
//
//   attack     the weapon (WEAPON_POWER) x damage x attack speed, plus the shock wave and the grenades
//   toughness  what a blow takes of a life (life, defence), the recharging shield, moving speed, the dash, the
//              life back between waves, life packs, the second wind, and the lives
//   growth     how fast a run grows: luck in the crates, the limit of the run's power-ups, card rerolls
//   power      100 x sqrt(attack x toughness) x growth: attack and toughness weigh the same (like the "combat power"
//              of other games); a level of damage and a level of life both move it
//
// What a run picks up (crates, cards) is left out: it's the power a run starts with. Pure: no DOM, the same numbers
// anywhere (a ranking can recompute it from the levels the account keeps, waves_progress).
import { WEAPON_BAZOOKA, WEAPON_CHAIN_GUN, WEAPON_DUAL_MACHINE_GUN, WEAPON_FLAME_THROWER, WEAPON_SMG } from '../sim/constants';
import { WAVES } from './waves';
import { BOMBER_DAMAGE, BOMBER_GRENADES, COLLECTOR_ENERGY, GLASS_CRIT, RUNNER_SPEED, SOLDIER_DAMAGE, TANK_ARMOR, type OrbType } from '../sim/orbTypes';
import { CRIT_DAMAGE_STEP, CRIT_STEP, DODGE_STEP, EXECUTE_STEP, EXPLOSIVES_STEP, OVERLOAD, TURRET, REGEN, VAMPIRE, BARRIER_SIZE, BREATHER, DASH_COOLDOWN, SECOND_WIND_LIFE, SHOCK, SHOCK_COOLDOWN, UPGRADE_STEP, startWeapons, type Levels, workshopFactor } from './wavesProgress';

/**
 * The starting weapons against a crowd, the SMG = 1: one target's damage a second (the "Pro" rules: SMG 1.0,
 * dual machine gun 1.4, chain gun 1.6, bazooka 0.49, flame thrower 1.2 up close) times the enemies one shot reaches in
 * the waves' crowds (the dual gun spreads a little more and misses some, the bazooka's blast takes a few, the flames go
 * through them). An estimate, in the milestones' order.
 */
export const WEAPON_POWER: Record<number, number> = {
  [WEAPON_SMG]: 1,
  [WEAPON_DUAL_MACHINE_GUN]: 1.5, // (1.3 until the guns made to climb, 17/12/2026)
  [WEAPON_CHAIN_GUN]: 1.8, // (1.6 until 17/12/2026)
  [WEAPON_BAZOOKA]: 1.8,
  [WEAPON_FLAME_THROWER]: 2,
};

/** The shock wave: the enemies it catches on average, and the share of its cooldowns used. */
const SHOCK_TARGETS = 3;
const SHOCK_USE = 0.5;
/** A grenade more at each spawn: its damage over a life, in SMG-seconds. */
const GRENADE_ATTACK = 0.06;

export interface WavesPower {
  /** 100 = a new player with the SMG */
  power: number;
  /** Times a new player's (1 = nothing bought, the SMG) */
  attack: number;
  toughness: number;
  growth: number;
}

/**
 * `type`: the Orb type worn (src/sim/orbTypes.ts), each in its part: the Soldier's main weapon, the Glass's critical hits
 * (double damage) and the Bomber's grenades in the attack (her two more grenades about one Workshop level: the bag and a
 * spawn's, not every spawn's); the Tank's armour and the Runner's speed in the toughness; the Collector's energy in the
 * growth (the cards come sooner; about a third of what it adds, like the luck).
 */
export function wavesPower(lv: Levels, weapon: number, type: OrbType | null = null): WavesPower {
  const hit = workshopFactor('damage', lv.damage);
  const shock = lv.shock ? (SHOCK_TARGETS * SHOCK.lives * SHOCK_USE) / SHOCK_COOLDOWN[lv.shock] : 0;
  // (the grenades get only part of the damage: WAVES.grenadeBonus)
  const bomber = type === 'bomber';
  // (Explosives: its gain on the grenades a run starts with too, the 2 of every spawn, so it counts without the Grenades upgrade)
  const boom = (1 + (hit - 1) * WAVES.grenadeBonus) * (bomber ? BOMBER_DAMAGE : 1);
  const extra = lv.grenades + (bomber ? BOMBER_GRENADES / 2 : 0);
  const grenades = GRENADE_ATTACK * boom * (extra + (2 + extra) * EXPLOSIVES_STEP * (lv.explosives ?? 0));
  // (the critical hits: the Glass's and the Workshop's chance, the Workshop's Critical Damage; the full game's upgrades of
  // 13/12/2026 each by a rough share: Execution on the last quarter of a life, Overload on its share of the time)
  const crit = (type === 'glass' ? GLASS_CRIT : 0) + CRIT_STEP * lv.crit;
  const main = (type === 'soldier' ? SOLDIER_DAMAGE : 1) * (1 + crit * (1 + CRIT_DAMAGE_STEP * lv.critDamage)) * (1 + 0.25 * EXECUTE_STEP * lv.execute);
  const overload = lv.overload ? 1 + (0.6 * OVERLOAD.seconds * (OVERLOAD.rate - 1)) / OVERLOAD.cooldown[lv.overload] : 1;
  // (the Turret, 18/12/2026: about half a submachine gun's damage a second, on its share of the time)
  const turret = lv.turret ? (0.5 * TURRET.lasts[lv.turret]) / TURRET.cooldown[lv.turret] : 0;
  const attack = (WEAPON_POWER[weapon] ?? 1) * hit * main * workshopFactor('fire', lv.fire) * overload + hit * shock + hit * turret + grenades;

  const lives = WAVES.lives + lv.lives;
  const toughness =
    (workshopFactor('life', lv.life) / workshopFactor('armor', lv.armor) / (type === 'tank' ? TANK_ARMOR : 1)) *
    // the shield takes its share of a life, again and again (it refills after a few seconds unhurt): worth about twice
    // its size (tools/waves-sim.ts, 23/10/2026: a level adds as much a Core as the life does)
    (1 + 2 * BARRIER_SIZE[lv.barrier]) *
    // faster, fewer blows land
    Math.sqrt((1 + UPGRADE_STEP.speed * lv.speed) * (type === 'runner' ? RUNNER_SPEED : 1)) *
    // (untouchable while it lasts since 23/10/2026)
    (lv.dash ? 1 + 0.6 / DASH_COOLDOWN[lv.dash] : 1) *
    (1 + 0.4 * BREATHER[lv.breather]) *
    // the crates' healing: life when a crate gives some
    (1 + 0.25 * UPGRADE_STEP.drops * lv.drops) *
    (1 + (SECOND_WIND_LIFE * lv.secondWind) / lives) *
    // (the full game's: life back over time and by the kill, blows dodged, a safe respawn)
    (1 + 4 * REGEN[lv.regen]) *
    (1 + 5 * VAMPIRE[lv.vampire]) *
    (1 / (1 - DODGE_STEP * lv.dodge)) *
    (1 + 0.03 * lv.rebirth) *
    (lives / WAVES.lives);

  const growth =
    (1 + 0.4 * UPGRADE_STEP.luck * lv.luck) * (1 + 0.02 * lv.cap) * (1 + 0.03 * lv.reroll) * (1 + 0.03 * lv.startCard) * (type === 'collector' ? 1 + (COLLECTOR_ENERGY - 1) / 3 : 1);
  return { power: Math.round(100 * Math.sqrt(attack * toughness) * growth), attack, toughness, growth };
}

/** The power with the best starting weapon the record has opened (a ranking's number: the weapon is the player's pick). */
export function bestWavesPower(lv: Levels, record: number): WavesPower {
  return startWeapons(record)
    .map((w) => wavesPower(lv, w))
    .reduce((a, b) => (b.power > a.power ? b : a));
}
