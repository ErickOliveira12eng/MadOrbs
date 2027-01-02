// Port of GameProjectile.cpp (server-side behaviour; visuals live in the client).
import {
  PROJECTILE_COCKTAIL_MOLOTOV,
  PROJECTILE_DROPED_GRENADE,
  PROJECTILE_DROPED_WEAPON,
  PROJECTILE_FLAME,
  PROJECTILE_GRENADE,
  PROJECTILE_LIFE_PACK,
  PROJECTILE_ROCKET,
  SERVER_TYPE_PRO,
  SOUND_MOLOTOV,
  ITEM_LIFE_PACK,
  WEAPON_BAZOOKA,
  WEAPON_COCKTAIL_MOLOTOV,
  WEAPON_GRENADE,
} from './constants';
import { CoordFrame } from './coordFrame';
import { sv } from './gameVar';
import { angleFromDir, putCircle, reflect } from './helpers';
import { Vec3, randRange, randVec } from './vec';
import type { Game } from './game';
import type { Player } from './player';
import { nextSim, type NextCircle, type NextRocket, type NextThrow } from './hooks';

/**
 * A throw's launch (GameProjectile.cpp): the aim times `speed` across the floor, plus `up` upwards.
 * Grenades: 5 and 5; molotovs: 6 and 2.
 */
const THROW_LAUNCH: Record<number, { speed: number; up: number }> = {
  [PROJECTILE_GRENADE]: { speed: 5, up: 5 },
  [PROJECTILE_COCKTAIL_MOLOTOV]: { speed: 6, up: 2 },
};
const GRAVITY = 9.8;
/** The shortest throw: a share of the full one (never right at our feet). */
export const MIN_THROW = 0.15;

/**
 * How hard a grenade or molotov is thrown to land where the mouse is (Mad Orbs: the original always
 * threw as far as it could): the distance to the mouse over the full throw's reach, from MIN_THROW to
 * 1 (the mouse further than that: a full throw, as before). The aim is scaled by it; the arc keeps its
 * height, so it lands that much nearer. 1 for anything else.
 */
export function throwPower(projectileType: number, origin: Vec3, target: Vec3): number {
  const launch = THROW_LAUNCH[projectileType];
  if (!launch) return 1;
  // Where the full throw first touches the floor: up and down from the hand's height
  const z0 = Math.max(0, origin.z);
  const flight = (launch.up + Math.sqrt(launch.up * launch.up + 2 * GRAVITY * z0)) / GRAVITY;
  const reach = launch.speed * flight;
  const distance = Math.hypot(target.x - origin.x, target.y - origin.y);
  return Math.max(MIN_THROW, Math.min(1, distance / reach));
}

/** What lies on the floor, by kind (the installed simulation's names). */
const DROP_KIND: Partial<Record<number, 'life' | 'weapon' | 'grenade'>> = {
  [PROJECTILE_LIFE_PACK]: 'life',
  [PROJECTILE_DROPED_WEAPON]: 'weapon',
  [PROJECTILE_DROPED_GRENADE]: 'grenade',
};

/** What flies by the installed simulation's flight when it is not a player's own shot (src/next/flight.ts). */
const FLY_KIND: Partial<Record<number, 'rocket' | 'molotov' | 'flame' | 'grenade'>> = {
  [PROJECTILE_ROCKET]: 'rocket',
  [PROJECTILE_COCKTAIL_MOLOTOV]: 'molotov',
  [PROJECTILE_FLAME]: 'flame',
  [PROJECTILE_GRENADE]: 'grenade',
};

/** Every Orb as the installed simulation's flight takes them, and the circles in the way of a shot (kept lists: putCircle). */
const ORBS: { id: number; x: number; y: number; z: number; r: number; alive: boolean; dead: boolean }[] = [];
const OTHERS: NextCircle[] = [];
function orbsNow(game: Game): typeof ORBS {
  let n = 0;
  const { players } = game;
  for (let i = 0; i < players.length; i++) {
    const q = players[i];
    if (!q) continue;
    const o = (ORBS[n++] ??= { id: 0, x: 0, y: 0, z: 0, r: 0, alive: false, dead: false });
    const at = q.currentCF.position;
    o.id = q.playerID;
    o.x = at.x;
    o.y = at.y;
    o.z = at.z;
    o.r = q.radius;
    o.alive = q.isAlive;
    o.dead = q.isDead;
  }
  ORBS.length = n;
  return ORBS;
}

