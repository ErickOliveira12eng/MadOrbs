// The Waves' special enemies (Erick, 20/12/2026: "pode começar pelo Escudeiro, Curandeiro e Ninho"), past the demo's
// waves only: each changes what the player does about it, not only how much it takes.
//
// - The Shield-bearer (`guard`): a steel-grey Orb with a curved shield in front that turns slower than it aims
//   (FOES.guard.turn): bullets from the front mostly stop there (Player.guardBlock, Player.hitSV); go round it, or throw
//   a grenade (explosions, fire and knives go through).
// - The Healer (`healer`): a white and green Orb with a green cross over it, keeping its distance; now and then it
//   lets out a green wave that heals every enemy around it in sight (Erick, 20/12/2026: a wave, not a beam on one).
//   Bring it down first.
// - The Leech (`leech`, Erick 20/12/2026: "corre BEM rápido, se gruda em mim e explode; tenho que matar antes de grudar"):
//   a hazard-yellow Orb with claws and a blinking light, no gun, fragile and very fast; touching the player it sticks to
//   him, can't be hurt any more ("Immune") and goes off after a short fuse, taking a share of his whole health.
// - The Nest (`nest`): a dark purple Orb in a shell of spikes, big, tough and standing still, no gun; while the player
//   is near it lets out a bot every few seconds (no energy from them, as a Summoner's). One per wave at most.
// The bots with a skill (Erick, 21/12/2026: "os bots com drone e avanço e escudo de energia"):
// - The Dasher (`dasher`): an orange Orb with fins; now and then it stops, a red line shows its way and it dashes along
//   it, hurting and pushing the player it runs into. Step off the line.
// - The Drone-bearer (`drone`): a little red quadcopter hovers over its shoulder and shoots the player now and then
//   (a bullet that can miss: it aims a little off); it falls with its Orb.
// - The Bubble (`bubble`): a cyan bubble around it takes the blows first (Player.barrier); broken, it pops, and comes
//   back a while later if the Orb still stands.
// - The Thief (`thief`, Erick 23/12/2026: the one enemy to go after): a black and white Orb with a mask and a rare crate
//   strapped on its back, no gun. It comes until the player sees it, then runs away from him round the corners and
//   vanishes with the crate after a while (the seconds left over it); brought down, the crate is his. One a wave at
//   most, on its own roll (THIEF_WAVES), never in the way of the wave's end.
import { BOSSES, ELITE, FINAL, rollPerm, type PermKind, type PowerKind } from './waves';
import { PLAYER_TEAM_RED, TICK, WEAPON_KNIVES, WEAPON_SMG } from '../sim/constants';
import { BOT_SKINS } from '../sim/bot';
import type { Game } from '../sim/game';
import { angleFromDir } from '../sim/helpers';
import { TEAM_DECALS, type FoeKind, type Player, type SkinInfo } from '../sim/player';
import { Vec3 } from '../sim/vec';

