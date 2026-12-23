// Mad Orbs' own guns (27/11/2026, the rewrite): the bullet weapons (submachine gun, dual machine gun, chain gun,
// shotgun, sniper). Each one is a table of what it feels like (shots a second, damage, how the spread opens and
// closes, the push back, the shotgun's shells, the chain gun's heat); a Gun holds one's state and says, each step,
// which bullets leave (their angle off the aim and how far they go). Tracing them is src/next/trace.ts. The numbers
// are fitted in the admin's Laboratory against the game of today. Nothing here imports src/sim.

export type GunId = 'smg' | 'dual' | 'chain' | 'shotgun' | 'sniper' | 'photon' | 'flame' | 'knife' | 'bazooka';

export interface GunSpec {
  id: GunId;
  /** Seconds between two shots (held down). */
  interval: number;
  /** Damage of each bullet, in full lives (1: a whole bar). */
  damage: number;
  /** The bullets of one shot, each at this angle off the aim (degrees). */
  fan: number[];
  /** Each bullet's own random angle, up to this either way (degrees). */
  jitter: number;
  /** The spread: from `min` to `max` degrees either way, opening `perShot` a shot, closing `recover` a second. */
  spread: { min: number; max: number; perShot: number; recover: number };
  /** Steadier nearly still: under `below` cells a second, the spread times `scale`. */
  steady?: { below: number; scale: number };
  /** The push back of each shot, cells a second. */
  recoil: number;
  /** How far a bullet goes; with `rangeJitter`, each one from range × (1 − rangeJitter) to range. */
  range: number;
  rangeJitter?: number;
  /**
   * Shots before a reload, and the reload's seconds. With the waves' attack speed (step's `rate`) the reload shortens
   * only by rate^`boostExp`, never under `least` seconds (the shotgun: 3 / rate^0.3, 1.5 at least; Erick, 27/10/2026).
   */
  magazine?: { size: number; reload: number; boostExp?: number; least?: number };
  /** Heat each shot adds, the heat lost a second, and the heat it must cool to after overheating (1 is too hot). */
  heat?: { perShot: number; cool: number; resume: number };
  /** Where the bullets leave from: this far ahead of the Orb's centre, and this far to the side by turns. */
  muzzle: { ahead: number; sides: number[] };
  /**
   * The waves' attack speed counts only as rate^`rateExp` for this gun (its charge and its time between shots): the
   * photon rifle and the bazooka (Erick, 29/11/2026: with a high attack speed they fired one after the other, held).
   */
  rateExp?: number;
  /** Seconds the trigger is held before each shot (the photon rifle charges). */
  charge?: number;
  /** Through every target up to the wall (a beam, a jet of flame). */
  pierce?: boolean;
  /** Added to a target's radius for this weapon's bullets (a flame is wide). */
  pad?: number;
  /** The damage falls with the distance: `perCell` of it less a cell, never under `least` of it. */
  falloff?: { perCell: number; least: number };
  /** The beam stays in the air `seconds`, hurting what crosses it every `every` seconds with `share` of the damage. */
  linger?: { seconds: number; every: number; share: number };
  /**
   * The reach shrinks while held: from `range` to `least` cells in `seconds`, after `after` seconds at full reach (the flame
   * thrower), back when released.
   */
  shrink?: { least: number; seconds: number; after?: number };
  /** A blow around the Orb instead of bullets (the knives): everyone whose centre is nearer than this. */
  melee?: number;
  /** Launches a rocket instead of bullets (src/next/explosives.ts flies it); with one in the air, a new click after
   *  `detonate` seconds sets it off instead. */
  launch?: { detonate: number };
}

