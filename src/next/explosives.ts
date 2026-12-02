// Mad Orbs' own explosives (27/11/2026, the rewrite): the bazooka's rocket, the grenade and the molotov, their blasts and
// the fire a molotov leaves. Written from today's measured behaviour (the admin's Laboratory, "Explosivos"); nothing here
// imports src/sim.
//
// - A rocket flies flat, faster and faster up to a top speed, and blows up on the first Orb it touches, on a wall, or
//   when its owner clicks again (after a moment).
// - A grenade or a molotov is thrown in an arc that comes down where the mouse is (up to its reach). The grenade bounces
//   off walls, then on the floor (three hops), rolls a little and blows up when its fuse ends, about a cell past where
//   the mouse was (Erick, 27/11/2026: he likes the bounce, not today's two cells past; the first try here stopped on
//   the spot); the molotov breaks on whatever it meets first and leaves a pool of fire.
// - Today a molotov's flame stuck to an Orb and followed it for 3 s, so running out of the fire changed nothing; here
//   who leaves it burns 3 s more, and less than who stays.
// - A blast hurts whoever it can see in its radius, all of it at the centre and nothing at the edge; walls shield.
// - The fire hurts whoever stands in it now and then, and sets them alight for a while after they leave.
import type { Grid } from './motion';
import { rayToWall } from './trace';

const GRAVITY = 9.8;

export interface BlastSpec {
  /** How far it reaches (cells). */
  radius: number;
  /** Damage at its centre, in full lives. */
  damage: number;
}

export const ROCKET = {
  /** Leaves this far ahead of the Orb's centre (the bazooka's mouth). */
  ahead: 0.5,
  /** Cells a second as it leaves, how fast that grows (a share of itself a second) and its top. */
  speed: 2.7,
  growth: 3,
  top: 10,
  /** Touches an Orb this near its edge. */
  reach: 0.1,
  /** The owner's second click detonates it, once it has flown this long. */
  detonateAfter: 0.3,
  /** Seconds before it is gone (nothing met). */
  life: 10,
  blast: { radius: 2, damage: 0.85 } as BlastSpec,
};

export const GRENADE = {
  /** Thrown upwards at this (cells a second), as far as the mouse, up to `reach`. */
  up: 5,
  reach: 5.5,
  /** Seconds from the throw to the blast. */
  fuse: 2,
  /** The speed kept bouncing off a wall, and off the floor (upwards; sideways it keeps `floorSlide`). */
  wallBounce: 0.6,
  floorBounce: 0.45,
  floorSlide: 0.5,
  /** Rolling, it slows down this much a second. */
  roll: 5,
  /** The speed (cells a second) it slides off a wall's top at. */
  slideOff: 2,
  blast: { radius: 3, damage: 1.5 } as BlastSpec,
};

export const MOLOTOV = {
  up: 2,
  reach: 3.2,
  /** The fire it leaves: its radius, its seconds, how often it hurts and how much. */
  fire: { radius: 0.8, seconds: 7, every: 0.667, damage: 0.25 },
  /** Alight after leaving it: these seconds more, at the fire's pace. */
  burn: 3,
};

/** Who a blast at (x, y) reaches and how much (walls shield). */
export function blast<T extends { x: number; y: number; r: number }>(grid: Grid, spec: BlastSpec, x: number, y: number, targets: readonly T[]): { target: T; damage: number }[] {
  const out: { target: T; damage: number }[] = [];
  for (const t of targets) {
    const d = Math.hypot(t.x - x, t.y - y);
    if (d >= spec.radius) continue;
    // In sight: a wall between the blast and the Orb's centre shields it
    if (d > 1e-6 && rayToWall(grid, x, y, (t.x - x) / d, (t.y - y) / d, d).at < d - 1e-6) continue;
    out.push({ target: t, damage: spec.damage * (1 - d / spec.radius) });
  }
  return out;
}

export class Rocket {
  vx: number;
  vy: number;
  age = 0;
  gone = false;
  constructor(
    public x: number,
    public y: number,
    dirX: number,
    dirY: number,
    readonly t = ROCKET,
  ) {
    const l = Math.hypot(dirX, dirY) || 1;
    this.vx = (dirX / l) * t.speed;
    this.vy = (dirY / l) * t.speed;
  }

