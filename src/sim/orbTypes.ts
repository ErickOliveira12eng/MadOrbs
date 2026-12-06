// The Orb types (Erick, 03/12/2026): a way of playing the player picks beside the skin and colours, shown by something
// the Orb wears (src/client/render/gear.ts). Offline only. 'default' wears nothing and changes nothing; each of the
// others has one bonus (the Soldier 05/12/2026, the rest 06/12/2026; the Soldier and the Tank 20% and the Runner 25%
// since the same night, Erick) and is bought with Cores (ORB_TYPE_PRICE); in the demo only the Soldier and the Tank, the
// others "Full game" (DEMO_TYPES).
/** In the order the prepare screen lists them (Erick: the Soldier, then the Tank; the rest by price). */
export const ORB_TYPES = ['default', 'soldier', 'tank', 'runner', 'bomber', 'collector', 'glass'] as const;
export type OrbType = (typeof ORB_TYPES)[number];

export const isOrbType = (v: unknown): v is OrbType => (ORB_TYPES as readonly unknown[]).includes(v);

/**
 * What each type costs in Cores (06/12/2026). The demo's two within its reach: a run from wave 1 to 20 gives ~850 Cores,
 * and a demo is 3 to 5 runs, so the Soldier after two or three, the Tank a little later, both against the Workshop. The
 * full game's in the Workshop's scale (32,610 all of it, without the Mastery): the Collector and the Glass, the strongest
 * (the Glass's 20% critical counts on every hit, the Collector speeds every run's cards), dearest.
 */
export const ORB_TYPE_PRICE: Record<OrbType, number> = {
  default: 0,
  soldier: 1500,
  tank: 2000,
  runner: 3000,
  bomber: 4000,
  collector: 5000,
  glass: 6000,
};

/** The types the demo sells; the others are the full game's. */
export const DEMO_TYPES: readonly OrbType[] = ['default', 'soldier', 'tank'];

/** What the Soldier adds to the hits of the main weapon (never the grenade, the molotov or the secondary). */
export const SOLDIER_DAMAGE = 1.2;

/** The Bomber: her grenades and molotovs hit harder, and she carries two more (the bag and each spawn). */
export const BOMBER_DAMAGE = 1.3;
export const BOMBER_GRENADES = 2;
/** The Tank: what every blow takes from him (20% less). */
export const TANK_ARMOR = 0.8;
/** The Glass: the chance of a critical hit (double damage) on top of the cards'. */
export const GLASS_CRIT = 0.2;
/** The Runner: her movement (the acceleration, the top speed, the friction, as the speed power-ups). */
export const RUNNER_SPEED = 1.25;
/** The Collector: the energy she picks up fills the levels faster (the waves' and the Horde's cards come sooner). */
export const COLLECTOR_ENERGY = 1.25;
