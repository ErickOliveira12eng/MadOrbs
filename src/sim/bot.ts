// Simple AI opponents (not part of the original game): the offline modes, and the online rooms while few
// people play (src/server/gameServer.ts). A bot only produces PlayerInput, exactly like a human, so it
// obeys the same movement/weapon rules.
import {
  FLAG_DROPPED,
  GAME_TYPE_CTF,
  PRIMARY_WEAPONS,
  WEAPON_BAZOOKA,
  WEAPON_FLAME_THROWER,
  WEAPON_KNIVES,
  WEAPON_NUCLEAR,
  WEAPON_PHOTON_RIFLE,
  WEAPON_SHIELD,
  WEAPON_SHOTGUN,
  WEAPON_SNIPER,
} from './constants';
import { RETIRED_SKINS } from './constants';
import { isWeaponEnabled } from './gameVar';
import { emptyInput, type PlayerInput } from './input';

/**
 * The bots' aim error with the testers' new simulation (src/sim/hooks.ts; Erick, 27/11/2026: a worse aim and less
 * damage together): its guns are tighter and softer, so the bots aim this much worse with them; measured with the waves
 * pilot (tools/waves-sim.ts, TAKEN), today 37 blows a minute of 2.7 points, the new guns with today's aim 43 of 2.4.
 */
const NEXT_AIM = 1.2;
/**
 * How a bot's aim turns (Erick, 23/12/2026: it snapped to a new target within a tick, as an aimbot; "a person who aims very
 * fast"): it follows the target's own movement and closes what is left at `gain` of it a second, never past `top` radians a
 * second (`slow` for a bot with no skill at all, `top` for the best), getting there at `accel`. Half a turn takes the best
 * about 0.3 s. It shoots only once within `fire` of where it aims, and lets a grenade go within `toss`.
 */
export const BOT_AIM = { slow: 9, top: 14, gain: 16, accel: 170, fire: 0.3, toss: 0.12, tossWait: 0.6, memory: 0.8 };
import { CRATE_RADIUS, SIEGE, siegePlace, type Crate } from './crate';
import type { Game } from './game';
import type { Player, SkinInfo } from './player';
import { Vec3, distance, randRange } from './vec';

interface Node {
  x: number;
  y: number;
}

/** A wall between two points (rayTest moves the end it is given to the wall: each bot asks this of everyone, every tick). */
function walled(map: Game['map'], from: Vec3, to: Vec3): boolean {
  return map.rayTest(SIGHT.from.copy(from), SIGHT.to.copy(to), SIGHT.normal);
}
const SIGHT = { from: new Vec3(), to: new Vec3(), normal: new Vec3() };

/** How many cells of way (straight steps) each of the map's cells is from `at`; Infinity: no way there. The crates block. */
export function floodFrom(game: Game, at: Vec3): Float32Array {
  const [w, h] = game.map.size;
  const out = new Float32Array(w * h).fill(Infinity);
  const start = Math.floor(at.y) * w + Math.floor(at.x);
  if (!(start >= 0 && start < out.length)) return out;
  const crated = new Set(game.crates.map((c) => Math.floor(c.position.y) * w + Math.floor(c.position.x)));
  const queue = [start];
  out[start] = 0;
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    const x = i % w;
    for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (n < 0 || n >= out.length || out[n] !== Infinity || !game.map.cells[n].passable || crated.has(n)) continue;
      out[n] = out[i] + 1;
      queue.push(n);
    }
  }
  return out;
}

