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
import { PLAYER_TEAM_RED, TICK } from '../sim/constants';
import type { Game } from '../sim/game';
import { angleFromDir } from '../sim/helpers';
import type { FoeKind, Player, SkinInfo } from '../sim/player';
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
  nest: { from: 27, life: 25, radius: 0.45, every: 3.2, first: 1.5, most: 4, range: 15 },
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
  const open = (['guard', 'healer', 'leech', 'nest'] as const).filter((f) => n >= FOES[f].from);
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

/** Their colours, in place of the red team's (Player.teamTint): the Shield-bearer a steel grey (Erick: "lembrando metal"). */
export const FOE_TINT: Record<FoeKind, Omit<SkinInfo, 'skin'>> = {
  guard: { redDecal: [0.66, 0.69, 0.74], greenDecal: [0.36, 0.38, 0.42], blueDecal: [0.16, 0.17, 0.2] },
  healer: { redDecal: [0.93, 0.97, 0.93], greenDecal: [0.18, 0.62, 0.3], blueDecal: [0.08, 0.32, 0.14] },
  leech: { redDecal: [1, 0.84, 0.05], greenDecal: [0.08, 0.07, 0.05], blueDecal: [1, 0.35, 0.05] },
  nest: { redDecal: [0.38, 0.1, 0.44], greenDecal: [0.17, 0.04, 0.21], blueDecal: [0.9, 0.3, 0.85] },
};

/** Their Orbs (one each, so they read the same every time). */
export const FOE_SKIN: Record<FoeKind, string> = { guard: 'skin21', healer: 'skin02', nest: 'skin09', leech: 'skin02' };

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

  constructor(private readonly host: FoesHost) {}

  /** `p` just spawned as `kind` (its look and numbers set by the run). */
  join(p: Player, kind: FoeKind, power: number): void {
    this.power.set(p, power);
    this.clocks.set(p, kind === 'nest' ? FOES.nest.first : FOES.healer.every * Math.random());
    this.homes.delete(p);
    this.broods.set(p, []);
    this.stuck.delete(p);
    if (kind === 'guard') p.guardAngle = p.currentCF.angle;
  }

  /** `p` was one of a Nest's bots (it fell, or its Orb is taken by another bot): forgotten, and whether it was. */
  dropBrood(p: Player): boolean {
    return this.brood.delete(p);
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
    for (const [p, clock] of [...this.clocks]) {
      // (gone, or its Orb taken by another enemy since)
      if (!p.foe || !p.isAlive) {
        if (!p.isAlive || !p.foe) {
          this.clocks.delete(p);
          this.homes.delete(p);
          this.broods.delete(p);
          this.power.delete(p);
          this.stuck.delete(p);
          p.clinging = false;
          p.countdown = 0;
        }
        continue;
      }
      const pos = p.currentCF.position;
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
  }
}
