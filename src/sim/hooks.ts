// Where another simulation can take over the movement, the walls, the bullets and the explosives (27/11/2026, for
// testing a rewrite in the real game). Nothing here does anything on its own: `nextSim` is null unless the page
// installs one (useNextSim), and the game then asks it instead of its own code, only in the offline modes (Game mode
// 'local'). The shapes below are all it may rely on: plain numbers and objects, nothing of this game's classes.

export interface NextBody {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dashLeft: number;
}

export interface NextGrid {
  width: number;
  height: number;
  solid(x: number, y: number): boolean;
  wallHeight?(x: number, y: number): number;
}

export interface NextCircle {
  x: number;
  y: number;
  r: number;
}

export interface NextBullet {
  angle: number;
  range: number;
  ahead: number;
  side: number;
}

export interface NextGunSpec {
  interval: number;
  damage: number;
  /** Each bullet's angle off the aim in one shot (degrees): the shotgun's fan. */
  fan: number[];
  recoil: number;
  range: number;
  charge?: number;
  pierce?: boolean;
  pad?: number;
  heat?: object;
  melee?: number;
  linger?: { seconds: number; every: number; share: number };
}

export interface NextGun {
  readonly spec: NextGunSpec;
  spread: number;
  /** The chain gun's heat, 0 to 1 (1: overheated). */
  heat: number;
  overheated: boolean;
  charged: number;
  step(dt: number, held: boolean, speed: number): { shots: NextBullet[][]; recoil: number };
}

export interface NextBlastSpec {
  radius: number;
  damage: number;
}

export interface NextRocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gone: boolean;
  step<T extends NextCircle>(dt: number, grid: NextGrid, targets: readonly T[], detonate?: boolean): { x: number; y: number; on: T | null } | null;
}

export interface NextThrow {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gone: boolean;
  readonly kind: 'grenade' | 'molotov';
  step<T extends NextCircle>(dt: number, grid: NextGrid, targets: readonly T[]): { x: number; y: number } | null;
}

export interface NextFire<T> {
  x: number;
  y: number;
  left: number;
  readonly out: boolean;
  step(dt: number, targets: readonly (T & NextCircle)[]): Map<T, number>;
  /** Alight now (in the fire, or just out of it). */
  burning(c: T): boolean;
}

export interface NextSim {
  steer(b: NextBody, wishX: number, wishY: number, pace: number, dt: number): void;
  move(b: NextBody, grid: NextGrid, dt: number): void;
  dash(b: NextBody, dirX: number, dirY: number, boost: number, t?: undefined, pace?: number): void;
  /** The bullet guns by this game's weapon ids (none: that weapon keeps this game's code). */
  gunFor(weaponID: number): NextGun | null;
  damageAt(spec: NextGunSpec, distance: number): number;
  rayToWall(grid: NextGrid, x: number, y: number, dx: number, dy: number, range: number): { at: number; nx: number; ny: number };
  blast<T extends NextCircle>(grid: NextGrid, spec: NextBlastSpec, x: number, y: number, targets: readonly T[]): { target: T; damage: number }[];
  rocket(x: number, y: number, dirX: number, dirY: number): NextRocket;
  throwTo(x: number, y: number, toX: number, toY: number, kind: 'grenade' | 'molotov', from: number): NextThrow;
  fire<T extends object>(x: number, y: number): NextFire<T>;
  readonly ROCKET: { blast: NextBlastSpec; ahead: number };
  readonly GRENADE: { blast: NextBlastSpec };
  readonly MOLOTOV: { fire: { radius: number; seconds: number } };
}

/** The simulation installed for this match, or null (this game's own). */
export let nextSim: NextSim | null = null;

export function useNextSim(sim: NextSim | null): void {
  nextSim = sim;
}
