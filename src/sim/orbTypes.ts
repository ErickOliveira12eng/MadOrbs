// The Orb types (Erick, 03/12/2026): a way of playing the player picks beside the skin and colours, shown by something
// the Orb wears (src/client/render/gear.ts). For now only the testers see the choice, and only offline. 'default' wears
// nothing and changes nothing; each of the others has one bonus (the Soldier 05/12/2026, the rest 06/12/2026; first
// numbers, to balance with Erick: each about as much as the Soldier's 10%, the Glass's 20% critical his own ask).
export const ORB_TYPES = ['default', 'soldier', 'bomber', 'tank', 'glass', 'runner', 'collector'] as const;
export type OrbType = (typeof ORB_TYPES)[number];

export const isOrbType = (v: unknown): v is OrbType => (ORB_TYPES as readonly unknown[]).includes(v);

/** What the Soldier adds to the hits of the main weapon (never the grenade, the molotov or the secondary). */
export const SOLDIER_DAMAGE = 1.1;

/** The Bomber: her grenades and molotovs hit harder, and she carries two more (the bag and each spawn). */
export const BOMBER_DAMAGE = 1.3;
export const BOMBER_GRENADES = 2;
/** The Tank: what every blow takes from him (10% less). */
export const TANK_ARMOR = 0.9;
/** The Glass: the chance of a critical hit (double damage) on top of the cards'. */
export const GLASS_CRIT = 0.2;
/** The Runner: her movement (the acceleration, the top speed, the friction, as the speed power-ups). */
export const RUNNER_SPEED = 1.1;
/** The Collector: the energy she picks up fills the levels faster (the waves' and the Horde's cards come sooner). */
export const COLLECTOR_ENERGY = 1.25;