export class Projectile {
  readonly uniqueID: number;
  readonly projectileType: number;
  /** Player who fired it (for PROJECTILE_DROPED_WEAPON the original stored the weapon id here). */
  readonly fromID: number;
  /** Weapon id for dropped weapons. */
  readonly weaponID: number;
  currentCF = new CoordFrame();
  lastCF = new CoordFrame();
  duration = 0;
  timeSinceThrown = 0;
  damageTime = 0;
  stickToPlayer = -1;
  stickFor = 0;
  movementLock = false;
  needToBeDeleted = false;
  reallyNeedToBeDeleted = false;
  // Visual rotation (kept in the sim so every viewer sees the same spin)
  rotation = 0;
  rotateVel = 0;
  /**
   * Client mode: our own rocket, grenade or molotov, flying on our screen from the moment we fire
   * (Game.predictProjectile). Same flight and blasts as the server's, but no damage and no flames:
   * the server's copy decides those.
   */
  predicted = false;
  /** Client mode: the server's copy of a projectile we predicted, kept up to date but not drawn. */
  hidden = false;
  /**
   * A rocket of the waves' cards (the Missiles card's rain, the bazooka's extra rockets): its owner's bazooka
   * neither detonates it nor waits for it, and its blast spares the owner.
   */
  rain = false;
  /** The bazooka's extra rockets (the waves' cards): their size, blast included, and their share of the damage. */
  size = 1;
  share = 1;
  /** A small grenade of the waves' Grenade Cluster card: flown by this game's own flight, never throws its own. */
  cluster = false;
  /**
   * A rocket's top speed and how fast it gets there (the original's 10 and ×3 a second): the Vesuvius's rockets are
   * slower, to be dodged (src/client/vesuviusRun.ts).
   */
  speedCap = 10;
  accel = 3;
  /** The installed simulation's rocket, grenade or molotov flying this one (src/sim/hooks.ts). */
  private next: NextRocket | NextThrow | null = null;
  /** A flame that only shows the installed simulation's fire (its damage is the fire's: Game.nextFires). */
  shownOnly = false;
  /** Lies on the floor under the installed simulation (its time set from it). */
  private nextDrop = false;

  constructor(position: Vec3, vel: Vec3, fromID: number, projectileType: number, uniqueID: number, weaponID = 0) {
    this.fromID = fromID;
    this.weaponID = weaponID;
    this.uniqueID = uniqueID;
    this.projectileType = projectileType;
    this.currentCF.position.copy(position);
    this.currentCF.vel.copy(vel);

    switch (projectileType) {
      case PROJECTILE_ROCKET:
        this.rotateVel = 360;
        this.duration = 10;
        this.currentCF.angle = angleFromDir(vel);
        // The rocket starts faster
        this.currentCF.vel.mulIn(2.5);
        break;
      case PROJECTILE_GRENADE:
        this.rotateVel = 360;
        this.duration = 2;
        this.currentCF.vel.mulIn(THROW_LAUNCH[PROJECTILE_GRENADE].speed);
        this.currentCF.vel.z += THROW_LAUNCH[PROJECTILE_GRENADE].up; // not too steep, we want to hit walls
        break;
      case PROJECTILE_COCKTAIL_MOLOTOV:
        this.rotateVel = 360;
        this.duration = 10;
        this.currentCF.vel.mulIn(THROW_LAUNCH[PROJECTILE_COCKTAIL_MOLOTOV].speed);
        this.currentCF.vel.z += THROW_LAUNCH[PROJECTILE_COCKTAIL_MOLOTOV].up;
        break;
      case PROJECTILE_LIFE_PACK:
        this.rotateVel = randRange(-90, 90);
        this.duration = 20;
        break;
      case PROJECTILE_DROPED_WEAPON:
        this.rotateVel = randRange(-90, 90);
        this.duration = 30;
        break;
      case PROJECTILE_DROPED_GRENADE:
        this.rotateVel = randRange(-90, 90);
        this.duration = 25;
        break;
      case PROJECTILE_FLAME:
        this.rotateVel = 0;
        this.duration = 10;
        break;
    }
    this.lastCF.copyFrom(this.currentCF);
  }

