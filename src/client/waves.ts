// The waves mode: alone (blue) against waves of bots (red) that grow and get better without end;
// between waves a short break, and crates (src/sim/crate.ts) that drop power-ups when broken, some of
// them for the rest of the run. Three lives; the result is the wave reached (a record in this browser).
// The run itself is src/client/wavesRun.ts; what lasts between runs (Cores, the Workshop's upgrades,
// milestones, checkpoints) is src/client/wavesProgress.ts.
import {
  WEAPON_BAZOOKA,
  WEAPON_CHAIN_GUN,
  WEAPON_DUAL_MACHINE_GUN,
  WEAPON_FLAME_THROWER,
  WEAPON_PHOTON_RIFLE,
  WEAPON_SHOTGUN,
  WEAPON_SMG,
  WEAPON_SNIPER,
} from '../sim/constants';
import type { SkinInfo } from '../sim/player';

/** The map of the first version (chosen by Erick from tools/debug/map-gallery.ts). */
export const WAVES_MAP = 'CTF-Invaders';

export const WAVES = {
  /**
   * Orbs in the game at most: every bot of the wave comes, past the original's 32 (offline nothing
   * needs it; tested by Erick up to 256, 12/10/2026). Online stays at 32 (MAX_PLAYER).
   */
  maxOrbs: 256,
  /**
   * Where a wave's enemies come in (Erick, 06/12/2026: the walk from the map's far edge left the start empty): this many
   * cells around the player, off the screen (WavesRun.hordeSpawn; the Horde's own HORDE.ring); the boss at the edge still.
   */
  ring: [9, 13] as [number, number],
  /** Player slots the ordinary bots leave free, for the bosses (WavesRun.spawnBot): a late crowd can fill the rest. */
  bossRoom: 8,
  /** Lives: spawns at the start and after each death. */
  lives: 3,
  /**
   * The most lives a run holds (the one being played counted: the hearts on top). The crates' extra life stops there
   * (Erick, 19/10/2026: they piled up); the Workshop's starting lives go up to it.
   */
  maxLives: 5,
  /** The extra-life crate drops only below this many lives, the one being played counted (13/12/2026, Erick). */
  extraLifeBelow: 3,
  /**
   * The ranking's time (WavesRun.reachedAt): each death before the best wave adds this many seconds to it (Erick,
   * 23/10/2026: the ranking by time, dying must cost). A wave lasts 30 to 50 s up to wave 20 (a run there takes 13 to
   * 15 min, tools/waves-sim.ts --times): a death costs about a wave, more than playing it carefully saves.
   */
  deathPenalty: 30,
  /** Share of the damage the player takes: the bots hit a quarter as hard as elsewhere. */
  playerDamage: 0.25,
  /**
   * The bots come in one each waveSpec.spawnGap (0.25 s at the least), or faster when many are left: all those left come
   * within `spawnWithin` of the wave's time (Erick, 02/11/2026: on wave 114, 411 left and hardly any on the screen; at 4
   * a second a wave of 267 bots in 60 s never came in whole, and those left over piled up), several in a tick if need be.
   */
  spawnWithin: 0.5,
  /**
   * The share of the player's damage bonuses (the Workshop's and the crates' damage, fury, berserker) his grenades get
   * (Player.grenadeBonus; Erick, 19/10/2026: with all of them a grenade killed wave 20 bots at a blow up to a block
   * away). With the Workshop's damage at the top, one at the bot's feet kills up to wave 18, a step off up to 12 (were
   * 30 and 22). And no critical hits for grenades and molotovs (Game.radiusHit).
   */
  grenadeBonus: 0.5,
  /**
   * Life packs: what one gives back (half elsewhere) and the chance a fallen bot drops one (always
   * elsewhere; the boss always does). 7% since 19/10/2026 (Erick, a test: a fifth of the 35% it was, the life comes
   * from the crates instead, more often when the player is hurt: lowLife). Grenades: none from the fallen, only the
   * crates' (they dropped one at this same chance). 5% since 13/12/2026 (Erick: the Vampire is in the Workshop now).
   */
  lifePackHeal: 0.25,
  lifePackChance: 0.05,
  /**
   * The chance a fallen bot drops its weapon: the life pack's (01/11/2026, Erick: the floor filled with weapons; it was
   * always, as in the original). The boss still always drops its own.
   */
  weaponDropChance: 0.07,
  /**
   * The crates for a hurt player: below `below` of his life, the life power-up's weight (POWERS) grows, up to `most`
   * times at none (with half the life ~22% of the crates give life, with a quarter ~41%, near none ~53%). And the
   * fallen's life packs (Erick, 29/11/2026: a little more when hurt): the chance times up to `drops` at none (7% at half
   * the life, 14% at a quarter, 21% near none).
   */
  lowLife: { below: 0.5, most: 4, drops: 3 },
  /** The bots' speed (they hunt the player down: a little slower, so there is room to run). */
  botSpeed: 0.7,
  /** The player's weapons, the same at each spawn (better ones come from the crates). */
  primary: WEAPON_SMG,
  /** Seconds before the player is back after a death (by itself: no click needed). */
  respawnSeconds: 5,
  /** Seconds before the first wave (the break after each one: the rhythm's, RHYTHM and breakAfter; it was 9 s, then 5 until
   *  06/12/2026, Erick: the start shouldn't wait). */
  firstBreak: 2,
  /** Crates on the map: new ones at each break, one more now and then during a wave, at most so many. */
  // (`life`: a plain crate's, in weapon damage times the player's damage bonus; the sim's CRATE_LIFE 0.6, fixed, until
  // 20/11/2026, Erick: far too weak)
  // (the crates' lives a quarter lower on 29/11/2026, Erick: too strong; common 1.5, gold 6, metal 40 before)
  crates: { perBreak: 3, every: 20, max: 6, life: 1.1 },
  /** Seconds a power-up waits on the floor, and how long the timed ones last. */
  powerOnFloor: 30,
  powerSeconds: 15,
  /**
   * A boss every so many waves: its size against the walls (drawn and hit bigger: bossStrength), the share of the
   * damage it takes (before the wave's toughness), its weapon, its aim's error and its weapon's spread (times a bot's).
   * Since 19/10/2026 (Erick: with the photon rifle, the last weapon of the wave, it was easy to hit and to dodge; it
   * must aim better than the rest and hit hard enough to make you run): the chain gun, long bursts that run hot and
   * stop, a window to hit back.
   */
  bossEvery: 10,
  /**
   * A boss wave's bots: this share of the wave's, up to wave `fullFrom`; from there all of them (Erick, 19/10/2026: on
   * wave 60 the boss didn't make up for some 40 bots less: 61 against 99 on wave 59).
   */
  bossWave: { share: 0.6, fullFrom: 30 },
  // (`early`: the bosses up to wave 20, 10 and 20, aim a little worse and spread more, Erick 04/11/2026: a new player got
  // stuck on them; the weapon of each one: BOSSES)
  // (`each`: some bosses' life and damage, times theirs; Erick, 23/12/2026. 40, the Bull: its charge is easy to step out
  // of and the player goes on hitting it, so more life, no more damage. The demo's two, from the real runs: new players, the
  // Workshop nearly empty, beat wave 10's in 6 of 19; wave 20's took fewer lives than the waves before it)
  boss: { radius: 0.45, damageScale: 0.22, aim: 0.3, spread: 0.35, life: 2.1, lifeEarly: 1.6, defence: 0.5, guard: { at30: 1.5, at40: 2, at50: 4, grow: 1.25 }, early: { until: 20, aim: 0.5, spread: 0.6 }, each: { 10: { life: 0.78, hit: 0.82 }, 20: { life: 1.2, hit: 1.05 }, 40: { life: 1.5, hit: 1 } } as Record<number, { life: number; hit: number }> },
  /** Bots that come with the boss and walk beside it. */
  escorts: 2,
  /**
   * The share of a wave's ordinary bots that come the nearest to the player (`stand`), the others stop a little farther
   * (Erick, 24/10/2026: some should come at you, the snipers keep away; until 23/12/2026 the others kept 5 cells off).
   */
  rushShare: 0.4,
  /**
   * How near the ordinary bots come (Erick, 23/12/2026: "they back off when I shoot, they have to come at me", and then
   * "until they can shoot me, not touching me or they'll all use the knife"): `rushShare` of them to `least` cells, the
   * others up to `more` farther; they shoot from there, and step back only while the player is within `back`. The
   * marksmen (the sniper, the photon rifle, the sharpshooter elites) keep their weapon's distance.
   */
  stand: { least: 2.4, more: 1.6, back: 1.8 },
  /**
   * Picking whom to shoot, the player's Shadow and risen ones count this many times farther than they are
   * (BotController.huntBias; Erick, 01/11/2026: a little more on the player, not ignoring them).
   */
  huntBias: 1.8,
  /** Seconds a grenade or molotov stops the player's gun (Player.throwPause; 1 s elsewhere, the original). */
  throwPause: 0.25,
  /**
   * The fire (the molotov's, the lava bombs'): the player takes `player` of its damage, the enemies `enemy` (Erick,
   * 17/12/2026: a friend kept dying to it; Player.fireTaken).
   */
  fire: { player: 0.5, enemy: 0.75 },
  /**
   * How much a bullet's hit pushes the enemies back (Player.knockScale; 1 the original's push): Erick, 22/12/2026, with the
   * tougher enemies taking more bullets each, the push of every hit added up and threw them back too much. The
   * Shield-bearer and the bosses none (they never back off).
   */
  knock: 0.6,
  /**
   * How often the bots throw their molotov, times the original's chance: `least` at wave 1, back to all of it at
   * wave `full` (Erick, 17/12/2026: much less in the first waves; BotController.molotovRate, molotovRate below).
   */
  molotov: { least: 0.15, full: 50 },
  /** The same for the bots that hit from afar (the sniper, the photon rifle, the bazooka) and the boss: the player nearly always. */
  huntBiasFar: 4,
  /**
   * The nuke bot (Erick, 01/11/2026): from wave `from` on, some bots of a wave (nukeBots: one, one more every `every`
   * waves; spread over the wave, Erick 02/11/2026: they came together among its first 12: the first at `spread[0]` of
   * its bots, the last at `spread[1]`, the others between, each moved by up to half of `jitter`) run at `speed` (the bots walk at botSpeed, the player at 1) straight at
   * the player with the Nuke Bot secondary on its Orb (the original drops it on the floor; this one keeps it), in a
   * fiery tint, as tough as the wave's boss times `life` (the same day: a strong player shot it down before it came
   * near; it is there to make him run). Within `arm` cells of the player, in sight, it arms: it slows to `slow`, the
   * siren sounds every `beep` seconds, the seconds left show over its head and its reach on the floor, and after `fuse`
   * seconds it blows up there: `radius` cells (3.5 until the same day: Erick, a little more). The player in it loses
   * `share` of his whole health, the life bar and the energy shield both full (the shield first), whatever his defence
   * (Player.blastSV; Erick, 02/11/2026: it was `damage` of a bar before his defence, shield and bigger bar, and a run at
   * wave 51 lost nothing: the defence took 62% to 98% of it and the shield the rest; 0.6 until the same evening, Erick:
   * a little more); his Shadow and his risen lose `damage` of a bar before theirs. In the reach of an armed one (in its
   * sight) the player moves at `drag` of his speed, the dash's burst left whole (Erick, 02/11/2026: once the Orbs no
   * longer stuck together, it should still be hard to get away). Killed before that, it doesn't. The blast takes the bot with it (no kill for anyone).
   */
  nuke: { from: 51, every: 25, spread: [0.03, 0.75], jitter: 0.08, speed: 1.8, slow: 0.35, life: 1, arm: 2.5, fuse: 3, beep: 1, radius: 4.5, share: 0.7, damage: 0.7, drag: 0.425 },
};