/** A* on the map grid (8-connected, no corner cutting). Returns cell centres. */
export function findPath(game: Game, from: Vec3, to: Vec3): Vec3[] {
  const map = game.map;
  const [w, h] = map.size;
  const sx = Math.floor(from.x);
  const sy = Math.floor(from.y);
  const tx = Math.floor(to.x);
  const ty = Math.floor(to.y);
  const idx = (x: number, y: number) => y * w + x;
  // The crates (the waves', the Vesuvius's) block their cells: a crate is 0.64 across, the room left beside it in its
  // cell is no Orb's (Erick, 30/11/2026: the paths went through the cells' middles, a crate on one, and the bots pushed on
  // it for good). A cell the crate only grazes stays open; the start's and the goal's always do.
  const crated = new Set<number>();
  for (const c of game.crates) {
    const reach = CRATE_RADIUS - 0.08;
    for (let y = Math.floor(c.position.y - reach); y <= Math.floor(c.position.y + reach); y++)
      for (let x = Math.floor(c.position.x - reach); x <= Math.floor(c.position.x + reach); x++) {
        const nx = Math.max(x, Math.min(x + 1, c.position.x));
        const ny = Math.max(y, Math.min(y + 1, c.position.y));
        if (Math.hypot(nx - c.position.x, ny - c.position.y) < reach) crated.add(idx(x, y));
      }
  }
  const open0 = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && map.cells[y * w + x].passable;
  if (!open0(tx, ty) || !open0(sx, sy)) return [];
  const passable = (x: number, y: number) => open0(x, y) && (!crated.has(idx(x, y)) || (x === sx && y === sy) || (x === tx && y === ty));
  const g = new Float32Array(w * h).fill(Infinity);
  const came = new Int32Array(w * h).fill(-1);
  const closed = new Uint8Array(w * h);
  const open: { n: Node; f: number }[] = [{ n: { x: sx, y: sy }, f: 0 }];
  g[idx(sx, sy)] = 0;
  let iterations = 0;
  while (open.length && iterations++ < 5000) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].f < open[best].f) best = i;
    const { n } = open.splice(best, 1)[0];
    const ni = idx(n.x, n.y);
    if (closed[ni]) continue;
    closed[ni] = 1;
    if (n.x === tx && n.y === ty) break;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const x = n.x + dx;
        const y = n.y + dy;
        if (!passable(x, y)) continue;
        if (dx && dy && (!passable(n.x + dx, n.y) || !passable(n.x, n.y + dy))) continue;
        const cost = g[ni] + (dx && dy ? 1.414 : 1);
        const i = idx(x, y);
        if (cost < g[i]) {
          g[i] = cost;
          came[i] = ni;
          open.push({ n: { x, y }, f: cost + Math.hypot(tx - x, ty - y) });
        }
      }
    }
  }
  const path: Vec3[] = [];
  let cur = idx(tx, ty);
  if (came[cur] < 0 && cur !== idx(sx, sy)) return [];
  while (cur >= 0 && cur !== idx(sx, sy)) {
    path.push(new Vec3((cur % w) + 0.5, Math.floor(cur / w) + 0.5, 0));
    cur = came[cur];
  }
  return path.reverse();
}

/** How far a pouncing bot shoots, whatever its weapon (cells: about what the player's screen shows). */
const POUNCE_REACH = 9;

/** The stand-off (BotController.standOff) of the guns that only hurt from close, the shotgun and the flamethrower, at most. */
const CLOSE_STAND = 2.2;

/**
 * Running away (BotController.flee), in cells of the map's way between the two: it stops to rest at `rest` and runs again
 * at `run`, picks a new way out every `every` seconds among the places within `reach` it gets to before him, and one out
 * of his sight counts `hidden` cells farther.
 */
const FLEE = { rest: 10, run: 7.5, every: 0.35, reach: 14, hidden: 2 } as const;