export const FOES = {
  /** From this wave (past the demo's 20); `block` of the front bullets stopped (more with the wave's power, to `blockTop`); this many degrees a second. */
  guard: { from: 21, block: 0.95, blockTop: 0.98, turn: 40, speed: 0.85, life: 2.6 },
  /** Every `every` seconds (one of them hurt near it), a wave: `heal` of an ordinary enemy's life to each within `range` in sight. */
  healer: { from: 24, every: 2.4, heal: 0.4, range: 4.5, life: 1.3 },
  /**
   * From `from`; `speed` (the bots' 0.7, the player's 1), `life`; it sticks within `reach` of touching, and `fuse` seconds
   * later takes `bite` of the player's whole health (times the wave's power^0.5).
   */
  leech: { from: 33, speed: 1.8, life: 0.45, radius: 0.22, reach: 0.12, fuse: 1.6, bite: 0.22, blast: 1.2 },
  /** From `from`: `life` ordinary enemies, a bot every `every` s while the player is within `range`, `most` of them up (no end to them: kill it). */
  nest: { from: 27, life: 20, radius: 0.45, every: 3.2, first: 1.5, most: 4, range: 15 },
  /** From `from`: its drone shoots the player every `every` s within `range` in sight, `damage` a bullet (the bot's own bonuses), up to `spread` degrees off. */
  drone: { from: 30, life: 1.2, every: 1.3, first: 1.5, range: 8, damage: 0.1, spread: 5, at: { x: 0.27, y: -0.14, z: 0.58 } },
  /**
   * From `from`: every `every` s, with the player in sight between `least` and `range`, it stops `windup` seconds (the
   * line), dashes up to `length` at `speed` and rests `rest`; touched, `damage` and a push of `push`.
   */
  dasher: { from: 36, life: 1.5, speed: 1.1, every: 4.5, first: 2, least: 2, range: 7, length: 5.5, windup: 0.7, run: 13, rest: 0.5, damage: 0.35, push: 5 },
  /** From `from`: a bubble taking `shield` of an ordinary enemy's life first (times its power), back `back` s after it pops. */
  bubble: { from: 40, life: 1, shield: 1.6, back: 7 },
  /**
   * From `from`, in `chance` of the waves (never a boss's): `life` ordinary enemies, `speed` (the player's 1: he can't just outrun it, he shoots it and cuts it off); seen by
   * the player within `seen` cells (or `late` seconds after it came, seen or not), it runs, and is gone `stay` s later.
   */
  thief: { from: 21, chance: 0.3, life: 3, speed: 1.15, seen: 9, late: 15, stay: 14 },
} as const;

/**
 * How the special enemies come (Erick, 20/12/2026: "não quero que toda onda seja igual; conforme avança, concentração
 * maior e mais forte; perto da 100, da 80 para a frente, dificultar mais"). Each wave rolls its own: whether it has any
 * (`chance`), which kinds (one, two, three), what share of its ordinary bots they are, how many Nests, and their power.
 * `k` goes 0 to 1 from wave 21 to 100, `late` 0 to 1 from 80 to 100.
 */
export const FOE_PLAN = {
  /** The chance a wave has them: `base` + `grow` k + `late` late (a boss's wave times `boss`). */
  chance: { base: 0.35, grow: 0.45, late: 0.15, boss: 0.5 },
  /** Their share of the wave's ordinary bots: `base` + `grow` k + `late` late (to 0.33 on wave 100). */
  share: { base: 0.08, grow: 0.13, late: 0.12 },
  /** Their power (life, the shield's block, the heal, the Nest's pace, the Leech's bite): 1 + `grow` k + `late` late, then `past` a wave past 100. */
  power: { grow: 0.5, late: 0.7, past: 0.01 },
  /** Up at once: the Healers `healers` + 3 k + 3 late, the Leeches `leeches` + 4 k + 4 late. */
  healers: 2,
  leeches: 3,
} as const;

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const progress = (n: number) => ({ k: clamp01((n - 21) / 79), late: clamp01((n - 80) / 20) });

/** The special enemies' power on wave `n` (1 on wave 21, 1.5 on 80, 2.2 on 100, a little more after). */
export function foePower(n: number): number {
  const { k, late } = progress(n);
  return 1 + FOE_PLAN.power.grow * k + FOE_PLAN.power.late * late + FOE_PLAN.power.past * Math.max(0, n - 100);
}

/** A wave's special enemies: the kinds (never the Nest: `nests` of it), their share of the ordinary bots, the caps. */
export interface FoePlan {
  kinds: FoeKind[];
  share: number;
  nests: number;
  most: { healer: number; leech: number };
}

