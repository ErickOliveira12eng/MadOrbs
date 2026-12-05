// The Orb types (Erick, 03/12/2026): a way of playing the player picks beside the skin and colours, shown by something
// the Orb wears (src/client/render/gear.ts). For now only the testers see the choice, and only offline. 'default' wears
// nothing and changes nothing; the Soldier hits harder with the weapon in hand (05/12/2026); the others are still a look
// to come, with no effect.
export const ORB_TYPES = ['default', 'soldier', 'bomber', 'tank', 'glass', 'runner', 'collector'] as const;
export type OrbType = (typeof ORB_TYPES)[number];

export const isOrbType = (v: unknown): v is OrbType => (ORB_TYPES as readonly unknown[]).includes(v);

/** What the Soldier adds to the hits of the main weapon (never the grenade, the molotov or the secondary). */
export const SOLDIER_DAMAGE = 1.1;
