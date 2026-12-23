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
  launch?: { detonate: number };
  rateExp?: number;
  magazine?: { size: number };
}

export interface NextGun {
  readonly spec: NextGunSpec;
  /** Seconds until it may fire again. */
  wait: number;
  spread: number;
  /** The chain gun's heat, 0 to 1 (1: overheated). */
  heat: number;
  overheated: boolean;
  charged: number;
  /** `rate`: the waves' attack speed (dt runs that much faster than the real time). */
  step(dt: number, held: boolean, speed: number, rate?: number): { shots: NextBullet[][]; recoil: number };
  /** Ready to fire at once: loaded and cool. */
  ready(): void;
  /** The shells to show (the shotgun's HUD pips; Infinity without a magazine). */
  loaded(): number;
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

/** A round thing another Orb bumps into (the other Orb, a crate). */
export interface NextRound {
  x: number;
  y: number;
  r: number;
}

/** A target as the installed simulation's damage sees it (src/next/damage.ts). */
export interface NextTarget {
  alive: boolean;
  life: number;
  lifeMax: number;
  toughness: number;
  dodge: number;
  dashing: boolean;
  reflect: number;
  shielded: boolean;
  immune: boolean;
  barrier: number;
  barrierMax: number;
  executable: boolean;
}

export interface NextBlow {
  damage: number;
  self: boolean;
  enemy: boolean;
  boost: number;
  crit: number;
  critMult?: number;
  reaper: number;
}

export interface NextLanded {
  kind: 'dodged' | 'missed' | 'hit';
  share: number;
  crit: boolean;
  barrier: number;
  soaked: boolean;
}

export interface NextTally {
  kills: number;
  deaths: number;
  score: number;
}

export interface NextFlag {
  state: 'home' | 'down' | number;
  x: number;
  y: number;
}

export interface NextStanding {
  timeUp: boolean;
  top: number;
  bluePoints: number;
  redPoints: number;
  blueCaptures: number;
  redCaptures: number;
  scoreLimit: number;
  captureLimit: number;
}

/** A face of the map met at a point (a falling item's bounce). */
export interface NextFace {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface NextRayHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  /** It starts inside a wall. */
  inside: boolean;
}

export interface NextClock {
  matchLeft: number;
  roundLeft: number;
  changeIn: number;
}

type P3 = { x: number; y: number; z: number };

export interface NextFlier {
  kind: 'rocket' | 'molotov' | 'flame' | 'grenade';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  left: number;
  age: number;
  cap: number;
  accel: number;
  rain: boolean;
  from: number;
  locked: boolean;
  stuck: number;
  stickFor: number;
  burnTicks: number;
  shownOnly: boolean;
}

export type NextAct =
  | { do: 'blast'; x: number; y: number; z: number; nx: number; ny: number; nz: number; radius: number; reach: number; weapon: 'bazooka' | 'grenade'; by: number }
  | { do: 'landed' }
  | { do: 'gone' }
  | { do: 'sound'; x: number; y: number; z: number }
  | { do: 'flame'; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  | { do: 'stick'; id: number }
  | { do: 'burn'; x: number; y: number; z: number }
  | { do: 'rebound'; x: number; y: number; z: number };

export interface NextClocks {
  protection: number;
  immune: number;
  throwWait: number;
  meleeWait: number;
  flash: number;
  flashFrames: number;
  hurt: number;
  shake: { x: number; y: number; z: number };
}

export interface NextHands {
  melee: boolean;
  grenade: boolean;
  molotov: boolean;
  throwWait: number;
  meleeWait: number;
  grenades: number;
  molotovs: number;
  armed: boolean;
  second: boolean;
  minibot: boolean;
  secondOn: boolean;
  molotovOn: boolean;
}

/** The camera's movement (the page's; src/next/view.ts). */
export interface NextRig {
  pos: P3;
  dest: P3;
  look: P3;
  prev: P3;
  shake: number;
  jump(p: P3): void;
  follow(orb: P3, aim: P3, mapW: number, mapH: number): void;
  tick(dt: number, mapW: number, mapH: number, halfH: number, aspect: number, sniperReach: number | null, dice: () => number, drift?: { x: number; y: number }): void;
  at(alpha: number): P3;
}

/** A particle as the page's engine has it (the fields the installed simulation's particles read and change). */
export interface NextSpark {
  position: P3;
  vel: P3;
  life: number;
  fadeSpeed: number;
  angle: number;
  rotationSpeed: number;
  density: number;
  billboard: boolean;
  billboardOpacity: number;
  billboardFadeDis: number;
  billboardFadeDelay: number;
  toDelete: boolean;
}

export interface NextBurst {
  from: P3;
  to: P3;
  direction: P3;
  speed: [number, number];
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

export interface NextSim {
  /** The page's particles (optional: without it, this game's). */
  particles?: {
    stepSpark(p: NextSpark, dt: number, gravity: P3, cam: P3): boolean;
    burstCount(b: NextBurst, dice: () => number): number;
    bornOf(
      b: NextBurst,
      dice: () => number,
    ): { position: P3; vel: P3; fadeSpeed: number; angle: number; rotationSpeed: number; startColor: [number, number, number, number]; endColor: [number, number, number, number]; startSize: number; endSize: number };
  };
  /** The camera's movement (optional: without it, this game's). */
  view?: { rig(): NextRig };
  /** The second weapons (optional: without it, this game's). */
  arms?: {
    useSecond(kind: 'knife' | 'shield' | 'nuke' | 'minibot'): { do: 'cut'; reach: number } | { do: 'shield'; seconds: number } | { do: 'bot' } | { do: 'none' };
    /** The rival the nuke bot turns to (by index, -1: none). */
    botTarget(bot: P3, rivals: readonly P3[], clear: (a: P3, b: P3) => boolean): number;
    /** The nuke bot's count: a beep now, and whether it blows up now. */
    botTick(ticks: number, seconds: number): { beep: boolean; boom: boolean };
  };
  /** An Orb's tick around its moving and shooting (optional: without it, this game's). */
  turn?: {
    tickClocks(c: NextClocks, dt: number): void;
    /** A dead Orb on a side: true when it asks to come back now. */
    comeBack(c: { wait: number; asked: boolean }, dt: number, onItsOwn: boolean, clicked: boolean): boolean;
    /** What the second weapon's, the grenade's and the molotov's keys do this tick, in order. */
    useHands(h: NextHands, wait: { melee: number; grenade: number; molotov: number }): ('melee' | 'grenade' | 'molotov')[];
  };
  /** One tick of a flying thing that is not a player's own shot (changes it); what happened, in order. */
  flyStep(
    f: NextFlier,
    dt: number,
    w: {
      ray(a: P3, b: P3): NextFace | null;
      orbs: readonly { id: number; x: number; y: number; z: number; r: number; alive: boolean; dead: boolean }[];
      crateNear(x: number, y: number, z: number, r: number): boolean;
      passes(from: number, id: number): boolean;
      detonate: boolean;
      rocketBlast: number;
      dice: () => number;
    },
  ): NextAct[];
  readonly FLIGHT: { burnRadius: number };
  /** Which Orbs and crates (circles, by index) a bullet from a to b touches, and where it ends. */
  touched(
    s: { ax: number; ay: number; bx: number; by: number },
    orbs: readonly { x: number; y: number; r: number }[],
    crates: readonly { x: number; y: number; r: number }[],
    how: { through?: 'beam' | 'flame'; pierce?: number },
  ): { orbs: number[]; crates: number[]; ex: number; ey: number; stopped: boolean; lx?: number; ly?: number };
  readonly SHOTS: { knock: number };
  /** Each Orb's share of a blast at `at` (0: not reached); `clear`: no wall between two points. */
  areaHit(at: P3, radius: number, orbs: readonly P3[], clear: (a: P3, b: P3) => boolean, even?: boolean): number[];
  /** A crate's share of a blast (0: not reached). */
  crateShare(at: P3, radius: number, crate: P3 & { r: number }, clear: (a: P3, b: P3) => boolean, even?: boolean): number;
  /** A match starting: its time, no map change waiting. */
  freshClock(matchTime: number, roundTime: number): NextClock;
  /** One tick of the end screen's wait: true when it runs out (change the map, then count down). */
  waitOut(c: NextClock, dt: number): boolean;
  /** One tick of the match's and the round's time. */
  countDown(c: NextClock, dt: number): void;
  /** The match's time is up (where there is a limit). */
  timeUp(c: NextClock, matchTime: number): boolean;
  /** The speed an item leaves a dying Orb with (dice: the tilt, then the turn). */
  toss(vx: number, vy: number, vz: number, dice: () => number): { vx: number; vy: number; vz: number };
  /** One tick of a falling item (changes it); the face it bounced off, or null. */
  fall(
    b: { x: number; y: number; z: number; vx: number; vy: number; vz: number },
    dt: number,
    hit: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => NextFace | null,
  ): NextFace | null;
  /** The first Orb walking onto a health pack or a grenade (-1: none). */
  takerOf(item: { x: number; y: number }, orbs: readonly { x: number; y: number; z: number; r: number; takes: boolean }[]): number;
  /** The first weapon on the floor an Orb there can swap for (-1: none). */
  swapFor(x: number, y: number, weapons: readonly { x: number; y: number }[]): number;
  readonly ITEMS: { seconds: Record<'life' | 'weapon' | 'grenade', number> };
  /** The first face of the map from a to b, in 3D (floor, wall side, wall top), or null. */
  rayHit(grid: NextGrid, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): NextRayHit | null;
  /** The flags (flag i is side i's): changes them, and says who took, returned or captured which, in order. */
  touchFlags(
    flags: [NextFlag, NextFlag],
    pods: readonly [{ x: number; y: number }, { x: number; y: number }],
    runners: readonly { id: number; side: number; alive: boolean; x: number; y: number }[],
  ): { flag: 0 | 1; kind: 'took' | 'returned' | 'captured'; player: number }[];
  /** The side a newcomer joins (0 blue, 1 red). */
  pickSide(blue: number, red: number, bluePoints: number, redPoints: number, dice: () => number): 0 | 1;
  /** One tick of evening the sides out: the clock, and who moves to which side. */
  balanceSides(
    members: readonly { id: number; side: number; bot: boolean; played: number; carrying: boolean }[],
    clock: number,
    dt: number,
    wait: number,
  ): { clock: number; move: number[]; to: 0 | 1 };
  /** Whether the match is over, and how. */
  matchOutcome(mode: 'dm' | 'tdm' | 'ctf', s: NextStanding): 'playing' | 'blue' | 'red' | 'draw' | 'over';
  /** How much of a blow lands on the target (dice: numbers in 0..1). */
  land(t: NextTarget, b: NextBlow, dice: () => number): NextLanded;
  /** What a death changes: the killer's tally, the victim's, the killer's team's points. */
  scoreDeath(mode: 'dm' | 'tdm' | 'ctf', self: boolean, teammate: boolean): { killer: NextTally; victim: NextTally; team: number };
  /** The spawn point to use (the farthest from its nearest rival; any with none). */
  pickSpawn(spawns: readonly { x: number; y: number }[], rivals: readonly { x: number; y: number }[], dice: () => number): number;
  /** Puts the body back just outside the round thing if they overlap (the share `bounce` of its speed into it comes back). */
  bounceOff(a: NextBody, b: NextRound, bounce: number): boolean;
  readonly BODIES: { orb: number };
  /** `grid`: the walls, to take the keys' way into one out first (an Orb held on a wall runs along it). */
  steer(b: NextBody, wishX: number, wishY: number, pace: number, dt: number, grid?: NextGrid): void;
  move(b: NextBody, grid: NextGrid, dt: number): void;
  dash(b: NextBody, dirX: number, dirY: number, boost: number, t?: undefined, pace?: number): void;
  /** The bullet guns by this game's weapon ids (none: that weapon keeps this game's code). */
  gunFor(weaponID: number): NextGun | null;
  damageAt(spec: NextGunSpec, distance: number): number;
  rayToWall(grid: NextGrid, x: number, y: number, dx: number, dy: number, range: number): { at: number; nx: number; ny: number };
  blast<T extends NextCircle>(grid: NextGrid, spec: NextBlastSpec, x: number, y: number, targets: readonly T[]): { target: T; damage: number }[];
  rocket(x: number, y: number, dirX: number, dirY: number): NextRocket;
  throwTo(x: number, y: number, toX: number, toY: number, kind: 'grenade' | 'molotov', from: number): NextThrow;
  /** A molotov's fire; `opts` another one's (the waves' cards: wider, shorter, weaker, burning less after it). */
  fire<T extends object>(x: number, y: number, opts?: { radius?: number; seconds?: number; damage?: number; every?: number; burn?: number }): NextFire<T>;
  readonly ROCKET: { blast: NextBlastSpec; ahead: number };
  readonly GRENADE: { blast: NextBlastSpec };
  readonly MOLOTOV: { fire: { radius: number; seconds: number } };
}

/** The simulation installed for this match, or null (this game's own). */
export let nextSim: NextSim | null = null;

export function useNextSim(sim: NextSim | null): void {
  nextSim = sim;
}