  /** One step; where it blew up (on an Orb, a wall, its end, or `detonate`), or null while it flies. */
  step<T extends { x: number; y: number; r: number }>(dt: number, grid: Grid, targets: readonly T[], detonate = false): { x: number; y: number; on: T | null } | null {
    if (this.gone) return null;
    this.age += dt;
    if (detonate && this.age >= this.t.detonateAfter) return this.end(this.x, this.y, null);
    const speed = Math.hypot(this.vx, this.vy);
    const grown = Math.min(this.t.top, speed * (1 + this.t.growth * dt));
    this.vx *= grown / speed;
    this.vy *= grown / speed;
    const dist = grown * dt;
    const dx = this.vx / grown;
    const dy = this.vy / grown;
    // The first Orb along this step, or the wall
    let on: T | null = null;
    let at = dist;
    for (const c of targets) {
      const ox = c.x - this.x;
      const oy = c.y - this.y;
      const along = Math.max(0, Math.min(dist, ox * dx + oy * dy));
      if (Math.hypot(ox - dx * along, oy - dy * along) <= c.r + this.t.reach && along < at) {
        at = along;
        on = c;
      }
    }
    if (on) return this.end(on.x, on.y, on);
    const wall = rayToWall(grid, this.x, this.y, dx, dy, dist);
    if (wall.at < dist) return this.end(this.x + dx * Math.max(0, wall.at - 0.1), this.y + dy * Math.max(0, wall.at - 0.1), null);
    this.x += dx * dist;
    this.y += dy * dist;
    if (this.age >= this.t.life) return this.end(this.x, this.y, null);
    return null;
  }

  private end<T>(x: number, y: number, on: T | null) {
    this.gone = true;
    this.x = x;
    this.y = y;
    return { x, y, on };
  }
}

/** A grenade or a molotov in the air: x, y on the floor's plane, z its height. */
export class Throw {
  vx: number;
  vy: number;
  vz: number;
  z: number;
  age = 0;
  gone = false;
  /** On the floor and rolling (the grenade). */
  rolling = false;

  constructor(
    public x: number,
    public y: number,
    toX: number,
    toY: number,
    readonly kind: 'grenade' | 'molotov',
    from = 0.4,
  ) {
    const t = kind === 'grenade' ? GRENADE : MOLOTOV;
    this.z = from;
    this.vz = t.up;
    // Comes down at the mouse: the time up and down from this height, the way over it
    const flight = (t.up + Math.sqrt(t.up * t.up + 2 * GRAVITY * from)) / GRAVITY;
    const dist = Math.min(t.reach, Math.hypot(toX - x, toY - y));
    const l = Math.hypot(toX - x, toY - y) || 1;
    this.vx = ((toX - x) / l) * (dist / flight);
    this.vy = ((toY - y) / l) * (dist / flight);
  }

  /**
   * One step. The grenade: null until its fuse ends, then where it blows up. The molotov: null in the air, then where
   * it broke (on an Orb, a wall or the floor).
   */
  step<T extends { x: number; y: number; r: number }>(dt: number, grid: Grid, targets: readonly T[]): { x: number; y: number } | null {
    if (this.gone) return null;
    this.age += dt;
    const g = GRENADE;
    if (this.kind === 'molotov') {
      for (const c of targets) if (Math.hypot(c.x - this.x, c.y - this.y) <= c.r + 0.1 && this.z < 0.7) return this.end();
    }
    // Sideways, a wall in the way on either axis (one taller than where it flies: it goes over the lower ones): the
    // grenade bounces back on that axis, the molotov breaks
    const nx = this.x + this.vx * dt;
    const ny = this.y + this.vy * dt;
    if (wallAt(grid, nx, this.y) > this.z) {
      if (this.kind === 'molotov') return this.end();
      this.vx = -this.vx * g.wallBounce;
    } else this.x = nx;
    if (wallAt(grid, this.x, ny) > this.z) {
      if (this.kind === 'molotov') return this.end();
      this.vy = -this.vy * g.wallBounce;
    } else this.y = ny;
    // Up and down: the floor, or the top of the wall it is over
    const ground = wallAt(grid, this.x, this.y) + 0.05;
    if (this.rolling && ground > 0.06 && this.z > ground + 0.05) this.rolling = false;
    // The grenade comes down on top of a wall (it went over a lower one) and does not stay there: it slides off, to the
    // open floor nearest (Erick, 01/12/2026: some stopped on the walls, his and the bots')
    if (this.kind === 'grenade' && ground > 0.06 && ground < 50 && this.z <= ground + 0.05) {
      const off = nearestOpen(grid, this.x, this.y);
      if (off) {
        const l = Math.hypot(off.x - this.x, off.y - this.y) || 1;
        this.vx = ((off.x - this.x) / l) * g.slideOff;
        this.vy = ((off.y - this.y) / l) * g.slideOff;
      }
    }
    if (!this.rolling) {
      this.vz -= GRAVITY * dt;
      this.z += this.vz * dt;
      if (this.z <= ground) {
        if (this.kind === 'molotov') return this.end();
        this.z = ground;
        this.vx *= g.floorSlide;
        this.vy *= g.floorSlide;
        this.vz = -this.vz * g.floorBounce;
        if (this.vz < 1) this.rolling = true;
      }
    } else {
      const v = Math.hypot(this.vx, this.vy);
      const keep = v > 0 ? Math.max(0, v - g.roll * dt) / v : 0;
      this.vx *= keep;
      this.vy *= keep;
    }
    if (this.kind === 'grenade' && this.age >= g.fuse) return this.end();
    return null;
  }

