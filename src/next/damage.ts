// How much of a blow lands (28/11/2026, the rewrite's core). Nothing here imports src/sim: the target and the blow come
// in as plain numbers, and what comes out is the share of the life bar it takes. Written from what the game does today
// (tools/test-damage.ts compares the two over a hundred thousand random blows, with the same dice).
//
// In order: the blow grows with the target's toughness and the shooter's bonuses (a gun's own bonus only for its own
// shots), doubles on a critical hit, triples on a boss already below the Reaper's mark; then it may not land at all (a
// dodge, a dash, the Reflector's full shield, a dead target); the Reflector's lesser levels and a held shield cut it,
// the spawn's immunity zeroes it, the waves' energy shield soaks it first, and what is left is shared over the life bar.

export interface Target {
  alive: boolean;
  /** Life now, 0..1 of the bar. */
  life: number;
  /** The bar's size (1: a plain Orb's). */
  lifeMax: number;
  /** Damage it takes, times (a boss's toughness, the waves' armor). */
  toughness: number;
  /** Chance to dodge a blow from someone else, 0..1. */
  dodge: number;
  /** In a dash: nothing an enemy does lands. */
  dashing: boolean;
  /** The Reflector's shield up: the share of an enemy's blow it stops (1: all of it), 0: down. */
  reflect: number;
  /** Holding the instant shield up (half the damage). */
  shielded: boolean;
  /** Just spawned (nothing lands). */
  immune: boolean;
  /** The waves' energy shield, in damage points (it soaks the blow first), and its size (0: none). */
  barrier: number;
  barrierMax: number;
  /** A boss is not finished by the Reaper: it takes more instead. */
  executable: boolean;
}

export interface Blow {
  /** The damage before anything, in plain Orb bars. */
  damage: number;
  /** The target hurt itself. */
  self: boolean;
  /** The shooter is on the other side. */
  enemy: boolean;
  /** The shooter's damage bonus, times (with only its share for a grenade), and its own gun's (its shot only). */
  boost: number;
  /** The chance it is a critical hit (0 for what can't be: the grenade, the molotov, one's own blows). */
  crit: number;
  /** What a critical hit multiplies (DAMAGE.crit when not given: the Workshop's Critical Damage). */
  critMult?: number;
  /** The Reaper's mark (the share of the life below which it finishes), 0: none. */
  reaper: number;
}

export interface Landed {
  /** 'dodged': shown as a dodge; 'missed': nothing at all; 'hit': it lands (maybe for nothing, the immunity). */
  kind: 'dodged' | 'missed' | 'hit';
  /** The share of the life bar it takes. */
  share: number;
  crit: boolean;
  /** The energy shield after it (and whether it was hit: it waits a moment before coming back). */
  barrier: number;
  soaked: boolean;
}

export const DAMAGE = {
  crit: 2,
  /** On a boss below the Reaper's mark. */
  reaper: 3,
  /** With the instant shield held. */
  shield: 0.5,
};

/** The blow on the target; `dice` gives numbers in 0..1 (rolled for a critical hit, then for a dodge). */
export function land(t: Target, b: Blow, dice: () => number): Landed {
  let points = b.damage * t.toughness;
  if (!b.self) points *= b.boost;
  const crit = !b.self && b.crit > 0 && dice() < b.crit;
  if (crit) points *= b.critMult ?? DAMAGE.crit;
  if (!b.self && b.reaper > 0 && !t.executable && t.life < b.reaper) points *= DAMAGE.reaper;
  const out: Landed = { kind: 'missed', share: 0, crit, barrier: t.barrier, soaked: false };
  if (!b.self && t.alive && t.dodge > 0 && dice() < t.dodge) return { ...out, kind: 'dodged' };
  if (!b.self && b.enemy && t.alive && t.dashing) return out;
  if (!b.self && b.enemy && t.alive && t.reflect > 0) {
    if (t.reflect >= 1) return out;
    points *= 1 - t.reflect;
  }
  if (t.shielded) points *= DAMAGE.shield;
  if (t.immune) points = 0;
  if (t.barrierMax > 0 && points > 0 && t.alive) {
    const soak = Math.min(t.barrier, points);
    out.barrier = t.barrier - soak;
    out.soaked = true;
    points -= soak;
  }
  if (!t.alive) return out;
  return { ...out, kind: 'hit', share: points / t.lifeMax };
}
