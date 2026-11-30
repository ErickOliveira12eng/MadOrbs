// Mad Orbs' own movement (27/11/2026, the rewrite that frees the game from the code it was ported from): how an Orb
// speeds up, slows down, turns and slides along walls. Written from what the Orb should feel like (measured on the
// game of today by the admin's Laboratory, src/lab/), not from the old code: nothing here imports src/sim.
//
// The model: the keys give a wished velocity (their direction, never faster on a diagonal, times the top speed). The
// velocity goes after it: along the wished direction it speeds up by `accel` (by `accel + decel` while it still goes
// the other way), across it the sideways part fades by `turn`, and with no key it all fades by `decel`. Past the top
// speed (a dash, a push) the excess fades by `overDecay` instead of being cut off. Every rate grows with the pace (the
// speed boosts), so a faster Orb stops in the same time.
//
// Walls: the Orb is a circle and each solid cell a square; the circle is pushed out along the shortest way (a corner
// pushes it around the corner, so it slides past instead of catching on it), and the part of the velocity going into
// the wall bounces back by `bounce`. Fast moves are cut into steps no longer than half the radius (nothing tunnels).

export interface MotionTuning {
  /** Top speed, cells a second. */
  top: number;
  /** Speeding up along the wished direction, cells a second per second. */
  accel: number;
  /** Slowing down with no key held (and added to `accel` while reversing). */
  decel: number;
  /** How fast the sideways part fades when turning. */
  turn: number;
  /** Speed past the top fading away (after a dash or a push). */
  overDecay: number;
  /** The share of the speed into a wall that bounces back (0: none). */
  bounce: number;
  /**
   * Slower into a wall than this (cells a second), it doesn't bounce: it just stops going into it (Erick, 30/11/2026: held
   * against a wall, the Orb shook along it, each tick a little bounce).
   */
  bounceFrom: number;
  /** A dash's speed and how long the top speed is lifted for it. */
  dashSpeed: number;
  dashTime: number;
  /** How much of a speed boost the dash takes (0: none, 1: all of it). */
  dashGrowth: number;
}

/**
 * Fitted to the game of today (HANDLING, 02/11/2026, which Erick approved by playing it): the same start and stop times,
 * slide, turn, reverse and dash within a few hundredths of a cell at 1x, 1.5x and 2x the speed (tools/debug/lab-numbers.ts).
 * Then Erick's own tuning in the Laboratory (27/11/2026): a livelier bounce off the walls (0.7, was 0.45; he tried a
 * quicker start, accel 15, and went back to 8.5).
 */
export const MOTION: MotionTuning = {
  top: 3.25,
  accel: 8.5,
  decel: 9,
  turn: 7.5,
  overDecay: 40,
  bounce: 0.7,
  bounceFrom: 1.2,
  dashSpeed: 9,
  dashTime: 0.22,
  dashGrowth: 0.6,
};

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Radius, in cells. */
  r: number;
  /** Seconds left of a dash. */
  dashLeft: number;
}

/** The walls the Orb moves among: a cell is solid or not (outside the grid is solid). */
export interface Grid {
  width: number;
  height: number;
  solid(x: number, y: number): boolean;
  /** How tall a solid cell's wall is, in cells (none given: taller than anything thrown). */
  wallHeight?(x: number, y: number): number;
}

export const body = (x: number, y: number, r = 0.25): Body => ({ x, y, vx: 0, vy: 0, r, dashLeft: 0 });

/**
 * One step of the keys on the velocity: `wishX`/`wishY` the keys' direction (any length; 0, 0 for none), `pace` the
 * speed boost (1: none).
 */
export function steer(b: Body, wishX: number, wishY: number, pace: number, dt: number, t: MotionTuning = MOTION): void {
  const top = t.top * pace;
  const len = Math.hypot(wishX, wishY);
  const speed = Math.hypot(b.vx, b.vy);
  if (b.dashLeft > 0) b.dashLeft = Math.max(0, b.dashLeft - dt);
  // During a dash the keys don't steer: the Orb keeps the dash's way
  if (b.dashLeft > 0) return;
  if (len < 1e-6) {
    // No key: everything fades, faster while above the top speed
    const rate = (speed > top ? t.overDecay : t.decel) * pace;
    scaleTo(b, Math.max(0, speed - rate * dt));
    return;
  }
  const dx = wishX / len;
  const dy = wishY / len;
  let along = b.vx * dx + b.vy * dy;
  let sideX = b.vx - along * dx;
  let sideY = b.vy - along * dy;
  // Across: the sideways part fades
  const side = Math.hypot(sideX, sideY);
  if (side > 0) {
    const keep = Math.max(0, side - t.turn * pace * dt) / side;
    sideX *= keep;
    sideY *= keep;
  }
  // Along: speeds up to the top (faster while still going the other way), or the excess fades
  if (along < top) along = Math.min(top, along + (along < 0 ? t.accel + t.decel : t.accel) * pace * dt);
  else along = Math.max(top, along - t.overDecay * pace * dt);
  b.vx = along * dx + sideX;
  b.vy = along * dy + sideY;
  // Never faster than the top speed but for what a dash or a push left (that fades above)
  const now = Math.hypot(b.vx, b.vy);
  if (now > Math.max(top, speed)) scaleTo(b, Math.max(top, speed));
}

