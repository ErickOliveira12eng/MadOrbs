// The Waves' special enemies (Erick, 20/12/2026: "pode começar pelo Escudeiro, Curandeiro e Ninho"), past the demo's
// waves only: each changes what the player does about it, not only how much it takes.
//
// - The Shield-bearer (`guard`): a steel-grey Orb with a curved shield in front that turns slower than it aims
//   (FOES.guard.turn): bullets from the front mostly stop there (Player.guardBlock, Player.hitSV); go round it, or throw
//   a grenade (explosions, fire and knives go through).
// - The Healer (`healer`): a white and green Orb with a green cross over it, keeping its distance; now and then it
//   heals the most hurt enemy near it in sight, a green beam between them. Bring it down first.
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
  /** Every `every` seconds, `heal` of an ordinary enemy's life to the most hurt one within `range` in sight; `most` at once. */
  healer: { from: 24, share: 0.05, most: 2, every: 0.7, heal: 0.22, range: 5, life: 1.3, beam: 0.35 },
  /** In this share of the waves from `from` (never a boss's), one: `life` ordinary enemies, a bot every `every` s, `most` of them up. */
  nest: { from: 27, chance: 0.45, life: 9, radius: 0.45, every: 3.2, first: 1.5, most: 4, range: 15 },
} as const;

/** Their colours, in place of the red team's (Player.teamTint): the Shield-bearer a steel grey (Erick: "lembrando metal"). */
export const FOE_TINT: Record<FoeKind, Omit<SkinInfo, 'skin'>> = {
  guard: { redDecal: [0.66, 0.69, 0.74], greenDecal: [0.36, 0.38, 0.42], blueDecal: [0.16, 0.17, 0.2] },
  healer: { redDecal: [0.93, 0.97, 0.93], greenDecal: [0.18, 0.62, 0.3], blueDecal: [0.08, 0.32, 0.14] },
  nest: { redDecal: [0.38, 0.1, 0.44], greenDecal: [0.17, 0.04, 0.21], blueDecal: [0.9, 0.3, 0.85] },
};

/** Their Orbs (one each, so they read the same every time). */
export const FOE_SKIN: Record<FoeKind, string> = { guard: 'skin21', healer: 'skin02', nest: 'skin09' };

/** An ordinary bot of `wave` turned into one of them, maybe (the Nest has its own slot: WaveFoes.nestSlot). */
export function rollFoe(wave: number, healers: number): FoeKind | null {
  const r = Math.random();
  if (wave >= FOES.guard.from && r < FOES.guard.share) return 'guard';
  if (wave >= FOES.healer.from && healers < FOES.healer.most && r >= FOES.guard.share && r < FOES.guard.share + FOES.healer.share) return 'healer';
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
}

/** The healers' beams as drawn (WavesRenderer.healBeams). */
export interface HealBeam {
  from: Player;
  to: Player;
  left: number;
}

export class WaveFoes {
  readonly beams: HealBeam[] = [];
  private readonly clocks = new Map<Player, number>();
  private readonly homes = new Map<Player, Vec3>();
  private readonly broods = new Map<Player, Player[]>();

  constructor(private readonly host: FoesHost) {}

  /** `p` just spawned as `kind` (its look and numbers set by the run). */
  join(p: Player, kind: FoeKind): void {
    this.clocks.set(p, kind === 'nest' ? FOES.nest.first : FOES.healer.every * Math.random());
    this.homes.delete(p);
    this.broods.set(p, []);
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
    for (const b of this.beams) b.left -= TICK;
    for (let i = this.beams.length - 1; i >= 0; i--) if (this.beams[i].left <= 0 || !this.beams[i].from.isAlive) this.beams.splice(i, 1);
    for (const [p, clock] of [...this.clocks]) {
      // (gone, or its Orb taken by another enemy since)
      if (!p.foe || !p.isAlive) {
        if (!p.isAlive || !p.foe) {
          this.clocks.delete(p);
          this.homes.delete(p);
          this.broods.delete(p);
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
        this.clocks.set(p, FOES.healer.every);
        let best: Player | null = null;
        for (const o of game.players) {
          if (!o || o === p || !o.isAlive || o.teamID !== PLAYER_TEAM_RED || o.life >= 1) continue;
          if (o.currentCF.position.sub(pos).length() > FOES.healer.range) continue;
          if (best && o.life >= best.life) continue;
          if (game.map.rayTest(pos.clone(), o.currentCF.position.clone(), new Vec3())) continue;
          best = o;
        }
        if (!best) continue;
        // (an ordinary enemy's share of its life: a big one, an elite or a boss, gains less of its bar)
        best.life = Math.min(1, best.life + FOES.healer.heal / Math.max(1, best.lifeMax));
        this.beams.push({ from: p, to: best, left: FOES.healer.beam });
        continue;
      }
      // The Nest: a bot now and then while the player is near, some of them up at most
      this.clocks.set(p, FOES.nest.every);
      if (!me.isAlive || me.currentCF.position.sub(pos).length() > FOES.nest.range) continue;
      const brood = (this.broods.get(p) ?? []).filter((b) => b.isAlive && !b.foe && b.teamID === PLAYER_TEAM_RED);
      this.broods.set(p, brood);
      if (brood.length >= FOES.nest.most) continue;
      const a = Math.random() * Math.PI * 2;
      const d = p.radius + 0.4;
      let at = new Vec3(pos.x + Math.cos(a) * d, pos.y + Math.sin(a) * d, 0);
      if (!game.map.cellAt(Math.floor(at.x), Math.floor(at.y))?.passable) at = new Vec3(pos.x, pos.y - d, 0);
      const bot = this.host.spawn(at);
      if (bot) brood.push(bot);
    }
  }

  /** Forget them all (the run's end, a jump of waves). */
  clear(): void {
    this.clocks.clear();
    this.homes.clear();
    this.broods.clear();
    this.beams.length = 0;
  }
}
