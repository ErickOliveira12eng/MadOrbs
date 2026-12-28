// The Horde's own cards (Erick, 15/11/2026: "things that fire by themselves from me, things turning around me"): what
// they do every tick, driven by the WavesRun (src/client/wavesRun.ts) in the Horde. Blades turning around the player,
// a ring of bullets now and then, a field burning around him, drones shooting the nearest enemy, homing rockets. Their
// damage is a weapon's, with all of the player's damage bonuses and no critical hit (HORDE_ARMS): it grows with his
// build, not with the wave. Drawn by src/client/render/hordeArmsRenderer.ts.
import { PROJECTILE_ROCKET, TICK, WEAPON_BAZOOKA, WEAPON_GRENADE, WEAPON_KNIVES, WEAPON_PHOTON_RIFLE, WEAPON_SMG } from '../sim/constants';
import type { Crate } from '../sim/crate';
import type { Game } from '../sim/game';
import type { Player } from '../sim/player';
import type { Projectile } from '../sim/projectile';
import { Vec3 } from '../sim/vec';
import { CARD_LEVELS, HORDE_ARMS, type CardLevels } from './wavesCards';

export interface ArmsHost {
  game: Game;
  me: Player;
  /** The enemies, standing or not. */
  reds(): Player[];
  /** A shot of theirs (a drone's, the ring's), from `p1` to where it stopped. */
  onShot(p1: Vec3, p2: Vec3): void;
  /** Rockets left (their sound). */
  onRockets(position: Vec3): void;
  /** On the screen (the Storm strikes only there). */
  onScreen(position: Vec3): boolean;
  /** A mine went off (its fire, light and sound). */
  onBlast(position: Vec3, radius: number): void;
  /** A bolt of the Storm struck (its sound). */
  onBolt(position: Vec3): void;
}

/**
 * What the renderer draws, around the player: the drones and the blades by their angle `a` (radians, this tick), their
 * distance `r` and how fast they turn `w` (radians a second), and the field's reach. Around the player as drawn and
 * turned on between two ticks (Erick, 29/11/2026: at 30 Hz, and around the simulation's player, they shook).
 */
export interface ArmsView {
  drones: { a: number; r: number; w: number; z: number }[];
  blades: { a: number; r: number; w: number }[];
  aura: { radius: number } | null;
  /** The test cards' (TestCardID): the turrets standing (`shot`: the time of their last shot), the mines on the floor, the bolts of the last 2 s. */
  turrets?: { x: number; y: number; a: number; shot: number; left: number; big?: boolean }[];
  mines?: { x: number; y: number; armed: boolean }[];
  bolts?: { x: number; y: number; at: number; seed: number }[];
  /** Their clock (seconds), the one `shot` and `at` count by. */
  time?: number;
}

const level = (cards: CardLevels, id: 'blades' | 'nova' | 'aura' | 'drone' | 'homing' | 'turret' | 'mine' | 'storm') => CARD_LEVELS[id][cards[id] ?? 0] ?? 0;

export class HordeArms {
  private time = 0;
  private bladeAngle = 0;
  private readonly bladeHit = new Map<Player, number>();
  private novaClock = 0;
  private auraClock = 0;
  private homingClock = 0;
  private droneClocks: number[] = [];
  /** The homing rockets in the air, each with the enemy it goes after. */
  private rockets: { p: Projectile; target: Player }[] = [];
  private view: ArmsView = { drones: [], blades: [], aura: null };
  // The test cards (18/12/2026)
  private mineClock = 0;
  private mines: { x: number; y: number; at: number }[] = [];
  private turrets: { x: number; y: number; a: number; shot: number; until: number; clock: number; power: number }[] = [];
  private stormClock = 0;
  private bolts: { x: number; y: number; at: number; seed: number }[] = [];

  constructor(private readonly host: ArmsHost) {}