/**
 * The chasers (the nuke bots before they arm, the Kamikazes) follow a share of the player's speed bonus (Erick,
 * 20/11/2026: with every speed bonus, nothing ever caught him; subtly, so a faster player still feels faster): at
 * `share` 0.5, against the fastest player (x2) the nuke bot goes 2.7 and not 1.8, a kamikaze 2.25 and not 1.5; they
 * still gain on him, but at a third of the rate (a nuke bot) or half (a kamikaze) of an unboosted player's.
 */
export const CHASE_FOLLOW = 0.5;

/**
 * The first waves, easier (Erick, 15/10/2026: everybody who starts playing should get through them): on wave 1 the
 * bots hit half as hard (hit) and take 20% more damage (take), back to the curve step by step by wave `until`
 * (wave 2: x0.63 and x1.15, 3: x0.75 and x1.1, 4: x0.88 and x1.05); from there on nothing changes.
 */
export const EASE = { until: 5, hit: 0.5, take: 1.2 };

/**
 * Every enemy of the waves (the ordinary bots, the elites, the boss, from wave 1) a little weaker, all in the same
 * proportion (Erick, 25/10/2026: about 25% easier, 0.87; the same day, still too hard: 0.78; 26/10/2026: 0.74): they
 * hit EASIER as hard and take 1/EASIER of the damage, so their strength (life × damage) is 0.74² = 0.55 of what it was on
 * 24/10. The bomb, the silver bullet and the shock wave still count in lives of an ordinary enemy of the wave.
 */
export const EASIER = 0.74;

/**
 * The early waves easier still (Erick, 26/10/2026): up to wave `full` the enemies hit `scale` as hard and take 1/scale
 * of the damage (strength ×0.85), back to the curve step by step by wave `until`.
 */
export const EARLY = { full: 10, until: 20, scale: 0.92 };

/** EARLY's factor on wave n: EARLY.scale up to EARLY.full, 1 from EARLY.until. */
const earlyScale = (n: number): number =>
  1 - (1 - EARLY.scale) * Math.max(0, Math.min(1, (EARLY.until - n) / (EARLY.until - EARLY.full)));

/**
 * From wave 12 the enemies a little stronger (a player's feedback, Erick, 10/12/2026: "from wave 12 on I'd make it a
 * bit harder"): up to `scale` times the life and the damage by wave `full`, from 1 on wave `from`, held after.
 */
export const LATER = { from: 12, full: 20, scale: 1.08 };

/**
 * The first waves a little easier again (Erick, 12/12/2026, from the Steam demo's first players: the first death came on
 * waves 4 to 6, and a third of them quit there after about 2 minutes): up to wave `full` the enemies hit `scale` as hard
 * and take 1/scale of the damage, back to the curve step by step by wave `until`. The wave 10 boss stays as it was.
 */
export const START = { full: 6, until: 9, scale: 0.9 };

/** START's factor on wave n. */
const startScale = (n: number): number => 1 - (1 - START.scale) * Math.max(0, Math.min(1, (START.until - n) / (START.until - START.full)));

/**
 * From wave 30 the enemies much tougher and somewhat stronger (Erick, 20/12/2026: "depois da onda 30 acho que tá muito
 * fraco, pode aumentar a def e vida deles; nas ondas avançadas quero deixar mais difícil no geral"): each wave past `from`
 * `life` more toughness (and `late` more again past `lateFrom`), and `hit` more damage. 22/12/2026, Erick: "um pouco mais
 * fácil, não volta": from 2%, 2% and 0.6%. Wave 50 ×1.3 and ×1.1, wave 70 ×1.6 and ×1.2, wave 100 ×2.5 and ×1.35 (were
 * ×1.4/×1.12, ×1.8/×1.24, ×2.8/×1.42). The Waves only (the rhythm), not the Vesuvius's reinforcements.
 */
export const DEEP = { from: 30, life: 0.015, lateFrom: 70, late: 0.015, hit: 0.005 };

/** DEEP's toughness and damage factors on wave n. */
export const deepLife = (n: number): number => 1 + DEEP.life * Math.max(0, n - DEEP.from) + DEEP.late * Math.max(0, n - DEEP.lateFrom);
const deepHit = (n: number): number => 1 + DEEP.hit * Math.max(0, n - DEEP.from);

/** LATER's factor on wave n. */
const laterScale = (n: number): number => 1 + (LATER.scale - 1) * Math.max(0, Math.min(1, (n - LATER.from) / (LATER.full - LATER.from)));

export interface WaveSpec {
  n: number;
  /** A boss wave (every WAVES.bossEvery). */
  boss: boolean;
  /** Bots in the wave (the boss not counted); they all come, a few each second. */
  total: number;
  /** Seconds between two bots joining. */
  spawnGap: number;
  /** Seconds the wave lasts: then the next one comes, even with enemies left (they stay). */
  seconds: number;
  skill: number;
  /** Share of the damage the bots take (they get tougher), and how hard they hit (×). */
  toughness: number;
  hitBoost: number;
  /** The bots' weapons, one at random each. */
  weapons: number[];
  /** The rhythm (RHYTHM): a peak wave, more enemies, a longer break after it. */
  peak: boolean;
  /** The crowd (CROWD): this many times the enemies, each with 1/crowd of the life and the damage (1 without the rhythm). */
  crowd: number;
}