/**
 * Fitted to the game of today (tools/debug/gun-numbers.ts): the same shots a second (today's 0.1 s guns fire 7.5 times
 * a second: its fire delay waits for whole 30 Hz ticks) and the same damage a second at 2, 3, 6 and 10 cells (the shotgun from 1.5 to 10). The
 * spread is wider than today's on screen because today's is a cone in 3D: part of its bullets fly over the target or
 * into the floor, which these flat bullets never do. Damage: the "Pro" rules' (sv_smgDamage...; the sniper's two 0.2
 * bullets are one 0.4 here).
 * Then Erick's own tuning in the Laboratory (27/11/2026): tighter (submachine gun up to 7.5°, dual 12.5°, chain gun
 * 15°) and a little less damage a bullet (0.08, 0.1, 0.14, the shotgun's pellets 0.2); the photon rifle 0.41, the flame
 * thrower 0.12 a puff, 9.5° wide, its reach shrinking over 2 s. And tighter again (Erick, 29/11/2026: the submachine
 * gun almost paid off alone): the dual 3° to 10° (was 4° to 12.5°), the chain gun 4.5° to 12° (was 6° to 15°).
 * Then the guns made to climb (Erick, 17/12/2026: "it always pays to keep the submachine gun"; the original made them all
 * equal, so nobody played the shotgun alone, but here each one unlocked later must be better): the dual 0.12 a bullet and
 * as tight as the submachine gun (2° to 7°); the chain gun 0.16, 2.5° to 8°, less push back and no overheating; the
 * shotgun firing every 0.6 s (was 0.87) and reloading in 1.8 s (was 3); the flame thrower at full reach for 2 s held, then
 * shrinking slowly over 6 s to 2.5 cells (was down to 1 cell in 2 s). Measured in tools/waves-sim.ts --weapon.
 */
export const GUNS: Record<GunId, GunSpec> = {
  smg: { id: 'smg', interval: 0.1333, damage: 0.08, fan: [0], jitter: 0, spread: { min: 2, max: 7.5, perShot: 3, recover: 10 }, recoil: 0.25, range: 64, muzzle: { ahead: 0.35, sides: [0.05] } },
  dual: { id: 'dual', interval: 0.1333, damage: 0.12, fan: [0], jitter: 0, spread: { min: 2, max: 7, perShot: 2.5, recover: 12 }, recoil: 0.3, range: 64, muzzle: { ahead: 0.3, sides: [0.15, -0.15] } },
  chain: {
    id: 'chain',
    interval: 0.1333,
    damage: 0.16,
    fan: [0],
    jitter: 0,
    spread: { min: 2.5, max: 8, perShot: 2.5, recover: 12 },
    recoil: 0.6,
    range: 64,
    muzzle: { ahead: 0.4, sides: [0] },
  },
  shotgun: {
    id: 'shotgun',
    interval: 0.6,
    damage: 0.2,
    fan: [-10, -5, 0, 5, 10],
    jitter: 2.5,
    spread: { min: 0, max: 0, perShot: 0, recover: 0 },
    recoil: 1.5,
    range: 14,
    rangeJitter: 0.2,
    magazine: { size: 6, reload: 1.8, boostExp: 0.3, least: 1 },
    muzzle: { ahead: 0.35, sides: [0] },
  },
  sniper: { id: 'sniper', interval: 2.0333, damage: 0.4, fan: [0], jitter: 0, spread: { min: 0, max: 0, perShot: 0, recover: 0 }, recoil: 1.5, range: 64, muzzle: { ahead: 0.45, sides: [0] } },
  // Today: 0.53 s of charge, a beam through everyone, 0.35 at 2 cells to 0.16 at 10, and the beam stays a second, hurting
  // half of that ten times (a still target at 2 cells lost two bars to one shot)
  photon: {
    id: 'photon',
    interval: 1.5,
    damage: 0.41,
    fan: [0],
    jitter: 0,
    spread: { min: 0, max: 0, perShot: 0, recover: 0 },
    recoil: 2.5,
    range: 64,
    muzzle: { ahead: 0.45, sides: [0] },
    charge: 0.5,
    rateExp: 0.4,
    pierce: true,
    pad: 0.1,
    falloff: { perCell: 0.065, least: 0.35 },
    linger: { seconds: 1, every: 0.1, share: 0.5 },
  },
  // Today: 7.5 puffs a second through everyone, 0.12 a puff at a cell to 0.07 at 4, the reach from 8 cells to 1 in 1.5 s held
  flame: {
    id: 'flame',
    interval: 0.1333,
    damage: 0.12,
    fan: [0],
    jitter: 0,
    spread: { min: 9.5, max: 9.5, perShot: 0, recover: 0 },
    recoil: 0,
    range: 8,
    muzzle: { ahead: 0.4, sides: [0] },
    pierce: true,
    pad: 0.25,
    falloff: { perCell: 0.11, least: 0.3 },
    shrink: { least: 2.5, seconds: 6, after: 2 },
  },
  // Today: 0.6 to everyone nearer than a cell, once a second
  // (today's 1.75 s goes by whole ticks: 53 of them; the push back is half the original's, as for every gun)
  bazooka: { id: 'bazooka', interval: 1.7667, damage: 0.75, fan: [], jitter: 0, spread: { min: 0, max: 0, perShot: 0, recover: 0 }, recoil: 1.5, range: 0, muzzle: { ahead: 0, sides: [0] }, launch: { detonate: 0.25 }, rateExp: 0.4 },
  knife: { id: 'knife', interval: 1.0333, damage: 0.6, fan: [], jitter: 0, spread: { min: 0, max: 0, perShot: 0, recover: 0 }, recoil: 0, range: 0, muzzle: { ahead: 0, sides: [0] }, melee: 1 },
};