  /** A projectile mirrored from the server (client mode): state taken as-is, no launch boost. */
  static fromNetwork(
    uniqueID: number,
    projectileType: number,
    fromID: number,
    weaponID: number,
    position: Vec3,
    vel: Vec3,
    angle: number,
    rotateVel: number,
  ): Projectile {
    const p = new Projectile(position, vel, fromID, projectileType, uniqueID, weaponID);
    p.currentCF.vel.copy(vel);
    p.currentCF.angle = angle;
    p.rotateVel = rotateVel;
    p.lastCF.copyFrom(p.currentCF);
    return p;
  }

  /**
   * An explosion (Game::explosion) and its damage (Game::radiusHit). A predicted projectile does no
   * damage, and when its blast would reach its own shooter it shows nothing: the server's blast
   * then arrives together with the damage, instead of our blast first and our death a round trip
   * later.
   */
  private blast(game: Game, pos: Vec3, normal: Vec3, radius: number, playerID: number, hitRadius: number, weaponID: number): void {
    if (this.predicted) {
      if (!game.blastReaches(pos, hitRadius, this.fromID)) game.explosion(pos, normal, radius, playerID);
      return;
    }
    game.explosion(pos, normal, radius * this.size, playerID);
    game.radiusHit(pos, hitRadius * this.size, this.fromID, weaponID, false, this.rain ? this.fromID : -1, this.share);
  }

  /**
   * The flight alone, for an online page: the server's projectiles between two of its corrections (15 a second since
   * 18/10/2026; until now they stood still in between and moved in jolts). The same physics and map as update(), and
   * nothing of what it causes (blasts, damage, pickups, sounds, its end): the server sends those. What meets a wall
   * waits there for the server's word, except what bounces.
   */
  fly(delay: number, game: Game): void {
    const map = game.map;
    this.lastCF.copyFrom(this.currentCF);
    this.currentCF.frameID++;
    this.timeSinceThrown += delay;
    const cf = this.currentCF;
    const type = this.projectileType;
    /** Met a wall (or the floor) since the last tick: put just in front of it (`off`), with its normal. */
    const wall = (off: number): Vec3 | null => {
      const p2 = cf.position.clone();
      const normal = new Vec3();
      if (!map.rayTest(this.lastCF.position.clone(), p2, normal)) return null;
      cf.position.copy(p2.add(normal.mul(off)));
      return normal;
    };
    if (type === PROJECTILE_ROCKET) {
      const speed = cf.vel.length();
      if (speed > this.speedCap) cf.vel.mulIn(this.speedCap / speed);
      cf.position.addScaledIn(cf.vel, delay);
      cf.vel.addIn(cf.vel.mul(delay * this.accel));
      if (wall(0.1)) cf.vel.set(0, 0, 0);
      return;
    }
    if (type === PROJECTILE_COCKTAIL_MOLOTOV || (type === PROJECTILE_FLAME && !this.movementLock)) {
      cf.position.addScaledIn(cf.vel, delay);
      cf.vel.z -= 9.8 * delay;
      if (wall(0.1)) {
        cf.vel.set(0, 0, 0);
        if (type === PROJECTILE_FLAME) this.movementLock = true;
      }
      return;
    }
    if (type !== PROJECTILE_GRENADE && type !== PROJECTILE_LIFE_PACK && type !== PROJECTILE_DROPED_WEAPON && type !== PROJECTILE_DROPED_GRENADE) return;
    if (cf.vel.length() > 0.5 || cf.position.z > 0.2) {
      cf.position.addScaledIn(cf.vel, delay);
      cf.vel.z -= 9.8 * delay;
      const normal = wall(0.01);
      if (normal) cf.vel = reflect(cf.vel, normal).mul(0.65);
    } else {
      cf.vel.set(0, 0, 0);
    }
  }