/**
 * The keys' way with what goes into a wall the Orb touches taken out (Erick, 30/11/2026: a key into a wall, diagonal,
 * held the Orb back: it went along the wall at 70% of the top speed, bouncing on it every tick). Held diagonally against
 * a wall, the Orb runs along it at the full top speed; straight into one, no way left (it stops, as before).
 */
export function wallSlide(b: Body, grid: Grid, wishX: number, wishY: number): [number, number] {
  if (!wishX && !wishY) return [0, 0];
  const reach = b.r + 0.06;
  let wx = wishX;
  let wy = wishY;
  for (let cy = Math.floor(b.y - reach); cy <= Math.floor(b.y + reach); cy++)
    for (let cx = Math.floor(b.x - reach); cx <= Math.floor(b.x + reach); cx++) {
      if (!isSolid(grid, cx, cy)) continue;
      const px = Math.min(Math.max(b.x, cx), cx + 1);
      const py = Math.min(Math.max(b.y, cy), cy + 1);
      let nx = b.x - px;
      let ny = b.y - py;
      const d = Math.hypot(nx, ny);
      if (d < 1e-9 || d > reach) continue;
      nx /= d;
      ny /= d;
      const into = wx * nx + wy * ny;
      if (into < 0) {
        wx -= into * nx;
        wy -= into * ny;
      }
    }
  return Math.hypot(wx, wy) < 0.2 ? [0, 0] : [wx, wy];
}

/**
 * A dash this way (any length): past the top speed for `dashTime`, then fading. `boost` the speed boost (it takes
 * `dashGrowth` of it), `pace` the game's own pace (all of it).
 */
export function dash(b: Body, dirX: number, dirY: number, boost: number, t: MotionTuning = MOTION, pace = 1): void {
  const len = Math.hypot(dirX, dirY);
  if (len < 1e-6) return;
  const speed = t.dashSpeed * pace * boost ** t.dashGrowth;
  b.vx = (dirX / len) * speed;
  b.vy = (dirY / len) * speed;
  b.dashLeft = t.dashTime;
}

/** A push (a shot's recoil, a blast): added to the velocity, may go past the top speed (it fades). */
export function push(b: Body, x: number, y: number): void {
  b.vx += x;
  b.vy += y;
}

/** Moves the Orb by its velocity for `dt`, among the walls. */
export function move(b: Body, grid: Grid, dt: number, t: MotionTuning = MOTION): void {
  const dist = Math.hypot(b.vx, b.vy) * dt;
  const steps = Math.max(1, Math.ceil(dist / (b.r * 0.5)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    b.x += b.vx * h;
    b.y += b.vy * h;
    // Twice: a corner between two walls can push it from one into the other
    for (let pass = 0; pass < 2; pass++) if (!collide(b, grid, t)) break;
  }
}

function scaleTo(b: Body, speed: number): void {
  const now = Math.hypot(b.vx, b.vy);
  if (now < 1e-9) {
    b.vx = b.vy = 0;
    return;
  }
  b.vx *= speed / now;
  b.vy *= speed / now;
}

/** Pushes the circle out of every solid cell it overlaps; true if it touched one. */
function collide(b: Body, grid: Grid, t: MotionTuning): boolean {
  let hit = false;
  const x0 = Math.floor(b.x - b.r);
  const x1 = Math.floor(b.x + b.r);
  const y0 = Math.floor(b.y - b.r);
  const y1 = Math.floor(b.y + b.r);
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      if (!isSolid(grid, cx, cy)) continue;
      // The point of the square nearest to the centre
      const px = Math.min(Math.max(b.x, cx), cx + 1);
      const py = Math.min(Math.max(b.y, cy), cy + 1);
      let nx = b.x - px;
      let ny = b.y - py;
      let d = Math.hypot(nx, ny);
      let depth: number;
      if (d > 1e-9) {
        if (d >= b.r) continue;
        nx /= d;
        ny /= d;
        depth = b.r - d;
      } else {
        // The centre inside the square: out by the nearest open side
        const exits: [number, number, number][] = [
          [b.x - cx, -1, 0],
          [cx + 1 - b.x, 1, 0],
          [b.y - cy, 0, -1],
          [cy + 1 - b.y, 0, 1],
        ];
        exits.sort((a, c) => a[0] - c[0]);
        const open = exits.find(([, ex, ey]) => !isSolid(grid, cx + ex, cy + ey)) ?? exits[0];
        [d, nx, ny] = open;
        depth = d + b.r;
      }
      b.x += nx * depth;
      b.y += ny * depth;
      const into = b.vx * nx + b.vy * ny;
      if (into < 0) {
        // (a real hit bounces; a slow push only stops: no shaking along a wall)
        const k = into < -t.bounceFrom ? 1 + t.bounce : 1;
        b.vx -= k * into * nx;
        b.vy -= k * into * ny;
      }
      hit = true;
    }
  return hit;
}

function isSolid(grid: Grid, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= grid.width || y >= grid.height || grid.solid(x, y);
}