/** From angle `b` to angle `a`, the short way round. */
const angleDiff = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export class BotController {
  readonly player: Player;
  private path: Vec3[] = [];
  private repathTimer = 0;
  private strafeDir = 1;
  private strafeTimer = 0;
  private aimError = new Vec3();
  private aimErrorTimer = 0;
  /** Unstick: where the bot was a moment ago, for how long it hasn't left it, and a run away from walls. */
  private anchor = new Vec3();
  private anchorTime = 0;
  private escape = new Vec3();
  private escapeTime = 0;
  private shootHold = 0;
  private reaction = 0;
  private lastTarget: Player | null = null;
  private wasShooting = false;
  private skill: number;
  /** CTF: guards its team's flag instead of going for the enemy's (one bot in three). */
  private readonly defender: boolean;
  private goalAt = new Vec3(-999, -999, 0);
  private guardSpot: Vec3 | null = null;
  /** Someone to hunt down when nobody is in sight (the waves mode: the player), instead of wandering. */
  hunt: Player | null = null;
  /** Times the aim's error (below 1: a better shot than the skill alone gives; the waves' sharpshooters). */
  aimScale = 1;
  /**
   * How far ahead of a moving target it aims (times the usual). The bullets land at once, so leading it makes a
   * target that keeps moving hard to hit: the bots miss that way; the waves' boss doesn't (0).
   */
  lead = 1;
  /** Someone to walk beside (the waves' boss: its two escorts), on this side of it (-1 or 1). */
  escort: Player | null = null;
  escortSide = 1;
  /**
   * How far from the one it escorts it may leave to fight whoever is in sight (the waves' allies), and the
   * room it keeps beside it. 0: always at its side, close (the boss's escorts).
   */
  escortSlack = 0;
  escortGap = 0.25;
  /**
   * Comes right up to its target instead of keeping its weapon's distance (5 cells, the sniper 9...): never backs off
   * and strafes less (the waves, Erick 24/10/2026: the bots seemed afraid to come, going back and forth at the edge of
   * that distance and in and out of sight round the corners).
   */
  rush = false;
  /** Never backs off from the target it fights (the waves' bosses and tanks, Erick 20/12/2026: they went back as they shot). */
  holdGround = false;
  /**
   * A rusher that comes to this far from its target and shoots from there (the waves' ordinary bots: out of the knives'
   * reach, Erick, 23/12/2026), stepping back only while he is closer than `backOff`. 0: right up to him, never back.
   */
  standOff = 0;
  backOff = 0;
  /** Stands where it is, aiming and shooting as usual (the waves' bosses, while an attack of theirs winds up). */
  still = false;
  /** Seconds left of a pounce (see `pounce`). */
  private eager = 0;
  /**
   * Turns its aim at most this fast (radians a second), slower than an ordinary bot (BOT_AIM): the standing Orbs of the
   * waves, the towers and the Core (Erick, 15/12/2026). 0: as BOT_AIM says.
   */
  aimTurn = 0;
  private aimAngle: number | null = null;
  private aimSpeed = 0;
  /** Where it last saw its target, and for how long it goes on aiming there (BOT_AIM.memory). */
  private lastSeen = new Vec3();
  private lastSeenTime = 0;
  /** A grenade or a molotov about to be thrown at this one, once the aim is there. */
  private toss: { kind: 'grenade' | 'molotov'; at: Player; left: number } | null = null;
  /** Keeps its secondary in hand and never uses it (the waves' nuke bot: the run sets its nuke off itself). */
  holdMelee = false;
  /**
   * Shoots only within this many cells of its target: `near` with the common weapons, `far` with the ones that hit from
   * afar (photon rifle, sniper, bazooka); null: no limit of its own (the Horde, src/client/horde.ts: on its open map the
   * bots shot at the player from off his screen).
   */
  fireRange: { near: number; far: number } | null = null;
  /**
   * Picking whom to shoot, the others than `hunt` count this many times farther than they are (the waves, Erick
   * 01/11/2026: the bots should go for the player a little more than for his Shadow and risen ones, not ignore them).
   */
  huntBias = 1;
  /** How often it throws its molotov, times the original's chance (the waves ramp it up to wave 50). */
  molotovRate = 1;
  /**
   * Charges this one: straight at it while in sight, else the way there, never strafing nor keeping a distance (the
   * waves' nuke bot: it strafed off and blew up 4 cells away or round a corner). It still shoots whoever it sees.
   */
  charge: Player | null = null;
  /**
   * Runs away from this one, round the corners and out of his sight (the waves' Thief), and catches its breath once he is
   * far (FLEE); it never shoots, throws nor knifes meanwhile.
   */
  flee: Player | null = null;
  private fleeTimer = 0;
  private resting = false;
  /** Attacks this crate instead of anybody, from its place on the ring round it (the waves' tech crate: SIEGE, besiege). */
  raid: { crate: Crate; place: number } | null = null;
  /** In its place beside it; its clock there, up to `ramEvery` (about SIEGE.every), and whether it is running at the crate. */
  posted = false;
  private ramClock = 0;
  private ramEvery: number = SIEGE.every;
  private ramming = false;
  /** Seconds a charging bot goes by the map's way though it sees him: a corner caught it on the straight line. */
  private chargeRoute = 0;

  /** `loadout`: always these weapons (the campaign: the chapter's weapon), else picked at random. */
  constructor(
    player: Player,
    skill = 0.5,
    private readonly loadout?: { primary: number; secondary: number },
  ) {
    this.player = player;
    this.skill = skill;
    this.defender = player.playerID % 3 === 0;
    this.pickLoadout();
  }

  /**
   * CTF: where the bot must go, and whether it is urgent (carrying the flag, bringing ours back or
   * chasing its thief: no stopping to duel). Null outside CTF: roam and fight.
   */
  private objective(): { at: Vec3; urgent: boolean } | null {
    const p = this.player;
    const game = p.game;
    if (game.gameType !== GAME_TYPE_CTF) return null;
    const own = p.teamID;
    const enemy = 1 - own;
    if (game.carriedFlag(p) === enemy) return { at: game.map.flagPodPos[own], urgent: true };
    if (game.flagState[own] === FLAG_DROPPED) return { at: game.flagPos[own], urgent: true };
    if (game.flagState[own] >= 0) return { at: game.flagPosition(own), urgent: true };
    if (this.defender) {
      // Around our pod, somewhere new now and then
      const pod = game.map.flagPodPos[own];
      if (!this.guardSpot || distance(this.guardSpot, p.currentCF.position) < 0.6) this.guardSpot = this.randomDestination(pod, 4);
      return { at: this.guardSpot, urgent: false };
    }
    return { at: game.flagPosition(enemy), urgent: false };
  }

  private pickLoadout(): void {
    if (this.loadout) {
      this.player.nextSpawnWeapon = this.loadout.primary;
      this.player.nextMeleeWeapon = this.loadout.secondary;
      return;
    }
    const primaries = PRIMARY_WEAPONS.filter((w) => isWeaponEnabled(w));
    this.player.nextSpawnWeapon = primaries[Math.floor(Math.random() * primaries.length)] ?? 0;
    const secondaries = [WEAPON_KNIVES, WEAPON_SHIELD, WEAPON_NUCLEAR].filter((w) => isWeaponEnabled(w));
    this.player.nextMeleeWeapon = secondaries[Math.floor(Math.random() * secondaries.length)] ?? WEAPON_KNIVES;
  }

  /**
   * It shoots at once, for `seconds`, whoever it sees within POUNCE_REACH: its weapon loaded, no reaction time, and its
   * weapon's own range left aside (the waves' Bull and mini-boss at the end of their charge: BossMoves).
   */
  pounce(seconds: number): void {
    this.eager = seconds;
    this.player.readyWeapon();
  }

  /** The closest enemy in sight (the one it hunts counts closer: huntBias), or null. */
  private closestSeen(): Player | null {
    const p = this.player;
    const { players, map, isTeamGame } = p.game;
    const pos = p.currentCF.position;
    let target: Player | null = null;
    let bestScore = Infinity;
    // (a plain counter: see Game.players)
    for (let i = 0; i < players.length; i++) {
      const o = players[i];
      if (!o || o === p || !o.isAlive) continue;
      if (isTeamGame && o.teamID === p.teamID) continue;
      const d = distance(pos, o.currentCF.position);
      // (the one it is on counts a little closer: two about as far, it went from one to the other and back)
      const score = (o === this.hunt ? d : d * this.huntBias) * (o === this.lastTarget ? 0.85 : 1);
      if (d > 14 || score >= bestScore) continue;
      if (walled(map, pos, o.currentCF.position)) continue;
      bestScore = score;
      target = o;
    }
    return target;
  }

  /** Fills player.input for the next tick. */
  think(delay: number): void {
    const p = this.player;
    const game = p.game;
    const input = emptyInput();
    p.input = input;

    if (!p.isAlive) {
      // Respawn with a (maybe) new weapon
      if (p.timeToSpawn <= 0 && !p.spawnRequested) {
        if (Math.random() < 0.02) {
          if (Math.random() < 0.3) this.pickLoadout();
          input.shootPressed = true;
          input.shoot = true;
        }
      }
      this.path = [];
      this.aimAngle = null;
      this.aimSpeed = 0;
      this.lastSeenTime = 0;
      this.toss = null;
      return;
    }

    const pos = p.currentCF.position;
    // --- Target selection: closest visible enemy
    let target = this.closestSeen();
    const best = target ? distance(pos, target.currentCF.position) : Infinity;
    // (attacking the tech crate: nobody else matters to it, but for who stands in its way there)
    const raid = this.raid && this.raid.crate.life > 0 && (this.posted || best > SIEGE.wary) ? this.raid : null;
    if (raid) target = null;
    else this.posted = false;
    if (target !== this.lastTarget) {
      this.reaction = 0.25 + (1 - this.skill) * 0.5;
      this.lastTarget = target;
    }
    if (this.reaction > 0) this.reaction -= delay;
    const eager = this.eager > 0 && best < POUNCE_REACH;
    if (this.eager > 0) this.eager -= delay;
    if (eager) this.reaction = 0;

    // --- Movement: duel the target, or go where the objective (CTF) or the wandering leads
    this.repathTimer -= delay;
    let moveTo: Vec3 | null = null;
    const goal = this.objective();
    const duel = !!target && (!goal || (!goal.urgent && best < 7));
    // An escort with some slack fights whoever is in sight while it stays near the one it guards
    const freeToFight = !!this.escort && this.escortSlack > 0 && !!target && duel && distance(pos, this.escort.currentCF.position) < this.escortSlack;
    const charge = this.charge?.isAlive ? this.charge.currentCF.position : null;
    const chargeInSight = !!charge && !walled(game.map, pos, charge);
    if (this.chargeRoute > 0) this.chargeRoute -= delay;
    const fleeing = !!this.flee?.isAlive;
    if (raid) {
      moveTo = this.besiege(raid, delay);
    } else if (fleeing) {
      moveTo = this.wayOut(pos, this.flee!.currentCF.position, delay);
    } else if (charge && chargeInSight && this.chargeRoute <= 0) {
      moveTo = new Vec3(charge.x, charge.y, 0);
      this.path = [];
    } else if (charge) {
      // Out of sight: the way there, again every half second
      if (this.path.length === 0 || this.repathTimer <= 0) {
        this.repathTimer = 0.5;
        this.path = findPath(game, pos, charge.clone());
      }
      while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
      moveTo = this.path.length ? this.path[0] : new Vec3(charge.x, charge.y, 0);
    } else if (this.escort?.isAlive && !freeToFight) {
      // Escort: beside the one it guards, on its side of its way (shooting whoever is in sight)
      const g = this.escort.currentCF;
      const v = g.vel.length() > 0.3 ? g.vel.clone().normalizeIn() : new Vec3(0, 1, 0);
      const off = this.escort.radius + p.radius + this.escortGap;
      const spot = new Vec3(g.position.x - v.y * off * this.escortSide, g.position.y + v.x * off * this.escortSide, 0);
      if (distance(pos, spot) > 2.5) {
        // Far: the way there, again every half second
        if (this.path.length === 0 || this.repathTimer <= 0) {
          this.repathTimer = 0.5;
          this.path = findPath(game, pos, spot);
        }
        while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
        moveTo = this.path.length ? this.path[0] : spot;
      } else {
        moveTo = spot;
        this.path = [];
      }
    } else if (target && duel) {
      const toT = target.currentCF.position.sub(pos);
      const d = toT.length();
      const weapon = p.weapon?.weaponID ?? 0;
      const close = weapon === WEAPON_SHOTGUN || weapon === WEAPON_FLAME_THROWER;
      const ideal = this.rush && this.standOff > 0
        ? close
          ? Math.min(this.standOff, CLOSE_STAND)
          : Math.max(this.standOff, weapon === WEAPON_BAZOOKA ? 3.5 : 0)
        : this.rush
        ? close
          ? 1.2
          : weapon === WEAPON_BAZOOKA
            ? 3.5
            : weapon === WEAPON_SNIPER
              ? 4
              : 1.8
        : close
          ? 2.5
          : weapon === WEAPON_SNIPER
            ? 9
            : weapon === WEAPON_BAZOOKA
              ? 6
              : 5;
      this.strafeTimer -= delay;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = randRange(0.4, 1.5);
        this.strafeDir = Math.random() < 0.5 ? -1 : 1;
      }
      const dir = toT.clone().normalizeIn();
      const side = new Vec3(-dir.y, dir.x, 0).mul(this.strafeDir * (this.rush ? 0.45 : 1));
      // Within a cell of the distance it keeps it only strafes; closer, it backs off (a rusher never does)
      // (one with a stand-off steps back when he walks right into it)
      const back = this.rush ? d < this.backOff : !this.holdGround && d < ideal - 1;
      const radial = dir.mul(d > ideal + (this.rush ? 0.3 : 1) ? 1 : back ? -1 : 0);
      moveTo = pos.add(side.add(radial));
      this.path = [];
    } else if (goal) {
      // Follow the goal, which may move (a carrier): new path every second and a half
      if (this.path.length === 0 || this.repathTimer <= 0 || distance(goal.at, this.goalAt) > 1) {
        this.repathTimer = 1.5;
        this.goalAt.copy(goal.at);
        this.path = findPath(game, pos, goal.at);
      }
      while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
      moveTo = this.path.length ? this.path[0] : new Vec3(goal.at.x, goal.at.y, 0);
    } else if (this.hunt?.isAlive) {
      // Hunting: the way to where the prey is now, again every second
      if (this.path.length === 0 || this.repathTimer <= 0) {
        this.repathTimer = 1;
        this.path = findPath(game, pos, this.hunt.currentCF.position.clone());
      }
      while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
      moveTo = this.path.length ? this.path[0] : new Vec3(this.hunt.currentCF.position.x, this.hunt.currentCF.position.y, 0);
    } else {
      if (this.path.length === 0 || this.repathTimer <= 0) {
        this.repathTimer = 6;
        this.path = findPath(game, pos, this.randomDestination());
      }
      while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
      if (this.path.length) moveTo = this.path[0];
    }
    // Unstick: hardly moved for a second while trying to (a corner, a doorway): run for a moment
    // towards the most open side, then a new path
    // (never one charging the one it sees close by: pressed on him, or slow once the waves' nuke bot arms, it hardly
    // moves, and it ran off the other way; Erick, 04/11/2026. Farther, a corner may still catch it)
    if (chargeInSight && distance(pos, charge!) < 3) {
      // Held on the straight line (a wall's corner between them): the map's way round it for a moment
      this.escapeTime = 0;
      this.anchorTime += delay;
      if (distance(pos, this.anchor) > 0.15) {
        this.anchor.copy(pos);
        this.anchorTime = 0;
      } else if (this.anchorTime > 0.4) {
        this.chargeRoute = 1;
        this.path = [];
        this.repathTimer = 0;
        this.anchor.copy(pos);
        this.anchorTime = 0;
      }
    } else if (this.escapeTime > 0) {
      this.escapeTime -= delay;
      moveTo = pos.add(this.escape);
    } else if (moveTo) {
      this.anchorTime += delay;
      if (distance(pos, this.anchor) > 0.3) {
        this.anchor.copy(pos);
        this.anchorTime = 0;
      } else if (this.anchorTime > 1) {
        this.escape = this.openDirection();
        this.escapeTime = randRange(0.4, 0.8);
        this.path = [];
        this.repathTimer = 0;
        this.strafeDir = -this.strafeDir;
        this.anchor.copy(pos);
        this.anchorTime = 0;
      }
    }
    if (moveTo && !this.still) {
      const d = moveTo.sub(pos);
      // Flags are touched within a quarter of a cell: aim finely at the end of the path. A big babo
      // (the campaign's boss) keeps close to the middle of the cells, or it catches on the corners
      const t = goal && !duel && this.path.length === 0 ? 0.04 : Math.min(0.2, Math.max(0.03, 0.5 - (p.wallRadius || p.radius) - 0.02));
      input.right = d.x > t;
      input.left = d.x < -t;
      input.up = d.y > t;
      input.down = d.y < -t;
    }

    // --- Aiming / shooting
    this.aimErrorTimer -= delay;
    if (this.aimErrorTimer <= 0) {
      this.aimErrorTimer = randRange(0.2, 0.6);
      // (the testers' new simulation, src/sim/hooks.ts: its guns are tighter, so the bots aim a little worse with it)
      const e = ((1 - this.skill) * 1.2 + 0.1) * this.aimScale * (game.usesNext ? NEXT_AIM : 1);
      this.aimError.set(randRange(-e, e), randRange(-e, e), 0);
    }
    if (fleeing) {
      // It looks where it runs, and at him while it rests
      const at = moveTo ? moveTo.sub(pos).normalizeIn().mul(3).add(pos) : this.flee!.currentCF.position;
      input.mousePosOnMap = new Vec3(at.x, at.y, 0);
    } else if (raid) {
      // It looks where it goes, and at the crate from its place
      const at = moveTo ? moveTo.sub(pos).normalizeIn().mul(3).add(pos) : raid.crate.position;
      input.mousePosOnMap = new Vec3(at.x, at.y, 0);
    } else if (target) {
      // Lead the target a bit
      const lead = target.currentCF.vel.mul(Math.min(0.4, best / 20) * this.lead);
      input.mousePosOnMap = target.currentCF.position.add(lead).add(this.aimError);
      input.mousePosOnMap.z = 0;
      const weapon = p.weapon?.weaponID ?? 0;
      const reach = !this.fireRange ? Infinity : weapon === WEAPON_PHOTON_RIFLE || weapon === WEAPON_SNIPER || weapon === WEAPON_BAZOOKA ? this.fireRange.far : this.fireRange.near;
      const inRange = best < reach && (weapon === WEAPON_SHOTGUN ? best < 5 : weapon === WEAPON_FLAME_THROWER ? best < 4.5 : true);
      this.lastSeen.copy(target.currentCF.position);
      this.lastSeenTime = BOT_AIM.memory;
      if (this.reaction <= 0 && (inRange || eager) && this.offAim(pos, input.mousePosOnMap) < BOT_AIM.fire) {
        this.shootHold = 0.3;
      }
      // Occasional grenade / molotov / secondary
      const kind = best > 3 && best < 7 && Math.random() < 0.004 ? 'grenade' : best > 2 && best < 6 && Math.random() < 0.002 * this.molotovRate ? 'molotov' : null;
      if (kind && !this.toss) {
        // The waves (huntBias): the thrown ones at the one it hunts whenever he is in sight and in reach, whoever it shoots
        // (Erick, 01/11/2026: what hits from afar must keep the player on the move)
        const prey = this.hunt;
        let at = target;
        if (this.huntBias > 1 && prey?.isAlive && prey !== target) {
          const dp = distance(pos, prey.currentCF.position);
          if (dp > 2 && dp < 7 && !walled(game.map, pos, prey.currentCF.position)) at = prey;
        }
        this.toss = { kind, at, left: BOT_AIM.tossWait };
      }
      const melee = this.holdMelee ? undefined : p.meleeWeapon?.weaponID;
      if (melee === WEAPON_KNIVES && best < 1.1) input.melee = true;
      if (melee === WEAPON_SHIELD && p.life < 0.5 && Math.random() < 0.05) input.melee = true;
      if (melee === WEAPON_NUCLEAR && best < 3 && Math.random() < 0.01) input.melee = true;
    } else if (this.aimTurn > 0 && this.hunt?.isAlive) {
      // A standing Orb with nobody in sight: it keeps turning to the one it hunts
      input.mousePosOnMap = new Vec3(this.hunt.currentCF.position.x, this.hunt.currentCF.position.y, 0);
    } else if (this.lastSeenTime > 0) {
      // Just out of sight (a corner): still aiming where it was
      this.lastSeenTime -= delay;
      input.mousePosOnMap = new Vec3(this.lastSeen.x, this.lastSeen.y, 0);
    } else {
      // Look where we go
      const look = moveTo ? moveTo.sub(pos).normalizeIn().mul(3).add(pos) : pos.add(new Vec3(0, 3, 0));
      input.mousePosOnMap = new Vec3(look.x, look.y, 0);
    }
    // About to throw: the aim goes to that one first, and the throw leaves once it is there
    if (this.toss) {
      const t = this.toss;
      t.left -= delay;
      if (t.left <= 0 || !t.at.isAlive) this.toss = null;
      else {
        input.mousePosOnMap = t.at.currentCF.position.add(this.aimError);
        input.mousePosOnMap.z = 0;
        if (this.offAim(pos, input.mousePosOnMap) < BOT_AIM.toss) {
          if (t.kind === 'grenade') input.throwGrenadePressed = true;
          else input.throwMolotovPressed = true;
          this.toss = null;
        }
      }
    }
    this.turnAim(input, fleeing ? null : target, delay);
    if (this.shootHold > 0) {
      this.shootHold -= delay;
      input.shoot = true;
      input.shootPressed = !this.wasShooting;
    }
    this.wasShooting = input.shoot;
    input.camPosZ = p.weapon?.weaponID === WEAPON_SNIPER ? 10 : 7;
  }

  /**
   * The tech crate's siege (SIEGE): where the keys take it, the way to its place beside the crate. There, null: the keys'
   * eight ways could neither keep it on the ring nor run it straight at the crate, so its speed is set right (what pushes it,
   * a shot or a blast, still moves it, and throws it off its place).
   */
  private besiege(raid: { crate: Crate; place: number }, delay: number): Vec3 | null {
    const p = this.player;
    const { position: pos, vel } = p.currentCF;
    const { crate } = raid;
    const s = siegePlace(crate, raid.place, p.radius);
    this.posted = Math.hypot(s.x - pos.x, s.y - pos.y) < (this.posted ? SIEGE.lost : SIEGE.near);
    if (!this.posted) {
      // (its first blow soon after it gets there)
      this.ramClock = SIEGE.every * randRange(0.4, 0.8);
      this.ramEvery = SIEGE.every;
      this.ramming = false;
      if (this.path.length === 0 || this.repathTimer <= 0) {
        this.repathTimer = 1;
        this.path = findPath(p.game, pos, new Vec3(s.x, s.y, 0));
      }
      while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
      return this.path[0] ?? new Vec3(s.x, s.y, 0);
    }
    this.path = [];
    this.escapeTime = 0;
    if (p.frozenLeft > 0) return null;
    // (the ice shots slow its blows as they slow its way; never quite the same time between two: they don't beat as one)
    this.ramClock += delay * (1 - p.chill);
    if (this.ramClock >= this.ramEvery) {
      this.ramClock = 0;
      this.ramEvery = SIEGE.every * randRange(0.85, 1.15);
    }
    const t = this.ramClock;
    // The end of its run: the blow, if nothing held it or pushed it off
    const running = t < SIEGE.run;
    if (this.ramming && !running && Math.hypot(pos.x - crate.position.x, pos.y - crate.position.y) < s.touch + 0.12) p.game.ramCrate(crate, p);
    // (its knives out for it: they cut nobody)
    if (running && !this.ramming) p.meleeWeapon?.shootMelee();
    this.ramming = running;
    // How far from the crate's middle it goes now
    const k = Math.min(1, (t + delay - SIEGE.run) / SIEGE.back);
    const out = running
      ? s.ring + (s.touch - s.ring) * Math.min(1, (t + delay) / SIEGE.run)
      : k < 1
        ? s.touch + (s.ring - s.touch) * (1 - (1 - k) ** 2)
        : s.ring + (t > this.ramEvery - SIEGE.windup ? 0.1 : 0);
    const pull = running ? 1 : 0.35;
    vel.x += ((crate.position.x + s.dx * out - pos.x) / delay - vel.x) * pull;
    vel.y += ((crate.position.y + s.dy * out - pos.y) / delay - vel.y) * pull;
    return null;
  }

  /** How far its aim is from pointing at `at`, in radians (none when it hasn't aimed yet). */
  private offAim(pos: Vec3, at: Vec3): number {
    return this.aimAngle === null ? 0 : Math.abs(angleDiff(Math.atan2(at.y - pos.y, at.x - pos.x), this.aimAngle));
  }

  /** The aim turned towards where `input` points, at a person's speed (BOT_AIM), and `input` pointing there. */
  private turnAim(input: PlayerInput, target: Player | null, delay: number): void {
    const { position: pos, vel } = this.player.currentCF;
    const dx = input.mousePosOnMap.x - pos.x;
    const dy = input.mousePosOnMap.y - pos.y;
    const want = Math.atan2(dy, dx);
    // (never right on the Orb itself: it would roll past the point and look the other way)
    const dist = Math.max(1, Math.hypot(dx, dy));
    if (this.aimAngle === null) this.aimAngle = want;
    else {
      const diff = angleDiff(want, this.aimAngle);
      if (this.aimTurn > 0) {
        const step = this.aimTurn * delay;
        this.aimAngle += Math.max(-step, Math.min(step, diff));
      } else {
        // How fast the target goes round it: the hand goes along with it, on it and not ahead (`diff` already has this
        // tick's part)
        let round = 0;
        if (target) {
          const rx = target.currentCF.position.x - pos.x;
          const ry = target.currentCF.position.y - pos.y;
          const v = target.currentCF.vel;
          round = (rx * (v.y - vel.y) - ry * (v.x - vel.x)) / Math.max(0.5, rx * rx + ry * ry);
        }
        const top = BOT_AIM.slow + (BOT_AIM.top - BOT_AIM.slow) * Math.min(1, this.skill);
        const speed = Math.max(-top, Math.min(top, round + (diff - round * delay) * BOT_AIM.gain));
        const change = BOT_AIM.accel * delay;
        // (slowing down into the target is free: it never swings past it)
        const braking = Math.sign(speed) === Math.sign(this.aimSpeed) && Math.abs(speed) < Math.abs(this.aimSpeed);
        this.aimSpeed = braking ? speed : this.aimSpeed + Math.max(-change, Math.min(change, speed - this.aimSpeed));
        this.aimAngle += this.aimSpeed * delay;
      }
    }
    input.mousePosOnMap = new Vec3(pos.x + Math.cos(this.aimAngle) * dist, pos.y + Math.sin(this.aimAngle) * dist, 0);
  }

  /** Where one running away goes next (FLEE); null: far enough, it rests. */
  private wayOut(pos: Vec3, from: Vec3, delay: number): Vec3 | null {
    const game = this.player.game;
    this.fleeTimer -= delay;
    if (this.fleeTimer <= 0) {
      this.fleeTimer = FLEE.every;
      const [w, h] = game.map.size;
      const his = floodFrom(game, from);
      const mine = floodFrom(game, pos);
      const gap = his[Math.floor(pos.y) * w + Math.floor(pos.x)];
      this.resting = gap >= (this.resting ? FLEE.run : FLEE.rest);
      this.path = [];
      if (!this.resting) {
        let best = -Infinity;
        let to: Vec3 | null = null;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const i = y * w + x;
            if (mine[i] < 1 || mine[i] > FLEE.reach || his[i] === Infinity) continue;
            const at = new Vec3(x + 0.5, y + 0.5, 0);
            // (one he gets to first only when cornered)
            const score = Math.min(his[i], FLEE.reach + 4) - mine[i] * 0.25 - (his[i] <= mine[i] + 1 ? 20 + mine[i] - his[i] : 0);
            if (score + FLEE.hidden <= best) continue;
            const hidden = game.map.rayTest(new Vec3(from.x, from.y, 0.3), new Vec3(at.x, at.y, 0.3), new Vec3());
            if (score + (hidden ? FLEE.hidden : 0) <= best) continue;
            best = score + (hidden ? FLEE.hidden : 0);
            to = at;
          }
        if (to) this.path = findPath(game, pos, to);
      }
    }
    if (this.resting) return null;
    while (this.path.length && distance(this.path[0], new Vec3(pos.x, pos.y, 0)) < 0.35) this.path.shift();
    return this.path[0] ?? null;
  }

  /** The most open of eight directions (free cells along it), a little at random; length 1. */
  private openDirection(): Vec3 {
    const map = this.player.game.map;
    const [w, h] = map.size;
    const pos = this.player.currentCF.position;
    const crates = this.player.game.crates;
    // (a crate there counts as a wall: the escape ran into them)
    const free = (x: number, y: number) => {
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      return cx >= 0 && cy >= 0 && cx < w && cy < h && map.cells[cy * w + cx].passable && !crates.some((c) => Math.hypot(c.position.x - x, c.position.y - y) < CRATE_RADIUS + 0.3);
    };
    let best = new Vec3(1, 0, 0);
    let bestScore = -Infinity;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const dir = new Vec3(Math.cos(a), Math.sin(a), 0);
      let score = Math.random() * 0.5;
      for (const k of [0.6, 1.2, 1.8, 2.4]) {
        if (!free(pos.x + dir.x * k, pos.y + dir.y * k)) break;
        score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = dir;
      }
    }
    return best;
  }

  /** A random free cell of the map, or around `near` within `radius` cells. */
  private randomDestination(near?: Vec3, radius = 0): Vec3 {
    const map = this.player.game.map;
    const [w, h] = map.size;
    for (let i = 0; i < 50; i++) {
      const x = near ? Math.floor(near.x + randRange(-radius, radius)) : Math.floor(Math.random() * w);
      const y = near ? Math.floor(near.y + randRange(-radius, radius)) : Math.floor(Math.random() * h);
      if (x >= 0 && y >= 0 && x < w && y < h && map.cells[y * w + x].passable) return new Vec3(x + 0.5, y + 0.5, 0);
    }
    return near ? near.clone() : this.player.currentCF.position.clone();
  }
}

export const BOT_NAMES = [
  'Bobo', 'Rolling Thunder', 'Ball Buster', 'Sir Rolls-a-Lot', 'Pinball', 'Bowling Ball', 'Meatball',
  'Snowball', 'Fireball', 'Oddball', 'Screwball', 'Hairball', 'Goofball', 'Gumball', 'Cannonball', 'Eyeball',
];

/** The bots' skins: the original 23. */
export const BOT_SKINS: readonly string[] = Array.from({ length: 23 }, (_, i) => `skin${String(i + 1).padStart(2, '0')}`).filter((s) => !(s in RETIRED_SKINS));

/** A bot's skin: one of theirs and random decal colours (the player picks theirs in the start screen). */
export function randomSkin(): SkinInfo {
  const c = (): [number, number, number] => [Math.random(), Math.random(), Math.random()];
  const base = c();
  return {
    skin: BOT_SKINS[Math.floor(Math.random() * BOT_SKINS.length)],
    redDecal: [Math.min(1, base[0] + 0.5), Math.min(1, base[1] + 0.5), Math.min(1, base[2] + 0.5)],
    greenDecal: base,
    blueDecal: [base[0] * 0.5, base[1] * 0.5, base[2] * 0.5],
  };
}
