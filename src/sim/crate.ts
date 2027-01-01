// The waves mode's crates (src/client/wavesRun.ts): wooden boxes on the floor that bullets, blasts,
// flames and knives break; what a broken one drops is up to the mode. Solid for the babos (they roll
// around them) and for the bullets. Only where a mode adds them, offline: online games have none.
import type { Vec3 } from './vec';

/** Life of a crate, in weapon damage (an SMG bullet does 0.1). */
export const CRATE_LIFE = 0.6;
/** Size for the bullets and the babos (a babo is 0.25). */
export const CRATE_RADIUS = 0.32;

/** How much bigger than the others the tech crate (CrateTier 5) is drawn. */
export const TECH_CRATE_SIZE = 1.25;

/**
 * How the enemies attack the tech crate (src/client/wavesEvents.ts; Erick, 01/01/2027: they shot it from afar, and nobody
 * understood it was being attacked nor how to defend it, "if they came closer to hit it and all stopped at the same distance
 * from it..."). Each has one of `places` places on a ring round it, `ring` cells from its middle (an Orb too big for that, a
 * little farther: `least` to run), and rams it from there with its own body, every `every` seconds: it draws back for
 * `windup`, runs in for `run` and is back in its place `back` seconds later. Only these blows hurt the crate. It goes by its
 * place from `near` of it, and has lost it `lost` away (a blast); on its way there it turns on an enemy closer than `wary`.
 */
export const SIEGE = { places: 8, ring: 1.2, least: 0.3, every: 1.2, windup: 0.2, run: 0.13, back: 0.3, near: 0.6, lost: 1.1, wary: 1.5 };

/** 0 the plain one; the Horde's rare (1) and epic (2); the waves' golden challenge crate (3); the waves' metal one (4); the tech crate to defend (5). */
export type CrateTier = 0 | 1 | 2 | 3 | 4 | 5;

export class Crate {
  life: number;
  /**
   * The team it stands for (the tech crate): that side's shots go past it, the others' stop at it, and none hurts it: only the
   * blows of its siege do (SIEGE, Game.ramCrate), one off its life each. -1: anybody's, a crate to break.
   */
  side = -1;
  /** How far it is loaded, 0 to 1 (the tech crate's ring on the floor). */
  charge = 0;

  constructor(
    readonly id: number,
    /** Centre, at a babo's height (z = 0.25) so the bullets meet it. */
    readonly position: Vec3,
    readonly tier: CrateTier = 0,
    /** Its life when whole (the better ones are tougher: their bar shows it). */
    readonly maxLife = CRATE_LIFE,
  ) {
    this.life = maxLife;
  }
}

/** One of the places of the tech crate's siege (SIEGE) for an Orb of that radius: where it is, and how far from the crate's middle it stands there (`ring`) and touches the crate (`touch`). */
export function siegePlace(crate: Crate, place: number, radius: number): { x: number; y: number; dx: number; dy: number; ring: number; touch: number } {
  const angle = (place / SIEGE.places) * Math.PI * 2;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  // (the crate is square: its corners stick out more than its sides)
  const touch = (CRATE_RADIUS * TECH_CRATE_SIZE) / Math.max(Math.abs(dx), Math.abs(dy)) + radius;
  const ring = Math.max(SIEGE.ring, touch + SIEGE.least);
  return { x: crate.position.x + dx * ring, y: crate.position.y + dy * ring, dx, dy, ring, touch };
}