  private end() {
    this.gone = true;
    return { x: this.x, y: this.y };
  }
}

/** The fire a molotov leaves, and who it set alight. */
export class Fire<T extends object> {
  left: number;
  private tick = 0;
  /** Seconds each one burns still after leaving it. */
  private alight = new Map<T, number>();

  constructor(
    public x: number,
    public y: number,
    readonly t = MOLOTOV,
  ) {
    this.left = t.fire.seconds;
  }

  /** One step: the damage each target takes now (those in the fire, and those still alight). */
  step(dt: number, targets: readonly (T & { x: number; y: number; r: number })[]): Map<T, number> {
    const out = new Map<T, number>();
    this.left -= dt;
    // Whoever is no longer among the targets (dead) stops burning: the game brings a fallen Orb back as another one, the
    // same object, and it rose alight across the map and burned to death (Erick, 29/11/2026)
    if (this.alight.size) {
      const here = new Set<T>(targets);
      for (const c of [...this.alight.keys()]) if (!here.has(c)) this.alight.delete(c);
    }
    for (const c of targets) {
      const inside = this.left > 0 && Math.hypot(c.x - this.x, c.y - this.y) <= this.t.fire.radius + c.r;
      if (inside) this.alight.set(c, this.t.burn);
      else if (this.alight.has(c)) this.alight.set(c, this.alight.get(c)! - dt);
      if ((this.alight.get(c) ?? 0) <= 0) this.alight.delete(c);
    }
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick += this.t.fire.every;
      for (const c of this.alight.keys()) out.set(c, this.t.fire.damage);
    }
    return out;
  }

  /** Burning out: no fire left on the floor nor anyone alight. */
  get out(): boolean {
    return this.left <= 0 && this.alight.size === 0;
  }

  /** Anyone alight now (to draw). */
  burning(c: T): boolean {
    return this.alight.has(c);
  }
}

/** The middle of the open cell nearest to (x, y), looking up to 4 cells around (null if none). */
function nearestOpen(grid: Grid, x: number, y: number): { x: number; y: number } | null {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let dy = -4; dy <= 4; dy++)
    for (let dx = -4; dx <= 4; dx++) {
      const i = cx + dx;
      const j = cy + dy;
      if (i < 0 || j < 0 || i >= grid.width || j >= grid.height || grid.solid(i, j)) continue;
      const d = Math.hypot(i + 0.5 - x, j + 0.5 - y);
      if (d < bestD) {
        bestD = d;
        best = { x: i + 0.5, y: j + 0.5 };
      }
    }
  return best;
}

/** How tall the wall at (x, y) is (0: open floor; outside the map, or no heights given: taller than anything). */
function wallAt(grid: Grid, x: number, y: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  if (cx < 0 || cy < 0 || cx >= grid.width || cy >= grid.height) return Infinity;
  if (!grid.solid(cx, cy)) return 0;
  return grid.wallHeight ? grid.wallHeight(cx, cy) : Infinity;
}
