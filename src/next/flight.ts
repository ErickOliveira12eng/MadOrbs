// Things flying that are not a player's own shot (28/11/2026, the rewrite: the game's part): the waves' cards' rockets
// and the rain of missiles, the volcano's rockets and lava bombs, the flames a molotov leaves, a grenade flown the old
// way. Nothing here imports src/sim: one tick of a flying thing, given the world as plain numbers, and what happened
// comes back as a list the game applies in order. Written from what the game does today (tools/test-flight.ts flies
// both side by side).
//
// A rocket: its speed is capped (`cap`) and grows by `accel` of itself a second. It blows up on the first Orb its centre
// comes within FLIGHT.rocketReach of (unless that one is its shooter or an ally that lets it through: then it flies on),
// on a crate (FLIGHT.crateReach), on a wall or the floor (just in front of it), or when its shooter sets it off; it just
// goes at the end of its time. A molotov falls; on an Orb (not its thrower) or a face it breaks into two flames (from a
// face, the second one bounces off it with some scatter). A flame falls until it meets a face and stays there; it sticks
// to an Orb that comes within FLIGHT.stickReach for FLIGHT.stickTime seconds (not to its thrower in its first half
// second), then waits a second before it can stick again; every FLIGHT.burnTicks ticks it burns what is around it. A
// grenade bounces and blows up at the end of its time.

export type Kind = 'rocket' | 'molotov' | 'flame' | 'grenade';

export interface Flier {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds left. */
  left: number;
  /** Seconds since it left. */
  age: number;
  cap: number;
  accel: number;
  /** A rocket of the cards' or the rain: its shooter can't set it off. */
  rain: boolean;
  from: number;
  /** A flame resting on a face (or on an Orb). */
  locked: boolean;
  /** The Orb a flame is stuck to (-1: none), and the seconds that last (or until it may stick again). */
  stuck: number;
  stickFor: number;
  burnTicks: number;
  /** Drawn only (the shooter's page ahead of the server): nothing it does hurts. */
  shownOnly: boolean;
}

export interface FlyOrb {
  id: number;
  x: number;
  y: number;
  z: number;
  r: number;
  alive: boolean;
  /** Dead (a flame stuck to it falls off; neither alive nor dead: it stays on). */
  dead: boolean;
}