/**
 * The rhythm of the waves (Erick, 16/11/2026: the nine waves before a boss were monotonous; "rhythm in all of them"):
 * shorter, denser waves, and every third one (not a boss's) a peak with more enemies and a longer break after it to
 * breathe. Enemies: `light` times the curve on the others, `peak` on the peaks (3.2 for every 3 against 3 before; before
 * wave `early`, `peakEarly`: nobody new should die on the first ones); the clock `seconds` (it was 30 + n up to 60); the
 * break after a wave (it was 9 s). The server's check of a run follows
 * (src/server/wavesCheck.ts: waveSpec, breakAfter).
 */
// (the breaks 7 and 12 s until 06/12/2026, Erick: less waiting, the most of it early: `early` up to wave RHYTHM.early; 5 and
// 9, 4 and 7 early, until 12/12/2026, Erick: still too much breathing between waves)
// (`calm`: wave 15, the first peak with a mini-boss too, keeps an ordinary wave's crowd and its longer break; Erick,
// 23/12/2026: the real players died twice as often on it as on 14)
export const RHYTHM = { every: 3, light: 0.9, peak: 1.4, peakEarly: 1.15, early: 10, calm: 15, seconds: { base: 30, step: 0.8, max: 54 }, rest: { light: 3, peak: 5, early: { light: 2, peak: 4 } } };

/**
 * The crowd (Erick, 06/12/2026, after reading on the genre: "the progression and the feeling of power have to come fast,
 * the start can't be slow"): every wave brings crowdOf(n) times the curve's enemies, each with 1/crowdOf(n) of the life
 * and of the damage (WavesRun.spawnBot), so as much to bring down and as much coming at the player, in more and weaker
 * pieces: more kills, more energy, more levels. `late` times from far on, `early` more on wave 1 fading by `fade` waves
 * (3 on wave 1, 2 on wave 10, 1.5 on 20, 1.3 on 40, 1.25 from about 60). The bosses, the mini-bosses, the nuke bots and the
 * boss's escorts are as they were. The Vesuvius's reinforcements go without it (waveSpec(n, false)).
 */
export const CROWD = { late: 1.25, early: 1.75, fade: 10 };
export const crowdOf = (n: number): number => CROWD.late + CROWD.early * Math.exp(-(n - 1) / CROWD.fade);

/**
 * A few more enemies from wave 15 on (Erick, 29/11/2026: subtle): none more on wave `from`, growing to `more` of them by
 * wave `until`, and that from there on (the Vesuvius's reinforcements, without the rhythm, left as they were).
 */
export const CROWD_MORE = { from: 14, until: 30, more: 0.1 };
const crowdMore = (n: number, rhythm: boolean): number => (rhythm ? 1 + CROWD_MORE.more * Math.max(0, Math.min(1, (n - CROWD_MORE.from) / (CROWD_MORE.until - CROWD_MORE.from))) : 1);

/** Seconds of the break after wave n (RHYTHM.rest; the first wave's own wait is WAVES.firstBreak). */
export function breakAfter(n: number): number {
  const rest = n < RHYTHM.early ? RHYTHM.rest.early : RHYTHM.rest;
  return waveSpec(n).peak ? rest.peak : rest.light;
}

/**
 * Wave n, with no last wave: every number grows without end, the ones that can't (the bots' skill)
 * close in on a ceiling. A gentle start and a steady climb (the first version was hard from the start
 * and too hard soon after; the Workshop's upgrades, src/client/wavesProgress.ts, now carry the player
 * further run after run). Bots: 2 + 0.9 n + n²/80 (3, 7 on wave 5, 12 on 10, 25 on 20, 40 on 30); their
 * skill 0.92 - 0.77 e^(-(n-1)/18) (0.15, 0.27, 0.42, 0.66 on 20). They take 1/(1 + 0.07 (n-1)) of the
 * damage (as if their life were ×1.6 on wave 10, ×2.3 on 20, ×3.7 on 40) and hit 1 + 0.04 (n-1) as hard
 * (×1.4, ×1.8, ×2.6; on top of WAVES.playerDamage): Erick, 12/10/2026, the gentler 0.035 and 0.015 went
 * unnoticed against the player's power-ups. The better weapons come a few waves later than they used to.
 * The first waves are easier still (EASE): nobody new should die on them.
 */
export function waveSpec(n: number, rhythm = true): WaveSpec {
  // 1 on wave 1, down to 0 on wave EASE.until
  const ease = Math.max(0, Math.min(1, (EASE.until - n) / (EASE.until - 1)));
  const boss = n % WAVES.bossEvery === 0;
  const weapons = [WEAPON_SMG];
  if (n >= 4) weapons.push(WEAPON_SHOTGUN);
  if (n >= 7) weapons.push(WEAPON_DUAL_MACHINE_GUN);
  if (n >= 10) weapons.push(WEAPON_CHAIN_GUN);
  if (n >= 13) weapons.push(WEAPON_SNIPER);
  if (n >= 16) weapons.push(WEAPON_BAZOOKA);
  if (n >= 20) weapons.push(WEAPON_FLAME_THROWER, WEAPON_PHOTON_RIFLE);
  // The rhythm (RHYTHM; the Vesuvius's reinforcements go without it)
  const peak = rhythm && !boss && n % RHYTHM.every === 0;
  const curve = 2 + 0.9 * n + (n * n) / 80;
  const crowd = rhythm ? crowdOf(n) : 1;
  const total = Math.round(curve * crowd * crowdMore(n, rhythm) * (!rhythm || boss ? 1 : peak && n !== RHYTHM.calm ? (n < RHYTHM.early ? RHYTHM.peakEarly : RHYTHM.peak) : RHYTHM.light));
  const S = RHYTHM.seconds;
  return {
    n,
    boss,
    peak,
    // A boss wave: fewer bots around the boss, until it's late enough (WAVES.bossWave)
    total: boss && n < WAVES.bossWave.fullFrom ? Math.ceil(total * WAVES.bossWave.share) : total,
    // (the crowd comes in as quickly: the gap shorter by its square root)
    spawnGap: Math.max(0.25, (0.9 - n * 0.02) / Math.sqrt(crowd)),
    crowd,
    seconds: rhythm ? Math.min(S.max, Math.round(S.base + S.step * n)) : Math.min(60, 30 + n),
    skill: 0.92 - 0.77 * Math.exp(-(n - 1) / 18),
    toughness: ((1 / (1 + 0.07 * (n - 1))) * (1 + (EASE.take - 1) * ease)) / (EASIER * earlyScale(n) * laterScale(n) * startScale(n) * (rhythm ? deepLife(n) : 1)),
    hitBoost: (1 + 0.04 * (n - 1)) * (1 - (1 - EASE.hit) * ease) * EASIER * earlyScale(n) * laterScale(n) * startScale(n) * (rhythm ? deepHit(n) : 1),
    weapons,
  };
}

// ------------------------------------------------------------------ what happens between the bosses

/**
 * The waves between the bosses (Erick, 16/11/2026: "when the boss comes it's more fun, the 10 waves up to it are a bit
 * monotonous"). Each wave that isn't a boss's is one of these, or a plain one:
 * - a mini-boss on waves 5, 15, 25... (MINI), from the start;
 * - a modifier (WAVE_MODS) from wave `from`, more often as the waves go (`chance`, up to its top by `full`);
 * - a challenge (GOALS) from wave GOALS.from, the waves left.
 * Only in the waves (not the Horde, nor a tutorial). Their bonus Cores: WavesRun.challengeCores.
 */