  /** One step of something lying on the floor, by the installed simulation: its fall, its time, who takes it. */
  private dropNext(delay: number, game: Game): void {
    const sim = nextSim!;
    const kind = DROP_KIND[this.projectileType]!;
    const cf = this.currentCF;
    if (!this.nextDrop) {
      this.nextDrop = true;
      this.duration = sim.ITEMS.seconds[kind];
    }
    this.lastCF.copyFrom(cf);
    cf.frameID++;
    this.timeSinceThrown += delay;
    const body = { x: cf.position.x, y: cf.position.y, z: cf.position.z, vx: cf.vel.x, vy: cf.vel.y, vz: cf.vel.z };
    const face = sim.fall(body, delay, (a, b) => sim.rayHit(game.nextGrid, a, b));
    cf.position.set(body.x, body.y, body.z);
    cf.vel.set(body.vx, body.vy, body.vz);
    if (face) game.events.push({ type: 'grenadeRebound', position: new Vec3(face.x, face.y, face.z) });
    this.duration -= delay;
    if (this.duration <= 0) {
      this.needToBeDeleted = true;
      return;
    }
    if (kind === 'weapon' || this.needToBeDeleted) return;
    const orbs = game.players.filter((q): q is Player => !!q && q.isAlive);
    const i = sim.takerOf(cf.position, orbs.map((q) => ({ x: q.currentCF.position.x, y: q.currentCF.position.y, z: q.currentCF.position.z, r: q.radius, takes: q.takesLifePacks })));
    if (i < 0) return;
    const p = orbs[i];
    this.needToBeDeleted = true;
    if (kind === 'grenade') {
      p.giveGrenade();
      return;
    }
    p.life = Math.min(1, p.life + game.lifePackHeal);
    game.events.push({ type: 'pickup', playerID: p.playerID, itemType: ITEM_LIFE_PACK, itemFlag: 0 });
  }

  /** One tick of the installed simulation's flight (src/next/flight.ts), and what it does. */
  private flyByNext(delay: number, game: Game): void {
    const sim = nextSim!;
    const cf = this.currentCF;
    this.lastCF.copyFrom(cf);
    cf.frameID++;
    const owner = game.players[this.fromID];
    const f = {
      kind: FLY_KIND[this.projectileType]!,
      x: cf.position.x,
      y: cf.position.y,
      z: cf.position.z,
      vx: cf.vel.x,
      vy: cf.vel.y,
      vz: cf.vel.z,
      left: this.duration,
      age: this.timeSinceThrown,
      cap: this.speedCap,
      accel: this.accel,
      rain: this.rain,
      from: this.fromID,
      locked: this.movementLock,
      stuck: this.stickToPlayer,
      stickFor: this.stickFor,
      burnTicks: this.damageTime,
      shownOnly: this.predicted,
    };
    const grid = game.nextGrid;
    const acts = sim.flyStep(f, delay, {
      ray: (a, b) => sim.rayHit(grid, a, b),
      orbs: orbsNow(game),
      crateNear: (x, y, z, r) => !!game.crateInRadius(new Vec3(x, y, z), r, owner?.teamID),
      passes: (_from, id) => !!owner && !!game.players[id] && game.passesThrough(owner, game.players[id]!),
      detonate: !!owner?.detonateRocket,
      rocketBlast: sv.sv_zookaRemoteDet && sv.sv_serverType === SERVER_TYPE_PRO ? sv.sv_zookaRadius : 3.0,
      dice: Math.random,
    });
    cf.position.set(f.x, f.y, f.z);
    cf.vel.set(f.vx, f.vy, f.vz);
    this.duration = f.left;
    this.timeSinceThrown = f.age;
    this.movementLock = f.locked;
    this.stickToPlayer = f.stuck;
    this.stickFor = f.stickFor;
    this.damageTime = f.burnTicks;
    for (const a of acts) {
      if (a.do === 'gone') this.needToBeDeleted = true;
      else if (a.do === 'landed') {
        if (owner) {
          owner.rocketInAir = false;
          owner.detonateRocket = false;
        }
      } else if (a.do === 'blast') {
        this.blast(game, new Vec3(a.x, a.y, a.z), new Vec3(a.nx, a.ny, a.nz), a.radius, a.by, a.reach, a.weapon === 'grenade' ? WEAPON_GRENADE : WEAPON_BAZOOKA);
      } else if (a.do === 'sound') game.events.push({ type: 'sound', soundID: SOUND_MOLOTOV, position: new Vec3(a.x, a.y, a.z), volume: 250, range: 5 });
      else if (a.do === 'flame') game.spawnProjectile(new Vec3(a.x, a.y, a.z), new Vec3(a.vx, a.vy, a.vz), this.fromID, PROJECTILE_FLAME, 0);
      else if (a.do === 'stick') game.events.push({ type: 'flameStick', uniqueID: this.uniqueID, playerID: a.id });
      else if (a.do === 'burn') game.radiusHit(new Vec3(a.x, a.y, a.z), sim.FLIGHT.burnRadius, this.fromID, WEAPON_COCKTAIL_MOLOTOV, false, this.fireSpares(game), this.share);
      else if (a.do === 'rebound') game.events.push({ type: 'grenadeRebound', position: new Vec3(a.x, a.y, a.z) });
    }
  }