/** Wave `n`'s, rolled when it starts (null: none this wave). */
export function planFoes(n: number, boss: boolean): FoePlan | null {
  if (n < FOES.guard.from) return null;
  const { k, late } = progress(n);
  const C = FOE_PLAN.chance;
  if (Math.random() >= (C.base + C.grow * k + C.late * late) * (boss ? C.boss : 1)) return null;
  const open = (['guard', 'healer', 'leech', 'nest', 'drone', 'dasher', 'bubble'] as const).filter((f) => n >= FOES[f].from);
  // One kind, a second more often as it goes on, a third from wave 80
  let count = 1 + (Math.random() < 0.25 + 0.55 * k ? 1 : 0) + (Math.random() < late ? 1 : 0);
  const kinds: FoeKind[] = [];
  const pool = [...open];
  while (count-- > 0 && pool.length) kinds.push(...pool.splice(Math.floor(Math.random() * pool.length), 1));
  const nests = !kinds.includes('nest') || boss ? 0 : n >= 80 ? 3 : n >= 60 ? 2 : 1;
  const plain = kinds.filter((f) => f !== 'nest');
  const S = FOE_PLAN.share;
  return {
    kinds: plain,
    share: plain.length ? S.base + S.grow * k + S.late * late : 0,
    nests,
    most: { healer: FOE_PLAN.healers + Math.round(3 * k + 3 * late), leech: FOE_PLAN.leeches + Math.round(4 * k + 4 * late) },
  };
}

/**
 * What a Thief's crate holds, shown on it (Erick, 23/12/2026: seeing what it drops makes one go after it): most often a
 * permanent upgrade (`perms` of the times; two levels, WavesRun.thiefCaught), else life, a bomb or a magnet. `hurt`: the
 * player is low on life (life comes more often), `noHeal`: never life.
 */
export const LOOT = { perms: 0.6, hurtLife: 3 };
export function rollLoot(full: (k: PermKind) => boolean, hurt: boolean, noHeal: boolean): PowerKind {
  const perm = Math.random() < LOOT.perms ? rollPerm(full) : null;
  if (perm) return perm;
  const kinds: PowerKind[] = ['bomb', 'magnet'];
  if (!noHeal) for (let i = 0; i < (hurt ? LOOT.hurtLife : 1); i++) kinds.push('life');
  return kinds[Math.floor(Math.random() * kinds.length)];
}

/** Whether a Thief comes on wave `n` (rolled as it starts). */
export function rollThief(n: number, boss: boolean): boolean {
  return !boss && n >= FOES.thief.from && Math.random() < FOES.thief.chance;
}

/** Their colours, in place of the red team's (Player.teamTint): the Shield-bearer a steel grey (Erick: "lembrando metal"). */
export const FOE_TINT: Record<FoeKind, Omit<SkinInfo, 'skin'>> = {
  guard: { redDecal: [0.66, 0.69, 0.74], greenDecal: [0.36, 0.38, 0.42], blueDecal: [0.16, 0.17, 0.2] },
  healer: { redDecal: [0.93, 0.97, 0.93], greenDecal: [0.18, 0.62, 0.3], blueDecal: [0.08, 0.32, 0.14] },
  leech: { redDecal: [1, 0.84, 0.05], greenDecal: [0.08, 0.07, 0.05], blueDecal: [1, 0.35, 0.05] },
  nest: { redDecal: [0.38, 0.1, 0.44], greenDecal: [0.17, 0.04, 0.21], blueDecal: [0.9, 0.3, 0.85] },
  dasher: { redDecal: [1, 0.52, 0.1], greenDecal: [0.55, 0.16, 0.05], blueDecal: [0.22, 0.06, 0.03] },
  drone: { redDecal: [0.72, 0.12, 0.12], greenDecal: [0.2, 0.2, 0.22], blueDecal: [0.95, 0.85, 0.2] },
  bubble: { redDecal: [0.3, 0.85, 1], greenDecal: [0.1, 0.32, 0.55], blueDecal: [0.85, 0.97, 1] },
  thief: { redDecal: [0.1, 0.1, 0.12], greenDecal: [0.92, 0.92, 0.95], blueDecal: [0.25, 0.25, 0.3] },
};