export type WaveMod = 'fast' | 'elite' | 'snipers' | 'kamikaze' | 'bombard' | 'dark' | 'swarm' | 'giant';
export const WAVE_MOD_KINDS: readonly WaveMod[] = ['fast', 'elite', 'snipers', 'kamikaze', 'bombard', 'dark', 'swarm', 'giant'];
export const WAVE_MODS = {
  from: 11,
  full: 20,
  chance: [0.3, 0.7] as const,
  /** Cores for a modifier's wave gone by, on top of the wave's own: this share of them (waveCores). */
  cores: 0.5,
  /**
   * Fast: every bot this much quicker (1.35 until 22/11/2026, Erick: quicker, and the player's ice shots don't slow
   * them), never past `top`.
   */
  fast: { speed: 1.6, top: 2.6 },
  /** Elite: this share of the enemies, every one an elite (two traits from wave `double`). */
  elite: { share: 0.5 },
  /** Kamikazes: this share of the wave's bots, unarmed and quick, armed at `arm` cells from the player in sight, a grenade's blast after `fuse` seconds. */
  kamikaze: { share: 0.4, speed: 1.5, arm: 1.4, fuse: 0.55, beep: 0.25, radius: 1.7 },
  /** Bombardment: every `every` seconds, `n` missiles from the sky onto circles around the player (one on him), a boss's missiles at `share` of their blast. */
  bombard: { every: 3.2, n: 3, share: 1.5 },
  /** Darkness: the light around the player (stage pixels of the 900 tall HUD): clear within `clear`, black past `dark`. */
  dark: { clear: 170, dark: 300 },
  /**
   * Swarm (Erick, 22/11/2026): `count` times the enemies, each with `life` of the life and `hit` of the damage,
   * smaller (`scale` of the radius) and quicker (`speed`); no elites among them. Each leaves its energy at `energy`
   * chance (three times as many: the levels as usual).
   */
  swarm: { count: 3, life: 0.5, hit: 0.5, scale: 0.75, speed: 1.25, energy: 1 / 3 },
  /**
   * Giants (Erick, 22/11/2026, with the Splitters: not as big as a boss, they break until the swarm's size): `share` of
   * the wave's enemies, each a giant that falls into `split` medium ones, each of those into `split` of the swarm's.
   * `forms`, the smallest first: life, damage, radius (of an Orb's) and speed of each.
   */
  giant: {
    share: 0.25,
    split: 2,
    /**
     * The pieces (Erick, 21/12/2026: too easy, they came up where it fell and one burst took them all): thrown out at
     * `fly` cells a second, each its own way, `immune` seconds untouchable (a glow); a giant's or a medium one's fall
     * pushes the player within `shove` cells (by its form) out at `push`.
     */
    fly: 7,
    immune: 0.5,
    shove: [0, 1.8, 2.6],
    push: [0, 4, 6.5],
    forms: [
      { life: 0.5, hit: 0.5, scale: 0.75, speed: 1.25 },
      { life: 1.5, hit: 1, scale: 1.4, speed: 1 },
      { life: 4, hit: 1.5, scale: 2, speed: 0.75 },
    ],
  },
};

/** The most enemies a modifier can make of a wave's (the Swarm's three times; a giant and its six pieces, 1.75): the server's check of the kills. */
export const MOD_MOST = 3;

/**
 * The demo's last waves before its boss, always these (Erick, 29/11/2026: the demo shows the special waves that catch
 * the eye; 18 is a peak wave, the swarm on it the biggest crowd of the demo). The demo build only (VITE_DEMO=1).
 */
export const DEMO_MODS: Readonly<Record<number, WaveMod>> = { 16: 'giant', 17: 'dark', 18: 'swarm', 19: 'kamikaze' };
const DEMO_BUILD = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DEMO === '1';

/**
 * The modifier of wave n (none on a boss's, a mini-boss's, before WAVE_MODS.from), at random; never `last`, the one
 * the special wave before had (Erick, 22/11/2026: no two alike in a row).
 */
export function rollWaveMod(n: number, last: WaveMod | null = null): WaveMod | null {
  if (DEMO_BUILD && DEMO_MODS[n]) return DEMO_MODS[n];
  const M = WAVE_MODS;
  if (n < M.from || n % WAVES.bossEvery === 0 || isMiniWave(n)) return null;
  const k = Math.min(1, (n - M.from) / Math.max(1, M.full - M.from));
  if (Math.random() >= M.chance[0] + (M.chance[1] - M.chance[0]) * k) return null;
  const kinds = WAVE_MOD_KINDS.filter((m) => m !== last);
  return kinds[Math.floor(Math.random() * kinds.length)];
}

/**
 * The fewest enemies wave n can bring (the Elite modifier: fewer of them): the server's check of a run counts its
 * least time with it (src/server/wavesCheck.ts).
 */
export function leastTotal(n: number): number {
  const s = waveSpec(n);
  // (the Giants' share, the fewest that spawn: their pieces come where they fall)
  const least = Math.min(WAVE_MODS.elite.share, WAVE_MODS.giant.share);
  return n >= WAVE_MODS.from && !s.boss && !isMiniWave(n) ? Math.max(1, Math.ceil(s.total * least)) : s.total;
}

/**
 * The mini-boss of waves 5, 15, 25... (from the start): one of the wave's bots, big, with `life` lives of an ordinary
 * enemy of it, hitting `hit` times as hard, and one of the bosses' attacks (`moves`, in turn: the Bull's charge on
 * 5, the Gunner's missiles on 15...). Brought down: the wave's common cards
 * at once (they came at its end before), a life pack and a permanent power-up.
 */
// (`firstHit`: the first one, wave 5, hits that much as hard on top of `hit`; Erick, 12/12/2026: the Steam demo's first
// players and the pilot died on it first, its charge)
export const MINI = { every: 10, at: 5, life: 8, hit: 1.2, firstHit: 0.3, radius: 0.42, slot: 0.35 };
export const MINI_MOVES: readonly BossMove[] = ['charge', 'missiles', 'fire', 'summon', 'beam'];

export function isMiniWave(n: number): boolean {
  return n % MINI.every === MINI.at;
}

/** The attack of wave n's mini-boss. */
export function miniMove(n: number): BossMove {
  return MINI_MOVES[Math.floor(n / MINI.every) % MINI_MOVES.length];
}

/**
 * The challenges, from wave `from` (on the waves with no boss, mini-boss nor modifier, at `chance`): done, Cores
 * (`cores` + `perWave` a wave) and a permanent power-up by the player.
 * - gold: a golden crate somewhere in sight, broken before it goes (`seconds`); its life a few seconds of fire;
 * - frenzy: so many of the wave down (`share` of it, at least `least`) within `seconds`;
 * - zone: a golden circle on the floor, `hold` seconds inside it (all told) within `seconds`.
 */
export type GoalKind = 'gold' | 'frenzy' | 'zone' | 'pod';
export const GOAL_KINDS: readonly GoalKind[] = ['gold', 'frenzy', 'zone'];
export const GOALS = {
  from: 6,
  chance: 0.45,
  cores: 10,
  perWave: 1.2,
  // (life 2.5 until 20/11/2026, Erick: the crates far too weak)
  gold: { seconds: 15, life: 4.5, near: [3, 6] as const },
  frenzy: { seconds: 22, share: 0.45, least: 6 },
  // (`energy`: held, the zone also leaves a golden energy of that share of a level, 10 at least: Erick, 20/11/2026)
  zone: { seconds: 30, hold: 8, radius: 1.6, near: [3, 6] as const, energy: 0.5 },
};

/**
 * The tech crate (Erick, 28/12/2026, after Brotato's egg to defend: "a rare event, a crate loading, part of the enemies go for
 * it; if I defend it, a turret is born"). It comes down `after` seconds into its wave, its first enemies there already, and
 * loads for `seconds`, always within that wave (60 s, into the next one, until 01/01/2027: "maybe that it takes long, and the
 * waves, confuses a lot"); the wave cleared with it standing is enough. Every wave from `from` may bring one (`chance`), not a
 * boss's nor a mini-boss's nor the one before, never in the dark.
 *
 * `share` of the ordinary enemies standing attack it, `least` to `most` of them (`perWave` more a wave): they put a helmet on,
 * run to it (`sprint`), stand in a ring around it and hit it from up close, shooting nobody (src/sim/crate.ts SIEGE: until
 * 01/01/2027 they shot at it from afar, mixed with the rest, and nobody saw that it was being attacked). While at it they take
 * `guard` of the damage, or a good deck would clear them before they arrive. It takes `life` of their blows for each of them.
 * Whole at the end, a turret stands there for `turret` seconds, `power` times the Workshop's.
 *
 * A blow keeps it "under attack" for `alarm` seconds, longer than one enemy takes between two (red: itself, its line, its mark
 * on the map); below `low` of its life a banner says it is about to break.
 */
export const POD = {
  from: 12,
  chance: 0.15,
  after: 5,
  seconds: 20,
  near: [3, 5.5] as const,
  share: 0.35,
  least: 5,
  most: 8,
  perWave: 0.08,
  life: 7.5,
  guard: 0.4,
  sprint: 1.5,
  turret: 60,
  power: 2.5,
  alarm: 1.4,
  low: 0.3,
};

/** Whether wave n brings the tech crate (POD), at random. */
export function rollPod(n: number, mod: WaveMod | null): boolean {
  const at = n % 5;
  return n >= POD.from && at !== 0 && at !== 4 && mod !== 'dark' && Math.random() < POD.chance;
}

/** How many enemies at once go for the tech crate on wave n, at most. */
export const podRaiders = (n: number): number => Math.min(POD.most, Math.round(POD.least + POD.perWave * (n - POD.from)));

/** Wave n's challenge (none before GOALS.from, on a boss's or mini-boss's), at random; `mod`: the wave has a modifier. */
export function rollGoal(n: number, mod: boolean): GoalKind | null {
  if (n < GOALS.from || mod || n % WAVES.bossEvery === 0 || isMiniWave(n) || Math.random() >= GOALS.chance) return null;
  return GOAL_KINDS[Math.floor(Math.random() * GOAL_KINDS.length)];
}