/** A bullet's damage at this distance from where it left (the falloff of the photon rifle and the flame thrower). */
export function damageAt(spec: GunSpec, distance: number): number {
  const f = spec.falloff;
  return f ? spec.damage * Math.max(f.least, 1 - f.perCell * distance) : spec.damage;
}

/** One bullet leaving: its angle off the aim (radians), how far it may go, and where it leaves from (off the centre). */
export interface Bullet {
  angle: number;
  range: number;
  ahead: number;
  side: number;
}

export class Gun {
  /** Seconds until the next shot may leave (negative: owed from a long step). */
  wait = 0;
  /** The spread now, degrees either way. */
  spread: number;
  heat = 0;
  overheated = false;
  /** Shots left before the reload (the shotgun). */
  shells: number;
  /** Seconds the trigger has been held for the next shot (the photon rifle's charge). */
  charged = 0;
  /** Seconds held since the trigger was pressed (the flame thrower's shrinking reach). */
  held = 0;
  private barrel = 0;
  /** The step's time rate (the attack speed), and the length of the reload under way in the gun's time (0: none). */
  private rate = 1;
  private reloadSpan = 0;

  constructor(
    readonly spec: GunSpec,
    private readonly rand: () => number = Math.random,
  ) {
    this.spread = spec.spread.min;
    this.shells = spec.magazine?.size ?? Infinity;
  }

