// What lies on the floor (28/11/2026, the rewrite's core, fourth part): the health packs, weapons and grenades an Orb
// leaves when it dies. Nothing here imports src/sim: the item is a plain body, the map is asked through `hit` (the
// segment of src/next/ray.ts), and who picks an item up comes out as an index. Written from what the game does today
// (tools/test-items.ts plays both side by side).
//
// When an Orb dies, each item is tossed up and out: up to 45 degrees off straight up, any way round, 3 cells a second,
// plus a quarter of the Orb's speed. It falls (9.8 a second, a second), bounces off the floor and the walls keeping
// ITEMS.keep of its speed (the speed into the face turned back), and rests once it is slow (ITEMS.rest.speed) and low
// (ITEMS.rest.height). A health pack lasts 20 s, a weapon 30, a grenade 25. An Orb walking onto a health pack or a
// grenade takes it (its centre within its radius and ITEMS.reach of the item, the item counted at an Orb's height;
// the first one in order); a weapon is swapped for one's own with the pick up key, within ITEMS.swap on the floor.

export type ItemKind = 'life' | 'weapon' | 'grenade';

export const ITEMS = {
  seconds: { life: 20, weapon: 30, grenade: 25 } as Record<ItemKind, number>,
  toss: { speed: 3, tilt: 45, carry: 0.25 },
  gravity: 9.8,
  /** The share of its speed an item keeps when it bounces. */
  keep: 0.65,
  rest: { speed: 0.5, height: 0.2 },
  /** How far in front of the face it is put back. */
  off: 0.01,
  reach: 0.25,
  /** The height an item is counted at, for the Orbs walking onto it (an Orb's centre). */
  takeHeight: 0.25,
  swap: 0.5,
};

export interface Falling {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface Face {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

/** The speed an item leaves a dying Orb with (`dice`: numbers in 0..1, the tilt, then the turn). */
export function toss(orbVx: number, orbVy: number, orbVz: number, dice: () => number): { vx: number; vy: number; vz: number } {
  const rad = Math.PI / 180;
  const tilt = (-ITEMS.toss.tilt + dice() * 2 * ITEMS.toss.tilt) * rad;
  const turn = dice() * 360 * rad;
  const s = ITEMS.toss.speed;
  const c = ITEMS.toss.carry;
  return {
    vx: Math.sin(turn) * Math.sin(tilt) * s + orbVx * c,
    vy: -Math.cos(turn) * Math.sin(tilt) * s + orbVy * c,
    vz: Math.cos(tilt) * s + orbVz * c,
  };
}

/** One tick of a falling item; the face it bounced off, or null. */
export function fall(b: Falling, dt: number, hit: (from: Falling, to: Falling) => Face | null): Face | null {
  if (Math.hypot(b.vx, b.vy, b.vz) <= ITEMS.rest.speed && b.z <= ITEMS.rest.height) {
    b.vx = b.vy = b.vz = 0;
    return null;
  }
  const from = { ...b };
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  b.vz -= ITEMS.gravity * dt;
  const face = hit(from, b);
  if (!face) return null;
  b.x = face.x + face.nx * ITEMS.off;
  b.y = face.y + face.ny * ITEMS.off;
  b.z = face.z + face.nz * ITEMS.off;
  const into = b.vx * face.nx + b.vy * face.ny + b.vz * face.nz;
  b.vx = (b.vx - 2 * into * face.nx) * ITEMS.keep;
  b.vy = (b.vy - 2 * into * face.ny) * ITEMS.keep;
  b.vz = (b.vz - 2 * into * face.nz) * ITEMS.keep;
  return face;
}

export interface Walker {
  x: number;
  y: number;
  z: number;
  r: number;
  /** Alive and allowed to pick it up. */
  takes: boolean;
}

/** The first Orb that walks onto the item (-1: none). */
export function takerOf(item: { x: number; y: number }, orbs: readonly Walker[]): number {
  return orbs.findIndex((o) => o.takes && (o.x - item.x) ** 2 + (o.y - item.y) ** 2 + (o.z - ITEMS.takeHeight) ** 2 <= (ITEMS.reach + o.r) ** 2);
}

/** The first weapon on the floor an Orb at (x, y) can swap for (-1: none). */
export function swapFor(x: number, y: number, weapons: readonly { x: number; y: number }[]): number {
  return weapons.findIndex((w) => (w.x - x) ** 2 + (w.y - y) ** 2 <= ITEMS.swap ** 2);
}