/** The Cores a challenge of wave n gives. */
export function goalCores(n: number): number {
  return Math.round(GOALS.cores + GOALS.perWave * n);
}

// ------------------------------------------------------------------ the bosses

/**
 * A different boss as the waves go on (Erick, 07/11/2026: it was the same eye with a chain gun every ten waves). All of
 * them as tough as the wave asks (bossStrength); what changes is the weapon, the way it fights and its signature attack
 * (src/client/wavesBoss.ts), marked on the floor before it lands. They take turns, one a boss wave, and from the second
 * time round each one also has the next ones' attacks (bossMoves).
 */
export type BossKind = 'eye' | 'gunner' | 'pyro' | 'bull' | 'summoner';
export const BOSS_ORDER: BossKind[] = ['eye', 'gunner', 'pyro', 'bull', 'summoner'];
export type BossMove = 'beam' | 'missiles' | 'fire' | 'charge' | 'summon' | 'pulse' | 'orbital';

export interface BossDef {
  /** Its signature attack (the Eye: only once it comes back; on wave 10 it is the plain boss everybody meets first). */
  move: BossMove;
  weapon: number;
  skin: string;
  /** Its colours in place of the red team's (null: the red team's). */
  tint: Omit<SkinInfo, 'skin'> | null;
  /** Comes right up to the player (BotController.rush), or keeps its weapon's distance. */
  rush: boolean;
}

export const BOSSES: Record<BossKind, BossDef> = {
  // The chain gun, its long bursts that run hot and stop, a window to hit back (19/10/2026)
  eye: { move: 'beam', weapon: WEAPON_CHAIN_GUN, skin: 'skin14', tint: null, rush: false },
  // A lighter gun from afar: what hurts comes from the sky
  gunner: { move: 'missiles', weapon: WEAPON_DUAL_MACHINE_GUN, skin: 'skin15', tint: { redDecal: [1, 0.82, 0.12], greenDecal: [0.13, 0.13, 0.14], blueDecal: [0.34, 0.27, 0.05] }, rush: false },
  // Comes close with its flames: keep away
  pyro: { move: 'fire', weapon: WEAPON_FLAME_THROWER, skin: 'skin25', tint: { redDecal: [1, 0.5, 0.06], greenDecal: [0.32, 0.03, 0.01], blueDecal: [1, 0.86, 0.25] }, rush: true },
  // Comes close with a shotgun, and runs people down
  bull: { move: 'charge', weapon: WEAPON_SHOTGUN, skin: 'skin13', tint: { redDecal: [0.9, 0.42, 0.18], greenDecal: [0.34, 0.1, 0.05], blueDecal: [0.95, 0.85, 0.65] }, rush: true },
  // A weak gun from afar: its danger is the crowd it keeps calling
  summoner: { move: 'summon', weapon: WEAPON_PHOTON_RIFLE, skin: 'skin29', tint: { redDecal: [0.3, 0.08, 0.5], greenDecal: [0.95, 0.9, 0.8], blueDecal: [0.1, 0.02, 0.16] }, rush: false },
};

/** How many times this kind of boss came before this one (0 the first time round). */
export const bossCycle = (n: number): number => Math.floor((Math.max(1, Math.floor(n / WAVES.bossEvery)) - 1) / BOSS_ORDER.length);

/** Who comes on boss wave n: 10 the Eye, 20 the Gunner, 30 the Pyromancer, 40 the Bull, 50 the Summoner, 60 the Eye again... */
export function bossKind(n: number): BossKind {
  return BOSS_ORDER[(Math.max(1, Math.floor(n / WAVES.bossEvery)) - 1) % BOSS_ORDER.length];
}

/**
 * Its attacks on boss wave n: its own, and each time round the next one's too (wave 60 the Eye's beam and the Gunner's
 * missiles, wave 100 the Summoner's bots and the Eye's beam, wave 110 three of them). Wave 10's Eye has none.
 */
export function bossMoves(n: number): BossMove[] {
  const first = BOSS_ORDER.indexOf(bossKind(n));
  const cycle = bossCycle(n);
  if (first === 0 && cycle === 0) return [];
  const out: BossMove[] = [];
  for (let i = 0; i <= Math.min(cycle, BOSS_ORDER.length - 1); i++) out.push(BOSSES[BOSS_ORDER[(first + i) % BOSS_ORDER.length]].move);
  return out;
}

/**
 * The attacks (src/client/wavesBoss.ts): one every `every` seconds (`faster` less each time round, at least `minEvery`),
 * the first `first` seconds after it comes. Damage before the boss's strength (the chain gun's bullet does 0.19).
 * Missiles: `count` (+1 each time round) onto circles, one right on the player, after `windup`; `share` of a bazooka's
 * damage. Fire: with the player within `reach`, lava bombs (`mortars`, +1) in `flight` seconds onto circles, their fire `seconds` long at `burn` of a
 * molotov's, every other time the ring (`count` small rockets, a gap of `gap` of them). Beam: starts `before` degrees
 * from the player and sweeps through him, `dps` while in it; only a wall protects. Charge: `windup` on its red line, then
 * `speed` cells a second up to `length` (not below `least`), `damage` and a push, `rest` seconds winded at the end.
 * Summon: `count` (+1) bots of the wave without elite traits around it after `windup`, at most `max` (+1) standing.
 */
export const BOSS_MOVE = {
  first: 3,
  every: 7,
  faster: 0.5,
  minEvery: 4.5,
  // (share 0.45 until 22/11/2026, Erick: the missiles from the sky, the bosses' and the bombardment's, too weak)
  missiles: { count: 3, windup: 1.5, radius: 1.3, spread: 3.5, gap: 1.4, speed: 12, height: 9, share: 0.9, size: 0.65 },
  fire: { reach: 9, mortars: 3, flight: 1.4, radius: 1.1, spread: 2.5, burn: 0.25, seconds: 4.5 },
  ring: { windup: 1.2, count: 24, gap: 4, speed: 3.2, share: 0.25, size: 0.6 },
  beam: { windup: 1.3, sweep: 3.4, turn: 55, before: 70, width: 0.42, length: 14, dps: 0.5, every: 0.15 },
  charge: { windup: 0.9, speed: 11, length: 12, least: 2.5, damage: 0.6, push: 7, rest: 1.2 },
  summon: { windup: 1, count: 3, max: 6, spread: 2.5, radius: 0.6 },
  // The Core's, at the end of the Waves (FINAL): a shock wave around it (`radius`, after `windup`, `damage` and a push),
  // with the player within `radius` + 2; and its orbital beams (`count` of them, `length` long from its edge, turning
  // `turn` degrees a second for `seconds`, `dps` while in one): both come to whoever stays close, stepping back escapes
  pulse: { windup: 1.5, radius: 4.2, damage: 0.55, push: 8 },
  orbital: { windup: 1.3, count: 3, length: 5.5, turn: 70, seconds: 4.5, width: 0.42, dps: 0.55, every: 0.15 },
};

// ------------------------------------------------------------------ the end

/**
 * The end of the Waves (Erick, 13/12/2026: "infinite waves" left a run with no goal; the genre's own, the Death at 30
 * minutes): wave `wave` is the last one (50 for a few hours of that day, then 100, Erick: the game ends on 100, what came
 * after 100 comes after 50, and the towers only there), its boss the final instead of the Summoner. Won, the player is
 * asked whether to go on into the endless waves (as Balatro after its ante 8: the victory counts either way). A NUCLEAR ALERT runs `seconds` (it never stops, not even while the player is dead): two towers stand on
 * each side of the map (`towers`, stood still, their gun and their missiles), and once both fell the Core in the middle
 * (`core`: a huge Orb that never moves, as the Vesuvius, with missiles, lava bombs and a ring of fire, a shock wave and
 * orbital beams to step back from: BOSS_MOVE.pulse and .orbital). The Core down is the victory (the run ends, a
 * victory finale and `cores` more); the clock out, the bomb drops and kills the player whatever his life, defence,
 * shields and second winds (Player.killSV): the run ends there. Their life in bars of the wave's boss (`life`), their
 * moves with `cycle` (src/client/wavesBoss.ts). While it lasts, the wave's bots keep coming, up to `crowd` standing.
 * The demo's build never gets here (it ends on wave 20), nor the Horde.
 */