  /** Every tick: `fighting` (a wave on: the clocks run, the shots go), the player's cards. */
  update(cards: CardLevels, fighting: boolean): void {
    this.time += TICK;
    const me = this.host.me;
    const at = me.currentCF.position;
    const view: ArmsView = { drones: [], blades: [], aura: null };
    if (!me.isAlive) {
      this.view = view;
      return;
    }
    const enemies = this.host.reds().filter((p) => p.isAlive);

    // Blades: turning around him, cutting whom they touch (again after a while)
    const blades = level(cards, 'blades');
    if (blades) {
      const B = HORDE_ARMS.blades;
      const radius = B.radius[cards.blades ?? 0];
      this.bladeAngle += ((B.turn * Math.PI) / 180) * TICK;
      for (let k = 0; k < blades; k++) {
        const a = this.bladeAngle + (k * Math.PI * 2) / blades;
        const x = at.x + Math.cos(a) * radius;
        const y = at.y + Math.sin(a) * radius;
        view.blades.push({ a, r: radius, w: (B.turn * Math.PI) / 180 });
        if (!fighting) continue;
        for (const p of enemies) {
          if ((this.bladeHit.get(p) ?? -Infinity) > this.time) continue;
          if (Math.hypot(p.currentCF.position.x - x, p.currentCF.position.y - y) > p.radius + B.size) continue;
          this.bladeHit.set(p, this.time + B.gap);
          this.hurt(p, B.damage, WEAPON_KNIVES);
        }
      }
    }

    // The field: whom it reaches, every so often
    const reach = level(cards, 'aura');
    if (reach) {
      view.aura = { radius: reach };
      this.auraClock += TICK;
      if (fighting && this.auraClock >= HORDE_ARMS.aura.gap) {
        this.auraClock = 0;
        for (const p of enemies) {
          if (Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y) <= reach + p.radius) this.hurt(p, HORDE_ARMS.aura.damage, WEAPON_PHOTON_RIFLE);
        }
      }
    }

    // The ring of bullets, when there's someone to hit around
    const bullets = level(cards, 'nova');
    if (bullets && fighting) {
      this.novaClock += TICK;
      const R = HORDE_ARMS.nova;
      if (this.novaClock >= R.every && enemies.some((p) => this.dist(p, at) < R.range + 2)) {
        this.novaClock = 0;
        const turn = Math.random() * Math.PI * 2;
        for (let k = 0; k < bullets; k++) {
          const a = turn + (k * Math.PI * 2) / bullets;
          this.bullet(new Vec3(at.x, at.y, 0.25), new Vec3(Math.cos(a), Math.sin(a), 0), R.range, R.damage, enemies);
        }
      }
    }

    // Drones: turning around him, each shooting the nearest enemy in sight
    const drones = level(cards, 'drone');
    while (this.droneClocks.length < drones) this.droneClocks.push((this.droneClocks.length * HORDE_ARMS.drone.gap) / 3);
    for (let k = 0; k < drones; k++) {
      const D = HORDE_ARMS.drone;
      const a = this.time * 1.8 + (k * Math.PI * 2) / drones;
      const pos = new Vec3(at.x + Math.cos(a) * D.orbit, at.y + Math.sin(a) * D.orbit, 0.55 + Math.sin(this.time * 4 + k) * 0.05);
      view.drones.push({ a, r: D.orbit, w: 1.8, z: pos.z });
      if (!fighting) continue;
      this.droneClocks[k] += TICK;
      if (this.droneClocks[k] < D.gap) continue;
      const from = new Vec3(pos.x, pos.y, 0.25);
      const target = this.nearest(from, enemies, D.range, 1)[0];
      // (the crates too, the nearest in sight when no enemy is nearer: a player's idea, Erick, 10/12/2026)
      const crate = this.nearestCrate(from, target ? this.dist(target, from) : D.range);
      if (crate) {
        this.droneClocks[k] = 0;
        this.host.game.hitCrate(crate, D.damage * me.damageBoost, me);
        this.host.onShot(pos, crate.position.clone());
        continue;
      }
      if (!target) continue;
      this.droneClocks[k] = 0;
      this.hurt(target, D.damage, WEAPON_SMG);
      this.host.onShot(pos, target.currentCF.position.clone());
    }

