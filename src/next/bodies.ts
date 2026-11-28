// Orbs against each other and against round things (28/11/2026, the rewrite's core). Nothing here imports src/sim.
//
// What it should do, as the game does today (measured, tools/test-bodies.ts): when an Orb overlaps another circle, the
// Orb is put back just touching it, on the line between the two centres; the part of its speed going into the other
// bounces back by `bounce`, the part along it is kept (an Orb pressed on the back of someone running away is not thrown
// back into him every tick: Erick, 02/11/2026). Only the moving Orb is moved: each Orb does this against the others on
// its own turn. Against an Orb `bounce` is BODIES.orb; against the waves' crates it is 0 (the Orb slides around them).

export interface Round {
  x: number;
  y: number;
  r: number;
}

export interface Moving extends Round {
  vx: number;
  vy: number;
}

export const BODIES = {
  /** The share of the speed into another Orb that comes back. */
  orb: 0.45,
  /** How far apart they are left, past touching (so the next tick doesn't find them touching again). */
  gap: 0.01,
};

/** Puts `a` back just outside `b` if they overlap; true if it did. */
export function bounceOff(a: Moving, b: Round, bounce: number, gap = BODIES.gap): boolean {
  const reach = a.r + b.r;
  let nx = a.x - b.x;
  let ny = a.y - b.y;
  const d = Math.hypot(nx, ny);
  if (d > reach) return false;
  // On the same spot: out to the right
  if (d < 1e-9) {
    nx = 1;
    ny = 0;
  } else {
    nx /= d;
    ny /= d;
  }
  a.x = b.x + nx * (reach + gap);
  a.y = b.y + ny * (reach + gap);
  // The speed toward b (against the normal, which points from b to a)
  const toward = -(a.vx * nx + a.vy * ny);
  if (toward > 0) {
    a.vx += nx * toward * (1 + bounce);
    a.vy += ny * toward * (1 + bounce);
  }
  return true;
}