export const FINAL = {
  wave: 100,
  seconds: 180,
  crowd: 18,
  towers: [
    { x: 4.2, y: 14 },
    { x: 35, y: 9.5 },
  ],
  tower: { radius: 0.85, life: 0.4, weapon: WEAPON_DUAL_MACHINE_GUN, moves: ['missiles', 'fire'] as BossMove[], cycle: 1, skin: 'skin21', tint: { redDecal: [0.55, 0.58, 0.62], greenDecal: [0.95, 0.2, 0.1], blueDecal: [0.12, 0.12, 0.14] } as Omit<SkinInfo, 'skin'> },
  core: { x: 24.8, y: 10.4, radius: 1.35, life: 1.2, moves: ['missiles', 'pulse', 'fire', 'orbital'] as BossMove[], cycle: 2, skin: 'skin25', tint: { redDecal: [1, 0.5, 0.06], greenDecal: [0.32, 0.03, 0.01], blueDecal: [1, 0.86, 0.25] } as Omit<SkinInfo, 'skin'> },
  cores: 400,
  /**
   * Wave 50 (Erick, 13/12/2026): the Core alone, no towers, but the same NUCLEAR ALERT: down before the clock runs out,
   * the bomb stops, an epic card (CrateCards 'core') and the run goes on; the clock out, the bomb drops and ends the run
   * there. Its bar `life` bars of wave 50's boss, `defence` times the damage it takes, its moves with `cycle`, its clock
   * `seconds`. (13/12/2026, the same evening, Erick: "passed it too easily", more life, more defence, less time: it was
   * 1.8 bars and the 3:00 of wave 100.) 20/12/2026, Erick: three times as hard to bring down (`life`, was 2.4), a little
   * more damage (`damage` times the boss's) and its shock wave and orbital beams reaching further (`reach`); with the
   * bosses' bigger bar (WAVES.boss.life 2.4, was 1.6) and DEEP's ×1.4 on wave 50, 3.4 of it is three times the 2.4 before.
   * (22/12/2026: 3.0 for a moment with the rest eased, and back to 3.4 the same day, Erick: it stays as it was.)
   */
  mid: { wave: 50, life: 3.4, defence: 0.7, cycle: 2, seconds: 120, damage: 1.2, reach: 1.4 },
  /**
   * The Core shoots back (Erick, 13/12/2026: "with an ordinary Orb's damage, not a boss's, just to scare more"): a dual
   * machine gun whose bullets hit as an ordinary enemy of the wave (its attacks keep the boss's damage).
   */
  gun: WEAPON_DUAL_MACHINE_GUN,
};

/**
 * A boss's life (WAVES.boss): `life` (2.1 since 22/12/2026, a little easier; 2.4 from 20/12/2026, Erick: "tá muito fácil matar chefão"; was 1.6) past the
 * demo's waves, `lifeEarly` up to wave 20 (some of them on top by WAVES.boss.each).
 */
export const bossLife = (n: number): number => (n <= WAVES.boss.early.until ? WAVES.boss.lifeEarly : WAVES.boss.life) * (WAVES.boss.each[n]?.life ?? 1);

/** The Core is this wave's boss (FINAL.mid; never in the demo, which ends on 20). */
export function coreBossWave(n: number): boolean {
  return n === FINAL.mid.wave;
}

// ------------------------------------------------------------------ elites

/**
 * Elites (Erick, 12/10/2026: a strong player stopped dying, every bot was the same): from wave 10
 * some bots come with a trait, more of them and stronger ones as the waves go on (by the wave only,
 * not by the player's power-ups). Fast: runs nearly as fast as a boosted player. Brute: hits much
 * harder (and is a bit bigger). Sharpshooter: hardly misses. Tank: takes much less damage. Later on
 * some have two. The name over the orb shows each trait's icon (HudLayer.updateTags).
 */
export type EliteKind = 'fast' | 'brute' | 'sniper' | 'tank';
export const ELITE_KINDS: EliteKind[] = ['fast', 'brute', 'sniper', 'tank'];
export const ELITE_FROM = 10;

/**
 * The share of a wave's bots that are elites: 10% on wave 10, 60% from wave 40; from wave 50 a little more each wave
 * (Erick, 01/11/2026: more of them on the high waves), 0.3 points a wave up to 80% (63% on 60, 67.5% on 75, 75% on
 * 100, 80% from 117).
 */
export function eliteShare(n: number): number {
  if (n < ELITE_FROM) return 0;
  const base = Math.min(0.6, 0.1 + (n - ELITE_FROM) / 60);
  return n <= 50 ? base : Math.min(0.8, 0.6 + 0.003 * (n - 50));
}

/** The chance an elite has a second trait: from wave 30, up to 50% on wave 50. */
export function eliteDoubleChance(n: number): number {
  return n < 30 ? 0 : Math.min(0.5, (n - 30) / 40);
}

/**
 * How strong the traits are on wave n: the fast one's speed (times WAVES.botSpeed, at most 1.9 in all),
 * the brute's damage (×), the sharpshooter's aim error (×, and the best skill), the tank's share of the
 * damage it takes.
 */
/**
 * What every elite has on top of its traits (Erick, 24/10/2026: they must be stronger and stand out; the same day, ~30%
 * less overall, they got too strong: life 2 -> 1.6, damage 1.15 -> 1.08, damage taken 0.88 -> 0.92): more life
 * (Player.lifeMax), a little more damage and defense, a little bigger, and a darker blood red than the red team's, its
 * three tones all darker, whatever the skin (Player.teamTint; not purple nor gold).
 */
export const ELITE = {
  life: 1.6,
  hit: 1.08,
  tough: 0.92,
  radius: 0.28,
  tint: { redDecal: [0.55, 0.06, 0.05], greenDecal: [0.3, 0, 0.02], blueDecal: [0.06, 0, 0] } as Omit<SkinInfo, 'skin'>,
};

/**
 * The tank's share of the damage grows at half the rate since 02/11/2026 (Erick: on wave 100 the guns took too long; a
 * tank there took 12.9 ordinary enemies' damage, 8.2 now: 1 / (2 + 0.06k) until then).
 */
export function eliteStrength(n: number): { speed: number; hit: number; aim: number; tough: number } {
  const k = Math.max(0, n - ELITE_FROM);
  return { speed: 1.3 + 0.02 * k, hit: 1.6 + 0.06 * k, aim: 0.3, tough: 1 / (2 + TANK_GROWTH * k) };
}

/** How fast the tank's own defence grows a wave (eliteStrength). */
const TANK_GROWTH = 0.03;

/**
 * The boss grows each time it comes (wave 10, 20, 30...; Erick, 12/10/2026): bigger (hit and drawn at
 * that size; against the walls it keeps WAVES.boss.radius), much harder hitting, a bit tougher.
 * `k` is how many times it came before. 24/10/2026 (Erick: it must be harder): its defense in WAVES.boss.damageScale
 * (0.22, was 0.25) and more life (WAVES.boss.life); the same day ~30% less overall (too strong): the life 2 -> 1.6 and
 * the damage back to 2.5 + k (it was 2.9 + 1.15k for a while).
 */
export function bossStrength(n: number): { radius: number; hit: number; tough: number } {
  const k = Math.max(0, Math.floor(n / WAVES.bossEvery) - 1);
  return { radius: Math.min(1.1, 0.6 + 0.1 * k), hit: (2.5 + k) * (WAVES.boss.each[n]?.hit ?? 1), tough: 1 / (1 + 0.2 * k) / bossGuard(n) };
}

/**
 * How many times tougher the boss of wave n is, on top of the wave's toughness and its own growth (Erick, 01/11/2026:
 * it was far too weak; measured headless, a late build, the whole Workshop, the crates' Damage and Attack speed at 15,
 * the shot cards, Critical and Ricochet at 5 and the Silver bullet, brought it down in about a second in its sight on
 * any wave from 40 to 80): a little more on wave 30 and 40, much more on 50, then each boss stronger than the one
 * before (WAVES.boss.guard). The same day, x6 on 50 and x1.5 a boss after it (x45 on 100) was too much, and as
 * defence its hits read 0.1 (Erick: "it should take damage, but have a lot of life"): x4 on 50 and x1.25 a boss (x5 on
 * 60, x7.8 on 80, x12.2 on 100), and WavesRun.spawnBoss gives most of it as life (WAVES.boss.defence).
 */
export function bossGuard(n: number): number {
  const g = WAVES.boss.guard;
  if (n >= 50) return g.at50 * g.grow ** Math.floor((n - 50) / WAVES.bossEvery);
  return n >= 40 ? g.at40 : n >= 30 ? g.at30 : 1;
}

/**
 * The wave a run's record holds: the wave it reached, never past a boss that didn't fall (Erick, 01/11/2026: he died on
 * wave 102 with the boss of 100 still standing and the record said 102; it should have stayed 99). The boss waves from
 * `start` on, in order, `bosses` of them fell: the first that didn't holds the record at the wave before it. The
 * server keeps the same rule with the run's boss count (src/server/wavesRuns.ts).
 */
