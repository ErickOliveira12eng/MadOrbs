// The waves mode's crates (src/client/wavesRun.ts): wooden boxes on the floor that bullets, blasts,
// flames and knives break; what a broken one drops is up to the mode. Solid for the babos (they roll
// around them) and for the bullets. Only where a mode adds them, offline: online games have none.
import type { Vec3 } from './vec';

/** Life of a crate, in weapon damage (an SMG bullet does 0.1). */
export const CRATE_LIFE = 0.6;
/** Size for the bullets and the babos (a babo is 0.25). */
export const CRATE_RADIUS = 0.32;

/** A crate with a side: the most of its life one hit takes (a nuke, a rocket). */
export const CRATE_GUARD = { most: 0.12 };

/** A crate's kind: the plain wooden one, and the Horde's better ones (src/client/wavesRun.ts: a blue rare, a purple epic). */
/** 0 the plain one; the Horde's rare (1) and epic (2); the waves' golden challenge crate (3); the waves' metal one (4); the tech crate to defend (5). */
export type CrateTier = 0 | 1 | 2 | 3 | 4 | 5;

export class Crate {
  life: number;
  /**
   * The team it stands for (the tech crate, src/client/wavesEvents.ts): that side's shots go past it and never hurt it, and
   * the others' take off the weapon's own damage, whatever the wave makes them stronger, CRATE_GUARD.most of its life at
   * most a hit. -1: anybody's, a crate to break.
   */
  side = -1;
  /** How far it is loaded, 0 to 1 (the tech crate's second bar). */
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