export interface FlyFace {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface FlyWorld {
  /** The first face from a to b (its normal zero when a is inside a wall), or null. */
  ray(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): FlyFace | null;
  /** The Orbs, in the game's order. */
  orbs: readonly FlyOrb[];
  /** A crate within `r` (plus its own size) of the point. */
  crateNear(x: number, y: number, z: number, r: number): boolean;
  /** The Orb lets the shooter's things through (the waves' allies). */
  passes(from: number, id: number): boolean;
  /** The shooter asked its rocket to blow up. */
  detonate: boolean;
  /** A rocket's blast radius (the rules'). */
  rocketBlast: number;
  dice: () => number;
}

export type Act =
  | { do: 'blast'; x: number; y: number; z: number; nx: number; ny: number; nz: number; radius: number; reach: number; weapon: 'bazooka' | 'grenade'; by: number }
  /** The rocket is no longer in the air for its shooter. */
  | { do: 'landed' }
  | { do: 'gone' }
  | { do: 'sound'; x: number; y: number; z: number }
  | { do: 'flame'; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  | { do: 'stick'; id: number }
  | { do: 'burn'; x: number; y: number; z: number }
  | { do: 'rebound'; x: number; y: number; z: number };

export const FLIGHT = {
  gravity: 9.8,
  rocketReach: 0.25,
  crateReach: 0.1,
  /** How far in front of a face a rocket blows up, a molotov breaks and a flame rests. */
  off: 0.1,
  /** A molotov's thrower and the Orbs it breaks on. */
  molotovReach: 0.25,
  stickReach: 0.5,
  stickTime: 3,
  stickAgain: 1,
  /** A flame sticks to its own thrower only after this. */
  ownWait: 0.5,
  burnTicks: 20,
  burnRadius: 0.5,
  /** The second flame of a molotov breaking on a face: half its speed bounced, plus up to this scatter (z: 0 to 1). */
  scatter: 1,
  grenade: { radius: 1.5, reach: 3, keep: 0.65, off: 0.01, rest: { speed: 0.5, height: 0.2 } },
};

/** The first live Orb whose centre is within `reach` (plus its radius) of the point, leaving out `ignore`. */
function orbNear(w: FlyWorld, x: number, y: number, z: number, reach: number, ignore = -1): FlyOrb | null {
  for (const o of w.orbs) {
    if (!o.alive || o.id === ignore) continue;
    if ((x - o.x) ** 2 + (y - o.y) ** 2 + (z - o.z) ** 2 <= (reach + o.r) * (reach + o.r)) return o;
  }
  return null;
}

/** One tick of a flying thing (changes it); what happened, in order. */
export function flyStep(f: Flier, dt: number, w: FlyWorld): Act[] {
  const acts: Act[] = [];
  const last = { x: f.x, y: f.y, z: f.z };
  f.age += dt;
  let speed = Math.sqrt(f.vx * f.vx + f.vy * f.vy + f.vz * f.vz);
  const move = (): void => {
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
  };
  if (f.kind === 'rocket') {
    if (speed > f.cap) {
      const k = f.cap / speed;
      f.vx *= k;
      f.vy *= k;
      f.vz *= k;
      speed = f.cap;
    }
    move();
    const g = dt * f.accel;
    f.vx += f.vx * g;
    f.vy += f.vy * g;
    f.vz += f.vz * g;
  }
  if (f.kind === 'molotov' || (f.kind === 'flame' && !f.locked)) {
    move();
    f.vz -= FLIGHT.gravity * dt;
  }

  if (f.kind === 'flame') {
    if (f.stuck >= 0) {
      const o = w.orbs.find((q) => q.id === f.stuck);
      if (o) {
        if (o.dead) f.stuck = -1;
        else [f.x, f.y, f.z] = [o.x, o.y, o.z];
      }
      f.stickFor -= dt;
      if (f.stickFor <= 0) {
        f.stuck = -1;
        f.locked = false;
        f.stickFor = FLIGHT.stickAgain;
        acts.push({ do: 'stick', id: -1 });
      }
    }
    if (f.stuck === -1) {
      f.stickFor -= dt;
      if (f.stickFor <= 0) {
        f.stickFor = 0;
        const o = orbNear(w, f.x, f.y, f.z, FLIGHT.stickReach, f.age > FLIGHT.ownWait ? -1 : f.from);
        if (o) {
          f.locked = true;
          f.stuck = o.id;
          f.stickFor = FLIGHT.stickTime;
          acts.push({ do: 'stick', id: o.id });
        }
      }
    }
    f.burnTicks++;
    if (f.burnTicks >= FLIGHT.burnTicks) {
      f.burnTicks = 0;
      acts.push({ do: 'burn', x: f.x, y: f.y, z: f.z });
    }
    if (!f.locked) {
      const face = w.ray(last, f);
      if (face) {
        f.locked = true;
        [f.x, f.y, f.z] = [face.x + face.nx * FLIGHT.off, face.y + face.ny * FLIGHT.off, face.z + face.nz * FLIGHT.off];
      }
    }
  }

  if (f.kind === 'grenade') {
    const G = FLIGHT.grenade;
    if (speed > G.rest.speed || f.z > G.rest.height) {
      move();
      f.vz -= FLIGHT.gravity * dt;
      const face = w.ray(last, f);
      if (face) {
        acts.push({ do: 'rebound', x: face.x, y: face.y, z: face.z });
        [f.x, f.y, f.z] = [face.x + face.nx * G.off, face.y + face.ny * G.off, face.z + face.nz * G.off];
        const into = f.vx * face.nx + f.vy * face.ny + f.vz * face.nz;
        f.vx = (f.vx - 2 * into * face.nx) * G.keep;
        f.vy = (f.vy - 2 * into * face.ny) * G.keep;
        f.vz = (f.vz - 2 * into * face.nz) * G.keep;
      }
    } else f.vx = f.vy = f.vz = 0;
  } else if (!(speed > FLIGHT.grenade.rest.speed || f.z > FLIGHT.grenade.rest.height)) {
    f.vx = f.vy = f.vz = 0;
  }

  f.left -= dt;
  if (f.left <= 0) {
    if (f.kind === 'grenade') {
      acts.push({ do: 'gone' }, { do: 'blast', x: f.x, y: f.y, z: f.z, nx: 0, ny: 0, nz: 1, radius: FLIGHT.grenade.radius, reach: FLIGHT.grenade.reach, weapon: 'grenade', by: -1 });
      return acts;
    }
    if (f.kind === 'rocket' && !f.rain) acts.push({ do: 'landed' });
    acts.push({ do: 'gone' });
    return acts;
  }

  if (f.kind === 'rocket') {
    let on = orbNear(w, f.x, f.y, f.z, FLIGHT.rocketReach);
    if (on && (on.id === f.from || w.passes(f.from, on.id))) on = null;
    const crate = !on && w.crateNear(f.x, f.y, f.z, FLIGHT.crateReach);
    const R = w.rocketBlast;
    if (on || crate) {
      if (!f.rain) acts.push({ do: 'landed' });
      const at = on ?? f;
      acts.push({ do: 'gone' }, { do: 'blast', x: at.x, y: at.y, z: at.z, nx: 0, ny: 0, nz: 1, radius: R, reach: R, weapon: 'bazooka', by: f.from });
      return acts;
    }
    const face = w.ray(last, f);
    if (face || (w.detonate && !f.rain)) {
      if (!f.rain) acts.push({ do: 'landed' });
      // (set off in the air: where it is, with no face)
      const p = face ?? { x: f.x, y: f.y, z: f.z, nx: 0, ny: 0, nz: 0 };
      const at = { x: p.x + p.nx * FLIGHT.off, y: p.y + p.ny * FLIGHT.off, z: p.z + p.nz * FLIGHT.off };
      acts.push({ do: 'gone' }, { do: 'blast', ...at, nx: p.nx, ny: p.ny, nz: p.nz, radius: R, reach: R, weapon: 'bazooka', by: f.from });
      return acts;
    }
  }

  if (f.kind === 'molotov') {
    let on = orbNear(w, f.x, f.y, f.z, FLIGHT.molotovReach, f.from);
    if (on && on.id === f.from) on = null;
    if (on) {
      acts.push({ do: 'gone' }, { do: 'sound', x: f.x, y: f.y, z: f.z });
      if (f.shownOnly) return acts;
      acts.push({ do: 'flame', x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, vz: 0 }, { do: 'flame', x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, vz: 0 });
      return acts;
    }
    const face = w.ray(last, f);
    if (face) {
      [f.x, f.y, f.z] = [face.x + face.nx * FLIGHT.off, face.y + face.ny * FLIGHT.off, face.z + face.nz * FLIGHT.off];
      acts.push({ do: 'gone' }, { do: 'sound', x: face.x, y: face.y, z: face.z });
      if (f.shownOnly) return acts;
      acts.push({ do: 'flame', x: f.x, y: f.y, z: f.z, vx: 0, vy: 0, vz: 0 });
      // Half its speed bounced off the face, scattered
      const [hx, hy, hz] = [f.vx * 0.5, f.vy * 0.5, f.vz * 0.5];
      const into = hx * face.nx + hy * face.ny + hz * face.nz;
      const s = FLIGHT.scatter;
      const sx = -s + w.dice() * 2 * s;
      const sy = -s + w.dice() * 2 * s;
      const sz = w.dice() * s;
      acts.push({ do: 'flame', x: f.x, y: f.y, z: f.z, vx: hx - 2 * into * face.nx + sx, vy: hy - 2 * into * face.ny + sy, vz: hz - 2 * into * face.nz + sz });
      return acts;
    }
  }
  return acts;
}