/**
 * The least seconds all the bots of a wave take to come in (WavesRun.updateFight): one every spawnGap, or all by
 * WAVES.spawnWithin of its clock when that is sooner. The server's check of a run goes by it (src/server/wavesCheck.ts).
 */
export function spawnSeconds(s: Pick<WaveSpec, 'total' | 'spawnGap' | 'seconds'>): number {
  return Math.min(Math.max(0, s.total - 1) * s.spawnGap, s.seconds * WAVES.spawnWithin);
}

/** The nuke bots of wave n (WAVES.nuke): none before `from`, one, then one more every `every` waves (2 on 75, 3 on 100...). */
export function nukeBots(n: number): number {
  const N = WAVES.nuke;
  return n < N.from ? 0 : 1 + Math.floor((n - (N.from - 1)) / N.every);
}

export function recordWave(start: number, reached: number, bosses: number): number {
  let fell = bosses;
  for (let n = start; n <= reached; n++) {
    if (n % WAVES.bossEvery !== 0) continue;
    if (fell > 0) fell--;
    else return n - 1;
  }
  return reached;
}

/** A bot's traits on wave n: none (most), one, or two later on. */
/** An elite's traits on wave n, maybe none (eliteShare); `always`: one at least (the Elite modifier, WAVE_MODS). */
export function rollElite(n: number, always = false): EliteKind[] {
  if (!always && Math.random() >= eliteShare(n)) return [];
  const pool = [...ELITE_KINDS];
  const pick = () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
  const out = [pick()];
  if (Math.random() < eliteDoubleChance(n)) out.push(pick());
  return out;
}

// ------------------------------------------------------------------ power-ups

/**
 * Timed ones (WAVES.powerSeconds), one-shot ones, and the permanent ones for the rest of the run
 * (each one more level): fire rate, damage, resistance and moving +10% a level, poison and ice shots.
 */
export type PowerKind =
  | 'life'
  | 'ammo'
  | 'weapon'
  | 'speed'
  | 'rapid'
  | 'shield'
  | 'fury'
  | 'extraLife'
  | 'bomb'
  | 'magnet'
  | 'permFire'
  | 'permDamage'
  | 'permArmor'
  | 'permSpeed'
  | 'poison'
  | 'ice';

export type PermKind = 'permFire' | 'permDamage' | 'permArmor' | 'permSpeed' | 'poison' | 'ice';
export const PERM_KINDS: PermKind[] = ['permFire', 'permDamage', 'permArmor', 'permSpeed', 'poison', 'ice'];

/** Each power-up: how often it drops (weights), whether it lasts a while, whether it stays, its colour. */
export const POWERS: Record<PowerKind, { weight: number; timed: boolean; perm: boolean; color: string }> = {
  life: { weight: 20, timed: false, perm: false, color: '#3fd764' },
  ammo: { weight: 11, timed: false, perm: false, color: '#ff9f1c' },
  weapon: { weight: 8, timed: false, perm: false, color: '#5b95ff' },
  // The timed ones: 2 each since 15/10/2026 (Erick: they came too often; 5, 5, 5 and 4 before, 19% of the crates, now 9%)
  speed: { weight: 2, timed: true, perm: false, color: '#2fd3e0' },
  rapid: { weight: 2, timed: true, perm: false, color: '#ffd23f' },
  shield: { weight: 2, timed: true, perm: false, color: '#a77bff' },
  fury: { weight: 2, timed: true, perm: false, color: '#ff4d5e' },
  extraLife: { weight: 3, timed: false, perm: false, color: '#ff7ab8' },
  bomb: { weight: 3, timed: false, perm: false, color: '#5a5f78' },
  // (the Waves' crates only, from MAGNET_FROM; as often as the bomb)
  magnet: { weight: 3, timed: false, perm: false, color: '#d6336c' },
  permFire: { weight: 7, timed: false, perm: true, color: '#e8b400' },
  permDamage: { weight: 7, timed: false, perm: true, color: '#e8402f' },
  permArmor: { weight: 7, timed: false, perm: true, color: '#7b61ff' },
  permSpeed: { weight: 7, timed: false, perm: true, color: '#14b8c7' },
  // (purple: green looks like life, Erick 02/11/2026)
  poison: { weight: 5, timed: false, perm: true, color: '#a855f7' },
  ice: { weight: 5, timed: false, perm: true, color: '#7fd8ff' },
};

/**
 * The timed ones' effect on the player (speed: 1.35 until 26/10/2026, Erick: 30% less, 1.25; 1.15 since 01/11/2026,
 * Erick: every moving speed effect at 60%). The Vesuvius's crates give the same.
 */
export const BOOSTS = { speed: 1.15, rapid: 1.6, shield: 0.5, fury: 2 };

/**
 * The bomb: every enemy on the screen (behind a wall too) and the ones in sight up to `radius` cells, each losing
 * `lives` lives of an ordinary enemy of the wave: the ordinary ones and the elites fall, the tanks and the boss lose a
 * share. Erick, 19/10/2026: its reach was too short (6 cells and 3 lives whatever the wave, so later on it killed only
 * the ones at the player's feet); 26/10/2026: still some on the screen stood (10 cells in sight, the camera leaning
 * to the mouse, half the damage at the edge, which the elites outlived).
 */
export const BOMB = { radius: 12, lives: 3 };

/** A level of a permanent one: +10% fire rate and damage; 10% less damage taken. */
export const PERM_STEP = 0.1;
/** A level of the permanent speed: +7% (10% until 26/10/2026, Erick: 30% less). */
// (0.07 until 01/11/2026: Erick, every moving speed effect at 60%)
export const PERM_SPEED_STEP = 0.042;
/**
 * Poison: life per second per level (a bot has 1); ice: speed lost per level, at most ICE_MAX. Half of what they were
 * since 19/10/2026 (Erick; 0.08, 0.15 and 0.6).
 */
export const POISON_DPS = 0.04;
// (0.075 a level and at most 0.3 until 10/12/2026: a player's feedback, Erick, more impact)
export const ICE_SLOW = 0.1;
export const ICE_MAX = 0.5;

/** Weapons a "new weapon" power-up can give (better than the SMG). */
export const POWER_WEAPONS = [WEAPON_DUAL_MACHINE_GUN, WEAPON_CHAIN_GUN, WEAPON_SHOTGUN, WEAPON_BAZOOKA, WEAPON_PHOTON_RIFLE, WEAPON_FLAME_THROWER, WEAPON_SNIPER];

/**
 * One of the permanent power-ups, by their weights (the Workshop's crate luck, a head start), leaving
 * out those at their limit (`full`); null when all of them are.
 */
export function rollPerm(full: (k: PermKind) => boolean = () => false): PermKind | null {
  const kinds = PERM_KINDS.filter((k) => !full(k));
  if (!kinds.length) return null;
  let r = Math.random() * kinds.reduce((s, k) => s + POWERS[k].weight, 0);
  for (const k of kinds) {
    r -= POWERS[k].weight;
    if (r <= 0) return k;
  }
  return kinds[0];
}

/** A crate's power-up, by the weights, leaving out the permanent ones at their limit (`full`). */
/**
 * From this wave the Waves' crates may drop a magnet: taken, every energy on the map flies to the player (Erick,
 * 20/11/2026: a crate's drop, not every challenge's).
 */
export const MAGNET_FROM = 30;

export function rollPower(full: (k: PermKind) => boolean = () => false, lifeWeight = 1, livesFull = false, magnet = false): PowerKind {
  // (no extra life with the lives at WAVES.maxLives; the magnet only where `magnet` says: the Waves from MAGNET_FROM)
  const kinds = (Object.keys(POWERS) as PowerKind[]).filter((k) => (!POWERS[k].perm || !full(k as PermKind)) && !(k === 'extraLife' && livesFull) && (k !== 'magnet' || magnet));
  // (`lifeWeight`: times the life power-up's weight, a hurt player: WAVES.lowLife)
  const weight = (k: PowerKind) => POWERS[k].weight * (k === 'life' ? lifeWeight : 1);
  let r = Math.random() * kinds.reduce((s, k) => s + weight(k), 0);
  for (const k of kinds) {
    r -= weight(k);
    if (r <= 0) return k;
  }
  return 'life';
}

// ------------------------------------------------------------------ record (this browser)

const KEY = 'madorbs.waves';

