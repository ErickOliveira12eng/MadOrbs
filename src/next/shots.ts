// Which Orbs and crates a bullet touches (28/11/2026, the rewrite: the game's part). Nothing here imports src/sim: the
// bullet is a segment from where it left to the wall it stops at, the Orbs and the crates are circles. Written from what
// the game does today (tools/test-shots.ts compares the two over random shots).
//
// A bullet touches a round thing when the point of its path closest to the thing's centre is within its radius; it then
// stops at that point. A plain bullet goes through the Orbs in order, each one it touches cutting its path short there,
// and the last one touched is the one hit; a crate in the way (the same way, after the Orbs) stops it instead. With the
// waves' Pierce card it goes through `pierce` Orbs (the nearest first) and stops on the next one, or on a crate in front.
// The photon's beam and the flame go through everything to the wall: every Orb they touch (the flame reaches
// SHOTS.flame further around each), every crate; their direction is the one toward where they touched the last Orb.

export interface Disc {
  x: number;
  y: number;
  r: number;
}

export interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface Touched {
  /** The Orbs hit, by index, in the order they take it. */
  orbs: number[];
  crates: number[];
  /** Where the bullet ends (the wall, or the thing that stopped it). */
  ex: number;
  ey: number;
  /** It ended on something (not the wall). */
  stopped: boolean;
  /** The beam and the flame: where they touched the last Orb (they go on past it). */
  lx?: number;
  ly?: number;
}

export const SHOTS = {
  /** How much further the flame reaches around each Orb. */
  flame: 0.25,
  /** The push on the one hit: the gun's damage times this, along the bullet. */
  knock: 2,
  /** The least share of a blast a crate within reach takes. */
  crateFloor: 0.2,
};

/** The point of a..b closest to c, if within r (else null). */
function closest(ax: number, ay: number, bx: number, by: number, c: Disc, r = c.r): { x: number; y: number; d: number } | null {
  const ux = bx - ax;
  const uy = by - ay;
  const len = Math.hypot(ux, uy);
  if (len === 0) return Math.hypot(ax - c.x, ay - c.y) <= r ? { x: ax, y: ay, d: 0 } : null;
  const inv = 1 / len;
  const dx = ux * inv;
  const dy = uy * inv;
  const along = (c.x - ax) * dx + (c.y - ay) * dy;
  const px = along > len ? bx : along < 0 ? ax : ax + dx * along;
  const py = along > len ? by : along < 0 ? ay : ay + dy * along;
  return (px - c.x) ** 2 + (py - c.y) ** 2 <= r * r ? { x: px, y: py, d: Math.sqrt((px - ax) ** 2 + (py - ay) ** 2) } : null;
}

/** What a bullet touches. `through`: the photon's beam or the flame ('flame' reaches further). */
export function touched(s: Seg, orbs: readonly Disc[], crates: readonly Disc[], how: { through?: 'beam' | 'flame'; pierce?: number } = {}): Touched {
  const out: Touched = { orbs: [], crates: [], ex: s.bx, ey: s.by, stopped: false };
  if (how.through) {
    const pad = how.through === 'flame' ? SHOTS.flame : 0;
    orbs.forEach((o, i) => {
      const at = closest(s.ax, s.ay, s.bx, s.by, o, o.r + pad);
      if (!at) return;
      out.orbs.push(i);
      [out.lx, out.ly] = [at.x, at.y];
    });
    crates.forEach((c, i) => {
      if (closest(s.ax, s.ay, s.bx, s.by, c)) out.crates.push(i);
    });
    out.stopped = out.orbs.length > 0;
    return out;
  }
  const pierce = how.pierce ?? 0;
  if (pierce > 0) {
    let crate = -1;
    let crateAt: { x: number; y: number; d: number } | null = null;
    crates.forEach((c, i) => {
      const at = closest(s.ax, s.ay, s.bx, s.by, c);
      if (at && (!crateAt || at.d < crateAt.d)) [crate, crateAt] = [i, at];
    });
    const limit = crateAt ? (crateAt as { d: number }).d : Infinity;
    const hits = orbs
      .map((o, i) => ({ i, at: closest(s.ax, s.ay, s.bx, s.by, o) }))
      .filter((h): h is { i: number; at: { x: number; y: number; d: number } } => !!h.at && h.at.d < limit)
      .sort((a, b) => a.at.d - b.at.d)
      .slice(0, pierce + 1);
    out.orbs = hits.map((h) => h.i);
    if (hits.length === pierce + 1) [out.ex, out.ey] = [hits[pierce].at.x, hits[pierce].at.y];
    else if (crateAt) {
      [out.ex, out.ey] = [(crateAt as { x: number }).x, (crateAt as { y: number }).y];
      out.crates = [crate];
    }
    out.stopped = hits.length > 0 || crate >= 0;
    return out;
  }
  // A plain bullet: each Orb touched cuts it short; the last one is hit, unless a crate is touched after
  let hit = -1;
  orbs.forEach((o, i) => {
    const at = closest(s.ax, s.ay, out.ex, out.ey, o);
    if (at) [hit, out.ex, out.ey] = [i, at.x, at.y];
  });
  let crate = -1;
  crates.forEach((c, i) => {
    const at = closest(s.ax, s.ay, out.ex, out.ey, c);
    if (at) [crate, hit, out.ex, out.ey] = [i, -1, at.x, at.y];
  });
  if (hit >= 0) out.orbs = [hit];
  if (crate >= 0) out.crates = [crate];
  out.stopped = hit >= 0 || crate >= 0;
  return out;
}

// What a blast reaches (the cards' rockets, the volcano's, the flames, the knife): every Orb whose centre is within the
// radius (in 3D) with no wall between, the damage falling from all of it at the centre to none at the edge (or the same
// everywhere: `even`); a crate within the radius and its own, never less than SHOTS.crateFloor of it.

export interface Ball {
  x: number;
  y: number;
  z: number;
}

/** Each target's share of the damage, by index (0: not reached). `clear(a, b)`: no wall between the two points. */
export function areaHit(at: Ball, radius: number, orbs: readonly Ball[], clear: (a: Ball, b: Ball) => boolean, even = false): number[] {
  return orbs.map((o) => {
    const d = Math.sqrt((o.x - at.x) ** 2 + (o.y - at.y) ** 2 + (o.z - at.z) ** 2);
    if (d >= radius || !clear(at, o)) return 0;
    return even ? 1 : 1 - d / radius;
  });
}

/** A crate's share of a blast (0: not reached). */
export function crateShare(at: Ball, radius: number, crate: Ball & { r: number }, clear: (a: Ball, b: Ball) => boolean, even = false): number {
  const d = Math.sqrt((crate.x - at.x) ** 2 + (crate.y - at.y) ** 2 + (crate.z - at.z) ** 2);
  if (d >= radius + crate.r || !clear(at, crate)) return 0;
  return even ? 1 : Math.max(SHOTS.crateFloor, 1 - d / radius);
}
