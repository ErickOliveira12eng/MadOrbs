// The Orb types (Erick, 03/12/2026): a way of playing the player picks beside the skin and colours, shown by something
// the Orb wears (src/client/render/gear.ts). For now only the testers see the choice, and it is a look only: no type
// changes any rule yet.
export const ORB_TYPES = ['soldier', 'bomber', 'tank', 'glass', 'runner', 'collector'] as const;
export type OrbType = (typeof ORB_TYPES)[number];

export const isOrbType = (v: unknown): v is OrbType => (ORB_TYPES as readonly unknown[]).includes(v);