  /**
   * A step of `dt` seconds with the trigger `held` (or not), the Orb moving at `speed`: the shots that leave, each a
   * list of bullets, and the push back to give the Orb (along the aim, backwards) in cells a second. `dt` is the gun's
   * time, `rate` times the real one (the waves' attack speed): the flame's reach shrinks by the real seconds held (the
   * attack speed never makes it shrink sooner) and a magazine's reload follows its own rule.
   */
  step(dt: number, held: boolean, speed: number, rate = 1): { shots: Bullet[][]; recoil: number } {
    const s = this.spec;
    // (the guns that take only part of the attack speed: their own clock, rate^rateExp of the real one)
    if (s.rateExp !== undefined && rate !== 1) {
      const own = rate ** s.rateExp;
      dt = (dt / rate) * own;
      rate = own;
    }
    this.rate = rate;
    this.spread = Math.max(s.spread.min, this.spread - s.spread.recover * dt);
    if (s.heat) {
      this.heat = Math.max(0, this.heat - s.heat.cool * dt);
      if (this.overheated && this.heat <= s.heat.resume) this.overheated = false;
    }
    this.wait -= dt;
    if (this.wait <= 0) this.reloadSpan = 0;
    // Overheated, it owes no shots: they would all leave at once when it cools (and heat it again at once)
    if (this.overheated) this.wait = Math.max(this.wait, 0);
    const shots: Bullet[][] = [];
    if (!held) {
      // (released, it won't save up shots)
      this.wait = Math.max(this.wait, 0);
      this.charged = 0;
      this.held = 0;
      this.reloadIfOut();
      return { shots, recoil: 0 };
    }
    this.held += dt / rate;
    // The photon rifle: the charge first, once it may fire again
    if (s.charge) {
      if (this.wait > 0) return { shots, recoil: 0 };
      this.charged += dt;
      if (this.charged < s.charge) {
        this.wait = 0;
        return { shots, recoil: 0 };
      }
      this.charged = 0;
    }
    while (this.wait <= 0 && !this.overheated) {
      shots.push(this.fire(speed));
      if (this.shells <= 0) this.reloadIfOut();
      else this.wait += s.interval;
    }
    return { shots, recoil: shots.length * s.recoil };
  }

  /** Ready to fire at once: loaded and cool (the waves' Bull and mini-boss at the end of their charge). */
  ready(): void {
    this.wait = 0;
    this.reloadSpan = 0;
    this.shells = this.spec.magazine?.size ?? Infinity;
    this.heat = 0;
    this.overheated = false;
  }

  private reloadIfOut(): void {
    const m = this.spec.magazine;
    if (m && this.shells <= 0) {
      const real = Math.max(m.least ?? 0, m.reload / this.rate ** (m.boostExp ?? 1));
      this.reloadSpan = real * this.rate;
      this.wait = Math.max(this.wait, 0) + this.reloadSpan;
      this.shells = m.size;
    }
  }

  /**
   * The shells to show (the HUD): during a reload they come in by the share of it gone, the last one at size/(size+1) of
   * it, as the shotgun of this game always did.
   */
  loaded(): number {
    const m = this.spec.magazine;
    if (!m) return Infinity;
    if (this.reloadSpan <= 0 || this.wait <= 0) return this.shells;
    return Math.min(m.size, Math.floor((1 - this.wait / this.reloadSpan) * (m.size + 1) + 1e-6));
  }

  private fire(speed: number): Bullet[] {
    const s = this.spec;
    if (s.launch) {
      this.barrel++;
      return [];
    }
    let spread = this.spread;
    if (s.steady && speed < s.steady.below) spread *= s.steady.scale;
    this.spread = Math.min(s.spread.max, this.spread + s.spread.perShot);
    if (s.heat) {
      this.heat += s.heat.perShot;
      if (this.heat >= 1) this.overheated = true;
    }
    this.shells--;
    const side = s.muzzle.sides[this.barrel % s.muzzle.sides.length];
    this.barrel++;
    const deg = Math.PI / 180;
    // The shot's own wander: centre-weighted (two random numbers averaged), then each bullet's own jitter
    const wander = ((this.rand() + this.rand()) / 2) * 2 - 1;
    // The flame thrower's reach, shorter the longer it is held
    const reach = s.shrink ? Math.max(s.shrink.least, s.range * (1 - Math.max(0, this.held - (s.shrink.after ?? 0)) / s.shrink.seconds)) : s.range;
    return s.fan.map((off) => ({
      angle: (off + wander * spread + (this.rand() * 2 - 1) * s.jitter) * deg,
      range: reach * (1 - (s.rangeJitter ?? 0) * this.rand()),
      ahead: s.muzzle.ahead,
      side,
    }));
  }
}
