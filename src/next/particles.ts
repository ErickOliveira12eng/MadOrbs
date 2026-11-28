// Particles (28/11/2026, the rewrite: the page's part): how each one lives and how a burst of them is born. Nothing here
// imports src/client or three.js: the page draws them (src/client/fx/quadBatch.ts). Written from what the game does
// today (tools/test-particles.ts runs both on the same particles).
//
// A particle lives `duration` seconds: its life goes from 0 to 1, its colour and size go from the start ones to the end
// ones with it, it turns at its own speed, gravity pulls it by its share (`density`), and it moves with its speed (there
// is no air resistance: the original had a place for it and nothing in it). A billboard (a flat picture standing in
// the world) does not age: it fades in, and fades out once the camera is farther than its fade distance, then goes.
//
// A burst: so many particles (an even chance of each count from `count[0]` up to, not including, `count[1]`), each from
// a random point of a box, at a random speed along `direction`, tipped up or down by a random pitch (around the side of
// the direction) and turned a random way round the direction; random start and end colours, sizes, durations, turn and
// turning speed, each between its two values.

export interface P3 {
  x: number;
  y: number;
  z: number;
}

/** A particle as it lives (the page's particles have these fields, and more of their own). */
export interface Spark {
  position: P3;
  vel: P3;
  /** 0 to 1 (1: gone), and its growth a second (1 / its duration). */
  life: number;
  fadeSpeed: number;
  angle: number;
  rotationSpeed: number;
  /** Its share of gravity. */
  density: number;
  billboard: boolean;
  billboardOpacity: number;
  billboardFadeDis: number;
  billboardFadeDelay: number;
  /** A billboard fading out. */
  toDelete: boolean;
}

/** One tick of a particle; false when it is gone. `cam`: the camera (the billboards fade by its distance). */
export function stepSpark(p: Spark, dt: number, gravity: P3, cam: P3): boolean {
  const at = p.position;
  if (p.billboard) {
    if (p.toDelete) {
      p.billboardOpacity -= dt * p.billboardFadeDelay;
      return p.billboardOpacity > 0;
    }
    if ((cam.x - at.x) ** 2 + (cam.y - at.y) ** 2 + (cam.z - at.z) ** 2 >= p.billboardFadeDis * p.billboardFadeDis) p.toDelete = true;
    else if (p.billboardOpacity < 1) p.billboardOpacity = Math.min(1, p.billboardOpacity + dt * p.billboardFadeDelay);
    return true;
  }
  p.life += p.fadeSpeed * dt;
  if (p.life >= 1) return false;
  p.angle += p.rotationSpeed * dt;
  const v = p.vel;
  v.x += gravity.x * p.density * dt;
  v.y += gravity.y * p.density * dt;
  v.z += gravity.z * p.density * dt;
  at.x += v.x * dt;
  at.y += v.y * dt;
  at.z += v.z * dt;
  return true;
}

export interface Burst {
  from: P3;
  to: P3;
  direction: P3;
  speed: [number, number];
  /** Degrees up or down. */
  pitch: [number, number];
  startSize: [number, number];
  endSize: [number, number];
  duration: [number, number];
  startColor: [ArrayLike<number>, ArrayLike<number>];
  endColor: [ArrayLike<number>, ArrayLike<number>];
  angle: [number, number];
  spin: [number, number];
  density: number;
  count: [number, number];
}

export interface Born {
  position: P3;
  vel: P3;
  fadeSpeed: number;
  angle: number;
  rotationSpeed: number;
  startColor: [number, number, number, number];
  endColor: [number, number, number, number];
  startSize: number;
  endSize: number;
}

/** How many particles a burst has (`dice`: 0..1). */
export function burstCount(b: Burst, dice: () => number): number {
  const [lo, hi] = b.count[0] <= b.count[1] ? b.count : [b.count[1], b.count[0]];
  return lo === hi ? lo : lo + Math.floor(dice() * (hi - lo));
}

/** `p` turned by `deg` degrees round `axis` (any length). */
function turn(p: P3, deg: number, axis: P3): P3 {
  const l = Math.sqrt(axis.x * axis.x + axis.y * axis.y + axis.z * axis.z) || 1;
  const [ax, ay, az] = [axis.x / l, axis.y / l, axis.z / l];
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const d = ax * p.x + ay * p.y + az * p.z;
  return {
    x: p.x * c + (ay * p.z - az * p.y) * s + ax * d * (1 - c),
    y: p.y * c + (az * p.x - ax * p.z) * s + ay * d * (1 - c),
    z: p.z * c + (ax * p.y - ay * p.x) * s + az * d * (1 - c),
  };
}

/** One particle of a burst (`dice`: 0..1). */
export function bornOf(b: Burst, dice: () => number): Born {
  const r = (lo: number, hi: number): number => lo + dice() * (hi - lo);
  const d = b.direction;
  const dl = Math.sqrt(d.x * d.x + d.y * d.y + d.z * d.z) || 1;
  const f = { x: d.x / dl, y: d.y / dl, z: d.z / dl };
  // The direction's side, the way to tip it up or down: across it and the y axis (straight along y: the x axis). The
  // original tipped it round this side without making it of length 1, which stretched the bursts along the floor
  const side = f.y === 1 ? { x: 1, y: 0, z: 0 } : f.y === -1 ? { x: -1, y: 0, z: 0 } : { x: f.x * f.y, y: -(f.x * f.x + f.z * f.z), z: f.y * f.z };
  const speed = r(b.speed[0], b.speed[1]);
  let v = turn({ x: d.x * speed, y: d.y * speed, z: d.z * speed }, r(b.pitch[0], b.pitch[1]), side);
  v = turn(v, r(0, 360), d);
  const color = (c: [ArrayLike<number>, ArrayLike<number>]): [number, number, number, number] => [r(c[0][0], c[1][0]), r(c[0][1], c[1][1]), r(c[0][2], c[1][2]), r(c[0][3], c[1][3])];
  const x = r(b.from.x, b.to.x);
  const y = r(b.from.y, b.to.y);
  const z = r(b.from.z, b.to.z);
  const startColor = color(b.startColor);
  const endColor = color(b.endColor);
  const startSize = r(b.startSize[0], b.startSize[1]);
  const endSize = r(b.endSize[0], b.endSize[1]);
  const duration = r(b.duration[0], b.duration[1]);
  const spin = r(b.spin[0], b.spin[1]);
  const angle = r(b.angle[0], b.angle[1]);
  return { position: { x, y, z }, vel: v, fadeSpeed: 1 / duration, angle, rotationSpeed: spin, startColor, endColor, startSize, endSize };
}
