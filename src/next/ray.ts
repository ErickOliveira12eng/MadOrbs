// A segment through the map in 3D (28/11/2026, the rewrite's core, third part): where it first meets the floor, a
// wall's side or a wall's top. Nothing here imports src/sim. It is what every line of sight, bullet, bounce and thrown
// thing asks the map.
//
// What it should do, as the game does today (measured, tools/test-ray.ts): the map is cells of floor (at height 0) and
// walls (boxes of a cell, as high as the map says). A segment starting inside a wall (below its top) hits at once,
// where it starts (less than a cell past the map's edge counts as the edge cell); one starting further out hits nothing; past the map's edge it hits nothing. Otherwise it walks
// the cells it crosses, in order, and stops at the first face: a wall's side (the normal points back out of the side it
// came through), a wall's top or the floor (the normal points up). A segment flying above a wall's top passes over it.
//
// Today's code checks, at each step, the cell and its two neighbours across the way, in a fixed order, and keeps the
// first face it finds there; a segment grazing a corner could then stop on a face a little past the nearest one. This
// one walks the cells in the order the segment crosses them (one cell at a time, the next border it reaches first), so
// the hit is always the nearest.

export interface Space {
  width: number;
  height: number;
  solid(x: number, y: number): boolean;
  /** A wall's height (a solid cell's). */
  wallHeight(x: number, y: number): number;
}

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface RayHit {
  x: number;
  y: number;
  z: number;
  /** The face's normal; null when the segment starts inside a wall. */
  nx: number;
  ny: number;
  nz: number;
  inside: boolean;
}

/** The segment from a along (dx, dy, dz), `t` of it, on a face with this normal. */
const faceAt = (a: Point3, dx: number, dy: number, dz: number, t: number, nx: number, ny: number, nz: number, inside = false): RayHit => ({
  x: a.x + dx * t,
  y: a.y + dy * t,
  z: a.z + dz * t,
  nx,
  ny,
  nz,
  inside,
});
/** `t` of the segment over cell (i, j). */
const over = (a: Point3, dx: number, dy: number, t: number, i: number, j: number): boolean =>
  a.x + dx * t >= i && a.x + dx * t <= i + 1 && a.y + dy * t >= j && a.y + dy * t <= j + 1;
const outside = (space: Space, x: number, y: number): boolean => x < 0 || y < 0 || x >= space.width || y >= space.height;

/** The first face from a to b, or null. */
export function rayHit(space: Space, a: Point3, b: Point3): RayHit | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  // (a point less than a cell past the map's edge counts as in the edge cell, as today: something leaving the map
  // over its border wall is stopped there)
  let i = Math.trunc(a.x);
  let j = Math.trunc(a.y);
  if (outside(space, i, j)) return null;
  if (space.solid(i, j) && a.z < space.wallHeight(i, j)) return faceAt(a, dx, dy, dz, 0, 0, 0, 0, true);

  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  const deltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const deltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let nextX = dx > 0 ? (i + 1 - a.x) / dx : dx < 0 ? (i - a.x) / dx : Infinity;
  let nextY = dy > 0 ? (j + 1 - a.y) / dy : dy < 0 ? (j - a.y) / dy : Infinity;
  let enter = 0;
  // The side the segment came into this cell through
  let nx = 0;
  let ny = 0;
  // Started past the edge: a face counts only where the segment is over its cell (part of it is outside the map)
  const past = a.x < 0 || a.y < 0;
  for (;;) {
    const leave = Math.min(nextX, nextY, 1);
    if (space.solid(i, j)) {
      const top = space.wallHeight(i, j);
      if (a.z + dz * enter < top && (!past || over(a, dx, dy, enter, i, j))) return faceAt(a, dx, dy, dz, enter, nx, ny, 0);
      // Coming down onto its top
      if (dz < 0) {
        const t = (top - a.z) / dz;
        if (t <= leave && (!past || over(a, dx, dy, t, i, j))) return faceAt(a, dx, dy, dz, t, 0, 0, 1);
      }
    } else if (dz < 0 && a.z > 0) {
      const t = -a.z / dz;
      if (t >= enter && t <= leave && (!past || over(a, dx, dy, t, i, j))) return faceAt(a, dx, dy, dz, t, 0, 0, 1);
    }
    if (leave >= 1) return null;
    if (nextX === nextY) {
      // Right through a corner: the two cells beside it count (no slipping between two walls that touch at a point)
      const t = nextX;
      const z = a.z + dz * t;
      for (const [ci, cj, fx, fy] of [
        [i + stepX, j, -stepX, 0],
        [i, j + stepY, 0, -stepY],
      ] as const) {
        if (!outside(space, ci, cj) && space.solid(ci, cj) && z < space.wallHeight(ci, cj)) return faceAt(a, dx, dy, dz, t, fx, fy, 0);
      }
      i += stepX;
      j += stepY;
      enter = t;
      nextX += deltaX;
      nextY += deltaY;
      nx = -stepX;
      ny = 0;
    } else if (nextX < nextY) {
      i += stepX;
      enter = nextX;
      nextX += deltaX;
      nx = -stepX;
      ny = 0;
    } else {
      j += stepY;
      enter = nextY;
      nextY += deltaY;
      nx = 0;
      ny = -stepY;
    }
    if (outside(space, i, j)) return null;
  }
}