export interface WavesRecord {
  /** The highest wave reached (the one being fought when the last life went). */
  wave: number;
  kills: number;
  /**
   * Seconds to reach that wave (the run's clock when it began, dead time included, plus WAVES.deathPenalty a death
   * before it; a run begun at a checkpoint starts from that checkpoint's time, `splits`); null: no time known (a run
   * from a checkpoint never reached from wave 1, or one from before 23/10/2026).
   */
  time: number | null;
  /**
   * The best total time to reach each checkpoint wave (10, 20, 30...: wavesProgress CHECKPOINT), the same count as
   * `time`, from any run (Erick, 23/10/2026: reach wave 10 in 5 min, then start there and reach 20 in 4 more: the 20 is
   * 9 min). A run begun at a checkpoint starts its clock there.
   */
  splits: Record<number, number>;
  /** The Power that run was played with (the share picture's; none: a record from before 27/12/2026, or read from the account). */
  power?: number;
}

/** Only sound times: checkpoint waves (whole numbers) to whole seconds within a day. */
export function cleanSplits(raw: unknown): Record<number, number> {
  const out: Record<number, number> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const wave = Number(k);
    if (Number.isInteger(wave) && wave > 0 && wave <= 100000 && typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 86400) out[wave] = Math.round(v);
  }
  return out;
}

/** The best of two sets of checkpoint times: the lower one of each wave. */
export function mergeSplits(a: Record<number, number> | undefined, b: Record<number, number> | undefined): Record<number, number> {
  const out: Record<number, number> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {})) {
    const wave = Number(k);
    out[wave] = out[wave] === undefined ? v : Math.min(out[wave], v);
  }
  return out;
}

const sameSplits = (a: Record<number, number>, b: Record<number, number>): boolean =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[Number(k)] === v);

export function loadWavesRecord(): WavesRecord | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WavesRecord | null;
    return r && Number.isFinite(r.wave) && r.wave > 0
      ? { wave: r.wave, kills: r.kills, time: Number.isFinite(r.time) ? r.time : null, splits: cleanSplits(r.splits), ...(typeof r.power === 'number' && r.power > 0 && Number.isFinite(r.power) ? { power: r.power } : {}) }
      : null;
  } catch {
    return null;
  }
}

function storeWavesRecord(r: WavesRecord): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    /* storage unavailable: the record lasts for this page */
  }
}

/**
 * Whether run `a` beats run `b`: a higher wave; the same wave sooner (one with a time beats one without); as soon,
 * more kills. The database decides the same way (waves_run_better).
 */
export function betterRun(a: WavesRecord, b: WavesRecord | null): boolean {
  if (!b) return true;
  if (a.wave !== b.wave) return a.wave > b.wave;
  const ta = a.time ?? Infinity;
  const tb = b.time ?? Infinity;
  if (ta !== tb) return ta < tb;
  return a.kills > b.kills;
}

/** The Power the record's run was played with, when this browser knows it (the account's row comes without it: the same run here). */
export function runPower(r: WavesRecord): number | undefined {
  const here = loadWavesRecord();
  return r.power ?? (here && here.wave === r.wave && here.time === r.time && here.kills === r.kills ? here.power : undefined);
}

/**
 * The account's best run and this browser's, the better one in both, with the best checkpoint times of the two.
 * `upload`: the account lacks something this browser has (a better run, a better checkpoint time).
 */
export function mergeWavesRecord(remote: WavesRecord | null): { record: WavesRecord | null; upload: boolean } {
  const local = loadWavesRecord();
  const best = remote && betterRun(remote, local) ? remote : local;
  if (!best) return { record: null, upload: false };
  // (the account's row as wavesRow reads it: the same run as this browser's keeps the Power known here)
  const power = runPower(best);
  const record: WavesRecord = { ...best, splits: mergeSplits(local?.splits, remote?.splits), ...(power ? { power } : {}) };
  storeWavesRecord(record);
  const upload = !remote || betterRun(record, remote) || !sameSplits(record.splits, remote.splits);
  return { record, upload };
}

/**
 * Saves a run: its checkpoint times join the best ones (always), and the run becomes the record when it beats it
 * (betterRun). True when it did.
 */
export function saveWavesRun(wave: number, kills: number, time: number | null, splits: Record<number, number>, power?: number): boolean {
  const best = loadWavesRecord();
  const merged = mergeSplits(best?.splits, splits);
  const run: WavesRecord = { wave, kills, time, splits: merged, ...(power ? { power } : {}) };
  const isBest = betterRun(run, best);
  storeWavesRecord(isBest ? run : { ...best!, splits: merged });
  return isBest;
}

// ------------------------------------------------------------------ energy and levels

/**
 * Energy and levels in the Waves (18/11/2026, Erick: the Horde's, src/client/horde.ts, here too): every enemy that falls
 * leaves energy on the floor (`energy`: a plain one, an elite, a mini-boss, a boss; the bots a Summoner calls leave none),
 * the energy taken fills the level bar and each level up offers three cards (wavesCards.ts offerCards with `levelUp`).
 * They took the place of the common cards of waves 5, 15, 25... and the mini-boss's (the boss keeps its own offer). Erick
 * wanted a few more cards than before all the way (the commons and the bosses gave two choices every ten waves: 10 by wave
 * 50, 20 by 100, 40 by 200): `need` gives, taking all the energy (expectedLevel), level 5 by wave 10, 8 by 20, 14 by 50,
 * 21 by 100, 28 by 150, 33 by 200, so with the bosses' 18 choices by wave 50, 30 by 100, 42 by 150, 52 by 200. (A first
 * curve the same day, 4k + 1.5k³, gave 15 by 50 and stayed 5 ahead after it: a level every ten waves.)
 */
export const LEVELS = {
  energy: { plain: 1, elite: 3, mini: 8, boss: 20 },
  /**
   * The energy from level L to the next: `first`, then `add` × k + `square` × k² + `cube` × k³ more (k = L − 1). Since
   * 06/12/2026 (Erick: the power has to come fast; with the crowd, CROWD), the second level after three kills and about a
   * level a wave at the start: taking all the energy, level 6 on wave 5, 8 on 10, 12 on 20, 21 on 50, 32 on 100, 52 on 200
   * (it was wave 1's energy, then 6 k + 0.5 k³: 3 on wave 5, 5 on 10, 8 on 20, 14 on 50, 21 on 100, 33 on 200).
   */
  need: { first: 3, add: 2, square: 0.5, cube: 0.1 },
  /**
   * Past level `from` (about wave 20, the demo's end) each level asks `step` more of the curve per level above it (Erick,
   * 12/12/2026: with the cards of 06/12 the full game got too easy after wave 20; a friend reached wave 49 on his third run
   * with little Workshop). The demo, waves 1-20, is as it was.
   */
  late: { from: 12, step: 0.4 },
  /**
   * The rare and epic crates' chances here (the Horde's HORDE.crates: 18% and 6%; their life and rewards the same): each
   * gives up to a level and a half of energy, and at the Horde's chances a full Workshop's pilot (tools/waves-sim.ts) was
   * on level 16 by wave 50 with the first curve, not 11.
   */
  crates: { rare: 0.08, epic: 0.03 },
  /**
   * The metal crate (Erick, 20/11/2026): from wave `from`, a crate at `chance` (one on the floor at most), with `life` in
   * SMG bullets' tenths times the player's damage bonus (the epic's is 12): it breaks slowly, and gives a boss's choice of
   * cards (one of yours two levels up, an epic or legendary).
   */
  // (12 until 20/11/2026, Erick: the crates far too weak)
  metal: { chance: 0.03, from: 10, life: 30 },
} as const;

/** The energy from level `level` to the next, in the Waves (LEVELS.need). */
export function wavesEnergyToNext(level: number): number {
  const k = level - 1;
  const N = LEVELS.need;
  const late = 1 + LEVELS.late.step * Math.max(0, level - LEVELS.late.from);
  return Math.round((N.first + N.add * k + N.square * k * k + N.cube * k ** 3) * late);
}

/**
 * The energy waves 1 to `wave` leave on the floor on the average (its enemies, the elites' share, the mini-boss and the
 * boss), and the level all of it takes a run to.
 */
export function expectedLevel(wave: number): number {
  const E = LEVELS.energy;
  let level = 1;
  let energy = 0;
  for (let n = 1; n <= wave; n++) {
    const spec = waveSpec(n);
    energy += spec.total * (E.plain + (E.elite - E.plain) * eliteShare(n)) + (spec.boss ? E.boss : 0) + (isMiniWave(n) ? E.mini : 0);
    while (energy >= wavesEnergyToNext(level)) energy -= wavesEnergyToNext(level++);
  }
  return level;
}

/** The bots' molotov chance at wave `n`, times the original's (WAVES.molotov). */
export function molotovRate(n: number): number {
  const { least, full } = WAVES.molotov;
  return Math.min(1, least + ((1 - least) * Math.max(0, n - 1)) / (full - 1));
}
