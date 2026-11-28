// Mad Orbs' own shot tracing (27/11/2026, the rewrite): a bullet is a ray on the floor's plane. It stops at the first
// solid cell (walked cell by cell, so a long shot costs no more than the cells it crosses) and touches the circles in its
// way, nearest first. Nothing here imports src/sim.
import type { Grid } from './motion';

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface RayHit {
  /** Distance along the ray. */
  at: number;
  /** The wall's side the ray met (a unit vector), or 0, 0 at the ray's end. */
  nx: number;
  ny: number;
}

/**
 * How far a ray from (x, y) along the unit vector (dx, dy) goes before a solid cell, up to `range`. A ray starting
 * inside a wall stops at once.
 */
export function rayToWall(grid: Grid, x: number, y: number, dx: number, dy: number, range: number): RayHit {
  let cx = Math.floor(x);
  let cy = Math.floor(y);
  if (solidAt(grid, cx, cy)) return { at: 0, nx: -dx, ny: -dy };
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  // The distance along the ray to the next vertical and horizontal cell borders, and between two of each
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tx = dx !== 0 ? (dx > 0 ? cx + 1 - x : x - cx) * tdx : Infinity;
  let ty = dy !== 0 ? (dy > 0 ? cy + 1 - y : y - cy) * tdy : Infinity;
  for (;;) {
    let t: number;
    let nx = 0;
    let ny = 0;
    if (tx < ty) {
      t = tx;
      cx += stepX;
      tx += tdx;
      nx = -stepX;
    } else {
      t = ty;
      cy += stepY;
      ty += tdy;
      ny = -stepY;
    }
    if (t >= range) return { at: range, nx: 0, ny: 0 };
    if (solidAt(grid, cx, cy)) return { at: t, nx, ny };
  }
}

/**
 * Where a ray first enters a circle (its distance along the ray), or null if it passes by. A ray starting inside the
 * circle touches it at 0.
 */
export function rayToCircle(x: number, y: number, dx: number, dy: number, c: Circle): number | null {
  const ox = c.x - x;
  const oy = c.y - y;
  const along = ox * dx + oy * dy;
  const off2 = ox * ox + oy * oy - along * along;
  const r2 = c.r * c.r;
  if (off2 > r2) return null;
  if (ox * ox + oy * oy <= r2) return 0;
  if (along < 0) return null;
  return along - Math.sqrt(r2 - off2);
}

export interface TraceResult<T> {
  /** Where the bullet stopped. */
  end: { x: number; y: number };
  /** The wall's side it stopped on (0, 0: in the open, or on a target). */
  nx: number;
  ny: number;
  /** The targets it touched, nearest first (one, or more for a piercing shot). */
  hits: T[];
}

/**
 * One bullet: up to the first wall, through `pierce` targets (0: it stops on the first one; Infinity: through all, a
 * beam), the targets touched nearest first.
 */
export function trace<T extends Circle>(grid: Grid, targets: readonly T[], x: number, y: number, dx: number, dy: number, range: number, pierce = 0): TraceResult<T> {
  const wall = rayToWall(grid, x, y, dx, dy, range);
  const met: { t: T; at: number }[] = [];
  for (const c of targets) {
    const at = rayToCircle(x, y, dx, dy, c);
    if (at !== null && at <= wall.at) met.push({ t: c, at });
  }
  met.sort((a, b) => a.at - b.at);
  const hits = met.slice(0, pierce + 1);
  const stopped = hits.length > pierce ? hits[hits.length - 1].at : wall.at;
  const onWall = stopped === wall.at;
  return { end: { x: x + dx * stopped, y: y + dy * stopped }, nx: onWall ? wall.nx : 0, ny: onWall ? wall.ny : 0, hits: hits.map((h) => h.t) };
}

function solidAt(grid: Grid, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= grid.width || y >= grid.height || grid.solid(x, y);
}
