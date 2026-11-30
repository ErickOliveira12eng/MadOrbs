// The rewrite as one module for the real game (27/11/2026): what src/sim/hooks.ts asks for, built from src/next. Only
// the testers' accounts get it (/api/next-sim.js, behind their session), so it is never part of the site's build.
// The game's weapon ids are numbers of its own: the map to our guns is here, by value.
import { BODIES, bounceOff } from './bodies';
import { land } from './damage';
import { pickSpawn, scoreDeath } from './rules';
import { rayHit, type Point3, type Space } from './ray';
import { fall, ITEMS, swapFor, takerOf, toss } from './items';
import { areaHit, crateShare, SHOTS, touched } from './shots';
import { FLIGHT, flyStep } from './flight';
import { comeBack, tickClocks, useHands } from './turn';
import { botTarget, botTick, useSecond } from './arms';
import { Rig } from './view';
import { bornOf, burstCount, stepSpark } from './particles';
import { balanceSides, countDown, freshClock, matchOutcome, pickSide, timeUp, touchFlags, waitOut } from './match';
import { blast, Fire, GRENADE, MOLOTOV, Rocket, ROCKET, Throw } from './explosives';
import { damageAt, Gun, GUNS, type GunId } from './guns';
import { dash, move, steer, wallSlide } from './motion';
import { rayToWall } from './trace';

/** The fire's own numbers an `opts` gives (the ones left out keep the molotov's). */
const strip = (o: { radius?: number; seconds?: number; damage?: number; every?: number }) =>
  Object.fromEntries(Object.entries({ radius: o.radius, seconds: o.seconds, damage: o.damage, every: o.every }).filter(([, v]) => v !== undefined)) as Partial<typeof MOLOTOV.fire>;

interface Grid3 {
  width: number;
  height: number;
  solid(x: number, y: number): boolean;
  wallHeight?(x: number, y: number): number;
}
const spaces = new WeakMap<Grid3, Space>();
/** The game's grid as a 3D space (a wall with no height given is taller than anything flies). */
const spaceOf = (g: Grid3): Space => {
  let s = spaces.get(g);
  if (!s) spaces.set(g, (s = { width: g.width, height: g.height, solid: (x, y) => g.solid(x, y), wallHeight: (x, y) => g.wallHeight?.(x, y) ?? 99 }));
  return s;
};

/** The game's weapon ids (src/sim/constants.ts, the same numbers since the original). */
const BY_ID: Record<number, GunId> = { 0: 'smg', 1: 'shotgun', 2: 'sniper', 3: 'dual', 4: 'chain', 5: 'bazooka', 6: 'photon', 7: 'flame' };

export default {
  // (with the walls given, the keys' way into one is taken out first: wallSlide)
  steer: (b: Parameters<typeof steer>[0], x: number, y: number, pace: number, dt: number, grid?: Parameters<typeof move>[1]) => {
    const [wx, wy] = grid ? wallSlide(b, grid, x, y) : [x, y];
    steer(b, wx, wy, pace, dt);
  },
  move: (b: Parameters<typeof move>[0], grid: Parameters<typeof move>[1], dt: number) => move(b, grid, dt),
  dash: (b: Parameters<typeof dash>[0], x: number, y: number, boost: number, _t: undefined, pace = 1) => dash(b, x, y, boost, undefined, pace),
  gunFor: (weaponID: number) => (BY_ID[weaponID] ? new Gun(GUNS[BY_ID[weaponID]]) : null),
  damageAt,
  rayToWall,
  blast,
  rocket: (x: number, y: number, dx: number, dy: number) => new Rocket(x, y, dx, dy),
  throwTo: (x: number, y: number, tx: number, ty: number, kind: 'grenade' | 'molotov', from: number) => new Throw(x, y, tx, ty, kind, from),
  fire: <T extends object>(x: number, y: number, o: { radius?: number; seconds?: number; damage?: number; every?: number; burn?: number } = {}) =>
    new Fire<T>(x, y, o.radius === undefined && o.seconds === undefined && o.damage === undefined && o.every === undefined && o.burn === undefined ? MOLOTOV : { ...MOLOTOV, burn: o.burn ?? MOLOTOV.burn, fire: { ...MOLOTOV.fire, ...strip(o) } }),
  bounceOff,
  BODIES,
  land,
  scoreDeath,
  pickSpawn,
  touchFlags,
  pickSide,
  balanceSides,
  matchOutcome,
  freshClock,
  waitOut,
  countDown,
  timeUp,
  turn: { tickClocks, comeBack, useHands },
  arms: { useSecond, botTarget, botTick },
  view: { rig: () => new Rig() },
  particles: { stepSpark, burstCount, bornOf },
  flyStep,
  FLIGHT,
  touched,
  SHOTS,
  areaHit,
  crateShare,
  toss,
  fall,
  takerOf,
  swapFor,
  ITEMS,
  rayHit: (grid: Grid3, a: Point3, b: Point3) => rayHit(spaceOf(grid), a, b),
  ROCKET,
  GRENADE,
  MOLOTOV,
};
