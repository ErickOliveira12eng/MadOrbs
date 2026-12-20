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
  /** From this wave (past the demo's 20), this share of the wave's ordinary bots; turns this many degrees a second. */
  guard: { from: 21, share: 0.08, block: 0.85, turn: 95, speed: 0.85, life: 1.8 },
  /** Every `every` seconds (one of them hurt near it), a wave: `heal` of an ordinary enemy's life to each within `range` in sight; `most` at once. */
  healer: { from: 24, share: 0.05, most: 2, every: 2.4, heal: 0.4, range: 4.5, life: 1.3 },
  /** In this share of the waves from `from` (never a boss's), one: `life` ordinary enemies, a bot every `every` s, `most` of them up. */
  /**
   * From `from`, this share of the ordinary bots, `most` up at once; `speed` (the bots' 0.7, the player's 1), `life`;
   * it sticks within `reach` of touching, and `fuse` seconds later takes `bite` of the player's whole health.
   */
  leech: { from: 33, share: 0.05, most: 3, speed: 1.8, life: 0.45, radius: 0.22, reach: 0.12, fuse: 1.6, bite: 0.22, blast: 1.2 },
  /** In this share of the waves from `from` (never a boss's), one: `life` ordinary enemies, a bot every `every` s, `most` of them up, `brood` in all. */
  nest: { from: 27, chance: 0.45, life: 9, radius: 0.45, every: 3.2, first: 1.5, most: 4, brood: 12, range: 15 },
} as const;

/** Their colours, in place of the red team's (Player.teamTint): the Shield-bearer a steel grey (Erick: "lembrando metal"). */
export const FOE_TINT: Record<FoeKind, Omit<SkinInfo, 'skin'>> = {
  guard: { redDecal: [0.66, 0.69, 0.74], greenDecal: [0.36, 0.38, 0.42], blueDecal: [0.16, 0.17, 0.2] },
  healer: { redDecal: [0.93, 0.97, 0.93], greenDecal: [0.18, 0.62, 0.3], blueDecal: [0.08, 0.32, 0.14] },
  leech: { redDecal: [1, 0.84, 0.05], greenDecal: [0.08, 0.07, 0.05], blueDecal: [1, 0.35, 0.05] },
  nest: { redDecal: [0.38, 0.1, 0.44], greenDecal: [0.17, 0.04, 0.21], blueDecal: [0.9, 0.3, 0.85] },
};

/** Their Orbs (one each, so they read the same every time). */
export const FOE_SKIN: Record<FoeKind, string> = { guard: 'skin21', healer: 'skin02', nest: 'skin09', leech: 'skin02' };

/** An ordinary bot of `wave` turned into one of them, maybe (the Nest has its own slot: WaveFoes.nestSlot). */
export function rollFoe(wave: number, up: (kind: FoeKind) => number): FoeKind | null {
  let r = Math.random();
  if ((r -= FOES.guard.share) < 0) return wave >= FOES.guard.from ? 'guard' : null;
  if ((r -= FOES.healer.share) < 0) return wave >= FOES.healer.from && up('healer') < FOES.healer.most ? 'healer' : null;
  if ((r -= FOES.leech.share) < 0) return wave >= FOES.leech.from && up('leech') < FOES.leech.most ? 'leech' : null;
  return null;
}

/** Whether `wave` has a Nest (never a boss's wave). */
export function rollNest(wave: number, boss: boolean): boolean {
  return !boss && wave >= FOES.nest.from && Math.random() < FOES.nest.chance;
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
  /** How many bots each Nest let out (FOES.nest.brood in all). */
  private readonly hatched = new Map<Player, number>();
  /** The Leeches stuck on the player: where on him, the fuse left. */
  private readonly stuck = new Map<Player, { dx: number; dy: number; fuse: number }>();

  constructor(private readonly host: FoesHost) {}

  /** `p` just spawned as `kind` (its look and numbers set by the run). */
  join(p: Player, kind: FoeKind): void {
    this.clocks.set(p, kind === 'nest' ? FOES.nest.first : FOES.healer.every * Math.random());
    this.homes.delete(p);
    this.broods.set(p, []);
    this.hatched.set(p, 0);
    this.stuck.delete(p);
    if (kind === 'guard') p.guardAngle = p.currentCF.angle;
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
          this.hatched.delete(p);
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
        this.clocks.set(p, FOES.healer.every);
        // (an ordinary enemy's share of its life: a big one, an elite or a boss, gains less of its bar)
        for (const o of around) o.life = Math.min(1, o.life + FOES.healer.heal / Math.max(1, o.lifeMax));
        this.host.healWave(pos.clone(), FOES.healer.range);
        continue;
      }
      // The Nest: a bot now and then while the player is near, some of them up at most
      this.clocks.set(p, FOES.nest.every);
      if (!me.isAlive || me.currentCF.position.sub(pos).length() > FOES.nest.range) continue;
      const brood = (this.broods.get(p) ?? []).filter((b) => b.isAlive && !b.foe && b.teamID === PLAYER_TEAM_RED);
      this.broods.set(p, brood);
      const hatched = this.hatched.get(p) ?? 0;
      if (brood.length >= FOES.nest.most || hatched >= FOES.nest.brood) continue;
      const a = Math.random() * Math.PI * 2;
      const d = p.radius + 0.4;
      let at = new Vec3(pos.x + Math.cos(a) * d, pos.y + Math.sin(a) * d, 0);
      if (!game.map.cellAt(Math.floor(at.x), Math.floor(at.y))?.passable) at = new Vec3(pos.x, pos.y - d, 0);
      const bot = this.host.spawn(at);
      if (bot) {
        brood.push(bot);
        this.hatched.set(p, hatched + 1);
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
    this.hatched.clear();
    for (const p of this.stuck.keys()) p.clinging = false;
    this.stuck.clear();
  }
}