/** Their Orbs (one each, so they read the same every time). */
export const FOE_SKIN: Record<FoeKind, string> = { guard: 'skin21', healer: 'skin02', nest: 'skin09', leech: 'skin02', dasher: 'skin03', drone: 'skin08', bubble: 'skin22', thief: 'skin08' };

/** The looks the waves' enemies come in, the commonest first: worked out while the run loads (baboRenderer.ts, prepareSkins). */
export const enemyLooks = (): SkinInfo[] => [
  ...[TEAM_DECALS[PLAYER_TEAM_RED], ELITE.tint].flatMap((tint) => BOT_SKINS.map((skin) => ({ skin, ...tint }))),
  ...(Object.keys(FOE_SKIN) as FoeKind[]).map((kind) => ({ skin: FOE_SKIN[kind], ...FOE_TINT[kind] })),
  ...[...Object.values(BOSSES), FINAL.tower, FINAL.core].map(({ skin, tint }) => ({ skin, ...(tint ?? TEAM_DECALS[PLAYER_TEAM_RED]) })),
];

/** An ordinary bot of a wave with `plan` turned into one of its kinds, maybe (the Nests have their own slots). */
export function rollFoe(plan: FoePlan | null, up: (kind: FoeKind) => number): FoeKind | null {
  if (!plan || !plan.kinds.length || Math.random() >= plan.share) return null;
  const kind = plan.kinds[Math.floor(Math.random() * plan.kinds.length)];
  if (kind === 'healer' && up('healer') >= plan.most.healer) return null;
  if (kind === 'leech' && up('leech') >= plan.most.leech) return null;
  return kind;
}

export interface FoesHost {
  game: Game;
  me: Player;
  /** A bot let out at `at` (no energy, out of the wave's count). */
  spawn(at: Vec3): Player | null;
  /** A Leech goes off (its blast, its bite on the player, its Orb gone). */
  burst(p: Player): void;
  /** A Healer's wave (its green ring on the floor). */
  healWave(at: Vec3, radius: number): void;
  /** `p`'s bot (the Dasher stops it while it aims and runs). */
  bot(p: Player): { still: boolean; flee: Player | null } | undefined;
  /** A Bubble's bubble broke. */
  pop(at: Vec3): void;
  /** Whether `at` is on the player's screen. */
  onScreen(at: Vec3): boolean;
  /** The player just saw a Thief: it runs, and has this many seconds; it got away with its crate (its Orb gone). */
  thiefSeen(p: Player, seconds: number): void;
  thiefGone(p: Player): void;
}

/** A Dasher's run: aiming (the line), running, resting. */
interface Dash {
  from: number;
  at: number;
  angle: number;
  length: number;
  gone: number;
  x: number;
  y: number;
  hit: boolean;
  restUntil: number;
}


export class WaveFoes {
  private readonly clocks = new Map<Player, number>();
  private readonly homes = new Map<Player, Vec3>();
  private readonly broods = new Map<Player, Player[]>();
  /** Each one's power (foePower of its wave). */
  private readonly power = new Map<Player, number>();
  /** The Nests' bots up (they give no Cores: WavesRun.onEnemyDown takes their kill back). */
  private readonly brood = new Set<Player>();
  /** The Leeches stuck on the player: where on him, the fuse left. */
  private readonly stuck = new Map<Player, { dx: number; dy: number; fuse: number }>();
  /** The Dashers' runs. */
  private readonly dashes = new Map<Player, Dash>();
  /** The Bubbles whose bubble is broken (until it is full again). */
  private readonly popped = new Set<Player>();
  /** The Thieves up (and those just fallen, until dropThief): the seconds left, less than 0 while not seen yet. */
  private readonly thieves = new Map<Player, number>();
  /** This run's clock (the Dashers' lines). */
  private clock = 0;

  constructor(private readonly host: FoesHost) {}