    // Homing rockets: a volley at the nearest enemies, each one turning after its own
    const volley = level(cards, 'homing');
    if (volley && fighting) {
      const H = HORDE_ARMS.homing;
      this.homingClock += TICK;
      if (this.homingClock >= H.every) {
        const targets = this.nearest(new Vec3(at.x, at.y, 0.25), enemies, H.range, volley);
        if (targets.length) {
          this.homingClock = 0;
          targets.forEach((target, k) => {
            const to = target.currentCF.position;
            const dir = new Vec3(to.x - at.x, to.y - at.y, 0).normalizeIn();
            // (fanned out a little: they come round to their targets)
            const side = (k - (targets.length - 1) / 2) * 0.6;
            const start = new Vec3(dir.x - dir.y * side, dir.y + dir.x * side, 0).normalizeIn();
            if (!this.host.game.spawnProjectile(new Vec3(at.x, at.y, 0.35), start.mul(3), me.playerID, PROJECTILE_ROCKET, WEAPON_BAZOOKA)) return;
            const p = this.host.game.projectiles[this.host.game.projectiles.length - 1];
            p.rain = true;
            p.size = 0.6;
            p.share = H.share;
            this.rockets.push({ p, target });
          });
          this.host.onRockets(at.clone());
        }
      }
    }
    this.testCards(cards, fighting, enemies);
    view.turrets = this.turrets.map((t) => ({ x: t.x, y: t.y, a: t.a, shot: t.shot, left: t.until - this.time, big: t.power > 1 }));
    view.mines = this.mines.map((m) => ({ x: m.x, y: m.y, armed: this.time - m.at >= HORDE_ARMS.mine.arm }));
    view.bolts = this.bolts.filter((b) => this.time - b.at < 2);
    this.bolts = view.bolts;
    view.time = this.time;
    this.steer();
    this.view = view;
  }

  /** The Mine, the Turret and the Storm (the test cards, TestCardID). */
  private testCards(cards: CardLevels, fighting: boolean, enemies: Player[]): void {
    const me = this.host.me;
    const at = me.currentCF.position;
    const map = this.host.game.map;
    const inSight = (a: { x: number; y: number }, b: Vec3) => !map.rayTest(new Vec3(a.x, a.y, 0.25), new Vec3(b.x, b.y, 0.25), new Vec3());
    // Mines: one dropped every so often while he moves; armed, the first enemy near sets it off
    const M = HORDE_ARMS.mine;
    const every = level(cards, 'mine');
    if (every && fighting) {
      this.mineClock += TICK;
      const v = me.currentCF.vel;
      if (this.mineClock >= every && Math.hypot(v.x, v.y) > M.moving) {
        this.mineClock = 0;
        this.mines.push({ x: at.x, y: at.y, at: this.time });
        if (this.mines.length > M.most) this.mines.shift();
      }
    }
    this.mines = this.mines.filter((m) => {
      if (this.time - m.at > M.life) return false;
      if (this.time - m.at < M.arm || !fighting) return true;
      if (!enemies.some((p) => Math.hypot(p.currentCF.position.x - m.x, p.currentCF.position.y - m.y) < M.trigger + p.radius)) return true;
      const pos = new Vec3(m.x, m.y, 0.2);
      for (const p of enemies) {
        const d = this.dist(p, pos);
        if (d < M.radius + p.radius && inSight(m, p.currentCF.position)) this.hurt(p, M.damage * Math.max(0.3, 1 - d / (M.radius * 1.5)), WEAPON_GRENADE);
      }
      this.host.onBlast(pos, M.radius);
      return false;
    });
    // Turrets: one planted where he stands every so often, shooting the nearest enemy in sight while it lasts
    const T = HORDE_ARMS.turret;
    this.turrets = this.turrets.filter((t) => this.time < t.until);
    for (const t of this.turrets) {
      const from = new Vec3(t.x, t.y, 0.3);
      const target = this.nearest(from, enemies, T.range, 1)[0];
      if (!target) continue;
      t.a = Math.atan2(target.currentCF.position.y - t.y, target.currentCF.position.x - t.x);
      t.clock += TICK;
      if (!fighting || t.clock < T.gap) continue;
      t.clock = 0;
      t.shot = this.time;
      this.hurt(target, T.damage * t.power, WEAPON_SMG);
      this.host.onShot(new Vec3(t.x + Math.cos(t.a) * 0.42, t.y + Math.sin(t.a) * 0.42, 0.3), target.currentCF.position.clone());
    }
    // The Storm: a bolt on an enemy on the screen every so often, and on those around it
    const gap = level(cards, 'storm');
    if (gap && fighting) {
      this.stormClock += TICK;
      const S = HORDE_ARMS.storm;
      const seen = enemies.filter((p) => this.host.onScreen(p.currentCF.position));
      if (this.stormClock >= gap && seen.length) {
        this.stormClock = 0;
        const hit = seen[Math.floor(Math.random() * seen.length)];
        const pos = hit.currentCF.position.clone();
        for (const p of enemies) {
          const d = this.dist(p, pos);
          if (d < S.radius + p.radius) this.hurt(p, p === hit ? S.damage : S.damage * 0.5, WEAPON_PHOTON_RIFLE);
        }
        this.bolts.push({ x: pos.x, y: pos.y, at: this.time, seed: 1 + Math.floor(Math.random() * 1e6) });
        this.host.onBolt(pos);
      }
    }
  }

  /** The Workshop's Turret (C, 18/12/2026): one planted where he stands, shooting on its own `lasts` seconds. `spot`: the tech crate's, there and stronger. */
  plantTurret(lasts: number, spot?: { x: number; y: number; power: number }): void {
    const at = spot ?? this.host.me.currentCF.position;
    this.turrets.push({ x: at.x, y: at.y, a: 0, shot: -1, until: this.time + lasts, clock: 0, power: spot?.power ?? 1 });
  }

  /** Where the drones and blades are now, the field's reach. */
  get look(): ArmsView {
    return this.view;
  }

  /** The homing rockets turn toward their targets (a fallen one: straight on). */
  private steer(): void {
    this.rockets = this.rockets.filter(({ p, target }) => {
      if (p.needToBeDeleted || !this.host.game.projectiles.includes(p)) return false;
      if (!target.isAlive) return true;
      const v = p.currentCF.vel;
      const speed = Math.hypot(v.x, v.y);
      if (speed < 1e-3) return true;
      const to = target.currentCF.position;
      const pos = p.currentCF.position;
      const want = new Vec3(to.x - pos.x, to.y - pos.y, 0).normalizeIn();
      const k = HORDE_ARMS.homing.steer;
      const nx = (v.x / speed) * (1 - k) + want.x * k;
      const ny = (v.y / speed) * (1 - k) + want.y * k;
      const n = Math.hypot(nx, ny) || 1;
      v.x = (nx / n) * speed;
      v.y = (ny / n) * speed;
      v.z = (to.z - pos.z) * 2;
      return true;
    });
  }

  /** A straight bullet from `p1` along `dir`: the walls stop it, it hits the first enemy on its way. */
  private bullet(p1: Vec3, dir: Vec3, range: number, damage: number, enemies: Player[]): void {
    const end = p1.add(dir.mul(range));
    this.host.game.map.rayTest(p1.clone(), end, new Vec3());
    const length = Math.hypot(end.x - p1.x, end.y - p1.y);
    let hit: Player | null = null;
    let best = length;
    for (const p of enemies) {
      const dx = p.currentCF.position.x - p1.x;
      const dy = p.currentCF.position.y - p1.y;
      const along = dx * dir.x + dy * dir.y;
      if (along < 0 || along > best) continue;
      if (Math.abs(-dx * dir.y + dy * dir.x) > p.radius) continue;
      best = along;
      hit = p;
    }
    if (hit) this.hurt(hit, damage, WEAPON_SMG);
    this.host.onShot(p1, new Vec3(p1.x + dir.x * best, p1.y + dir.y * best, 0.25));
  }

  /** Up to `n` enemies in sight from `from` within `range`, the nearest first. */
  private nearest(from: Vec3, enemies: Player[], range: number, n: number): Player[] {
    const map = this.host.game.map;
    return enemies
      .map((p) => ({ p, d: this.dist(p, from) }))
      .filter(({ p, d }) => d < range && !map.rayTest(from.clone(), p.currentCF.position.clone(), new Vec3()))
      .sort((a, b) => a.d - b.d)
      .slice(0, n)
      .map(({ p }) => p);
  }

  /** The nearest crate in sight from `from`, nearer than `range`. */
  private nearestCrate(from: Vec3, range: number): Crate | null {
    const map = this.host.game.map;
    let best: Crate | null = null;
    let bestD = range;
    for (const c of this.host.game.crates) {
      if (c.side >= 0) continue; // (the tech crate: his to defend)
      const d = Math.hypot(c.position.x - from.x, c.position.y - from.y);
      if (d >= bestD || map.rayTest(from.clone(), new Vec3(c.position.x, c.position.y, 0.25), new Vec3())) continue;
      best = c;
      bestD = d;
    }
    return best;
  }

  private dist(p: Player, at: Vec3): number {
    return Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y);
  }

  /** A hit of theirs: a weapon's damage, with all of the player's bonuses (no critical hit). */
  private hurt(p: Player, damage: number, weaponID: number): void {
    p.hitSV(weaponID, this.host.me, damage, 1, false);
  }
}