  private flownByNext(game: Game): boolean {
    if (!game.usesNext || this.predicted || this.rain || this.cluster || this.speedCap !== 10 || this.needToBeDeleted) return false;
    const t = this.projectileType;
    return t === PROJECTILE_ROCKET || t === PROJECTILE_GRENADE || t === PROJECTILE_COCKTAIL_MOLOTOV;
  }

  /** One step of the installed simulation's flight, and what it does when it ends. */
  private flyNext(delay: number, game: Game): void {
    const sim = nextSim!;
    const cf = this.currentCF;
    const type = this.projectileType;
    this.lastCF.copyFrom(cf);
    cf.frameID++;
    this.timeSinceThrown += delay;
    if (!this.next) {
      if (type === PROJECTILE_ROCKET) this.next = sim.rocket(cf.position.x, cf.position.y, cf.vel.x, cf.vel.y);
      else {
        // Where this game's throw would come down (the aim already scaled to the mouse: throwPower), the same for it
        const z0 = Math.max(0, cf.position.z);
        const up = cf.vel.z;
        const flight = (up + Math.sqrt(up * up + 2 * GRAVITY * z0)) / GRAVITY;
        const kind = type === PROJECTILE_GRENADE ? 'grenade' : 'molotov';
        this.next = sim.throwTo(cf.position.x, cf.position.y, cf.position.x + cf.vel.x * flight, cf.position.y + cf.vel.y * flight, kind, z0);
      }
    }
    const owner = game.players[this.fromID];
    let n = 0;
    const { players } = game;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p || !p.isAlive || p.playerID === this.fromID || (owner && game.passesThrough(owner, p))) continue;
      putCircle(OTHERS, n++, p.currentCF.position, p.radius);
    }
    // (the waves' crates stop them too)
    for (const c of game.crates) putCircle(OTHERS, n++, c.position, 0.3);
    OTHERS.length = n;
    const grid = game.nextGrid;
    if ('vz' in this.next) {
      const th = this.next;
      const vx = th.vx;
      const vz = th.vz;
      const end = th.step(delay, grid, OTHERS);
      cf.position.set(th.x, th.y, th.z);
      cf.vel.set(th.vx, th.vy, th.vz);
      // A bounce off the floor or a wall: its sound
      if (!end && ((vz < 0 && th.vz > 0) || Math.sign(vx) !== Math.sign(th.vx))) game.events.push({ type: 'grenadeRebound', position: cf.position.clone() });
      if (!end) return;
      this.needToBeDeleted = true;
      const at = new Vec3(end.x, end.y, 0.1);
      // (the waves' Short Fuse card: the thrower's reach)
      const scale = owner?.throwScale ?? 1;
      if (th.kind === 'grenade') {
        game.explosion(at, new Vec3(0, 0, 1), 1.5 * scale, -1);
        game.nextBlast(scale === 1 ? sim.GRENADE.blast : { ...sim.GRENADE.blast, radius: sim.GRENADE.blast.radius * scale }, at, this.fromID, WEAPON_GRENADE);
        if (owner?.clusterCount) game.spawnCluster(at, this.fromID, owner.clusterCount);
      } else {
        game.events.push({ type: 'sound', soundID: SOUND_MOLOTOV, position: at.clone(), volume: 250, range: 5 });
        // (the waves: the player's own fire spares the player, Player.ownFireSafe)
        const spare = owner?.ownFireSafe ? { spare: true } : {};
        game.nextFire(at, this.fromID, scale === 1 ? spare : { ...spare, radius: sim.MOLOTOV.fire.radius * scale });
      }
      return;
    }
    const rocket = this.next;
    const end = rocket.step(delay, grid, OTHERS, !!owner && owner.detonateRocket);
    cf.position.set(rocket.x, rocket.y, cf.position.z);
    cf.vel.set(rocket.vx, rocket.vy, 0);
    cf.angle = angleFromDir(cf.vel);
    if (!end) return;
    if (owner) {
      owner.rocketInAir = false;
      owner.detonateRocket = false;
    }
    this.needToBeDeleted = true;
    const at = new Vec3(end.x, end.y, cf.position.z);
    game.explosion(at, new Vec3(0, 0, 1), sim.ROCKET.blast.radius, this.fromID);
    game.nextBlast(sim.ROCKET.blast, at, this.fromID, WEAPON_BAZOOKA);
  }

  /** Projectile::update (server logic). */
  /** Who this one's fire leaves alone: its thrower's own, in the waves (Player.ownFireSafe), or no one (-1). */
  private fireSpares(game: Game): number {
    const owner = game.players[this.fromID];
    return owner?.ownFireSafe && owner.isAlive ? this.fromID : -1;
  }

  update(delay: number, game: Game): void {
    const map = game.map;
    this.rotation += delay * this.rotateVel;
    while (this.rotation >= 360) this.rotation -= 360;
    while (this.rotation < 0) this.rotation += 360;
    // The installed simulation flies the player's own rocket, grenade and molotov (not the cards' nor the Vesuvius's)
    if (this.flownByNext(game)) {
      this.flyNext(delay, game);
      return;
    }
    // ... and what lies on the floor: the health packs, weapons and grenades
    if (game.usesNext && !this.predicted && DROP_KIND[this.projectileType]) {
      this.dropNext(delay, game);
      return;
    }
    // A flame that only shows the installed simulation's fire: it stays where it is until the fire goes out
    if (this.shownOnly) {
      this.lastCF.copyFrom(this.currentCF);
      return;
    }
    // ... and the rest that flies: the cards' and the volcano's rockets, the lava bombs, the flames
    if (game.usesNext && FLY_KIND[this.projectileType]) {
      this.flyByNext(delay, game);
      return;
    }

    this.lastCF.copyFrom(this.currentCF);
    this.currentCF.frameID++;
    this.timeSinceThrown += delay;

    const cf = this.currentCF;
    let speed = cf.vel.length();
    const type = this.projectileType;

    if (type === PROJECTILE_ROCKET) {
      if (speed > this.speedCap) {
        cf.vel.mulIn(this.speedCap / speed);
        speed = this.speedCap;
      }
      cf.position.addScaledIn(cf.vel, delay);
      // Exponential acceleration
      cf.vel.addIn(cf.vel.mul(delay * this.accel));
    }

    if (type === PROJECTILE_COCKTAIL_MOLOTOV) {
      cf.position.addScaledIn(cf.vel, delay);
      cf.vel.z -= 9.8 * delay;
    }

    if (type === PROJECTILE_FLAME && !this.movementLock) {
      cf.position.addScaledIn(cf.vel, delay);
      cf.vel.z -= 9.8 * delay;
    }

    // Flame stuck on a player
    if (type === PROJECTILE_FLAME) {
      if (this.stickToPlayer >= 0) {
        const p = game.players[this.stickToPlayer];
        if (p) {
          if (p.isDead) this.stickToPlayer = -1;
          else cf.position.copy(p.currentCF.position);
        }
        this.stickFor -= delay;
        if (this.stickFor <= 0) {
          this.stickFor = 0;
          this.stickToPlayer = -1;
          this.movementLock = false;
          this.stickFor = 1.0; // 1 sec before sticking to another player
          game.events.push({ type: 'flameStick', uniqueID: this.uniqueID, playerID: -1 });
        }
      }
      if (this.stickToPlayer === -1) {
        this.stickFor -= delay;
        if (this.stickFor <= 0) {
          this.stickFor = 0;
          const p = game.playerInRadius(cf.position, 0.5, this.timeSinceThrown > 0.5 ? -1 : this.fromID);
          if (p) {
            this.movementLock = true;
            this.stickToPlayer = p.playerID;
            this.stickFor = 3;
            game.events.push({ type: 'flameStick', uniqueID: this.uniqueID, playerID: p.playerID });
          }
        }
      }
      this.damageTime++;
      if (this.damageTime >= 20) {
        this.damageTime = 0;
        // (`share`: the Vesuvius's lava bombs burn less than a molotov)
        game.radiusHit(cf.position, 0.5, this.fromID, WEAPON_COCKTAIL_MOLOTOV, false, this.fireSpares(game), this.share);
      }
    }

    // Flame hits the ground/wall: lock it there
    if (type === PROJECTILE_FLAME && !this.movementLock) {
      const p2 = cf.position.clone();
      const normal = new Vec3();
      if (map.rayTest(this.lastCF.position.clone(), p2, normal)) {
        this.movementLock = true;
        cf.position.copy(p2.add(normal.mul(0.1)));
      }
    }

    const bouncing =
      type === PROJECTILE_GRENADE || type === PROJECTILE_LIFE_PACK || type === PROJECTILE_DROPED_WEAPON || type === PROJECTILE_DROPED_GRENADE;
    if (speed > 0.5 || cf.position.z > 0.2) {
      if (bouncing) {
        cf.position.addScaledIn(cf.vel, delay);
        cf.vel.z -= 9.8 * delay;
        const p2 = cf.position.clone();
        const normal = new Vec3();
        if (map.rayTest(this.lastCF.position.clone(), p2, normal)) {
          game.events.push({ type: 'grenadeRebound', position: p2.clone() });
          cf.position.copy(p2.add(normal.mul(0.01)));
          cf.vel = reflect(cf.vel, normal).mul(0.65);
        }
      }
    } else {
      cf.vel.set(0, 0, 0);
    }

    // Lifetime (the server decides)
    this.duration -= delay;
    if (this.duration <= 0) {
      if (type === PROJECTILE_GRENADE) {
        if (this.needToBeDeleted) return;
        this.needToBeDeleted = true;
        this.blast(game, cf.position.clone(), new Vec3(0, 0, 1), 1.5, -1, 3, WEAPON_GRENADE);
        const owner = game.players[this.fromID];
        if (!this.cluster && !this.predicted && owner?.clusterCount) game.spawnCluster(cf.position.clone(), this.fromID, owner.clusterCount);
        return;
      }
      if (type === PROJECTILE_ROCKET) {
        const owner = game.players[this.fromID];
        if (owner && !this.rain) {
          owner.rocketInAir = false;
          owner.detonateRocket = false;
        }
      }
      this.needToBeDeleted = true;
      return;
    }

    // Rocket collisions
    const zookaRadius = sv.sv_zookaRemoteDet && sv.sv_serverType === SERVER_TYPE_PRO ? sv.sv_zookaRadius : 3.0;
    if (type === PROJECTILE_ROCKET && !this.needToBeDeleted) {
      const owner = game.players[this.fromID];
      let hit = game.playerInRadius(cf.position, 0.25);
      // Not on its shooter, nor on the waves' allies of its side (they let it through)
      if (hit && (hit.playerID === this.fromID || (owner && game.passesThrough(owner, hit)))) hit = null;
      // The waves mode's crates stop a rocket too
      const crate = hit ? null : game.crateInRadius(cf.position, 0.1, owner?.teamID);
      if (hit || crate) {
        if (owner && !this.rain) {
          owner.rocketInAir = false;
          owner.detonateRocket = false;
        }
        this.needToBeDeleted = true;
        const pos = hit ? hit.currentCF.position.clone() : cf.position.clone();
        this.blast(game, pos, new Vec3(0, 0, 1), zookaRadius, this.fromID, zookaRadius, WEAPON_BAZOOKA);
        return;
      }
      const p2 = cf.position.clone();
      const normal = new Vec3();
      if (map.rayTest(this.lastCF.position.clone(), p2, normal) || (owner && owner.detonateRocket && !this.rain)) {
        if (owner && !this.rain) {
          owner.rocketInAir = false;
          owner.detonateRocket = false;
        }
        p2.addIn(normal.mul(0.1));
        this.needToBeDeleted = true;
        this.blast(game, p2.clone(), normal.clone(), zookaRadius, this.fromID, zookaRadius, WEAPON_BAZOOKA);
        return;
      }
    }

    // Molotov collisions
    if (type === PROJECTILE_COCKTAIL_MOLOTOV && !this.needToBeDeleted) {
      let hit = game.playerInRadius(cf.position, 0.25, this.fromID);
      if (hit && hit.playerID === this.fromID) hit = null;
      if (hit) {
        // Molotov party on a babo
        this.needToBeDeleted = true;
        game.events.push({ type: 'sound', soundID: SOUND_MOLOTOV, position: cf.position.clone(), volume: 250, range: 5 });
        if (this.predicted) return;
        game.spawnProjectile(cf.position.clone(), new Vec3(), this.fromID, PROJECTILE_FLAME, 0);
        // (the original computed a random velocity for the second flame but then sent 0)
        game.spawnProjectile(cf.position.clone(), new Vec3(), this.fromID, PROJECTILE_FLAME, 0);
        return;
      }
      const p2 = cf.position.clone();
      const normal = new Vec3();
      if (map.rayTest(this.lastCF.position.clone(), p2, normal)) {
        cf.position.copy(p2.add(normal.mul(0.1)));
        this.needToBeDeleted = true;
        game.events.push({ type: 'sound', soundID: SOUND_MOLOTOV, position: p2.clone(), volume: 250, range: 5 });
        if (this.predicted) return;
        game.spawnProjectile(cf.position.clone(), new Vec3(), this.fromID, PROJECTILE_FLAME, 0);
        const vel = reflect(cf.vel.mul(0.5), normal).add(randVec(new Vec3(-1, -1, 0), new Vec3(1, 1, 1)));
        game.spawnProjectile(cf.position.clone(), vel, this.fromID, PROJECTILE_FLAME, 0);
        return;
      }
    }

    // Life pack pickup
    if (type === PROJECTILE_LIFE_PACK && !this.needToBeDeleted) {
      const p = game.playerInRadius(new Vec3(cf.position.x, cf.position.y, 0.25), 0.25, -1, (q) => q.takesLifePacks);
      if (p) {
        p.life += game.lifePackHeal;
        if (p.life > 1) p.life = 1;
        this.needToBeDeleted = true;
        game.events.push({ type: 'pickup', playerID: p.playerID, itemType: ITEM_LIFE_PACK, itemFlag: 0 });
        return;
      }
    }

    // Grenade pickup
    if (type === PROJECTILE_DROPED_GRENADE && !this.needToBeDeleted) {
      const p = game.playerInRadius(new Vec3(cf.position.x, cf.position.y, 0.25), 0.25, -1, (q) => q.takesLifePacks);
      if (p) {
        p.giveGrenade();
        this.needToBeDeleted = true;
        return;
      }
    }
  }
}