  /** `p` just spawned as `kind` (its look and numbers set by the run). */
  join(p: Player, kind: FoeKind, power: number): void {
    this.power.set(p, power);
    this.clocks.set(
      p,
      kind === 'nest' ? FOES.nest.first : kind === 'drone' ? FOES.drone.first : kind === 'dasher' ? FOES.dasher.first * (0.6 + 0.8 * Math.random()) : FOES.healer.every * Math.random(),
    );
    this.homes.delete(p);
    this.broods.set(p, []);
    this.stuck.delete(p);
    this.dashes.delete(p);
    this.popped.delete(p);
    if (kind === 'guard') p.guardAngle = p.currentCF.angle;
    if (kind === 'thief') this.thieves.set(p, -FOES.thief.late);
    if (kind === 'bubble') {
      p.barrierMax = FOES.bubble.shield * power ** 0.5;
      p.barrier = p.barrierMax;
    }
  }

  /** Where a Drone-bearer's drone is (its shots come from there; drawn over its shoulder by its gear, src/client/render/gear.ts). */
  static droneAt(p: Player): Vec3 {
    const a = (p.currentCF.angle * Math.PI) / 180;
    const { x, y, z } = FOES.drone.at;
    const k = p.radius / 0.25;
    const pos = p.currentCF.position;
    return new Vec3(pos.x + (x * Math.cos(a) - y * Math.sin(a)) * k, pos.y + (x * Math.sin(a) + y * Math.cos(a)) * k, z * k);
  }

  /** The Dashers' lines on the floor (src/client/render/vesuviusRenderer.ts). */
  lines(): { x: number; y: number; angle: number; length: number; width: number; k: number }[] {
    const out: { x: number; y: number; angle: number; length: number; width: number; k: number }[] = [];
    for (const [p, d] of this.dashes) {
      if (!p.isAlive || this.clock >= d.at) continue;
      out.push({ x: d.x, y: d.y, angle: d.angle, length: d.length + p.radius, width: (p.radius + 0.08) * 2, k: Math.min(1, (this.clock - d.from) / (d.at - d.from)) });
    }
    return out;
  }

  /** `p` was one of a Nest's bots (it fell, or its Orb is taken by another bot): forgotten, and whether it was. */
  dropBrood(p: Player): boolean {
    return this.brood.delete(p);
  }

  /** `p` was a Thief (it fell, or its Orb is taken by another bot): forgotten, and whether it was. */
  dropThief(p: Player): boolean {
    return this.thieves.delete(p);
  }

  /** Whether `p` is one of a Nest's bots up (they never hold the wave back: WavesRun.holding). */
  isBrood(p: Player): boolean {
    return this.brood.has(p);
  }

  /** A Leech's bite on the player: its share of his whole health, with its wave's power. */
  bite(p: Player): number {
    return FOES.leech.bite * (this.power.get(p) ?? 1) ** 0.5;
  }

  /** How many of `kind` are up. */
  up(kind: FoeKind): number {
    let n = 0;
    for (const p of this.clocks.keys()) if (p.foe === kind && p.isAlive) n++;
    return n;
  }

  update(fight: boolean): void {
    const { game, me } = this.host;
    this.clock += TICK;
    for (const [p, clock] of [...this.clocks]) {
      // (gone, or its Orb taken by another enemy since)
      if (!p.foe || !p.isAlive) {
        if (!p.isAlive || !p.foe) {
          this.clocks.delete(p);
          this.homes.delete(p);
          this.broods.delete(p);
          this.power.delete(p);
          this.stuck.delete(p);
          if (this.dashes.delete(p)) {
            const b = this.host.bot(p);
            if (b) b.still = false;
          }
          this.popped.delete(p);
          p.clinging = false;
          p.countdown = 0;
        }
        continue;
      }
      const pos = p.currentCF.position;
      if (p.foe === 'bubble') {
        // Broken: it pops, and waits longer than the player's shield before it comes back
        if (!this.popped.has(p) && p.barrier <= 1e-4) {
          this.popped.add(p);
          p.barrierWait = FOES.bubble.back;
          this.host.pop(pos.clone());
        } else if (this.popped.has(p) && p.barrier >= p.barrierMax - 1e-4) this.popped.delete(p);
        continue;
      }
      if (p.foe === 'dasher') {
        this.dasher(p, clock, fight);
        continue;
      }
      if (p.foe === 'drone') {
        const left = clock - TICK;
        if (left > 0 || !fight || !me.isAlive || p.frozenLeft > 0) {
          this.clocks.set(p, Math.max(0, left));
          continue;
        }
        this.clocks.set(p, 0.2);
        const from = WaveFoes.droneAt(p);
        const to = me.currentCF.position;
        if (Math.hypot(to.x - from.x, to.y - from.y) > FOES.drone.range) continue;
        if (game.map.rayTest(new Vec3(from.x, from.y, 0.3), new Vec3(to.x, to.y, 0.3), new Vec3())) continue;
        this.clocks.set(p, FOES.drone.every / (this.power.get(p) ?? 1) ** 0.3);
        this.droneShot(p, from);
        continue;
      }
      if (p.foe === 'thief') {
        this.thief(p);
        continue;
      }
      if (p.foe === 'guard') {
        // The shield turns toward the player, slower than the aim
        if (!me.isAlive) continue;
        const want = angleFromDir(me.currentCF.position.sub(pos));
        const off = ((want - p.guardAngle + 540) % 360) - 180;
        const step = FOES.guard.turn * TICK;
        p.guardAngle = ((p.guardAngle + Math.max(-step, Math.min(step, off)) + 540) % 360) - 180;
        continue;
      }
      if (p.foe === 'leech') {
        this.leech(p);
        continue;
      }
      if (p.foe === 'nest') {
        // It stays where it came in
        let home = this.homes.get(p);
        if (!home) this.homes.set(p, (home = pos.clone()));
        pos.x = home.x;
        pos.y = home.y;
        p.lastCF.position.copy(pos);
        p.currentCF.vel.set(0, 0, 0);
      }
      const left = clock - TICK;
      if (left > 0 || !fight) {
        this.clocks.set(p, Math.max(0, left));
        continue;
      }
      if (p.foe === 'healer') {
        // The wave: only when someone around it is hurt (else it waits), every enemy in its reach and in sight, itself too
        const around = game.players.filter(
          (o): o is Player =>
            !!o && o.isAlive && o.teamID === PLAYER_TEAM_RED && o.currentCF.position.sub(pos).length() <= FOES.healer.range && (o === p || !game.map.rayTest(pos.clone(), o.currentCF.position.clone(), new Vec3())),
        );
        if (!around.some((o) => o.life < 1)) continue;
        const power = this.power.get(p) ?? 1;
        this.clocks.set(p, FOES.healer.every / power ** 0.3);
        // (an ordinary enemy's share of its life: a big one, an elite or a boss, gains less of its bar)
        for (const o of around) o.life = Math.min(1, o.life + (FOES.healer.heal * power ** 0.5) / Math.max(1, o.lifeMax));
        this.host.healWave(pos.clone(), FOES.healer.range);
        continue;
      }
      // The Nest: a bot now and then while the player is near, some of them up at most
      this.clocks.set(p, FOES.nest.every / (this.power.get(p) ?? 1) ** 0.5);
      if (!me.isAlive || me.currentCF.position.sub(pos).length() > FOES.nest.range) continue;
      const brood = (this.broods.get(p) ?? []).filter((b) => b.isAlive && !b.foe && b.teamID === PLAYER_TEAM_RED);
      this.broods.set(p, brood);
      const most = FOES.nest.most + Math.round(2 * (this.power.get(p) ?? 1) - 2);
      if (brood.length >= most) continue;
      const a = Math.random() * Math.PI * 2;
      const d = p.radius + 0.4;
      let at = new Vec3(pos.x + Math.cos(a) * d, pos.y + Math.sin(a) * d, 0);
      if (!game.map.cellAt(Math.floor(at.x), Math.floor(at.y))?.passable) at = new Vec3(pos.x, pos.y - d, 0);
      const bot = this.host.spawn(at);
      if (bot) {
        brood.push(bot);
        this.brood.add(bot);
      }
    }
  }

  /** A drone's bullet at the player: a little off, maybe a miss; stopped by the walls. */
  private droneShot(p: Player, from: Vec3): void {
    const { game, me } = this.host;
    const to = me.currentCF.position;
    const off = ((Math.random() * 2 - 1) * FOES.drone.spread * Math.PI) / 180;
    const a = Math.atan2(to.y - from.y, to.x - from.x) + off;
    const reach = FOES.drone.range + 2;
    const start = new Vec3(from.x, from.y, 0.3);
    const end = new Vec3(from.x + Math.cos(a) * reach, from.y + Math.sin(a) * reach, 0.3);
    game.map.rayTest(start.clone(), end, new Vec3());
    // (the player on the way: where the bullet passes nearest him)
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((to.x - start.x) * dx + (to.y - start.y) * dy) / len2));
    const hit = Math.hypot(start.x + dx * t - to.x, start.y + dy * t - to.y) <= me.radius;
    const stop = hit ? new Vec3(start.x + dx * t, start.y + dy * t, 0.3) : end;
    game.events.push({ type: 'shoot', playerID: p.playerID, weaponID: WEAPON_SMG, nuzzleID: 0, p1: new Vec3(from.x, from.y, from.z), p2: stop, normal: new Vec3(-Math.cos(a), -Math.sin(a), 0), hitPlayerID: hit ? me.playerID : -1 });
    if (hit) me.hitSV(WEAPON_SMG, p, FOES.drone.damage);
  }

  /** A Dasher: now and then it stops, shows its way, dashes along it and rests a moment. */
  private dasher(p: Player, clock: number, fight: boolean): void {
    const { game, me } = this.host;
    const D = FOES.dasher;
    const pos = p.currentCF.position;
    const d = this.dashes.get(p);
    const bot = this.host.bot(p);
    if (!d) {
      const left = clock - TICK;
      if (left > 0 || !fight || !me.isAlive || p.frozenLeft > 0) {
        this.clocks.set(p, Math.max(0, left));
        return;
      }
      this.clocks.set(p, 0.25);
      const to = me.currentCF.position;
      const gap = Math.hypot(to.x - pos.x, to.y - pos.y);
      if (gap < D.least || gap > D.range) return;
      if (game.map.rayTest(new Vec3(pos.x, pos.y, 0.3), new Vec3(to.x, to.y, 0.3), new Vec3())) return;
      const angle = Math.atan2(to.y - pos.y, to.x - pos.x);
      const end = new Vec3(pos.x + Math.cos(angle) * D.length, pos.y + Math.sin(angle) * D.length, 0.3);
      game.map.rayTest(new Vec3(pos.x, pos.y, 0.3), end, new Vec3());
      const length = Math.hypot(end.x - pos.x, end.y - pos.y) - p.radius - 0.05;
      if (length < D.least) return;
      this.dashes.set(p, { from: this.clock, at: this.clock + D.windup, angle, length, gone: 0, x: pos.x, y: pos.y, hit: false, restUntil: 0 });
      if (bot) bot.still = true;
      return;
    }
    const hold = () => {
      pos.x = d.x + Math.cos(d.angle) * d.gone;
      pos.y = d.y + Math.sin(d.angle) * d.gone;
      p.currentCF.vel.set(0, 0, 0);
    };
    hold();
    if (d.restUntil) {
      if (this.clock < d.restUntil) return;
      this.dashes.delete(p);
      if (bot) bot.still = false;
      this.clocks.set(p, D.every / (this.power.get(p) ?? 1) ** 0.3);
      return;
    }
    // (frozen: the run waits)
    if (this.clock < d.at || p.frozenLeft > 0) return;
    d.gone = Math.min(d.length, d.gone + D.run * TICK);
    hold();
    const at = me.currentCF.position;
    if (!d.hit && me.isAlive && Math.hypot(at.x - pos.x, at.y - pos.y) < p.radius + me.radius + 0.05) {
      d.hit = true;
      me.currentCF.vel.x += Math.cos(d.angle) * D.push;
      me.currentCF.vel.y += Math.sin(d.angle) * D.push;
      me.hitSV(WEAPON_KNIVES, p, D.damage);
    }
    if (d.gone >= d.length) d.restUntil = this.clock + D.rest;
  }

  /** A Thief: it comes until the player sees it, runs from him, and is gone with its crate when its time is up. */
  private thief(p: Player): void {
    const { game, me } = this.host;
    const T = FOES.thief;
    let left = this.thieves.get(p);
    // (its time waits while the player is down)
    if (left === undefined || !me.isAlive) return;
    if (left < 0) {
      left = Math.min(0, left + TICK);
      const at = p.currentCF.position;
      const to = me.currentCF.position;
      const seen =
        Math.hypot(to.x - at.x, to.y - at.y) <= T.seen && this.host.onScreen(at) && !game.map.rayTest(new Vec3(at.x, at.y, 0.3), new Vec3(to.x, to.y, 0.3), new Vec3());
      if (seen || left >= 0) {
        left = T.stay;
        const bot = this.host.bot(p);
        if (bot) bot.flee = me;
        this.host.thiefSeen(p, T.stay);
      }
      this.thieves.set(p, left);
      return;
    }
    left -= TICK;
    this.thieves.set(p, left);
    p.countdown = Math.max(0.01, left);
    if (left > 0) return;
    p.countdown = 0;
    this.thieves.delete(p);
    this.host.thiefGone(p);
  }

  /** A Leech: running at the player; touching him, stuck there (immune), and off when its fuse runs out. */
  private leech(p: Player): void {
    const { me } = this.host;
    const L = FOES.leech;
    let s = this.stuck.get(p);
    if (!s) {
      if (!me.isAlive) return;
      const to = me.currentCF.position.sub(p.currentCF.position);
      const gap = Math.hypot(to.x, to.y);
      if (gap > me.radius + p.radius + L.reach) return;
      // Stuck: on the side it came from, touching him; nothing hurts it now
      const k = (me.radius + p.radius * 0.7) / Math.max(0.01, gap);
      s = { dx: -to.x * k, dy: -to.y * k, fuse: L.fuse };
      this.stuck.set(p, s);
      p.clinging = true;
      p.hurtOnlyBy = [];
      p.knockScale = 0;
    }
    // (the player gone: it drops off and goes)
    if (!me.isAlive) {
      this.host.burst(p);
      return;
    }
    const at = me.currentCF.position;
    p.currentCF.position.set(at.x + s.dx, at.y + s.dy, p.currentCF.position.z);
    p.lastCF.position.copy(p.currentCF.position);
    p.currentCF.vel.copy(me.currentCF.vel);
    if (p.frozenLeft <= 0) s.fuse -= TICK;
    p.countdown = Math.max(0.01, s.fuse);
    if (s.fuse > 0) return;
    p.countdown = 0;
    this.stuck.delete(p);
    p.clinging = false;
    this.host.burst(p);
  }

  /** Forget them all (the run's end, a jump of waves). */
  clear(): void {
    this.clocks.clear();
    this.homes.clear();
    this.broods.clear();
    this.power.clear();
    this.brood.clear();
    for (const p of this.stuck.keys()) p.clinging = false;
    this.stuck.clear();
    for (const p of this.dashes.keys()) {
      const b = this.host.bot(p);
      if (b) b.still = false;
    }
    this.dashes.clear();
    this.popped.clear();
    for (const p of this.thieves.keys()) p.countdown = 0;
    this.thieves.clear();
  }
}
