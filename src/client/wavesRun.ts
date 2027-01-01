// One run of the waves mode (src/client/waves.ts), driven by ClientGame every tick: the waves (bots
// joining a few at a time, a boss every 5th), the breaks between them, the crates (new ones at each
// break and now and then), the power-ups they drop and their effects, the lives and the end.
import { DEMO, DEMO_LAST_WAVE } from './demo';
import { wavesPower } from './wavesPower';
import { achieve, achieveCard, achieveKills, achieveMod, achieveProgress, achieveWaves, addWavesKills } from './achievements';
import { steamPresence } from './steam';
import { desktopApi } from './desktop';
import * as THREE from 'three';
import { BotController, floodFrom } from '../sim/bot';
import { PLAYER_STATUS_DEAD, PLAYER_TEAM_BLUE, PLAYER_TEAM_RED, PROJECTILE_DROPED_WEAPON, PROJECTILE_ROCKET, TICK, WEAPON_BAZOOKA, WEAPON_COCKTAIL_MOLOTOV, WEAPON_DUAL_MACHINE_GUN, WEAPON_GRENADE, WEAPON_KNIVES, WEAPON_NUCLEAR, WEAPON_PHOTON_RIFLE, WEAPON_SHOTGUN, WEAPON_SMG, WEAPON_SNIPER } from '../sim/constants';
import { COLLECTOR_ENERGY } from '../sim/orbTypes';
import type { Game } from '../sim/game';
import { weaponDefs } from '../sim/gameVar';
import type { FoeKind, Player, SkinInfo } from '../sim/player';
import { Vec3 } from '../sim/vec';
import { track } from './analytics';
import { WavesRenderer, type FloorPower } from './render/wavesRenderer';
import { BossMoves, type BossHost } from './wavesBoss';
import { HORDE, energyToNext } from './horde';
import { hordeIsBest, loadHorde, runEssence, saveHordeRun, type HordeProgress, type RunEssence } from './hordeProgress';
import { EnergyRenderer, type FloorEnergy } from './render/energyRenderer';
import { fillChest } from './chest/rules';
import { HordeArms } from './hordeArms';
import { ascensionWon, type Ascension } from './ascension';
import { FOES, FOE_SKIN, FOE_TINT, WaveFoes, foePower, planFoes, rollFoe, rollLoot, rollThief, type FoePlan } from './wavesFoes';
import { HordeArmsRenderer } from './render/hordeArmsRenderer';
import { SIEGE, siegePlace, type Crate, type CrateTier } from '../sim/crate';

/** A card taken (WavesContext.onCardPicked): the kind of offer, its cards, the one taken, its level after it, its climb. */
export interface CardPick {
  wave: number;
  kind: 'boss' | 'level' | 'common' | 'epic' | 'metal';
  offered: CardID[];
  picked: CardID;
  level: number;
  up: number;
}

/** A crate's choice of cards on screen: an epic crate's (three epics), a metal crate's (a boss's deal); false: none. */
/** 'start': the Workshop's Starting Card (a choice as the run begins). */
export type CrateCards = false | 'epic' | 'metal' | 'mini' | 'core' | 'start';

/** How fast a standing Orb (a tower, the Core) turns to the player, radians a second. */
const STANDING_TURN = 2.2;

/** What the demo's finale gets from the run (WavesContext.onDemoFinale). */
export interface DemoFinale {
  /** Where the last boss fell. */
  at: Vec3;
  /** The enemies still up, the nearest the boss first. */
  targets: () => Player[];
  /** An enemy out at once (blown up by the finale: no kill, nothing dropped). */
  remove: (p: Player) => void;
  /** The end: the demo's summary. */
  done: () => void;
  /** The end of the Waves won (FINAL): the Core down, the player is not blown up and the banner says victory. */
  victory?: boolean;
  /** Wave 50's Core down (Erick, 15/12/2026): the same slow motion and chain of blasts, but short, with the HUD on and the run going on. */
  scene?: 'boss';
}
import { VesuviusRenderer } from './render/vesuviusRenderer';
import { WaveEvents, type EventKey, type EventsHud } from './wavesEvents';
import { CHASE_FOLLOW, FINAL, GOALS, MAGNET_FROM, BOMB, BOOSTS, ICE_MAX, ICE_SLOW, MINI, PERM_KINDS, POD, podRaiders, PERM_SPEED_STEP, PERM_STEP, POISON_DPS, POWERS, POWER_WEAPONS, BOSSES, ELITE, LEVELS, WAVES, WAVE_MODS, breakAfter, expectedLevel, wavesEnergyToNext, isMiniWave, miniMove, bossCycle, bossKind, bossLife, bossMoves, bossStrength, eliteStrength, loadWavesRecord, rollElite, rollPerm, rollPower, nukeBots, recordWave, saveWavesRun, waveSpec, molotovRate, type BossKind, type PermKind, type PowerKind, type WaveSpec, type WavesRecord } from './waves';
import { BLAST_RADIUS, CARDS, CARD_LEVELS, MISSILE_EVERY, MISSILE_GAP, MISSILE_RANGE, NECRO_GAP, NECRO_MAX, NECRO_TIME, REFLECT_EVERY, REFLECT_TIME, ORBITAL, PHOENIX, SUPERNOVA, CHRONOS, AVATAR, SHADOW_ALLY, SHADOW_TINT, SILVER_LIFE, UNDEAD_TINT, COMMON_CARDS_EVERY, BERSERK_BELOW, CARD_GAP, NEW_CARDS, SHOT_CARDS, cardDef, statFactor, offerCards as dealCards, type CardID, type CardLevels, type CardOffer } from './wavesCards';
import { CRIT_DAMAGE_STEP, CRIT_STEP, DODGE_MAX, DODGE_STEP, EXECUTE_STEP, EXPLOSIVES_STEP, OVERLOAD, TURRET, REBIRTH, REGEN, REGEN_AFTER, VAMPIRE, BARRIER_SIZE, BREATHER, CHECKPOINT, DASH_COOLDOWN, prizesWon, PERM_CAP_BASE, PERM_CAP_STEP, SHOCK, SHOCK_COOLDOWN, MAGNET, MAGNET_BASE, UPGRADES, UPGRADE_STEP, addCores, buildCards, headStartPowers, workshopFactor, loadProgress, runCores, saveBuild, waveCores, type CheckpointBuild, type UpgradeID, type Levels, type Milestone, type RunCores, type WavesProgress } from './wavesProgress';

/** What the HUD shows of a run (HudLayer). */
export interface WavesHud {
  wave: number;
  boss: boolean;
  /** 'break': between waves (breakLeft seconds to the next one); 'fight': a wave is on. */
  phase: 'break' | 'fight';
  /** The break's and the wave's clocks shown (not in the tutorial: its script brings the waves). */
  timer: boolean;
  breakLeft: number;
  /** Seconds before the next wave comes anyway (during a wave). */
  waveLeft: number;
  /** Enemies of the wave still to beat (standing or still to come), and how many it had. */
  left: number;
  total: number;
  lives: number;
  /** The lives at WAVES.maxLives: the hearts say so. */
  livesFull: boolean;
  kills: number;
  /** The timed power-ups on, with their seconds left. */
  powers: { kind: PowerKind; left: number }[];
  /** The permanent ones taken, with their levels; `full`: at the limit the Workshop allows. */
  perms: { kind: PermKind; level: number; full: boolean }[];
  /** The Workshop's abilities bought: their key, and how ready they are (1: ready). */
  abilities: { kind: 'dash' | 'shock' | 'overload' | 'turret'; ready: number; on?: boolean; /** While on, the share of its time left (the Overload's bar). */ left?: number }[];
  /** The Workshop's recharging shield (share of a life), or null without it. */
  barrier: { now: number; max: number } | null;
  /**
   * The Reflector card (null without it): whether its shield is up, the seconds it has left (up) or before it comes
   * (down: the clock runs only while a wave is on), and how far that clock is (1: up).
   */
  reflector: { on: boolean; left: number; ready: number } | null;
  /**
   * The mythic cards that come by themselves (Supernova, Chronos, Avatar): lit while on, how far their charge is (1:
   * ready), and the number on the button (the kills left, the seconds).
   */
  mythics: { id: CardID; on: boolean; ready: number; label: string }[];
  /** The cards taken (after each boss), with their levels. */
  cards: { id: CardID; level: number }[];
  /**
   * Every boss still standing (or about to come in), the oldest first, each with its wave: on the high waves one outlives
   * its wave, and its bar stays until it falls (Erick, 02/11/2026: it went away on the next wave).
   */
  bossLives: { name: string; life: number; wave: number }[];
  /** The best wave before this run. */
  record: number | null;
  /** The wave's bots against wave 1's: their life (as the damage they take shrinks) and their damage. */
  scale: { life: number; hit: number };
  /** Cores earned so far (the waves survived, the kills, the bosses; a new record adds more at the end). */
  cores: number;
  /** The energy and levels (the Horde's, and the Waves' since 18/11/2026): the level, the energy toward the next one and what it takes, the Horde's Essence; null in the tutorial. */
  horde: { level: number; energy: number; need: number; essence: number } | null;
  /**
   * The Horde's swarm (no names over its small enemies, HudLayer.updateTags). Not `horde`, which the Waves have too since
   * 18/11/2026: reading it as the Horde left the Waves' enemies with empty name tags (Erick saw a bar over their life).
   */
  swarm: boolean;
  /** The waves between the bosses (src/client/wavesEvents.ts): the wave's modifier, its challenge; null elsewhere. */
  events: EventsHud | null;
  /** The end of the Waves (FINAL): the NUCLEAR ALERT's seconds left, the towers still up (0: the Core's turn). */
  final: { left: number; towers: number } | null;
  over: boolean;
}

/** The end of a run. */
export interface WavesEnd {
  /** The wave the run reached, and the one its record holds (recordWave: never past a boss that didn't fall). */
  wave: number;
  recordWave: number;
  kills: number;
  seconds: number;
  isBest: boolean;
  /** The record before this run (when this one isn't better). */
  best: WavesRecord | null;
  /** The wave the run began on (1, or a checkpoint), and the record before it (0: none). */
  startWave: number;
  recordBefore: number;
  /** The Cores it earned, and the progress with them added. */
  cores: RunCores;
  progress: WavesProgress;
  /** Milestones reached for the first time. */
  unlocked: Milestone[];
  /** The cards taken in the run, with their levels. */
  cards: { id: CardID; level: number }[];
  /** A tester changed the run (WavesRun.setCard, goToWave): it counts for nothing (no record, Cores or ranking). */
  test: boolean;
  /**
   * The ranking's time to reach `wave` (WavesRecord.time; null: begun at a checkpoint never reached with a time, or a
   * tester's), the deaths it counts, and the checkpoint waves this run reached with their times (WavesRecord.splits).
   */
  time: number | null;
  deaths: number;
  splits: Record<number, number>;
  /**
   * What `time` adds up (Erick, 24/10/2026: the end shows the sum): the checkpoint's best time the run began from (0
   * from wave 1), the clock played until `wave` began; and the best checkpoint times before this run (a new one is a
   * record).
   */
  startTime: number;
  playTime: number;
  splitsBefore: Record<number, number>;
  /**
   * The Horde's run (src/client/hordeProgress.ts; the Waves' record, Cores and checkpoints untouched): the level reached,
   * the Essence earned and the progress with it, a new best (the wave, then the level) and the best before it.
   */
  horde?: { level: number; essence: RunEssence; progress: HordeProgress; isBest: boolean; bestWave: number; bestLevel: number };
  /** The demo's last boss down (src/client/demo.ts): the demo's summary instead of the run's end. */
  demo?: boolean;
  /** The Power the run began with (the Workshop and the starting weapon: wavesPower). */
  power?: number;
  /** Every death of the run (`deaths` counts those before the last wave began). */
  allDeaths?: number;
  /** The end of the Waves (FINAL): the Core fell (`won`), or the NUCLEAR ALERT ran out (`nuked`). */
  won?: boolean;
  nuked?: boolean;
  /** The energy this run put in the skins' chest (src/client/chest/rules.ts); null: a run that doesn't count. */
  chest?: number | null;
}

type TimedPower = 'speed' | 'rapid' | 'shield' | 'fury';

/** A bot still in the wave: standing, or with a life left to spawn. */
const inWave = (p: Player) => p.isAlive || p.lives > 0;

export interface WavesContext {
  game: Game;
  me: Player;
  /** ClientGame's bots (they think every tick); the run adds and replaces its own here. */
  bots: BotController[];
  scene: THREE.Scene;
  names: string[];
  /** The name of each boss (BOSSES). */
  bossName: (kind: BossKind | 'tower' | 'core') => string;
  /** The end of the Waves (FINAL): the Core woke up (both towers down), or the bomb dropped on the player. */
  onFinal?: (what: 'intro' | 'core' | 'nuke', at: Vec3) => void;
  /**
   * The Waves won, after the finale: ask whether to go on into the endless waves (WavesRun.goEndless) or end the run
   * (WavesRun.finishWon). Without it, the run ends.
   */
  onVictory?: () => void;
  /** Sounds of the bosses' attacks (src/client/wavesBoss.ts): a rocket or a lava bomb leaves, a beam lights up. */
  onBossLaunch?: (position: Vec3) => void;
  onBossBeam?: (position: Vec3) => void;
  randomSkin: () => SkinInfo;
  /** A wave begins (the banner, the siren). */
  onWave: (spec: WaveSpec) => void;
  /** A wave is cleared. */
  onCleared: (n: number) => void;
  /** A power-up was taken (the sound, the HUD's line); `weaponID` for a new weapon. */
  onPower: (kind: PowerKind, weaponID?: number) => void;
  /** A crate dropped a weapon on the floor (the player takes it with F, or not). */
  onWeaponDrop: (weaponID: number) => void;
  /** The bomb's blast, at the player. */
  onBomb: (position: Vec3) => void;
  /** A checkpoint wave beaten: the build saved for it (here, already: the account's copy is the caller's). */
  onCheckpointBuild?: (wave: number, build: CheckpointBuild) => void;
  /** The point is on the player's screen (the bomb hits all of it). */
  onScreen: (position: Vec3) => boolean;
  /** The Phoenix card saved the player, there. */
  onPhoenix?: (position: Vec3) => void;
  /** Reborn in Fury (the Workshop's): the respawn's blast there. */
  onRebirth?: (position: Vec3) => void;
  /** The Workshop's Overload went on (E). */
  onOverload?: (position: Vec3) => void;
  /** The Orbital card's beams light up around the player. */
  onOrbital?: (position: Vec3) => void;
  /** The mythic cards of 13/12/2026: the Supernova blew up; Chronos's time stopped or ran again; the Avatar came or went. */
  onMythic?: (kind: 'supernova' | 'chronos' | 'avatar', position: Vec3, on: boolean) => void;
  /** The Black Hole card opens there. */
  onBlackHole?: (position: Vec3) => void;
  /** The Frost Nova card went off there. */
  onFrostNova?: (position: Vec3, radius: number) => void;
  /**
   * A card taken (the admin page's card table, src/server/wavesRuns.ts; Erick, 29/11/2026: to balance them): the offer's
   * kind, its cards, the one taken, its level after it and the levels it climbed. Never a tester's run.
   */
  onCardPicked?: (pick: CardPick) => void;
  /**
   * Three cards to choose from (the game waits for WavesRun.pick): the boss fell, or wave `afterWave`
   * (5, 15, 25...) ended (the commons only), or the Horde's level `levelUp` came (every rarity, no boss's extras).
   */
  onCards: (offer: CardOffer[], afterWave?: number, levelUp?: number, crate?: Exclude<CrateCards, false>) => void;
  /** The Horde's own cards (src/client/hordeArms.ts): a shot of theirs (its tracer, its sound), rockets leaving. */
  onArmsShot?: (p1: Vec3, p2: Vec3) => void;
  onArmsRockets?: (position: Vec3) => void;
  /** A bolt of the Storm (a test card) struck there: its sound. */
  onArmsBolt?: (position: Vec3) => void;
  /** The Horde: a better crate broke (its banner): what it gave. */
  onCrateReward?: (tier: CrateTier, what: 'energy' | 'perms' | 'cards') => void;
  /** The waves between the bosses: a modifier, a mini-boss, a challenge begins, is done or lost (their banners). */
  onWaveEvent?: (key: EventKey, params?: Record<string, string | number>) => void;
  /** The Blast card: a kill's blast went off there, this far (drawn light, a few a second at most). */
  onKillBlast: (position: Vec3, radius: number) => void;
  /** The Shadow card's allies' name, the Necromancer's risen enemies' one. */
  allyName: string;
  undeadName: string;
  /** The Silver bullet card: a silver bullet went from p1 to p2. */
  onSilver: (p1: Vec3, p2: Vec3) => void;
  /** The Reflector card: the shield came up on the player. */
  onReflect: () => void;
  /** The Necromancer card: an enemy rose there, or one went back to dust (`gone`). */
  onRise: (position: Vec3, gone: boolean) => void;
  /**
   * The demo's last boss down (Erick, 29/11/2026: "cinematic, it's over"): ClientGame plays the finale (slow motion, the
   * camera closing in, every enemy blown up, the player too) and calls `done` for the end; without it, the end at once.
   */
  onDemoFinale?: (finale: DemoFinale) => void;
  /** The Workshop's abilities: a dash, a shock wave (where it went off). */
  onDash: () => void;
  onShock: (position: Vec3) => void;
  onEnd: (end: WavesEnd) => void;
  /** The wave to begin on (1, or a checkpoint reached), the weapon to spawn with, the Workshop's levels. */
  startWave: number;
  startWeapon: number;
  levels: Levels;
  /**
   * The waves' tutorial (src/client/tutorial.ts): no waves, crates or cards of the run's own, the script brings them
   * (scriptWave, scriptCrate), and nothing counts (like a tester's run).
   */
  tutorial?: boolean;
  /** The Horde (src/client/horde.ts): smaller Orbs, the energy on the floor and the levels; in test, it counts for nothing. */
  horde?: boolean;
  /** The Ascension's pacts taken (src/client/ascension.ts): the full game's Waves only. */
  ascension?: Ascension;
  /** Without the energy and levels: the Waves as before 18/11/2026, the common cards of waves 5, 15, 25... (tools/waves-sim.ts --old-cards, to compare). */
  noLevels?: boolean;
  /** The Horde: a level up (the banner, the sound; its cards come with onCards). */
  onLevelUp?: (level: number) => void;
  /** The Horde: energy taken (its sound), and how much. */
  onEnergy?: (value: number) => void;
}

/** The weapons that hit from afar: their bots go for the player nearly always (WAVES.huntBiasFar). */
const FAR_WEAPONS = new Set([WEAPON_SNIPER, WEAPON_PHOTON_RIFLE, WEAPON_BAZOOKA]);

/** The nuke bot's fiery tint in place of the red team's (WAVES.nuke): it must read as a kamikaze at a glance. */
const NUKE_TINT: Omit<SkinInfo, 'skin'> = { redDecal: [1, 0.82, 0.15], greenDecal: [1, 0.42, 0.05], blueDecal: [0.4, 0.08, 0.02] };
/** The Dasher's guns (it dashes in close). */
const DASHER_GUNS = [WEAPON_SMG, WEAPON_DUAL_MACHINE_GUN, WEAPON_SHOTGUN];
/** A giant's piece just up and untouchable (WAVE_MODS.giant.immune): a white-hot glow. */
const PIECE_GLOW: Omit<SkinInfo, 'skin'> = { redDecal: [1, 0.95, 0.85], greenDecal: [1, 0.75, 0.6], blueDecal: [1, 0.55, 0.4] };

/** The most bots that come in a tick (WAVES.spawnWithin): a long queue comes fast, not all at once. */
const SPAWN_BURST = 4;

export class WavesRun {
  private readonly renderer: WavesRenderer;
  private wave = 0;
  private spec: WaveSpec = waveSpec(1);
  private phase: 'break' | 'fight' = 'break';
  private breakLeft = WAVES.firstBreak;
  private waveLeft = 0;
  /** Bots of the wave still to come, and the wait before the next one joins. */
  private pending = 0;
  private spawnWait = 0;
  /** The bosses' Orbs, each with the wave it came on and whether it was standing last tick (one may outlive its wave). */
  private readonly bossOrbs: { p: Player; wave: number; up: boolean; moves: BossMoves | null; marks: VesuviusRenderer | null }[] = [];
  private bossPending = false;
  private nextCrate = WAVES.crates.every;
  private powers: FloorPower[] = [];
  private nextPowerID = 1;
  private timers: Record<TimedPower, number> = { speed: 0, rapid: 0, shield: 0, fury: 0 };
  /** Levels of the permanent power-ups, for the rest of the run. */
  private perms: Record<PermKind, number> = { permFire: 0, permDamage: 0, permArmor: 0, permSpeed: 0, poison: 0, ice: 0 };
  private readonly record = loadWavesRecord();
  /** Bosses beaten, and whether the boss was standing last tick. */
  private bosses = 0;
  /** Whether the player was alive last tick (a spawn: the Workshop's grenades), the second winds left. */
  private wasAlive = false;
  /** The wave of each of the player's deaths, in order (told with the run's end: the admin page's Demo screen). */
  readonly deathWaves: number[] = [];
  /** The player has spawned once (the Horde's start in the middle). */
  private started = false;
  /** The run's limit on each permanent power-up (the Workshop), the abilities' cooldowns left. */
  private permCap: number;
  private dashWait = 0;
  private shockWait = 0;
  /** The Workshop's Overload (the full game's): seconds before it can go again, and left while it is on. */
  private overloadWait = 0;
  private overloadLeft = 0;
  private turretWait = 0;
  /** The Workshop's Regeneration: seconds unhurt to wait, and the life last tick (a drop starts the wait over). */
  private regenWait = 0;
  private regenLast = 1;
  /** The Workshop's Starting Card: the choices still to come at the start (level 3: two). */
  private startCardsOwed = 0;
  /** The cards taken, the offer waiting for a choice (null: none), the kills already paid by Vampire, the Grenadier's clock. */
  /** The cards taken, at the levels picked (the offers, the saved build). */
  private readonly picked: CardLevels = {};
  /** The cards as they act: the picked levels, the Ascension card's on top (refreshCards). */
  private cards: CardLevels = {};
  /** The mythic cards of 13/12/2026: the kills when the Supernova's charge began; Chronos's and the Avatar's clocks. */
  private novaBase = 0;
  private chronosClock = 0;
  private chronosLeft = 0;
  private avatarClock = 0;
  private avatarLeft = 0;
  private readonly crushed = new Map<Player, number>();
  private offer: CardOffer[] | null = null;
  /** What the offer on screen is (the wave of a common one, undefined: the boss's), and the rerolls left (the Workshop). */
  private offerAfter: number | undefined = undefined;
  private rerolls = 0;
  /** The last wave (5, 15, 25...) whose common cards were offered; one whose cards wait for the offer on screen (0: none). */
  private commonCardsAt = 0;
  private owedCards = 0;
  /** The build as the current checkpoint wave began (saveCheckpoint keeps that one when the wave is beaten). */
  private waveBuild: { wave: number; build: CheckpointBuild } | null = null;
  private killsSeen = 0;
  /**
   * The Vampire's kills still to heal, each by its enemy's life (the Swarm's and the smallest pieces of the Giants half
   * of one: a player's feedback, Erick, 10/12/2026: the big fragile armies healed too much). Counted in onEnemyDown.
   */
  private vampireDue = 0;
  private grenadeClock = 0;
  /** The Blast card: enemies a blast killed (their own death makes no blast: no chain); the Missiles card's clock. */
  private readonly blastKills = new Set<number>();
  /** The Avatar's next crush blast, no sooner (AVATAR.boomGap). */
  private avatarBoomAt = 0;
  private missileClock = 0;
  /** The Shadow card's allies (blue bots walking beside the player), and on which side the next one goes. */
  private readonly allies: Player[] = [];
  /** The Silver bullet card's firing time loaded, the Reflector's clock, the Necromancer's risen (and their seconds left). */
  private silverCharge = 0;
  private reflectClock = 0;
  /** The Phoenix card: the wave from which its rebirth is ready. The Orbital card: its clock, its beams on (their angle, the seconds left), when each enemy may be hit again. */
  private phoenixFrom = 0;
  /** The tech crate's raiders: chosen again every half second. */
  private raiding = false;
  private raidClock = 0;
  private orbitalClock = 0;
  private orbital: { angle: number; left: number } | null = null;
  /**
   * The cards of 29/11/2026: how long the player has stood still (Stand and Deliver), where the dash's fire was last
   * left (Fire Trail; null: not dashing), the Black Hole's clock and the one pulling now.
   */
  private stillFor = 0;
  /** The Frost Nova's and the Explosive Shot's clocks (NEW_CARDS). */
  private frostClock = 0;
  /** The Frost Nova's frozen ones and where they stand (kept there: pushes and pulls don't move a block of ice). */
  private readonly frozen = new Map<Player, { x: number; y: number }>();
  private boomClock = 0;
  private trailAt: { x: number; y: number } | null = null;
  /** The Fire Trail's seconds left: the dash's burst and its slide after (NEW_CARDS.trail.slide). */
  private trailLeft = 0;
  private holeClock = 0;
  private hole: { x: number; y: number; radius: number; left: number } | null = null;
  private readonly orbitalHit = new Map<Player, number>();
  private readonly risen: { p: Player; left: number }[] = [];
  /** When the last one rose (the run's clock: one at most every NECRO_GAP seconds). */
  private risenAt = -Infinity;
  /** The nuke bots standing (WAVES.nuke): the seconds left to the blast once armed (-1: not yet), to the next siren. */
  private readonly nukers: { p: Player; fuse: number; beep: number; kami?: boolean }[] = [];
  /** The waves between the bosses (not the Horde nor a tutorial): modifiers and challenges. */
  private readonly events: WaveEvents | null = null;
  /** The special enemies past the demo's waves (wavesFoes.ts): the Shield-bearer, the Healer, the Nest; null in the Horde and the tutorial. */
  private readonly foes: WaveFoes | null = null;
  /** A test's (tools/debug/foeshots.mjs): the next bot is this one. */
  private forcedFoe: FoeKind | null = null;
  /** This wave's special enemies (wavesFoes.ts planFoes), and its Nests: the bot numbers that are one. */
  private foePlan: FoePlan | null = null;
  private readonly nestSlots = new Set<number>();
  /** The bot number that is this wave's Thief (-1: none). */
  private thiefSlot = -1;
  /** The mini-bosses standing (MINI), each with its wave and its one attack; the slot of the wave's bots that is one. */
  private minis: { p: Player; wave: number; moves: BossMoves; marks: VesuviusRenderer }[] = [];
  private miniSlot = -1;
  /** Which of this wave's bots (by the order they come in) are nuke bots, and how many came in so far. */
  private nukeSlots = new Set<number>();
  private waveSpawns = 0;
  /** The boss waves whose boss hasn't fallen yet, oldest first (a checkpoint counts once its boss fell). */
  private readonly bossesUp: number[] = [];
  /** The ranking's time when each wave began (the record's time is its wave's: recordWave). */
  private readonly reachedTimes = new Map<number, number>();
  /** Seconds before the Shadow card's fallen allies come back. */
  private allyClock = 0;
  /** A tester changed the run (the waves' Esc screen, DEBUG_USER_IDS accounts): it counts for nothing. */
  tested = false;
  /** Seconds since the first spawn (dead time too; not the pauses: Esc, the cards). */
  elapsed = 0;
  /**
   * The ranking's time when the wave being played began: the clock, plus WAVES.deathPenalty for each death before it,
   * and the deaths that counts. A run begun at a checkpoint starts from that checkpoint's best time (WavesRecord.splits,
   * counted from its first wave); null: none known. The checkpoint waves this run reached, with their times.
   */
  private reachedAt: number | null = null;
  private deathsBefore = 0;
  private firstWaveAt: number | null = null;
  private readonly splits: Record<number, number> = {};
  over = false;
  /** The tutorial's run (WavesContext.tutorial): what each of its crates drops, and the enemies of its wave. */
  private readonly script: boolean;
  private readonly scriptDrops = new Map<number, PowerKind>();
  private scriptTotal = 0;
  /**
   * The Horde (src/client/horde.ts): the enemies' size (1 elsewhere). The energy and levels (`leveling`: the Horde's and,
   * since 18/11/2026, the Waves', waves.ts LEVELS; not the tutorial): the energy on the floor and its drawing, the level,
   * the energy toward the next one, the level ups waiting for their cards, the level of the offer on screen (0: not a
   * level up's), the bots a Summoner called (they leave no energy: a Summoner left standing can't be farmed).
   */
  private readonly size: number;
  private readonly leveling: boolean;
  private readonly summoned = new Set<number>();
  /** The Swarm's and the Giants' enemies standing: their form (WAVE_MODS.giant.forms, the smallest 0). */
  private readonly forms = new Map<number, number>();
  /** A giant or a medium one fallen: its pieces, up on the next tick (WAVE_MODS.giant). */
  private pieces: { at: Vec3; form: number; angle: number }[] = [];
  /** The pieces just up, untouchable a moment, glowing (WAVE_MODS.giant.immune): ticks left, its colours before. */
  private fresh: { p: Player; ticks: number; tint: Player['teamTint'] }[] = [];
  /** The Dashers' lines on the floor (wavesFoes.ts). */
  private foeMarks: VesuviusRenderer | null = null;
  /** The Horde: the enemies' damage (HORDE.enemyHit; 1 elsewhere). */
  private readonly enemyHit: number;
  private energyFloor: FloorEnergy[] = [];
  private readonly energyRenderer: EnergyRenderer | null = null;
  /** The Horde's own cards and their drawing; the better crates' kinds (by id). */
  private readonly arms: HordeArms | null = null;
  private readonly armsRenderer: HordeArmsRenderer | null = null;
  private readonly crateTiers = new Map<number, CrateTier>();
  /** The offer on screen is an epic crate's. */
  private offerCrate: CrateCards = false;
  /** Metal crates broken while an offer was on screen: their boss's choice comes after it. */
  private metalOwed = 0;
  /** Mini-bosses down while another choice was on screen: their cards after it. */
  private miniOwed = 0;
  /** Choices that came with another one on screen (the boss down and a crate broken by the same blast): one after the other. */
  private waiting: { afterWave?: number; levelUp: number; crate: CrateCards }[] = [];
  private level = 1;
  private energy = 0;
  /** The energy picked up for the skins' chest (src/client/chest/rules.ts). */
  private chestEnergy = 0;
  private levelsOwed = 0;
  private offerLevel = 0;

  constructor(private readonly ctx: WavesContext) {
    this.renderer = new WavesRenderer(ctx.scene);
    this.script = !!ctx.tutorial;
    if (!ctx.horde && !ctx.tutorial) {
      this.foes = new WaveFoes({
        game: ctx.game,
        me: ctx.me,
        spawn: (at) => this.spawnBot(undefined, at),
        burst: (p) => this.leechBurst(p),
        healWave: (at, r) => this.renderer.blastRing(at.x, at.y, r, 'heal'),
        bot: (p) => this.ctx.bots.find((b) => b.player === p),
        pop: (at) => {
          this.renderer.blastRing(at.x, at.y, 0.8, 'ice');
          this.ctx.onRise(at, true);
        },
        onScreen: (at) => ctx.onScreen(at),
        thiefSeen: (p, seconds) => ctx.onWaveEvent?.('thief', { s: seconds, loot: p.loot ?? '' }),
        thiefGone: (p) => {
          ctx.onRise(p.currentCF.position.clone(), true);
          this.remove(p);
          track('wave_thief', { wave: this.wave, caught: false, loot: p.loot ?? '' });
          ctx.onWaveEvent?.('thief.gone');
        },
      });
      this.events = new WaveEvents({
        game: ctx.game,
        me: ctx.me,
        scene: ctx.scene,
        reds: () => this.reds(),
        addCrate: (x, y, life) => ctx.game.addCrate(x, y, 3, life).id,
        removeCrate: (id) => {
          ctx.game.crates = ctx.game.crates.filter((c) => c.id !== id);
        },
        addPod: (x, y, life) => {
          const pod = ctx.game.addCrate(x, y, 5, life);
          pod.side = ctx.me.teamID;
          return pod;
        },
        podTurret: (x, y) => {
          this.arms?.plantTurret(POD.turret, { x, y, power: POD.power });
          this.renderer.blastRing(x, y, 2.5, 'ice');
        },
        dropPerm: (x, y) => this.dropPerm(x, y),
        goldEnergy: (x, y) => {
          if (this.leveling) this.energyFloor.push({ x, y, value: Math.max(10, Math.round(this.need(this.level) * GOALS.zone.energy)), age: 0 });
        },
        announce: (key, params) => {
          if (key === 'goal.done' || key === 'goal.fail') track('wave_goal', { wave: this.wave, done: key === 'goal.done' });
          if (key === 'pod.done' || key === 'pod.fail') track('wave_pod', { wave: this.wave, done: key === 'pod.done' });
          if ((key === 'goal.done' || key === 'pod.done') && this.counts) achieve('FIRST_CHALLENGE');
          ctx.onWaveEvent?.(key, params);
        },
        onLaunch: (at) => ctx.onBossLaunch?.(at),
      });
    }
    this.tested = this.script;
    // (the save's: every type bought, every style won by the record, the Workshop's; a run of the Waves begins)
    if (!ctx.horde && !ctx.tutorial) achieveProgress();
    // The Horde: its own Essence and best (not the Waves' record, Cores, checkpoints nor report); the enemies smaller
    this.size = ctx.horde ? HORDE.enemyScale : 1;
    this.enemyHit = ctx.horde ? HORDE.enemyHit : 1;
    this.leveling = !ctx.tutorial && !ctx.noLevels;
    if (this.leveling) {
      this.energyRenderer = new EnergyRenderer(ctx.scene);
      this.armsRenderer = new HordeArmsRenderer(ctx.scene);
      this.arms = new HordeArms({
        game: ctx.game,
        me: ctx.me,
        reds: () => this.reds(),
        onShot: (p1, p2) => ctx.onArmsShot?.(p1, p2),
        onRockets: (position) => ctx.onArmsRockets?.(position),
        onScreen: (position) => ctx.onScreen(position),
        onBlast: (position, radius) => {
          this.renderer.blastRing(position.x, position.y, radius);
          ctx.onKillBlast(position, radius);
        },
        onBolt: (position) => ctx.onArmsBolt?.(position),
      });
    }
    if (ctx.horde) ctx.me.spreadScale = HORDE.spread;
    ctx.game.lifePackHeal = WAVES.lifePackHeal;
    // A run from a checkpoint: the wave before it counts as done, and a head start of power-ups
    this.wave = ctx.startWave - 1;
    this.spec = this.specOf(ctx.startWave);
    this.permCap = PERM_CAP_BASE + PERM_CAP_STEP * ctx.levels.cap;
    this.rerolls = ctx.levels.reroll;
    // The build saved when a run last beat this checkpoint: its crates' upgrades and its cards (Erick, 27/10/2026);
    // none (a checkpoint from before then): a head start of random upgrades, one every two waves skipped
    const build = ctx.startWave > 1 && !this.script ? loadProgress().builds[ctx.startWave] : undefined;
    if (build) {
      for (const k of PERM_KINDS) this.perms[k] = Math.min(this.permCap, build.perms[k] ?? 0);
      // (never more card levels than a run can have by this wave: buildCards)
      Object.assign(this.picked, buildCards(build, ctx.startWave));
      this.refreshCards();
    } else {
      for (let i = 0; i < headStartPowers(ctx.startWave); i++) {
        const k = rollPerm(this.full);
        if (k) this.perms[k]++;
      }
    }
    // The level a run that took all the energy would have by then (the next ones at their pace, not a flood of cards;
    // the cards are the build's)
    if (this.leveling && !ctx.horde && ctx.startWave > 1) this.level = expectedLevel(ctx.startWave - 1);
    // The player in the colours he chose, not the blue team's (Erick, 29/10/2026)
    ctx.me.ownColors = true;
    // The Workshop's recharging shield, full at the start
    ctx.me.barrierMax = BARRIER_SIZE[ctx.levels.barrier];
    ctx.me.barrier = ctx.me.barrierMax;
    // The Workshop's grenades make the bag bigger too: what lies on the floor fills it up to that
    ctx.me.maxGrenades = Math.max(3, 2 + ctx.levels.grenades);
    // and get only part of the damage bonuses
    ctx.me.grenadeBonus = WAVES.grenadeBonus;
    // A grenade or molotov stops his gun only while it is thrown (Erick, 01/11/2026)
    ctx.me.throwPause = WAVES.throwPause;
    // The player's own death leaves nothing on the floor (the life and the grenades come from the crates)
    ctx.me.lifePackChance = 0;
    ctx.me.grenadeDropChance = 0;
    if (!this.script) this.dropCrates(WAVES.crates.perBreak);
    window.addEventListener('pagehide', this.onPageHide);
  }

  /** The page closes mid-run: the wave reached and the Cores stay in this browser (the account gets them at the next sign-in). */
  private readonly onPageHide = (): void => {
    if (!this.over) this.leave();
    // (the desktop program: the Cores just saved go into its save file now, the page is going)
    desktopApi?.save();
  };

  /** A permanent power-up at the limit the Workshop allows. */
  private readonly full = (k: PermKind): boolean => this.perms[k] >= this.permCap;

  /** Every tick; `keys`: the Workshop's abilities asked for this tick. */
  update(keys: { dash: boolean; shock: boolean; overload?: boolean; turret?: boolean } = { dash: false, shock: false }): void {
    // (the demo's finale playing: the run stands still, ClientGame drives it)
    if (this.over || this.finale) return;
    const me = this.ctx.me;
    this.dashWait = Math.max(0, this.dashWait - TICK);
    this.shockWait = Math.max(0, this.shockWait - TICK);
    if (me.isAlive && keys.dash && this.ctx.levels.dash > 0 && this.dashWait <= 0) this.dash();
    if (me.isAlive && keys.shock && this.ctx.levels.shock > 0 && this.shockWait <= 0) this.shock();
    // The Overload (E): double attack speed a while (applyBoosts)
    this.overloadWait = Math.max(0, this.overloadWait - TICK);
    this.overloadLeft = me.isAlive ? Math.max(0, this.overloadLeft - TICK) : 0;
    const ol = this.ctx.levels.overload;
    if (me.isAlive && keys.overload && ol > 0 && this.overloadWait <= 0) {
      this.overloadWait = OVERLOAD.cooldown[ol];
      this.overloadLeft = OVERLOAD.seconds;
      track('waves_ability', { ability: 'overload', wave: this.wave });
      this.ctx.onOverload?.(me.currentCF.position.clone());
    }
    // The Turret (C): one planted where he stands, shooting on its own a while (HordeArms)
    this.turretWait = Math.max(0, this.turretWait - TICK);
    const tl = this.ctx.levels.turret ?? 0;
    if (me.isAlive && keys.turret && tl > 0 && this.turretWait <= 0 && this.arms) {
      this.turretWait = TURRET.cooldown[tl];
      this.arms.plantTurret(TURRET.lasts[tl]);
      track('waves_ability', { ability: 'turret', wave: this.wave });
    }
    if (me.isAlive || this.elapsed > 0) this.elapsed += TICK;
    // The same weapons at every spawn (the menu can't change them; a new weapon lasts one life)
    if (!me.isAlive) {
      me.nextSpawnWeapon = this.ctx.startWeapon;
      me.nextMeleeWeapon = WEAPON_KNIVES;
    }
    // A spawn: the Workshop's grenades on top of the usual ones
    if (me.isAlive && !this.wasAlive && this.ctx.levels.grenades > 0) me.nbGrenadeLeft = Math.min(me.maxGrenades, me.nbGrenadeLeft + this.ctx.levels.grenades);
    // Shadow: the allies go with the player when he falls and come back beside him when he spawns (Erick, 26/10/2026:
    // they fought on alone, even after the run was over)
    if (!me.isAlive) {
      for (const p of this.allies) if (p.isAlive) this.vanish(p);
    } else if (!this.wasAlive) this.reviveAllies();
    // The Horde: the run begins in the middle of the map (its first spawn point, tools/make-horde-map.mjs)
    if (this.ctx.horde && me.isAlive && !this.wasAlive && !this.started) {
      const at = this.ctx.game.map.dmSpawns[0];
      if (at) {
        me.currentCF.position.set(at.x, at.y, me.currentCF.position.z);
        me.lastCF.position.copy(me.currentCF.position);
      }
    }
    // Reborn in Fury (the Workshop's): a respawn after a death blasts around and is untouchable a while
    const rb = this.ctx.levels.rebirth;
    if (rb > 0 && me.isAlive && !this.wasAlive && this.started && !this.script) {
      this.blastAround(REBIRTH.radius, REBIRTH.lives[rb]);
      me.immuneTime = Math.max(me.immuneTime, REBIRTH.immune[rb]);
      this.ctx.onRebirth?.(me.currentCF.position.clone());
    }
    // The Starting Card (the Workshop's): a choice as the run begins (two at level 3)
    if (me.isAlive && !this.started && !this.script && this.ctx.levels.startCard > 0) {
      this.startCardsOwed = this.ctx.levels.startCard >= 3 ? 2 : 1;
      this.startCardsOwed--;
      this.offerCards(undefined, 0, 'start');
    }
    if (me.isAlive) this.started = true;
    // (the admin page's Demo screen: where the player dies)
    if (!me.isAlive && this.wasAlive && this.deathWaves.length < 100) this.deathWaves.push(this.waveNumber);
    this.wasAlive = me.isAlive;
    // Hurt, the fallen drop life more often (WAVES.lowLife.drops)
    {
      const { below, drops } = WAVES.lowLife;
      const hurt = me.isAlive && me.life < below && !this.script ? 1 - Math.max(0, me.life) / below : 0;
      this.ctx.game.lifeDropScale = 1 + (drops - 1) * hurt;
    }
    // A boss beaten (each of them: one may outlive its wave and meet the next one's)
    for (const boss of this.bossOrbs) {
      const up = boss.p.isAlive;
      if (boss.up && !up && boss.p.lives <= 0) {
        this.bosses++;
        const i = this.bossesUp.indexOf(boss.wave);
        this.bossesUp.splice(i >= 0 ? i : 0, 1);
        if (this.counts) this.achieveWaves(this.wave - 1);
        // A checkpoint wave already gone by with its boss alive: saved now that it fell
        const b = this.waveBuild;
        if (b && b.wave < this.wave && !this.tested && !this.ctx.horde && !this.bossesUp.some((w) => w <= b.wave)) {
          this.saveCheckpoint(b.wave, b.build);
          this.waveBuild = null;
        }
        // The demo's last boss down: the demo is over (HudLayer.showDemoEnd)
        if (DEMO && boss.wave >= DEMO_LAST_WAVE && !this.ctx.horde && !this.script) {
          const close = () => {
            this.demoDone = true;
            this.end();
          };
          if (!this.ctx.onDemoFinale) {
            close();
            return;
          }
          this.finale = true;
          this.events?.stop();
          // (the bots still to come never do)
          this.pending = 0;
          const at = boss.p.currentCF.position.clone();
          const d = (p: Player) => Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y);
          this.ctx.onDemoFinale({
            at,
            // (every Orb but the player: the enemies, his Shadow and the risen too)
            targets: () => this.ctx.game.players.filter((p): p is Player => !!p && p.isAlive && p !== this.ctx.me).sort((a, b) => d(a) - d(b)),
            remove: (p) => this.remove(p),
            done: close,
          });
          return;
        }
        // The Core fell: the end of the Waves won
        if (this.final && boss.p === this.final.core) {
          // (wave 50's, FINAL.mid: the bomb stopped, an epic card, the run goes on)
          if (this.final.mid) {
            this.final = null;
            track('waves_final', { phase: 'mid' });
            boss.moves?.calm();
            boss.up = up;
            const cards = () => this.offerCards(undefined, 0, 'core');
            if (!this.ctx.onDemoFinale) {
              cards();
              continue;
            }
            // The Core's death in slow motion, the screen shaking, every other Orb blown up (Erick, 15/12/2026); then the card
            this.finale = true;
            const at = boss.p.currentCF.position.clone();
            const d = (p: Player) => Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y);
            this.ctx.onDemoFinale({
              at,
              targets: () => this.ctx.game.players.filter((p): p is Player => !!p && p.isAlive && p !== this.ctx.me).sort((a, b) => d(a) - d(b)),
              remove: (p) => this.remove(p),
              done: () => {
                this.finale = false;
                cards();
              },
              scene: 'boss',
            });
            continue;
          }
          this.victory(boss.p);
          return;
        }
        // The boss fell: three cards of every rarity, the game waits for the choice
        this.offerCards();
      }
      boss.up = up;
    }
    // Out of lives: the end
    if (!me.isAlive && me.lives <= 0 && this.elapsed > 0) {
      this.end();
      return;
    }

    // The clocks of the break and of the wave stop while the player is dead: dying (and waiting)
    // doesn't bring the waves on, so it can't climb the record. (The tutorial's script brings its own.)
    if (this.script) {
      // nothing: scriptWave, scriptBreak
    } else if (this.phase === 'break') {
      if (me.isAlive) this.breakLeft -= TICK;
      if (this.breakLeft <= 0) this.startWave();
    } else {
      this.updateFight();
    }

    // Crates now and then during a wave
    if (this.phase === 'fight' && !this.script) {
      this.nextCrate -= TICK;
      if (this.nextCrate <= 0) {
        this.nextCrate = WAVES.crates.every;
        this.dropCrates(1);
      }
    }

    // Power-ups on the floor: taken by walking over them, gone after a while
    for (const p of this.powers) p.age += TICK;
    this.powers = this.powers.filter((p) => {
      if (p.age >= p.life) return false;
      if (me.isAlive && Math.hypot(me.currentCF.position.x - p.x, me.currentCF.position.y - p.y) < me.radius + 0.3) {
        this.take(p.kind);
        return false;
      }
      return true;
    });

    if (this.leveling) this.updateEnergy();

    // Power-ups: the timed ones run out; the player's boosts from them, the permanent levels, the Workshop and the cards
    for (const k of Object.keys(this.timers) as TimedPower[]) this.timers[k] = Math.max(0, this.timers[k] - TICK);
    this.applyBoosts();
    const card = (id: CardID) => CARD_LEVELS[id][this.cards[id] ?? 0];
    // Reflector: the shield comes up by itself now and then (its clock waits while it's up)
    if (!me.isAlive) me.reflectTime = 0;
    if (this.cards.reflect && me.isAlive && this.phase === 'fight' && me.reflectTime <= 0) {
      this.reflectClock += TICK;
      if (this.reflectClock >= REFLECT_EVERY) {
        this.reflectClock = 0;
        me.reflectTime = me.reflectSpan = REFLECT_TIME;
        this.ctx.onReflect();
      }
    }
    // The nuke bots: armed close to the player, a blast when the fuse runs out
    this.updateNukes();
    // The bosses' own attacks
    for (const b of this.bossOrbs) b.moves?.update();
    if (this.final) {
      this.updateFinal();
      if (this.over) return;
    }
    // The mini-bosses: their attack; brought down, the wave's common cards at once and a power-up
    for (const m of [...this.minis]) {
      if (m.p.isAlive) {
        m.moves.update();
        continue;
      }
      m.moves.calm();
      m.marks.dispose();
      this.minis.splice(this.minis.indexOf(m), 1);
      track('wave_mini_down', { wave: m.wave });
      // (where it fell: until 27/12/2026 its power-up fell off the map with it, and nobody ever got one)
      if (m.p.fellAt) this.dropPerm(m.p.fellAt.x, m.p.fellAt.y);
      // Its cards, every rarity as a level's (Erick, 29/11/2026: since the levels came, 18/11, it gave none, its
      // warning promising them), after a choice on screen
      if (this.offer) this.miniOwed++;
      else this.offerCards(undefined, 0, 'mini');
    }
    // The special enemies: the shields turning, the healers healing, the Nests letting bots out
    this.foes?.update(this.phase === 'fight' && !this.over);
    // The modifiers' and challenges'
    this.events?.update(this.phase === 'fight' && !this.over);
    this.sendRaiders();
    // Phoenix: one rebirth, back PHOENIX.waves waves after the one it was spent on; it saved him, the enemies pushed away
    if (me.phoenixRose) {
      me.phoenixRose = false;
      this.phoenixFrom = this.wave + PHOENIX.waves;
      this.phoenixPush();
    }
    // (after the use is counted, or it would be ready again at once)
    if (this.cards.phoenix && this.wave >= this.phoenixFrom) me.phoenix = 1;
    if (!this.cards.phoenix) me.phoenix = 0;
    // Orbital: the beams now and then (the clock waits while they turn)
    this.updateOrbital(card('orbital'));
    // The mythic cards of 13/12/2026: Supernova, Chronos, Avatar
    this.updateSupernova(this.novaNeed());
    this.updateChronos(card('chronos'));
    this.updateAvatar(card('avatar'));
    // The Horde's own cards: blades, the ring of bullets, the field, drones, homing rockets
    this.arms?.update(this.cards, true);
    // Necromancer: the risen go back to dust after a while
    for (const r of this.risen) {
      if (!r.p.isAlive) continue;
      r.left -= TICK;
      if (r.left <= 0) this.vanish(r.p);
    }
    // Shadow: the allies follow the player's strength; a fallen one comes back a few seconds later
    for (const p of this.allies) if (p.isAlive) this.allyStrength(p);
    if (this.allies.some((p) => !p.isAlive) && me.isAlive && this.phase === 'fight') {
      this.allyClock += TICK;
      if (this.allyClock >= SHADOW_ALLY.respawn) {
        this.allyClock = 0;
        this.reviveAllies();
      }
    } else this.allyClock = 0;
    // Missiles: a volley falls on enemies around now and then
    if (this.cards.missiles && me.isAlive && this.phase === 'fight') {
      this.missileClock += TICK;
      if (this.missileClock >= MISSILE_EVERY) {
        this.missileClock = 0;
        this.missiles(card('missiles'));
      }
    }
    // Regeneration (the Workshop's, the full game's): REGEN_AFTER seconds unhurt, the life comes back
    const rg = this.ctx.levels.regen;
    if (rg > 0 && me.isAlive) {
      if (me.life < this.regenLast - 1e-9) this.regenWait = REGEN_AFTER;
      else this.regenWait = Math.max(0, this.regenWait - TICK);
      if (this.regenWait <= 0 && me.life < 1 && !this.finale) me.life = Math.min(1, me.life + REGEN[rg] * TICK);
    }
    this.regenLast = me.life;
    // Berserker: below half the life, more damage (Erick, 15/10/2026; it was "Rage", more the less life was left)
    if (this.cards.rage && me.life < BERSERK_BELOW) me.damageBoost *= 1 + card('rage');
    // Vampire: life back for each kill
    if (me.kills > this.killsSeen) {
      if (this.counts) achieveKills(me.kills);
      this.killsSeen = me.kills;
    }
    // (points of life: a bigger bar fills less of it)
    if (this.vampireDue > 0) {
      // (the card's points and the Workshop's skill, the full game's: VAMPIRE)
      const points = card('vampire') + VAMPIRE[this.ctx.levels.vampire];
      if (points > 0 && me.isAlive) me.life = Math.min(1, me.life + (points * this.vampireDue) / me.lifeMax / (this.ctx.horde ? HORDE.swarm.count : 1) / this.spec.crowd);
      this.vampireDue = 0;
    }
    // Grenadier: a grenade comes back by itself now and then
    if (this.cards.grenadier && me.isAlive) {
      this.grenadeClock += TICK;
      if (this.grenadeClock >= card('grenadier')) {
        this.grenadeClock = 0;
        if (me.nbGrenadeLeft < me.maxGrenades) me.nbGrenadeLeft++;
      }
    }
    this.updateNewCards();
  }

  /**
   * The cards of 29/11/2026 (NEW_CARDS; Erick: many choices in the demo): On the Move and Stand and Deliver on the boosts
   * just made, the Bouncing Bullets' budget for this second, the Fire Trail behind a dash, the Black Hole.
   */
  private updateNewCards(): void {
    const { game, me } = this.ctx;
    const card = (id: CardID) => CARD_LEVELS[id][this.cards[id] ?? 0];
    const v = me.currentCF.vel;
    const speed = Math.hypot(v.x, v.y);
    // On the Move: faster shots while he moves; Stand and Deliver: more damage once he stood still a moment. By his keys,
    // not the speed alone: a heavy gun's recoil pushes the Orb at every shot, and with the shotgun or the dual machine gun
    // he never stood still (26/12/2026: +5% and +9% of the +50% at level 5)
    const walking = me.input.up !== me.input.down || me.input.left !== me.input.right || me.dashLeft > 0;
    if (this.cards.moving && me.isAlive && walking && speed > NEW_CARDS.moving) me.fireBoost *= 1 + card('moving');
    this.stillFor = me.isAlive && !walking ? this.stillFor + TICK : 0;
    if (this.cards.still && this.stillFor >= NEW_CARDS.standFor) me.damageBoost *= 1 + card('still');
    // Bouncing Bullets: so many bounces a second at most (a crowd of card volleys bouncing three times: the PC)
    const B = NEW_CARDS.bounce;
    me.bounceBudget = this.cards.bounce ? Math.min(B.budget, me.bounceBudget + B.budget * TICK) : 0;
    // Fire Trail: a dash leaves small fires behind, one every `gap` cells, sparing him (the burst and the slide after it)
    if (me.dashLeft > 0 && this.trailLeft <= 0 && !this.trailAt) this.trailLeft = me.dashLeft + NEW_CARDS.trail.slide;
    this.trailLeft = Math.max(0, this.trailLeft - TICK);
    if (this.cards.trail && me.isAlive && this.trailLeft > 0) {
      const at = me.currentCF.position;
      const T = NEW_CARDS.trail;
      if (!this.trailAt || Math.hypot(at.x - this.trailAt.x, at.y - this.trailAt.y) >= T.gap) {
        this.trailAt = { x: at.x, y: at.y };
        game.nextFire(new Vec3(at.x, at.y, 0.1), me.playerID, { radius: T.radius, seconds: card('trail'), damage: T.damage, every: T.every, burn: 1, spare: true, flames: 1 });
      }
    } else this.trailAt = null;
    this.updateHole(card('hole'));
    this.updateFrost(card('frost'));
    // Grenade Cluster: the small grenades his own throw out (Game.spawnCluster)
    me.clusterCount = card('cluster');
    // Explosive Shot: every so many seconds his gun's next hit blows up there (Player.boomReady / boomAt)
    const at = me.boomAt;
    if (at) {
      me.boomAt = null;
      this.boomClock = 0;
      const B = NEW_CARDS.boom;
      for (const p of this.reds()) {
        if (!p.isAlive) continue;
        const d = Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y);
        if (d >= B.radius + p.radius || game.map.rayTest(at.clone(), p.currentCF.position.clone(), new Vec3())) continue;
        p.hitSV(WEAPON_GRENADE, me, B.power * Math.max(0.3, 1 - d / (B.radius * 1.5)));
      }
      this.renderer.blastRing(at.x, at.y, B.radius);
      this.ctx.onKillBlast(at, B.radius);
    }
    if (this.cards.boom) {
      this.boomClock += TICK;
      if (!me.boomReady && this.boomClock >= card('boom')) me.boomReady = true;
    } else me.boomReady = false;
  }

  /**
   * The Frost Nova card (13/12/2026, Erick): every NEW_CARDS.frost.every seconds of fighting, the enemies in sight within
   * its reach freeze for the card's seconds (no moving, no shooting: Player.frozenLeft); the bosses only slowed. Its clock
   * waits for an enemy in reach.
   */
  private updateFrost(seconds: number): void {
    const { game, me } = this.ctx;
    const F = NEW_CARDS.frost;
    for (const [p, at] of this.frozen) {
      if (!p.isAlive || p.frozenLeft <= 0) {
        this.frozen.delete(p);
        continue;
      }
      p.currentCF.position.x = at.x;
      p.currentCF.position.y = at.y;
      p.currentCF.vel.set(0, 0, 0);
    }
    if (!seconds || !me.isAlive) return;
    if (this.phase === 'fight') this.frostClock = Math.min(F.every, this.frostClock + TICK);
    if (this.frostClock < F.every) return;
    const at = me.currentCF.position;
    const hit = this.reds().filter((p) => p.isAlive && !p.iceImmune && Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y) < F.radius + p.radius && !game.map.rayTest(at.clone(), p.currentCF.position.clone(), new Vec3()));
    if (!hit.length) return;
    this.frostClock = 0;
    for (const p of hit) {
      p.chillLeft = Math.max(p.chillLeft, seconds);
      if (this.isBoss(p)) {
        p.chill = Math.max(p.chill, F.boss);
        continue;
      }
      p.chill = 1;
      p.frozenLeft = seconds;
      p.currentCF.vel.set(0, 0, 0);
      this.frozen.set(p, { x: p.currentCF.position.x, y: p.currentCF.position.y });
    }
    this.renderer.blastRing(at.x, at.y, F.radius, 'ice');
    this.ctx.onFrostNova?.(at.clone(), F.radius);
  }

  /**
   * The Black Hole card: every NEW_CARDS.hole.every seconds of fighting, for `time` seconds, the enemies within its reach
   * are pulled to the thickest crowd in sight near the player (the bosses a little); its clock waits for a crowd.
   */
  private updateHole(radius: number): void {
    const { game, me } = this.ctx;
    const H = NEW_CARDS.hole;
    if (!radius || !me.isAlive) {
      this.hole = null;
      return;
    }
    if (!this.hole) {
      if (this.phase !== 'fight') return;
      this.holeClock = Math.min(H.every, this.holeClock + TICK);
      if (this.holeClock < H.every) return;
      // (where: the enemy in sight within `range` with the most others within the reach)
      const at = me.currentCF.position;
      const near = this.reds().filter((p) => p.isAlive && Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y) < H.range && !game.map.rayTest(at.clone(), p.currentCF.position.clone(), new Vec3()));
      let best: Player | null = null;
      let most = 0;
      for (const p of near) {
        let n = 0;
        for (const q of near) if (Math.hypot(q.currentCF.position.x - p.currentCF.position.x, q.currentCF.position.y - p.currentCF.position.y) < radius) n++;
        if (n > most) {
          most = n;
          best = p;
        }
      }
      // (a lone enemy: worth waiting for a crowd, a moment more)
      if (!best || most < 2) return;
      this.holeClock = 0;
      this.hole = { x: best.currentCF.position.x, y: best.currentCF.position.y, radius, left: H.time };
      this.ctx.onBlackHole?.(new Vec3(this.hole.x, this.hole.y, 0.25));
    }
    const h = this.hole;
    h.left -= TICK;
    for (const p of this.reds()) {
      if (!p.isAlive) continue;
      const dx = h.x - p.currentCF.position.x;
      const dy = h.y - p.currentCF.position.y;
      const d = Math.hypot(dx, dy);
      if (d >= h.radius + p.radius || d < 0.15) continue;
      const pull = H.pull * TICK * (p !== this.final?.core && this.bossOrbs.some((b) => b.p === p) ? H.boss : p.knockScale);
      p.currentCF.vel.x += (dx / d) * pull;
      p.currentCF.vel.y += (dy / d) * pull;
    }
    if (h.left <= 0) this.hole = null;
  }

  // ---------------------------------------------------------------- waves

  /**
   * Three cards of an offer's kind, dealt or dealt again (reroll: until 26/12/2026 it didn't know the mini-boss's and the
   * Starting Card's, and swapped them for a boss's far better deal). The metal crate's: the boss's deal.
   */
  private deal(commonOnly: boolean, levelUp: number, crate: CrateCards): CardOffer[] {
    return dealCards(this.wave, this.picked, commonOnly, levelUp > 0 || crate === 'mini' || crate === 'start', { horde: this.ctx.horde, crate: crate === 'epic' || crate === 'core', dash: this.ctx.levels.dash > 0 });
  }

  /**
   * Three cards to choose from, the game waiting (offerCards: one of them a card already taken, maybe two
   * levels at once): of every rarity when the boss falls, the commons only after wave `afterWave` (5, 15, 25...:
   * a choice every 5 waves, Erick, 13/10/2026).
   */
  private offerCards(afterWave?: number, levelUp = 0, crate: CrateCards = false): void {
    if (this.offer) {
      this.waiting.push({ afterWave, levelUp, crate });
      return;
    }
    const offer = this.deal(afterWave !== undefined, levelUp, crate);
    if (!offer.length) return;
    this.offer = offer;
    this.offerAfter = afterWave;
    this.offerLevel = levelUp;
    this.offerCrate = crate;
    track('waves_cards', { wave: this.wave, offer: offer.map((o) => (o.up > 1 ? `${o.id}+${o.up}` : o.id)).join(','), boss: afterWave === undefined && !levelUp && !crate, ...(levelUp ? { level: levelUp } : {}), ...(crate ? { crate } : {}) });
    this.ctx.onCards(offer, afterWave, levelUp || undefined, crate || undefined);
  }

  /**
   * Waves 5, 15, 25... (COMMON_CARDS_EVERY, not the boss's 10, 20, 30...): their common cards once the wave is over (cleared, or its
   * time up), once; after the boss's if both come at the same moment (a late boss falling as the last enemy).
   */
  private commonCardsAfter(n: number): void {
    // (the Horde, and the Waves since 18/11/2026: the cards come with the levels; the tutorial has none either)
    if (this.leveling || n % COMMON_CARDS_EVERY !== 0 || n % 10 === 0 || this.commonCardsAt >= n) return;
    this.commonCardsAt = n;
    if (this.offer) this.owedCards = n;
    else this.offerCards(n);
  }

  /** This run counts for the Steam achievements: not a test run, not the Horde, not the tutorial. */
  private get counts(): boolean {
    return !this.tested && !this.script && !this.ctx.horde;
  }

  /** The Steam achievements of the waves beaten up to `wave`, never past a boss still up (as the record). */
  private achieveWaves(wave: number): void {
    const up = this.bossesUp.length ? Math.min(...this.bossesUp) - 1 : Infinity;
    achieveWaves(Math.min(wave, up));
  }

  private startWave(): void {
    // The wave that ends on its time: its cards (waves 5, 15, 25...) if it wasn't cleared
    this.commonCardsAfter(this.wave);
    // The bots (and the boss) the last wave still had to send come too
    const carried = this.pending;
    const bossLate = this.bossPending;
    // A checkpoint wave beaten (the next one begins): the build the run had as that wave began is saved for it (not
    // what its boss gave: a run begun there plays that wave and its boss again)
    // (and only once its boss fell: Erick, 01/11/2026; else when it does, a later wave)
    if (this.wave >= CHECKPOINT && this.wave % CHECKPOINT === 0 && !this.tested && !this.ctx.horde && this.waveBuild?.wave === this.wave && !this.bossesUp.some((w) => w <= this.wave)) {
      this.saveCheckpoint(this.wave, this.waveBuild.build);
      this.waveBuild = null;
    }
    if (this.wave > 0) this.events?.waveOver(waveCores(this.wave));
    this.wave++;
    if (this.counts) this.achieveWaves(this.wave - 1);
    if (!this.script) steamPresence({ wave: this.wave, steam_display: this.ctx.horde ? '#Horde' : '#Wave' });
    if (this.wave % CHECKPOINT === 0) this.waveBuild = { wave: this.wave, build: this.build() };
    // Its modifier (before its numbers: the Elite one brings fewer, the Snipers' their weapons)
    const mod = this.events?.rollMod(this.wave) ?? null;
    if (mod) track('wave_mod', { wave: this.wave, mod });
    if (mod && this.counts) achieveMod(mod);
    this.spec = this.specOf(this.wave);
    this.phase = 'fight';
    this.deathsBefore = this.ctx.me.deaths;
    this.firstWaveAt ??= this.elapsed;
    const fromStart = this.ctx.startWave === 1;
    const base = fromStart ? 0 : (this.record?.splits[this.ctx.startWave] ?? null);
    this.reachedAt = base === null ? null : base + this.elapsed - (fromStart ? 0 : this.firstWaveAt) + WAVES.deathPenalty * this.deathsBefore;
    if (this.reachedAt !== null && this.wave % CHECKPOINT === 0) this.splits[this.wave] = Math.round(this.reachedAt);
    if (this.reachedAt !== null) this.reachedTimes.set(this.wave, Math.round(this.reachedAt));
    this.waveLeft = this.spec.seconds;
    this.pending = this.spec.total + carried;
    // Its nuke bots (nukeBots): spread over its bots, the first early and the last towards the end (WAVES.nuke.spread)
    this.waveSpawns = 0;
    this.nukeSlots.clear();
    const nukes = Math.min(nukeBots(this.wave), this.pending);
    const [early, late] = WAVES.nuke.spread;
    for (let i = 0; i < nukes; i++) {
      const at = nukes === 1 ? early : early + ((late - early) * i) / (nukes - 1);
      let slot = Math.round((at + (Math.random() - 0.5) * WAVES.nuke.jitter) * this.pending);
      slot = Math.max(0, Math.min(this.pending - 1, slot));
      while (this.nukeSlots.has(slot)) slot = (slot + 1) % this.pending;
      this.nukeSlots.add(slot);
    }
    // Its mini-boss (MINI: waves 5, 15, 25...), one of its bots
    this.miniSlot = -1;
    if (this.events && isMiniWave(this.wave)) {
      let slot = Math.min(this.spec.total - 1, Math.round(this.spec.total * MINI.slot));
      while (this.nukeSlots.has(slot)) slot++;
      this.miniSlot = slot;
    }
    // Its special enemies (wavesFoes.ts), maybe: which, how many, how strong; its Nests among its first half of bots
    this.foePlan = this.foes && !this.finalWave ? planFoes(this.wave + (this.ctx.ascension?.foesAhead ?? 0), this.spec.boss) : null;
    this.nestSlots.clear();
    for (let i = 0; i < (this.foePlan?.nests ?? 0); i++) {
      let slot = Math.min(this.spec.total - 1, 2 + Math.floor(Math.random() * Math.max(1, this.spec.total * 0.5)));
      while (this.nukeSlots.has(slot) || slot === this.miniSlot || this.nestSlots.has(slot)) slot++;
      this.nestSlots.add(slot);
    }
    // Its Thief, maybe: one of its bots, neither its first ones nor its last
    this.thiefSlot = -1;
    if (this.foes && this.leveling && !this.finalWave && rollThief(this.wave, this.spec.boss)) {
      let slot = Math.floor(this.spec.total * (0.2 + 0.4 * Math.random()));
      while (this.nukeSlots.has(slot) || slot === this.miniSlot || this.nestSlots.has(slot)) slot++;
      this.thiefSlot = slot;
    }
    this.spawnWait = 0.5;
    this.bossPending = this.spec.boss || bossLate;
    if (this.spec.boss) this.bossesUp.push(this.wave);
    // The last wave (FINAL): the towers and the NUCLEAR ALERT instead of its boss
    if (this.finalWave) {
      this.bossPending = bossLate;
      this.startFinal();
    }
    this.nextCrate = WAVES.crates.every;
    track('wave_start', { wave: this.wave, boss: this.spec.boss });
    this.ctx.onWave(this.spec);
    this.events?.begin(this.spec);
    // The Shadow card's allies fallen in the last wave come back
    this.reviveAllies();
  }

  /**
   * Whether `p` holds the wave back (in it: inWave). Never a Nest nor its bots (Erick, 20/12/2026: a Nest left standing,
   * or its bots, must not keep the next wave from coming; they stay into it), nor a Thief (it runs from him).
   */
  /** A giant or a medium one fell at `at`: its pieces of the next form, each its own way (up on the next tick). */
  private split(at: Vec3, form: number): void {
    const n = WAVE_MODS.giant.split;
    const turn = Math.random() * Math.PI * 2;
    for (let k = 0; k < n; k++) this.pieces.push({ at: at.clone(), form: form - 1, angle: turn + (k * Math.PI * 2) / n + (Math.random() - 0.5) * 0.6 });
  }

  private holding(p: Player): boolean {
    return inWave(p) && p.foe !== 'nest' && p.foe !== 'thief' && !this.foes?.isBrood(p);
  }

  private updateFight(): void {
    const reds = this.reds();
    // In the wave: standing, or with a life left to spawn. A fallen bot with no life left keeps
    // "pressing" to respawn (spawnRequested stays on, the game refuses): it must not count, else
    // the fallen ones filled the wave's limit and nobody came any more (the wave 3 that never began)
    // The pieces of the giants fallen (WAVE_MODS.giant): thrown out each its own way, untouchable a moment, glowing
    const G = WAVE_MODS.giant;
    for (const f of this.fresh) {
      if (--f.ticks > 0) continue;
      if (f.p.isAlive && this.forms.has(f.p.playerID)) {
        f.p.hurtOnlyBy = null;
        f.p.teamTint = f.tint;
      }
    }
    this.fresh = this.fresh.filter((f) => f.ticks > 0);
    for (const s of this.pieces.splice(0)) {
      const x = s.at.x + Math.cos(s.angle) * 0.3;
      const y = s.at.y + Math.sin(s.angle) * 0.3;
      const open = this.ctx.game.map.cellAt(Math.floor(x), Math.floor(y))?.passable;
      const p = this.spawnBot(undefined, open ? new Vec3(x, y, 0) : s.at, s.form);
      if (!p?.isAlive) continue;
      p.currentCF.vel.set(Math.cos(s.angle) * G.fly, Math.sin(s.angle) * G.fly, 0);
      this.fresh.push({ p, ticks: Math.round(G.immune / TICK), tint: p.teamTint });
      p.hurtOnlyBy = [];
      p.teamTint = PIECE_GLOW;
    }
    const standing = reds.filter((p) => this.holding(p)).length;
    // Bots join a few each second, all of them (only the game's player slots can hold some back); faster when many are
    // left: all of them in by WAVES.spawnWithin of the wave's time, up to SPAWN_BURST in a tick
    this.spawnWait -= TICK;
    const window = this.waveLeft - this.spec.seconds * (1 - WAVES.spawnWithin);
    const gap = Math.min(this.spec.spawnGap, Math.max(TICK / SPAWN_BURST, window / Math.max(1, this.pending)));
    let full = false;
    for (let n = 0; this.spawnWait <= 0 && this.pending > 0 && n < SPAWN_BURST; n++) {
      this.spawnWait += gap;
      if (!this.spawnBot()) {
        // (no player slot free: try again a moment later; the boss doesn't wait for them, below)
        this.spawnWait = Math.max(this.spawnWait, gap);
        full = true;
        break;
      }
      this.pending--;
    }
    if (this.pending === 0) this.spawnWait = Math.max(this.spawnWait, 0);
    // The last wave's bots keep coming while it lasts (FINAL.crowd standing at most)
    if (this.final && this.pending === 0 && standing < FINAL.crowd) this.pending = 1;
    // The boss comes after the first bots
    if (this.bossPending && this.wave > 0 && (full || this.spec.total - this.pending >= Math.min(2, this.spec.total))) {
      this.bossPending = false;
      this.spawnBoss();
    }
    // Cleared: nobody left to come or standing
    // Time's up: the next wave comes, whoever is still standing stays (the clock waits while the player is dead)
    if (this.ctx.me.isAlive) this.waveLeft -= TICK;
    // (the demo: its last wave goes on until its boss falls, never the next one)
    if (this.waveLeft <= 0 && ((DEMO && this.wave >= DEMO_LAST_WAVE && !this.ctx.horde) || this.final)) this.waveLeft = 0;
    else if (this.waveLeft <= 0) {
      this.startWave();
      return;
    }
    if (this.pending === 0 && !this.bossPending && standing === 0) {
      this.phase = 'break';
      this.breakLeft = breakAfter(this.wave);
      this.dropCrates(WAVES.crates.perBreak);
      // The Workshop's breather: some life back
      const me = this.ctx.me;
      if (me.isAlive) me.life = Math.min(1, me.life + BREATHER[this.ctx.levels.breather]);
      this.ctx.onCleared(this.wave);
      this.commonCardsAfter(this.wave);
    }
  }

  private reds(): Player[] {
    return this.ctx.game.players.filter((p): p is Player => !!p && p.teamID === PLAYER_TEAM_RED);
  }

  /**
   * One more bot for the wave: a fallen one comes back with new weapons and skill, or a new one.
   * `escort`: it walks beside that one (the boss), on that side. `at`: a Summoner's call, up right there, plain and not
   * one of the wave's count. `split`: a Giants' wave piece (its form, WAVE_MODS.giant.forms), up at `at` where the
   * bigger one fell, standing in the wave (not counted among the ones to come).
   */
  private spawnBot(escort?: { of: Player; side: number }, at?: Vec3, split?: number): Player | null {
    const { game, bots } = this.ctx;
    // The wave's nuke bot (WAVES.nuke), never one of the boss's escorts
    const nuke = !escort && !at && this.nukeSlots.has(this.waveSpawns);
    // The wave's mini-boss (MINI), a kamikaze (the Kamikazes modifier)
    const mini = !escort && !at && !nuke && this.waveSpawns === this.miniSlot;
    const kami = !escort && !at && !nuke && !mini && this.events?.mod === 'kamikaze' && Math.random() < WAVE_MODS.kamikaze.share;
    // One of the special enemies (wavesFoes.ts): never in a Swarm's nor a Giants' wave (their forms)
    const plain = !escort && !at && !nuke && !mini && !kami && split === undefined && this.events?.mod !== 'swarm' && this.events?.mod !== 'giant';
    const foe = !this.foes || !plain ? null : (this.forcedFoe ?? (this.waveSpawns === this.thiefSlot ? 'thief' : this.nestSlots.has(this.waveSpawns) ? 'nest' : rollFoe(this.foePlan, (k) => this.foes!.up(k))));
    // (the Dasher comes in close: a gun for close up, never a sniper's, a photon rifle nor fire; Erick, 21/12/2026)
    const pool = foe === 'dasher' ? DASHER_GUNS : this.spec.weapons;
    const loadout = { primary: pool[Math.floor(Math.random() * pool.length)], secondary: nuke ? WEAPON_NUCLEAR : WEAPON_KNIVES };
    // A fallen enemy's Orb (never a Shadow ally's nor a risen one's: they kept their name and side and took a new skin)
    // (nor a mini-boss's or a nuke bot's whose fall this tick was not seen to yet: taken again at once, an ordinary enemy
    // went on with the mini-boss's attack or the armed nuke, and the mini-boss's cards waited for that one to fall)
    const unseen = (p: Player) => this.minis.some((m) => m.p === p) || this.nukers.some((n) => n.p === p);
    let i = bots.findIndex((b) => !this.isBoss(b.player) && !b.player.isAlive && b.player.lives <= 0 && !this.allies.includes(b.player) && !this.risen.some((r) => r.p === b.player) && !unseen(b.player));
    let p: Player | null = i >= 0 ? bots[i].player : null;
    if (!p) {
      // (the last WAVES.bossRoom player slots kept for the bosses: with the crowd a late wave can fill all the others)
      if (game.players.filter((x) => x).length >= game.players.length - WAVES.bossRoom) return null;
      p = game.addPlayer(this.ctx.names[bots.length % this.ctx.names.length], true);
      if (!p) return null;
      p.teamID = PLAYER_TEAM_RED;
      i = bots.length;
    }
    // (a fallen giant's Orb taken again before its fall was counted, a Kill Blast's chain: its pieces come all the same)
    const stale = this.forms.get(p.playerID);
    if (stale !== undefined && !p.isAlive) {
      this.forms.delete(p.playerID);
      if (stale > 0 && p.fellAt) this.split(p.fellAt, stale);
    }
    // (fallen frozen and up again in the same tick, with Chronos: it was pulled back to where the last one fell)
    this.frozen.delete(p);
    // (one of a Nest's bots no more: its Orb is another bot now)
    this.foes?.dropBrood(p);
    // (a fallen Thief's Orb taken again before its fall was counted: its crate all the same)
    if (this.foes?.dropThief(p) && !p.isAlive && p.fellAt) this.thiefCaught(p, p.fellAt.clone());
    // (a Summoner's: no energy when it falls)
    if (at && split === undefined) this.summoned.add(p.playerID);
    else this.summoned.delete(p.playerID);
    // The Swarm's and the Giants' (WAVE_MODS): its form, the smallest 0 (a Giants' wave's start as giants)
    const mod = this.events?.mod;
    const form = split ?? (!escort && !at && !nuke && !mini && !kami && !foe ? (mod === 'swarm' ? 0 : mod === 'giant' ? WAVE_MODS.giant.forms.length - 1 : -1) : -1);
    // Hurt the moment it spawns (Erick, 26/10/2026; also a reused Orb)
    p.spawnImmune = false;
    p.skin = this.ctx.randomSkin();
    p.lives = 1;
    p.spawnRequested = false;
    p.timeToSpawn = 0;
    // Tougher and harder hitting each wave (waveSpec), a little slower than the player
    p.damageScale = this.spec.toughness;
    p.damageBoost = this.spec.hitBoost * this.enemyHit;
    // The Horde's swarm: weaker, many more of them (HORDE.swarm)
    if (this.ctx.horde) {
      p.damageScale /= HORDE.swarm.life;
      p.damageBoost *= HORDE.swarm.hit;
    }
    // The crowd (waves.ts CROWD): crowd times as many, each with 1/crowd of the life and the damage, and of the chance to
    // leave a life pack or its weapon (as many on the floor as before); never the mini-boss, the nuke bot nor the boss's escorts
    const crowd = nuke || mini || escort || foe ? 1 : this.spec.crowd;
    p.damageScale *= crowd;
    p.damageBoost /= crowd;
    p.speedBoost = WAVES.botSpeed;
    // What lies on the floor (life packs, grenades) is the player's; a fallen bot doesn't always leave one
    p.takesLifePacks = false;
    p.lifePackChance = WAVES.lifePackChance / crowd;
    // Grenades: none (only the crates give them, since 19/10/2026; one at the life pack's chance before)
    p.grenadeDropChance = 0;
    // Its weapon: seldom (the life pack's chance)
    p.weaponDropChance = WAVES.weaponDropChance / crowd;
    // They come in from the map's edges, never out of its middle
    p.edgeSpawn = true;
    // An elite, maybe (waves.ts): its traits on top of the wave's numbers (the nuke bot: none, its own mark)
    // (the Elite modifier: every one of them)
    const traits = nuke || at || mini || kami || foe || form >= 0 ? [] : rollElite(this.wave, this.events?.mod === 'elite');
    const strength = eliteStrength(this.wave);
    p.badges = nuke ? ['nuke'] : traits;
    p.radius = 0.25;
    p.wallRadius = 0;
    p.lifeMax = 1;
    p.pointScale = 1;
    p.countdown = 0;
    p.knockScale = WAVES.knock;
    p.executable = true;
    p.teamTint = null;
    // (what its Orb had before stays with that one: a Leech's or a giant's piece fallen while nothing hurt it (the
    // Supernova) came back as an enemy nothing could hurt; a tower's steadier gun)
    p.hurtOnlyBy = null;
    this.fresh = this.fresh.filter((f) => f.p !== p);
    p.weaponBoost = 1;
    p.armorBoost = p.drag = 1;
    p.raider = false;
    p.spreadScale = 1;
    p.recoilScale = 1;
    p.foe = null;
    p.loot = null;
    p.guardBlock = 0;
    p.clinging = false;
    p.barrierMax = 0;
    p.barrier = 0;
    // Every elite: twice the life, a little more damage and defense, a little bigger, darker red (ELITE)
    if (traits.length) {
      p.lifeMax = ELITE.life;
      p.damageBoost *= ELITE.hit;
      p.damageScale *= ELITE.tough;
      p.radius = ELITE.radius;
      p.teamTint = ELITE.tint;
    }
    if (traits.includes('fast')) p.speedBoost = Math.min(1.9, WAVES.botSpeed * strength.speed);
    if (traits.includes('brute')) {
      p.damageBoost *= strength.hit;
      p.radius = 0.33;
    }
    if (traits.includes('tank')) p.damageScale *= strength.tough;
    // The Fast modifier: all of them quicker, and the ice shots don't slow them
    p.iceImmune = mod === 'fast';
    if (mod === 'fast') p.speedBoost = Math.min(WAVE_MODS.fast.top, p.speedBoost * WAVE_MODS.fast.speed);
    // The Swarm's and the Giants' forms: life, damage, size, speed
    if (form >= 0) {
      const f = WAVE_MODS.giant.forms[form];
      p.damageScale /= f.life;
      p.damageBoost *= f.hit;
      p.radius = 0.25 * f.scale;
      p.speedBoost *= f.speed;
      // (a giant slides along the walls as an Orb does: else it got stuck in the corners, as the boss)
      if (p.radius > 0.3) p.wallRadius = 0.3;
      this.forms.set(p.playerID, form);
    } else this.forms.delete(p.playerID);
    // (the Horde's Orbs are smaller)
    p.radius *= this.size;
    bots[i] = new BotController(p, traits.includes('sniper') ? 1 : this.spec.skill, loadout);
    // Less fire on them, and fewer molotovs in the first waves (WAVES.fire, WAVES.molotov)
    p.fireTaken = WAVES.fire.enemy;
    bots[i].molotovRate = molotovRate(this.wave);
    if (traits.includes('sniper')) bots[i].aimScale = strength.aim;
    // The Horde: they shoot only once near the player (HORDE.fireRange)
    if (this.ctx.horde) bots[i].fireRange = HORDE.fireRange;
    // They come at the player until they can shoot him well; only the marksmen keep their distance (WAVES.stand)
    const keeps = traits.includes('sniper') || loadout.primary === WEAPON_SNIPER || loadout.primary === WEAPON_PHOTON_RIFLE;
    bots[i].rush = !keeps && (!this.ctx.horde || traits.includes('brute') || traits.includes('fast') || Math.random() < HORDE.swarm.rush);
    bots[i].holdGround = traits.includes('tank') || foe === 'guard';
    // (the mini-boss, the Shield-bearer and the Dasher go on right up to him, as the bosses that charge)
    if (bots[i].rush && !this.ctx.horde && !mini && foe !== 'guard' && foe !== 'dasher') {
      const S = WAVES.stand;
      bots[i].standOff = S.least + (Math.random() < WAVES.rushShare ? 0 : Math.random() * S.more);
      bots[i].backOff = bots[i].holdGround ? 0 : S.back;
    }
    if (escort) {
      bots[i].escort = escort.of;
      bots[i].escortSide = escort.side;
      // A little faster than the boss, to catch up with it
      p.speedBoost = Math.max(p.speedBoost, WAVES.botSpeed * 1.15);
    }
    // They come for the player, wherever they are, and shoot him first unless one of his allies is much closer (those
    // hitting from afar, nearly always him: they must keep him on the move)
    bots[i].hunt = this.ctx.me;
    bots[i].huntBias = FAR_WEAPONS.has(loadout.primary) ? WAVES.huntBiasFar : WAVES.huntBias;
    if (nuke) {
      // Fast and straight at the player, the nuke kept on its Orb (it never drops it: the run sets it off), fiery, and
      // as tough as the wave's boss (its life as the boss's: a big bar, real hits, spawnBoss)
      p.speedBoost = WAVES.nuke.speed;
      p.teamTint = NUKE_TINT;
      const tough = WAVES.boss.damageScale * bossStrength(this.wave).tough;
      p.damageScale = WAVES.boss.defence * this.spec.toughness;
      p.lifeMax = (WAVES.nuke.life * WAVES.boss.lifeEarly * WAVES.boss.defence) / tough;
      p.pointScale = p.lifeMax;
      bots[i].rush = true;
      bots[i].charge = this.ctx.me;
      bots[i].holdMelee = true;
      // Only the player: it never turns on his Shadow or risen ones (Erick, 01/11/2026)
      bots[i].huntBias = Infinity;
      this.nukers.push({ p, fuse: -1, beep: 0 });
    }
    if (kami) {
      // A kamikaze: no gun, quick and straight at the player, a grenade's blast when close (WAVE_MODS.kamikaze)
      p.speedBoost = WAVE_MODS.kamikaze.speed;
      p.teamTint = NUKE_TINT;
      p.badges = ['kami'];
      bots[i].rush = true;
      bots[i].charge = this.ctx.me;
      bots[i].huntBias = Infinity;
      this.nukers.push({ p, fuse: -1, beep: 0, kami: true });
    }
    if (foe) {
      // A special enemy (wavesFoes.ts): its colours, its mark (no icon: its gear says it), its numbers
      p.foe = foe;
      // (stronger as the waves go on, much more from 80: foePower)
      const power = foePower(this.wave + (this.ctx.ascension?.foesAhead ?? 0));
      p.skin = { ...p.skin, skin: FOE_SKIN[foe] };
      p.teamTint = FOE_TINT[foe];
      if (foe === 'guard') {
        p.lifeMax = FOES.guard.life * power;
        p.guardBlock = Math.min(FOES.guard.blockTop, FOES.guard.block + 0.05 * (power - 1));
        p.speedBoost *= FOES.guard.speed;
        p.radius = 0.27;
        bots[i].rush = true;
        // (never pushed back either: it walks in behind its shield, Erick, 22/12/2026)
        p.knockScale = 0;
      } else if (foe === 'leech') {
        // Fast, fragile, no gun, straight at the player (and his speed bonus followed, as the kamikazes')
        p.lifeMax = FOES.leech.life * power ** 0.5;
        p.radius = FOES.leech.radius;
        p.speedBoost = FOES.leech.speed * (1 + 0.1 * (power - 1)) * (1 + CHASE_FOLLOW * Math.max(0, this.ctx.me.speedBoost - 1));
        p.lifePackChance = 0;
        p.weaponDropChance = 0;
        bots[i].rush = true;
        bots[i].charge = this.ctx.me;
        bots[i].huntBias = Infinity;
      } else if (foe === 'healer') {
        p.lifeMax = FOES.healer.life * power;
        bots[i].rush = false;
      } else if (foe === 'drone') {
        p.lifeMax = FOES.drone.life * power;
      } else if (foe === 'dasher') {
        p.lifeMax = FOES.dasher.life * power;
        p.speedBoost *= FOES.dasher.speed;
        p.radius = 0.26;
        bots[i].rush = true;
      } else if (foe === 'bubble') {
        p.lifeMax = FOES.bubble.life * power;
        bots[i].rush = true;
      } else if (foe === 'thief') {
        // No gun; a little faster than the player, and a share of his speed bonus (as the Leech)
        p.lifeMax = FOES.thief.life * power;
        p.loot = rollLoot(this.full, this.ctx.me.life < WAVES.lowLife.below, !!this.ctx.ascension?.noHeal);
        p.speedBoost = FOES.thief.speed * (1 + CHASE_FOLLOW * Math.max(0, this.ctx.me.speedBoost - 1));
        p.lifePackChance = 0;
        p.weaponDropChance = 0;
        bots[i].rush = true;
        bots[i].holdMelee = true;
        bots[i].huntBias = Infinity;
      } else {
        p.lifeMax = FOES.nest.life * power;
        p.pointScale = p.lifeMax;
        p.radius = FOES.nest.radius;
        p.wallRadius = 0.3;
        p.speedBoost = 0;
        p.knockScale = 0;
        p.executable = false;
        p.lifePackChance = 1;
        bots[i].rush = false;
        bots[i].huntBias = Infinity;
      }
    }
    // (the nuke bots, the kamikazes and the Leeches go all the way to him: no stopping to shoot)
    if (bots[i].charge) bots[i].standOff = bots[i].backOff = 0;
    if (mini) {
      // The mini-boss (MINI): big, much more life, harder hitting, one of the bosses' attacks
      this.miniSlot = -1;
      p.lifeMax = MINI.life;
      p.pointScale = p.lifeMax;
      p.damageBoost *= MINI.hit * (this.wave === MINI.at ? MINI.firstHit : 1);
      p.radius = MINI.radius * this.size;
      p.wallRadius = 0.3 * this.size;
      p.executable = false;
      p.badges = ['mini'];
      p.teamTint = ELITE.tint;
      p.lifePackChance = 1;
      p.weaponDropChance = 1;
      bots[i].rush = true;
      const marks = new VesuviusRenderer(this.ctx.scene);
      const host: BossHost = {
        game,
        me: this.ctx.me,
        scene: this.ctx.scene,
        summon: (to) => this.spawnBot(undefined, to),
        onLaunch: (to) => this.ctx.onBossLaunch?.(to),
        onBeam: (to) => this.ctx.onBossBeam?.(to),
      };
      this.minis.push({ p, wave: this.wave, moves: new BossMoves(host, p, bots[i], [miniMove(this.wave)], 0, marks), marks });
      track('wave_mini', { wave: this.wave, move: miniMove(this.wave) });
      this.ctx.onWaveEvent?.('mini');
    }
    if (!escort && !at) this.waveSpawns++;
    game.requestSpawn(p);
    if (!at) this.hordeSpawn(p, !!escort);
    if (at && p.isAlive) {
      p.currentCF.position.set(at.x, at.y, 0.25);
      p.lastCF.position.copy(p.currentCF.position);
      p.currentCF.vel.set(0, 0, 0);
      this.ctx.onRise(p.currentCF.position.clone(), false);
    }
    // The nuke bot: no gun at all, only the nuke on its Orb (Erick, 01/11/2026: its chain gun's recoil pushed it back;
    // its one aim is to follow the player and blow up)
    if (nuke || kami || foe === 'nest' || foe === 'leech' || foe === 'thief') p.weapon = null;
    if (foe) this.foes!.join(p, foe, foePower(this.wave + (this.ctx.ascension?.foesAhead ?? 0)));
    // The Ascension: quicker enemies, and none of them leaves a life pack
    if (this.ctx.ascension && !this.ctx.horde && !this.script) {
      p.speedBoost *= this.ctx.ascension.speed;
      if (this.ctx.ascension.noHeal) p.lifePackChance = 0;
    }
    return p;
  }

  /**
   * The Horde (HORDE.ring), and the Waves since 06/12/2026 (WAVES.ring, Erick: no long walk from the map's far edge): an
   * enemy just spawned comes in off the player's screen, around him (else where it spawned, at the edge). The boss's
   * escorts stay by the boss; the tutorial's script places its own.
   */
  private hordeSpawn(p: Player, escort = false): void {
    if (!p.isAlive || this.script) return;
    if (!this.ctx.horde && escort) return;
    const { game, me } = this.ctx;
    if (!me.isAlive) return;
    const c = me.currentCF.position;
    const [near, far] = this.ctx.horde ? HORDE.ring : WAVES.ring;
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * Math.PI * 2;
      const d = near + Math.random() * (far - near);
      const x = Math.floor(c.x + Math.cos(a) * d);
      const y = Math.floor(c.y + Math.sin(a) * d);
      // (roomy floor: the cell and the eight around it; outside the map is no floor)
      let roomy = true;
      for (let dx = -1; dx <= 1 && roomy; dx++) for (let dy = -1; dy <= 1 && roomy; dy++) roomy = !!game.map.cellAt(x + dx, y + dy)?.passable;
      if (!roomy) continue;
      // (the Waves: off the screen for real, the map being smaller than the Horde's)
      if (!this.ctx.horde && this.ctx.onScreen(new Vec3(x + 0.5, y + 0.5, 0.25))) continue;
      p.currentCF.position.set(x + 0.5, y + 0.5, 0.25);
      p.lastCF.position.copy(p.currentCF.position);
      p.currentCF.vel.set(0, 0, 0);
      return;
    }
  }

  /**
   * The nuke bots (WAVES.nuke): one close to the player and in sight arms (the siren), and blows up when its fuse runs
   * out, unless it was killed first (it then never does).
   */
  /** The player is in the reach of an armed nuke bot, in its sight (its blast would take him). */
  private inNukeReach(): boolean {
    const { game, me } = this.ctx;
    if (!me.isAlive) return false;
    const mine = me.currentCF.position;
    return this.nukers.some(
      (n) => n.fuse >= 0 && n.p.isAlive && n.p.currentCF.position.sub(mine).length() < WAVES.nuke.radius && !game.map.rayTest(n.p.currentCF.position.clone(), mine.clone(), new Vec3()),
    );
  }

  private updateNukes(): void {
    const { game, me } = this.ctx;
    const N = WAVES.nuke;
    for (let k = this.nukers.length - 1; k >= 0; k--) {
      const n = this.nukers[k];
      const p = n.p;
      if (!p.isAlive) {
        // Killed (or gone): defused
        p.countdown = 0;
        if (!n.kami && this.counts) achieve('NUKE_DEFUSED');
        this.nukers.splice(k, 1);
        continue;
      }
      const pos = p.currentCF.position;
      // Chasing (not armed yet): a share of the player's speed bonus on top of its own (CHASE_FOLLOW)
      const follow = 1 + CHASE_FOLLOW * Math.max(0, me.speedBoost - 1);
      if (n.fuse < 0) p.speedBoost = (n.kami ? WAVE_MODS.kamikaze.speed : N.speed) * follow;
      // A kamikaze (WAVE_MODS.kamikaze): armed closer, a short fuse, a grenade's blast
      if (n.kami) {
        this.updateKamikaze(n, k);
        continue;
      }
      if (n.fuse < 0) {
        if (!me.isAlive || pos.sub(me.currentCF.position).length() > N.arm) continue;
        if (game.map.rayTest(pos.clone(), me.currentCF.position.clone(), new Vec3())) continue;
        n.fuse = N.fuse;
        n.beep = 0;
        // Armed: slow, so the player can run out of its reach, and never pushed back by his shots (it always keeps
        // coming at him)
        p.speedBoost = N.slow;
        p.knockScale = 0;
      }
      // The siren (the Nuke Bot's own sound and its model's blinking), again every `beep` seconds
      n.beep -= TICK;
      if (n.beep <= 0) {
        n.beep = N.beep;
        p.meleeWeapon?.shootMelee();
        game.events.push({ type: 'melee', playerID: p.playerID, weaponID: WEAPON_NUCLEAR });
      }
      if (p.frozenLeft <= 0) n.fuse -= TICK;
      p.countdown = Math.max(0.01, n.fuse);
      if (n.fuse > 0) continue;
      p.countdown = 0;
      // Boom: the player in the radius (in sight of it) loses `share` of his whole health, whatever his defence
      this.nukers.splice(k, 1);
      const at = pos.clone();
      game.explosion(at.clone(), new Vec3(0, 0, 1), N.radius, p.playerID);
      const mine = me.currentCF.position;
      if (me.isAlive && mine.sub(at).length() < N.radius && !game.map.rayTest(at.clone(), mine.clone(), new Vec3())) me.blastSV(WEAPON_NUCLEAR, p, N.share);
      // and the rest of his side in it (the Shadow, the risen) `damage` of a life bar, before their defence; the crates break
      const share = N.damage / (weaponDefs[WEAPON_NUCLEAR].damage * WAVES.playerDamage * Math.max(0.01, p.damageBoost));
      game.radiusHit(at, N.radius, p.playerID, WEAPON_NUCLEAR, true, [p.playerID, me.playerID], share);
      this.remove(p);
    }
  }

  /** A Leech goes off (wavesFoes.ts): a small blast, `bite` of the player's whole health whatever his defence, its Orb gone. */
  private leechBurst(p: Player): void {
    const { game, me } = this.ctx;
    const L = FOES.leech;
    const at = p.currentCF.position.clone();
    game.explosion(at.clone(), new Vec3(0, 0, 1), L.blast, p.playerID);
    if (me.isAlive && me.currentCF.position.sub(at).length() < L.blast + me.radius) me.blastSV(WEAPON_GRENADE, p, this.foes?.bite(p) ?? L.bite);
    this.remove(p);
  }

  /** A kamikaze of the nuke bots' list (its index `k`): armed close to the player in sight, it goes off a moment later. */
  private updateKamikaze(n: { p: Player; fuse: number; beep: number }, k: number): void {
    const { game, me } = this.ctx;
    const K = WAVE_MODS.kamikaze;
    const p = n.p;
    const pos = p.currentCF.position;
    if (n.fuse < 0) {
      if (!me.isAlive || pos.sub(me.currentCF.position).length() > K.arm) return;
      if (game.map.rayTest(pos.clone(), me.currentCF.position.clone(), new Vec3())) return;
      n.fuse = K.fuse;
      p.knockScale = 0;
    }
    n.fuse -= TICK;
    p.countdown = Math.max(0.01, n.fuse);
    if (n.fuse > 0) return;
    p.countdown = 0;
    this.nukers.splice(k, 1);
    const at = pos.clone();
    game.explosion(at.clone(), new Vec3(0, 0, 1), K.radius, p.playerID);
    // A grenade of its own, on whoever is in its reach (the player with his defence; the crates break)
    game.radiusHit(at, K.radius, p.playerID, WEAPON_GRENADE, true, [p.playerID], 1);
    this.remove(p);
  }

  /** One of the bosses' Orbs. */
  private isBoss(p: Player): boolean {
    return this.bossOrbs.some((b) => b.p === p) || !!this.final?.towers.some((t) => t.p === p);
  }

  // ---------------------------------------------------------------- the end (FINAL)

  /** The end of the Waves: its clock, the towers (their Orb, attacks, place), the Core once they fell. */
  private final: {
    left: number;
    towers: { p: Player; bot: BotController; moves: BossMoves; marks: VesuviusRenderer; x: number; y: number }[];
    core: Player | null;
    /** Wave 50's (FINAL.mid): the Core alone, its fall an epic card and the run goes on. */
    mid: boolean;
  } | null = null;
  private won = false;
  private nuked = false;
  /** Won and the player chose to go on: the endless waves (no other end but dying). */
  endless = false;
  /** The victory's question on the screen: the run stands still. */
  awaitingChoice = false;

  /** This wave is the last one: the full game's Waves (never the demo, the Horde, the tutorial). */
  private get finalWave(): boolean {
    return !DEMO && !this.ctx.horde && !this.script && !this.endless && (this.wave === FINAL.wave || this.wave === FINAL.mid.wave);
  }

  /** The towers and the Core standing (the end of the Waves): tools/waves-sim.ts's pilot goes for them. */
  finalTargets(): Player[] {
    const F = this.final;
    if (!F) return [];
    return [...F.towers.map((t) => t.p), ...(F.core ? [F.core] : [])].filter((p) => p.isAlive);
  }

  /** The Core's scene (ClientGame.startCoreIntro): 0 to 1, how much the Core pulses red on the floor. */
  corePulse = 0;

  /** The NUCLEAR ALERT's seconds left (the end of the Waves), or null. */
  get finalLeft(): number | null {
    return this.final ? this.final.left : null;
  }

  /** The NUCLEAR ALERT is on (the end of the Waves). */
  get finalOn(): boolean {
    return !!this.final;
  }

  /** What the run's bosses take, hit and bear on this wave (spawnBoss): the towers and the Core are shares of it. */
  private bossBar(): { damageScale: number; lifeMax: number; damageBoost: number } {
    const strength = bossStrength(this.wave);
    const tough = WAVES.boss.damageScale * strength.tough;
    return { damageScale: WAVES.boss.defence * this.spec.toughness, lifeMax: ((bossLife(this.wave) * WAVES.boss.defence) / tough) * (this.ctx.ascension?.bossLife ?? 1), damageBoost: this.spec.hitBoost * strength.hit * this.enemyHit };
  }

  private bossHost(): BossHost {
    return {
      game: this.ctx.game,
      me: this.ctx.me,
      scene: this.ctx.scene,
      summon: (at) => this.spawnBot(undefined, at),
      onLaunch: (at) => this.ctx.onBossLaunch?.(at),
      onBeam: (at) => this.ctx.onBossBeam?.(at),
    };
  }

  /** A huge Orb that never moves (a tower, the Core): its bar a share of the wave's boss's. */
  private standing(name: string, def: typeof FINAL.tower | typeof FINAL.core, at: { x: number; y: number }, life: number, weapon: number): Player | null {
    const p = this.ctx.game.addPlayer(name, true);
    if (!p) return null;
    const bar = this.bossBar();
    p.teamID = PLAYER_TEAM_RED;
    p.spawnImmune = false;
    p.radius = def.radius;
    p.wallRadius = 0.45;
    p.damageScale = bar.damageScale;
    p.lifeMax = bar.lifeMax * life;
    p.pointScale = p.lifeMax;
    p.damageBoost = bar.damageBoost;
    p.speedBoost = 0;
    p.takesLifePacks = false;
    p.grenadeDropChance = 0;
    p.weaponDropChance = 0;
    p.executable = false;
    p.recoilScale = 0;
    p.spreadScale = WAVES.boss.spread;
    p.knockScale = 0;
    p.badges = ['boss'];
    p.lives = 1;
    p.skin = { ...this.ctx.randomSkin(), skin: def.skin };
    p.teamTint = def.tint;
    p.nextSpawnWeapon = weapon;
    p.nextMeleeWeapon = WEAPON_KNIVES;
    this.ctx.game.requestSpawn(p);
    this.place(p, at.x, at.y);
    return p;
  }

  /** Where it stands, looking at the player. */
  private place(p: Player, x: number, y: number): void {
    if (!p.isAlive) return;
    p.currentCF.position.set(x, y, 0.25);
    p.lastCF.position.copy(p.currentCF.position);
    p.currentCF.vel.set(0, 0, 0);
    // Looking at the player when it first stands; after that its BotController turns it (aimTurn: not at once, Erick 15/12/2026)
    if (!this.aims.has(p)) {
      this.aims.add(p);
      const at = this.ctx.me.currentCF.position;
      p.input.mousePosOnMap.set(at.x, at.y, 0);
      p.currentCF.mousePosOnMap.set(at.x, at.y, 0);
    }
  }

  /** The way each standing Orb (a tower, the Core) looks, in radians. */
  private aims = new WeakSet<Player>();

  /** The last wave began: the NUCLEAR ALERT, the two towers. */
  private startFinal(): void {
    const mid = this.wave === FINAL.mid.wave;
    this.final = { left: mid ? FINAL.mid.seconds : FINAL.seconds, towers: [], core: null, mid };
    for (const at of mid ? [] : FINAL.towers) {
      const p = this.standing(this.ctx.bossName('tower'), FINAL.tower, at, FINAL.tower.life, FINAL.tower.weapon);
      if (!p) continue;
      const bot = new BotController(p, 1, { primary: FINAL.tower.weapon, secondary: WEAPON_KNIVES });
      bot.still = true;
      bot.aimScale = WAVES.boss.aim;
      bot.lead = 0;
      bot.aimTurn = STANDING_TURN;
      bot.hunt = this.ctx.me;
      bot.huntBias = WAVES.huntBiasFar;
      this.ctx.bots.push(bot);
      const marks = new VesuviusRenderer(this.ctx.scene);
      this.final.towers.push({ p, bot, moves: new BossMoves(this.bossHost(), p, bot, FINAL.tower.moves, FINAL.tower.cycle, marks), marks, x: at.x, y: at.y });
    }
    track('waves_final', { phase: 'start', wave: this.wave });
  }

  /** Every tick of the last wave: the clock, the towers in their place, the Core once they fell, the bomb. */
  private updateFinal(): void {
    const F = this.final!;
    const { me } = this.ctx;
    F.left -= TICK;
    for (const t of F.towers) {
      t.bot.still = true;
      this.place(t.p, t.x, t.y);
      t.moves.update();
    }
    if (F.core) {
      this.place(F.core, FINAL.core.x, FINAL.core.y);
      F.core.meleeWeapon = null;
      // (its gun hits as an ordinary enemy of the wave: FINAL.gun)
      F.core.weaponBoost = (this.spec.hitBoost * this.enemyHit) / Math.max(1e-6, F.core.damageBoost);
    } else if (F.towers.every((t) => !t.p.isAlive && t.p.lives <= 0)) this.wakeCore();
    // The clock out: the bomb drops, nothing saves the player
    if (F.left <= 0) {
      this.nuked = true;
      track('waves_final', { phase: 'nuke' });
      this.ctx.onFinal?.('nuke', me.currentCF.position.clone());
      me.lives = 0;
      me.killSV(F.core ?? F.towers[0]?.p ?? me, WEAPON_NUCLEAR);
      for (const t of F.towers) t.moves.calm();
      this.end();
    }
  }

  /** Both towers down: the Core wakes up in the middle, one of the run's bosses (its fall is the victory). */
  private wakeCore(): void {
    const F = this.final!;
    const p = this.standing(this.ctx.bossName('core'), FINAL.core, FINAL.core, F.mid ? FINAL.mid.life : FINAL.core.life, FINAL.gun);
    if (!p) return;
    F.core = p;
    if (F.mid) {
      p.damageScale *= FINAL.mid.defence;
      p.damageBoost *= FINAL.mid.damage;
    }
    p.meleeWeapon = null;
    // It shoots back (FINAL.gun), still on its spot
    const bot = new BotController(p, 1, { primary: FINAL.gun, secondary: WEAPON_KNIVES });
    bot.still = true;
    bot.aimScale = WAVES.boss.aim;
    bot.lead = 0;
    bot.aimTurn = STANDING_TURN;
    bot.hunt = this.ctx.me;
    bot.huntBias = WAVES.huntBiasFar;
    this.ctx.bots.push(bot);
    const marks = new VesuviusRenderer(this.ctx.scene);
    this.bossOrbs.push({ p, wave: this.wave, up: true, moves: new BossMoves(this.bossHost(), p, bot, FINAL.core.moves, F.mid ? FINAL.mid.cycle : FINAL.core.cycle, marks, F.mid ? FINAL.mid.reach : 1), marks });
    if (!F.mid) track('waves_final', { phase: 'core' });
    // (the same scene on wave 50 and on wave 100, once its towers fell: Erick, 13/12/2026)
    this.ctx.onFinal?.('intro', p.currentCF.position.clone());
  }

  /** The Core fell: the Waves won. The finale (the enemies blown up, VICTORY), then the end. */
  private victory(core: Player): void {
    this.won = true;
    // The Ascension: the highest level won (src/client/ascension.ts)
    if (this.counts && this.ctx.ascension?.heat) ascensionWon(this.ctx.ascension.heat);
    track('waves_final', { phase: 'won', left: Math.round(this.final?.left ?? 0) });
    // Wave 100 is the last checkpoint: the build it began with, saved now that its Core is down (a run goes on from 101 with no
    // other wave to save it)
    if (!this.tested && !this.ctx.horde && this.waveBuild?.wave === FINAL.wave) {
      this.saveCheckpoint(FINAL.wave, this.waveBuild.build);
      this.waveBuild = null;
    }
    for (const t of this.final?.towers ?? []) t.moves.calm();
    this.final = null;
    if (this.counts) this.achieveWaves(FINAL.wave);
    this.events?.stop();
    this.pending = 0;
    if (!this.ctx.onDemoFinale) {
      this.end();
      return;
    }
    this.finale = true;
    const at = core.currentCF.position.clone();
    const d = (p: Player) => Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y);
    this.ctx.onDemoFinale({
      at,
      targets: () => this.ctx.game.players.filter((p): p is Player => !!p && p.isAlive && p !== this.ctx.me).sort((a, b) => d(a) - d(b)),
      remove: (p) => this.remove(p),
      done: () => {
        if (!this.ctx.onVictory) return this.end();
        this.awaitingChoice = true;
        this.ctx.onVictory();
      },
      victory: true,
    });
  }

  /** The victory's question: go on into the endless waves (the victory counts all the same at the end). */
  goEndless(): void {
    if (!this.awaitingChoice) return;
    this.awaitingChoice = false;
    this.endless = true;
    this.finale = false;
    this.phase = 'break';
    this.breakLeft = breakAfter(FINAL.wave);
    this.dropCrates(WAVES.crates.perBreak);
    track('waves_final', { phase: 'endless' });
  }

  /** The victory's question: the run ends here, won. */
  finishWon(): void {
    if (!this.awaitingChoice) return;
    this.awaitingChoice = false;
    this.end();
  }

  private spawnBoss(): void {
    const { game, bots } = this.ctx;
    const kind = bossKind(this.wave);
    const def = BOSSES[kind];
    // A fallen boss's Orb comes back; with the last one still standing, another one (two bosses at once)
    let slot = this.bossOrbs.find((b) => !b.p.isAlive && b.p.lives <= 0);
    if (!slot) {
      const p = game.addPlayer(this.ctx.bossName(kind), true);
      if (!p) return;
      p.teamID = PLAYER_TEAM_RED;
      p.spawnImmune = false;
      p.radius = WAVES.boss.radius;
      p.edgeSpawn = true;
      p.damageScale = WAVES.boss.damageScale;
      p.takesLifePacks = false;
      // It always leaves a life pack, never its grenades (only the crates give them)
      p.grenadeDropChance = 0;
      slot = { p, wave: this.wave, up: false, moves: null, marks: null };
      this.bossOrbs.push(slot);
    }
    slot.wave = this.wave;
    slot.up = false;
    const p = slot.p;
    // Who it is this time: its name, its Orb and its colours (BOSSES)
    p.name = this.ctx.bossName(kind);
    // (a Core's Orb taken again, in a run begun on its wave: its gun hit for an eighth, FINAL.gun, and stayed so on every
    // boss after it)
    p.weaponBoost = 1;
    p.edgeSpawn = true;
    p.skin = { ...this.ctx.randomSkin(), skin: def.skin };
    p.teamTint = def.tint;
    // (its mark over it: the crown, no name, Erick 06/12/2026)
    p.badges = ['boss'];
    p.lives = 1;
    p.spawnRequested = false;
    p.timeToSpawn = 0;
    // Bigger and much harder hitting each time it comes (bossStrength); its size against the walls stays
    const strength = bossStrength(this.wave);
    p.radius = strength.radius * this.size;
    p.wallRadius = WAVES.boss.radius * this.size;
    // As tough as before (WAVES.boss.damageScale, its growth, bossGuard), but most of it as life (Erick, 01/11/2026: a
    // hit reading 0.1 was frustrating, "it should take damage but have a lot of life"): a hit takes WAVES.boss.defence
    // of what it takes from an ordinary enemy of the wave, the bar is that much bigger (the same time to bring it
    // down), and its damage numbers read in points of that bar (Player.pointScale)
    const tough = WAVES.boss.damageScale * strength.tough;
    p.damageScale = WAVES.boss.defence * this.spec.toughness;
    p.lifeMax = ((bossLife(this.wave) * WAVES.boss.defence) / tough) * (this.ctx.ascension?.bossLife ?? 1);
    p.pointScale = p.lifeMax;
    p.damageBoost = this.spec.hitBoost * strength.hit * this.enemyHit;
    p.speedBoost = WAVES.botSpeed * (this.ctx.ascension?.speed ?? 1);
    if (this.ctx.ascension?.noHeal) p.lifePackChance = 0;
    // Its weapon, and the best shot of the wave (WAVES.boss); no recoil (Erick, 01/11/2026: the chain gun pushed it
    // back at every burst, it seemed to run away from the player)
    p.spreadScale = this.wave <= WAVES.boss.early.until ? WAVES.boss.early.spread : WAVES.boss.spread;
    p.recoilScale = 0;
    // Nor pushed by the player's bullets (Erick, 22/12/2026: on wave 70 the volleys of the shot cards and the fire rate
    // shoved it back almost off the screen, as if it fled); the Black Hole still pulls it (its own share, H.boss)
    p.knockScale = 0;
    // (the Reaper card doesn't take it down at once: more damage below its share)
    p.executable = false;
    const bot = new BotController(p, 1, { primary: def.weapon, secondary: WEAPON_KNIVES });
    p.fireTaken = WAVES.fire.enemy;
    bot.rush = def.rush;
    bot.holdGround = true;
    const early = this.wave <= WAVES.boss.early.until;
    bot.aimScale = early ? WAVES.boss.early.aim : WAVES.boss.aim;
    bot.lead = 0;
    if (this.ctx.horde) bot.fireRange = HORDE.fireRange;
    bot.hunt = this.ctx.me;
    // The player first, as the bots hitting from afar (Erick, 01/11/2026)
    bot.huntBias = WAVES.huntBiasFar;
    const i = bots.findIndex((b) => b.player === p);
    if (i >= 0) bots[i] = bot;
    else bots.push(bot);
    game.requestSpawn(p);
    this.hordeSpawn(p);
    // Its escorts, one on each side
    for (let k = 0; k < WAVES.escorts; k++) this.spawnBot({ of: p, side: k % 2 === 0 ? 1 : -1 });
    // Its own attacks (the Eye of wave 10: none)
    const moves = bossMoves(this.wave);
    slot.moves?.calm();
    slot.moves = null;
    if (moves.length) {
      slot.marks ??= new VesuviusRenderer(this.ctx.scene);
      const host: BossHost = {
        game,
        me: this.ctx.me,
        scene: this.ctx.scene,
        summon: (at) => this.spawnBot(undefined, at),
        onLaunch: (at) => this.ctx.onBossLaunch?.(at),
        onBeam: (at) => this.ctx.onBossBeam?.(at),
      };
      slot.moves = new BossMoves(host, p, bot, moves, bossCycle(this.wave), slot.marks);
    }
  }

  // ---------------------------------------------------------------- crates and power-ups

  /** Up to `n` crates more (at most WAVES.crates.max), on open floor away from us, the spawns and each other. */
  private dropCrates(n: number): void {
    const { game, me } = this.ctx;
    const map = game.map;
    const [w, h] = map.size;
    const free = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && map.cells[y * w + x].passable;
    for (let k = 0; k < n && game.crates.length < WAVES.crates.max; k++) {
      for (let tries = 0; tries < 300; tries++) {
        const x = Math.floor(Math.random() * w);
        const y = Math.floor(Math.random() * h);
        // Open floor: the cell and its 8 neighbours
        let open = true;
        for (let dy = -1; dy <= 1 && open; dy++) for (let dx = -1; dx <= 1 && open; dx++) open = free(x + dx, y + dy);
        if (!open) continue;
        const cx = x + 0.5;
        const cy = y + 0.5;
        const far = (px: number, py: number, d: number) => Math.hypot(cx - px, cy - py) >= d;
        if (!far(me.currentCF.position.x, me.currentCF.position.y, 3)) continue;
        if (!map.dmSpawns.every((s) => far(s.x, s.y, 1.5))) continue;
        if (!game.crates.every((c) => far(c.position.x, c.position.y, 2.5))) continue;
        if (!game.players.every((p) => !p || !p.isAlive || far(p.currentCF.position.x, p.currentCF.position.y, 1))) continue;
        const tier = this.crateTier();
        // (every kind's life grows with the player's damage bonus: late on, a plain one took a single bullet)
        const life = tier === 4 ? LEVELS.metal.life : tier === 2 ? HORDE.crates.epic.life : tier === 1 ? HORDE.crates.rare.life : WAVES.crates.life;
        const crate = game.addCrate(cx, cy, tier, life * Math.max(1, me.damageBoost));
        if (tier) this.crateTiers.set(crate.id, tier);
        break;
      }
    }
  }

  /**
   * A life of an ordinary enemy of the wave, the unit of the damage counted in lives (the Bomb, the Silver Bullet, the
   * shock wave, the kill blasts, the Orbital, the Phoenix): the Horde's swarm has less of it (HORDE.swarm.life), and those
   * kill as many of them as they kill of the waves' enemies.
   */
  private get lifeUnit(): number {
    return (this.spec.toughness * this.spec.crowd) / (this.ctx.horde ? HORDE.swarm.life : 1);
  }

  /** Wave `n`'s numbers (waves.ts waveSpec); the Horde's: a swarm, HORDE.swarm.count times the enemies. */
  private specOf(n: number): WaveSpec {
    const spec = this.baseSpec(n);
    // The Ascension's pacts (src/client/ascension.ts): the enemies tougher, harder hitting, more of them
    const A = this.ctx.ascension;
    if (!A || this.ctx.horde || this.script) return spec;
    return { ...spec, toughness: spec.toughness / A.life, hitBoost: spec.hitBoost * A.hit, total: Math.max(1, Math.round(spec.total * A.crowd)) };
  }

  private baseSpec(n: number): WaveSpec {
    const spec = waveSpec(n);
    // (the Horde has its own swarm: the waves' crowd, CROWD, taken back out)
    if (this.ctx.horde) return { ...spec, total: Math.round((spec.total / spec.crowd) * HORDE.swarm.count), crowd: 1 };
    // The waves' modifiers: the Elite one brings fewer (every one an elite), the Snipers' keep away with their rifles
    const mod = this.events?.mod;
    if (mod === 'elite') return { ...spec, total: Math.max(1, Math.ceil(spec.total * WAVE_MODS.elite.share)) };
    if (mod === 'snipers') return { ...spec, weapons: n >= 20 ? [WEAPON_SNIPER, WEAPON_PHOTON_RIFLE] : [WEAPON_SNIPER] };
    if (mod === 'swarm') return { ...spec, total: Math.round(spec.total * WAVE_MODS.swarm.count) };
    if (mod === 'giant') return { ...spec, total: Math.max(1, Math.ceil(spec.total * WAVE_MODS.giant.share)) };
    return spec;
  }

  /** A crate's kind as it comes (HORDE.crates: the Horde's, and the Waves' since 18/11/2026); 0 in the tutorial. */
  private crateTier(): CrateTier {
    if (!this.leveling) return 0;
    // The waves' metal crate: rare, one at a time (LEVELS.metal)
    const metal = LEVELS.metal;
    if (!this.ctx.horde && this.wave >= metal.from && !this.ctx.game.crates.some((c) => c.tier === 4) && Math.random() < metal.chance) return 4;
    const { rare, epic } = HORDE.crates;
    const chance = this.ctx.horde ? { rare: rare.chance, epic: epic.chance } : LEVELS.crates;
    const r = Math.random();
    if (this.wave >= epic.from && r < chance.epic) return 2;
    return r < chance.epic + chance.rare ? 1 : 0;
  }

  /**
   * The Horde's better crates broke: a rare one, a big energy or two of the crates' permanent upgrades on the floor; an
   * epic one, an epic card to choose (or a bigger energy).
   */
  private crateReward(tier: CrateTier, position: Vec3): void {
    const big = (share: number) => this.energyFloor.push({ x: position.x, y: position.y, value: Math.max(this.ctx.horde ? 10 : 3, Math.round(this.need(this.level) * share)), age: 0 });
    let what: 'energy' | 'perms' | 'cards' = 'energy';
    if (tier === 4) {
      // The metal crate: a boss's choice of cards (after the one on screen, if any)
      what = 'cards';
      if (this.counts) achieve('METAL_CRATE');
      if (this.offer) this.metalOwed++;
      else this.offerCards(undefined, 0, 'metal');
    } else if (tier === 2) {
      if (Math.random() < HORDE.crates.epic.cards && !this.offer) {
        what = 'cards';
        this.offerCards(undefined, 0, 'epic');
      } else big(HORDE.crates.epic.energy);
    } else if (Math.random() < 0.5) {
      const kinds = [rollPerm(this.full), rollPerm(this.full)].filter((k): k is PermKind => !!k);
      if (kinds.length) {
        what = 'perms';
        kinds.forEach((kind, i) => this.powers.push({ id: this.nextPowerID++, kind, x: position.x + (i ? 0.35 : -0.35), y: position.y, age: 0, life: WAVES.powerOnFloor }));
      } else big(HORDE.crates.rare.energy);
    } else big(HORDE.crates.rare.energy);
    track('horde_crate', { wave: this.wave, tier, drop: what });
    this.ctx.onCrateReward?.(tier, what);
  }

  /**
   * The Thief `p` fell at `at`: its crate breaks there and what it showed is on the floor (a permanent upgrade twice; at
   * its limit by now, another one instead).
   */
  private thiefCaught(p: Player, at: Vec3): void {
    const shown = (p.loot ?? 'magnet') as PowerKind;
    track('wave_thief', { wave: this.wave, caught: true, loot: shown });
    this.renderer.crateBurst(at.x, at.y);
    const kinds: PowerKind[] = [];
    if (POWERS[shown].perm) {
      const perm = shown as PermKind;
      const room = this.permCap - this.perms[perm];
      for (let i = 0; i < 2; i++) {
        const kind = i < room ? perm : rollPerm((k) => k === perm || this.full(k));
        if (kind) kinds.push(kind);
      }
      if (!kinds.length) kinds.push('magnet');
    } else kinds.push(shown);
    const wide = kinds.length > 1 ? 0.35 : 0;
    kinds.forEach((kind, i) => this.powers.push({ id: this.nextPowerID++, kind, x: at.x + (i ? wide : -wide), y: at.y, age: 0, life: WAVES.powerOnFloor }));
  }

  /** A crate was hit (the game's 'crate' event): it shakes; broken, it drops a power-up. */
  onCrate(crateID: number, position: Vec3, broken: boolean, from?: Vec3): void {
    this.renderer.crateHit(crateID, position.x, position.y, broken, from);
    if (this.over) return;
    if (!broken) return this.events?.onCrateHit(crateID);
    // The challenge's golden crate (src/client/wavesEvents.ts)
    if (this.events?.goal?.crate === crateID) {
      this.events.onCrate(crateID);
      return;
    }
    // The Horde's better crates (HORDE.crates)
    const tier = this.crateTiers.get(crateID) ?? 0;
    if (tier) {
      this.crateTiers.delete(crateID);
      this.crateReward(tier, position);
      return;
    }
    // Hurt (below WAVES.lowLife.below of the life), more of the crates give life
    const me = this.ctx.me;
    const { below, most } = WAVES.lowLife;
    const hurt = me.isAlive && me.life < below ? 1 - Math.max(0, me.life) / below : 0;
    // (the tutorial's crates drop what its script says)
    let kind = this.scriptDrops.get(crateID) ?? rollPower(this.full, 1 + (most - 1) * hurt, this.livesFull || this.livesCount >= WAVES.extraLifeBelow, this.leveling && !this.ctx.horde && this.wave >= MAGNET_FROM);
    // (the Ascension's "no healing": a crate never gives life)
    if (this.ctx.ascension?.noHeal && !this.script) for (let k = 0; k < 8 && kind === 'life'; k++) kind = rollPower(this.full, 1, true, false);
    if (this.ctx.ascension?.noHeal && kind === 'life') kind = 'ammo';
    // The Workshop's crate luck: a better chance of a permanent one (not one at its limit; not the life a hurt player got)
    if (!this.script && !POWERS[kind].perm && !(kind === 'life' && hurt > 0) && Math.random() < UPGRADE_STEP.luck * this.ctx.levels.luck) kind = rollPerm(this.full) ?? kind;
    if (kind === 'weapon') {
      // A real weapon on the floor: the player takes it (F) or leaves it
      const options = POWER_WEAPONS.filter((w) => w !== this.ctx.me.weapon?.weaponID);
      const weaponID = options[Math.floor(Math.random() * options.length)];
      this.ctx.game.spawnProjectile(position.clone(), new Vec3(0, 0, 2), this.ctx.me.playerID, PROJECTILE_DROPED_WEAPON, weaponID);
      if (!this.script) track('crate_break', { wave: this.wave, drop: 'weapon' });
      this.ctx.onWeaponDrop(weaponID);
      return;
    }
    // (the tutorial's stay until they're taken)
    this.powers.push({ id: this.nextPowerID++, kind, x: position.x, y: position.y, age: 0, life: this.script ? Infinity : WAVES.powerOnFloor });
    if (!this.script) track('crate_break', { wave: this.wave, drop: kind });
  }

  /** The tutorial: wave `n` begins now (its banner and its siren), with `total` enemies to beat (the script brings them). */
  scriptWave(n: number, total: number): void {
    this.wave = n;
    // (no crowd: the tutorial's Orbs are ordinary ones, and the Bomb counted in a crowd's smaller lives left them standing)
    this.spec = { ...waveSpec(n), crowd: 1 };
    this.phase = 'fight';
    this.scriptTotal = total;
    this.ctx.onWave(this.spec);
  }

  /** The tutorial: the wave is over (its banner; between waves, the crates). */
  scriptBreak(): void {
    this.phase = 'break';
    this.ctx.onCleared(this.wave);
  }

  /** The tutorial: a crate there, that drops `drop` when it breaks. */
  scriptCrate(x: number, y: number, drop: PowerKind): void {
    this.scriptDrops.set(this.ctx.game.addCrate(x, y).id, drop);
  }

  private take(kind: PowerKind): void {
    const me = this.ctx.me;
    let weaponID: number | undefined;
    switch (kind) {
      case 'life':
        // Half the bar, more with the Workshop's crate healing
        me.life = Math.min(1, me.life + 0.5 + UPGRADE_STEP.drops * this.ctx.levels.drops);
        break;
      case 'ammo':
        me.nbGrenadeLeft = Math.min(Math.max(5, me.maxGrenades), me.nbGrenadeLeft + 2);
        me.nbMolotovLeft = Math.min(3, me.nbMolotovLeft + 1);
        break;
      case 'weapon': {
        const options = POWER_WEAPONS.filter((w) => w !== me.weapon?.weaponID);
        weaponID = options[Math.floor(Math.random() * options.length)];
        me.switchWeapon(weaponID, true);
        break;
      }
      case 'extraLife':
        // Up to WAVES.maxLives (one already on the floor when the lives filled up gives nothing)
        if (!this.livesFull) me.lives++;
        break;
      case 'bomb':
        this.bomb();
        break;
      case 'magnet':
        // Every energy on the map flies to the player (updateEnergy)
        for (const e of this.energyFloor) e.pulled = true;
        break;
      default:
        if (POWERS[kind].perm) this.perms[kind as PermKind] = Math.min(this.permCap, this.perms[kind as PermKind] + 1);
        else this.timers[kind as TimedPower] = WAVES.powerSeconds;
    }
    if (!this.script) track('powerup_pick', { kind, wave: this.wave });
    this.ctx.onPower(kind, weaponID);
  }

  /** The lives at WAVES.maxLives (the one being played counted): no extra life from the crates. */
  get livesFull(): boolean {
    // (the Ascension's "one life": never another one)
    if (this.ctx.ascension?.oneLife && !this.ctx.horde) return true;
    return this.livesCount >= WAVES.maxLives;
  }

  /** The lives left, the one being played counted. */
  get livesCount(): number {
    const me = this.ctx.me;
    return me.lives + (me.isAlive ? 1 : 0);
  }

  /** Cards to choose from now (the game waits), or null. */
  get choosing(): CardOffer[] | null {
    return this.offer;
  }

  /** The level of a card taken (0: not taken). */
  cardLevel(id: CardID): number {
    return this.picked[id] ?? 0;
  }

  /**
   * The cards as they act: the levels picked, and with Ascension (a mythic card, 13/12/2026) every other card it holds
   * that many levels higher, past its top (CARD_LEVELS goes on past it: ASCEND_ROOM in wavesCards.ts).
   */
  private refreshCards(): void {
    const up = CARD_LEVELS.ascend[this.picked.ascend ?? 0] ?? 0;
    const cards: CardLevels = { ...this.picked };
    if (up)
      for (const id of Object.keys(cards) as CardID[]) {
        const def = cardDef(id);
        if (!def.stat && def.rarity !== 'mythic') cards[id] = (cards[id] ?? 0) + up;
      }
    this.cards = cards;
  }

  /** The run's build now: the crates' permanent power-ups and the cards. */
  private build(): CheckpointBuild {
    const perms: CheckpointBuild['perms'] = {};
    for (const k of PERM_KINDS) if (this.perms[k] > 0) perms[k] = this.perms[k];
    return { perms, cards: { ...this.picked }, at: Date.now() };
  }

  /** The build of checkpoint `wave` (as that wave began), kept for a run begun there. */
  private saveCheckpoint(wave: number, build: CheckpointBuild): void {
    const saved = { ...build, at: Date.now() };
    saveBuild(wave, saved);
    this.ctx.onCheckpointBuild?.(wave, saved);
  }

  /** The player took card `i` of the offer: its levels (one, or two), and the run goes on (or the next offer comes). */
  pick(i: number): void {
    const offer = this.offer ?? [];
    const o = offer[i];
    if (!o) return;
    const id = o.id;
    // (the Starting Card's level 2: the card a level higher)
    const extra = this.offerCrate === 'start' && this.ctx.levels.startCard >= 2 ? 1 : 0;
    this.picked[id] = Math.min(cardDef(id).max, (this.picked[id] ?? 0) + o.up + extra);
    this.refreshCards();
    const wasStart = this.offerCrate === 'start';
    this.offer = null;
    track('waves_card', { card: id, level: this.picked[id]!, up: o.up, wave: this.wave });
    if (!this.tested && !this.ctx.horde && !this.script) {
      // (the mini-boss's as 'common', the waves 5, 15, 25... cards it took the place of: the table's kinds)
      const kind: CardPick['kind'] = this.offerCrate === 'epic' ? 'epic' : this.offerCrate === 'metal' ? 'metal' : this.offerLevel > 0 ? 'level' : this.offerAfter !== undefined || this.offerCrate === 'mini' || this.offerCrate === 'start' ? 'common' : 'boss';
      this.ctx.onCardPicked?.({ wave: this.wave, kind, offered: offer.map((c) => c.id), picked: id, level: this.picked[id]!, up: o.up });
    }
    if (cardDef(id).rarity === 'mythic' && this.counts) achieve('MYTHIC_CARD');
    if (this.counts) achieveCard(id);
    if (id === 'shadow') this.reviveAllies();
    // (the Starting Card's level 3: a second choice)
    if (wasStart && this.startCardsOwed > 0) {
      this.startCardsOwed--;
      this.offerCards(undefined, 0, 'start');
      return;
    }
    if (this.owedCards) {
      const n = this.owedCards;
      this.owedCards = 0;
      this.offerCards(n);
    }
    // A metal crate's choice waiting
    if (!this.offer && this.metalOwed > 0) {
      this.metalOwed--;
      this.offerCards(undefined, 0, 'metal');
    }
    // A mini-boss's
    if (!this.offer && this.miniOwed > 0) {
      this.miniOwed--;
      this.offerCards(undefined, 0, 'mini');
    }
    // One that came in the same moment as another
    while (!this.offer && this.waiting.length) {
      const w = this.waiting.shift()!;
      this.offerCards(w.afterWave, w.levelUp, w.crate);
    }
    // The Horde: the next level up's cards (a big energy may bring a few levels at once)
    this.levelCards();
  }

  /** Rerolls left in this run, and a run's (the Workshop's Reroll cards level; 0: no button). */
  get rerollsLeft(): number {
    return this.rerolls;
  }

  get rerollsBought(): number {
    return this.ctx.levels.reroll;
  }

  /** The offer on screen is swapped for three other cards of the same kind (a reroll spent). */
  reroll(): boolean {
    if (!this.offer || this.rerolls <= 0) return false;
    const offer = this.deal(this.offerAfter !== undefined, this.offerLevel, this.offerCrate);
    if (!offer.length) return false;
    this.rerolls--;
    this.offer = offer;
    track('waves_reroll', { wave: this.wave, left: this.rerolls, boss: this.offerAfter === undefined && !this.offerLevel });
    this.ctx.onCards(offer, this.offerAfter, this.offerLevel || undefined, this.offerCrate || undefined);
    return true;
  }

  /**
   * The player's boosts: the permanent levels, times the timed ones while they last, the Workshop's levels under them
   * all, and the cards. Every tick, and at once when a tester's tool changes the run (the paused screen shows it).
   */
  private applyBoosts(): void {
    const me = this.ctx.me;
    const perm = this.perms;
    const lv = this.ctx.levels;
    me.speedBoost = Math.min(2, (1 + UPGRADE_STEP.speed * lv.speed) * (1 + PERM_SPEED_STEP * perm.permSpeed) * (this.timers.speed > 0 ? BOOSTS.speed : 1));
    // In an armed nuke bot's reach (in its sight), he wades (WAVES.nuke.drag; the dash's burst left whole: Player.pace)
    me.drag = this.inNukeReach() ? WAVES.nuke.drag : 1;
    // (the Workshop's with its mastery, workshopFactor; the stat cards without end, statFactor)
    me.fireBoost = workshopFactor('fire', lv.fire) * (1 + PERM_STEP * perm.permFire) * (this.timers.rapid > 0 ? BOOSTS.rapid : 1) * statFactor('xfire', this.cards.xfire ?? 0);
    me.armorBoost = (1 - PERM_STEP) ** perm.permArmor * (this.timers.shield > 0 ? BOOSTS.shield : 1) * workshopFactor('armor', lv.armor) * statFactor('xarmor', this.cards.xarmor ?? 0);
    // The Workshop's Life: a bigger bar (100 to 150 points), not a smaller blow
    me.lifeMax = workshopFactor('life', lv.life);
    me.damageBoost = workshopFactor('damage', lv.damage) * (1 + PERM_STEP * perm.permDamage) * (this.timers.fury > 0 ? BOOSTS.fury : 1) * statFactor('xdamage', this.cards.xdamage ?? 0);
    // The shot cards the weapon in hand makes little of, as damage of its own hits (CARD_GAP)
    me.weaponBoost = 1 + (CARD_GAP[me.weapon?.weaponID ?? -1] ?? 0) * SHOT_CARDS.reduce((n, id) => n + (this.cards[id] ?? 0), 0);
    // The cards (wavesCards.ts)
    const card = (id: CardID) => CARD_LEVELS[id][this.cards[id] ?? 0];
    me.extraShotChance = card('double');
    me.parallelShot = card('parallel');
    me.fanShot = card('fan');
    me.pierce = card('pierce');
    me.critChance = card('crit') + CRIT_STEP * lv.crit;
    me.dodgeChance = Math.min(DODGE_MAX, card('dodge') + DODGE_STEP * lv.dodge);
    me.critMult = 2 + CRIT_DAMAGE_STEP * lv.critDamage;
    me.executeBonus = EXECUTE_STEP * lv.execute;
    me.explosiveBoost = 1 + EXPLOSIVES_STEP * (lv.explosives ?? 0);
    if (this.overloadLeft > 0) me.fireBoost *= OVERLOAD.rate;
    me.reflectBlock = card('reflect');
    me.reaper = card('reaper');
    me.phoenixLife = card('phoenix');
    me.ricochet = card('ricochet');
    // (the cards of 29/11/2026: the rest of them in updateNewCards)
    me.burnChance = card('burn');
    me.burnShare = NEW_CARDS.burn.share;
    me.slayer = card('slayer');
    me.throwScale = 1 + card('fuse');
    // (the player's own molotov fire leaves them alone, the grenade as it was: a player's feedback, Erick, 10/12/2026)
    me.ownFireSafe = true;
    me.fireTaken = WAVES.fire.player;
    // (one bounce only, its damage by the level: Erick, 29/11/2026)
    me.bounces = this.cards.bounce ? 1 : 0;
    me.bounceKeep = card('bounce');
    me.poisonShot = POISON_DPS * perm.poison;
    me.iceShot = Math.min(ICE_MAX, ICE_SLOW * perm.ice);
  }

  // ---------------------------------------------------------------- the testers' tools

  /** Every card with its level now (the testers' tools). */
  cardLevels(): { id: CardID; level: number; max: number }[] {
    return CARDS.map((c) => ({ id: c.id, level: this.picked[c.id] ?? 0, max: c.max }));
  }

  /** The testers' tools: a card at any level (0: none). The run then counts for nothing. */
  setCard(id: CardID, level: number): void {
    this.tested = true;
    const lv = Math.max(0, Math.min(cardDef(id).max, Math.round(level)));
    if (lv) this.picked[id] = lv;
    else delete this.picked[id];
    this.refreshCards();
    this.applyBoosts();
    if (id !== 'shadow') return;
    // No card: the ally goes; a level: it comes now (its share follows the level: allyStrength)
    for (const p of this.allies.splice(lv ? 1 : 0)) this.remove(p);
    this.reviveAllies();
  }

  /** The crates' permanent power-ups of this run, with the Workshop's limit (the testers' tools). */
  permLevels(): { id: PermKind; level: number; max: number }[] {
    return PERM_KINDS.map((k) => ({ id: k, level: this.perms[k], max: this.permCap }));
  }

  /** The testers' tools: a crate's permanent power-up at a level (up to the limit). */
  setPerm(kind: PermKind, level: number): void {
    this.tested = true;
    this.perms[kind] = Math.max(0, Math.min(this.permCap, Math.round(level)));
    this.applyBoosts();
  }

  /** The testers' tools: a crate's power-up taken now (the timed ones for their seconds, a life, a bomb...). */
  testPower(kind: PowerKind): void {
    this.tested = true;
    this.take(kind);
    this.applyBoosts();
  }

  /** The Workshop's levels in this run (the testers' tools). */
  workshopLevels(): { id: UpgradeID; level: number; max: number }[] {
    return UPGRADES.filter((u) => !u.horde || this.ctx.horde).map((u) => ({ id: u.id, level: this.ctx.levels[u.id], max: u.costs.length }));
  }

  /**
   * The testers' tools: a Workshop upgrade at a level for this run only (what was bought stays as it was),
   * applied now, also what a run only sets when it begins (the shield, the second wind, the bag, the limit, the lives).
   */
  setWorkshopLevel(id: UpgradeID, level: number): void {
    this.tested = true;
    const u = UPGRADES.find((x) => x.id === id);
    if (!u) return;
    const lv = Math.max(0, Math.min(u.costs.length, Math.round(level)));
    const before = this.ctx.levels[id];
    this.ctx.levels[id] = lv;
    const me = this.ctx.me;
    switch (id) {
      case 'barrier':
        me.barrierMax = BARRIER_SIZE[lv];
        me.barrier = me.barrierMax;
        break;
      case 'grenades':
        me.maxGrenades = Math.max(3, 2 + lv);
        me.nbGrenadeLeft = Math.min(me.nbGrenadeLeft, me.maxGrenades);
        break;
      case 'cap':
        this.permCap = PERM_CAP_BASE + PERM_CAP_STEP * lv;
        for (const k of PERM_KINDS) this.perms[k] = Math.min(this.perms[k], this.permCap);
        break;
      case 'lives':
        me.lives = Math.max(0, me.lives + lv - before);
        break;
      case 'reroll':
        this.rerolls = lv;
        break;
    }
    this.applyBoosts();
  }

  /**
   * The testers' tools: wave `n` begins as soon as the game goes on (its bots, its boss), the enemies
   * standing gone first when `clear`. The run then counts for nothing.
   */
  /** A test's: one of the special enemies now (wavesFoes.ts), at `at` if given; the run becomes a test one. */
  testFoe(kind: FoeKind, at?: { x: number; y: number }): Player | null {
    this.tested = true;
    this.forcedFoe = kind;
    const p = this.spawnBot();
    this.forcedFoe = null;
    if (p && at && p.isAlive) {
      p.currentCF.position.set(at.x, at.y, 0.25);
      p.lastCF.position.copy(p.currentCF.position);
    }
    return p;
  }

  goToWave(n: number, clear: boolean): void {
    this.tested = true;
    // (out of the last wave: its towers and alert go, FINAL)
    if (this.final) {
      for (const t of this.final.towers) {
        t.moves.calm();
        t.marks.dispose();
        this.remove(t.p);
        // (never taken again by an ordinary bot of a later wave: still, its size)
        const i = this.ctx.bots.indexOf(t.bot);
        if (i >= 0) this.ctx.bots.splice(i, 1);
      }
      if (this.final.core) this.remove(this.final.core);
      this.final = null;
    }
    if (clear) {
      for (const p of this.reds()) this.remove(p);
      // Gone, not beaten: no cards for it
      for (const b of this.bossOrbs) b.up = false;
      this.pending = 0;
      this.bossPending = false;
    }
    this.wave = Math.max(0, Math.round(n) - 1);
    // A jump gives no cards for the wave before it (and the waves after it give theirs again)
    this.commonCardsAt = this.wave;
    this.owedCards = 0;
    this.phase = 'break';
    this.breakLeft = 0;
  }

  /**
   * An enemy went down (the game's 'death' event). The Blast card: killed by the player, it blows up and
   * hurts the enemies around (in sight); those a blast kills don't blow up in turn.
   */
  onEnemyDown(victimID: number, fromID: number, position: Vec3): void {
    const chained = this.blastKills.delete(victimID);
    const { game, me } = this.ctx;
    // Whoever brought it down, an enemy leaves its energy there (not one a Summoner called)
    const fallen = game.players[victimID];
    // A Nest's bot: no kill for the player (no Cores from them, Erick 20/12/2026: else standing by a Nest paid forever)
    if (fallen && this.foes?.dropBrood(fallen) && fromID === me.playerID) me.kills = Math.max(0, me.kills - 1);
    if (fallen && this.foes?.dropThief(fallen) && !this.over) this.thiefCaught(fallen, position);
    // (the Swarm's smallest: a third of them, there are three times as many)
    // (its Orb up again already as another one: its pieces went then, spawnBot)
    const form = fallen?.isAlive ? undefined : this.forms.get(victimID);
    const light = form === 0 && Math.random() >= WAVE_MODS.swarm.energy;
    if (this.leveling && !this.over && fallen?.teamID === PLAYER_TEAM_RED && !this.summoned.has(victimID) && !light) this.dropEnergy(fallen, position);
    // A giant or a medium one breaks into the smaller form (the next tick: its Orb may come back as one of them)
    // The Vampire: a kill of the player's heals by the enemy's life (the Swarm's and the smallest pieces half)
    if (fromID === me.playerID && fallen?.teamID === PLAYER_TEAM_RED) this.vampireDue += form === undefined ? 1 : Math.min(1, WAVE_MODS.giant.forms[form].life);
    if (form !== undefined) {
      this.forms.delete(victimID);
      if (form > 0 && !this.over) {
        this.split(position, form);
        // Its fall shoves the player near it out (a wall between protects)
        const G = WAVE_MODS.giant;
        const at = me.currentCF.position;
        const d = Math.hypot(at.x - position.x, at.y - position.y);
        if (me.isAlive && d < G.shove[form] + me.radius && !game.map.rayTest(new Vec3(position.x, position.y, 0.3), new Vec3(at.x, at.y, 0.3), new Vec3())) {
          const a = d > 0.01 ? Math.atan2(at.y - position.y, at.x - position.x) : Math.random() * Math.PI * 2;
          const k = G.push[form] * (1 - 0.5 * Math.min(1, d / G.shove[form]));
          me.currentCF.vel.x += Math.cos(a) * k;
          me.currentCF.vel.y += Math.sin(a) * k;
        }
        this.renderer.blastRing(position.x, position.y, G.shove[form]);
      }
    }
    if (this.over || fromID !== me.playerID) return;
    const victim = game.players[victimID];
    if (!victim || victim.teamID !== PLAYER_TEAM_RED) return;
    // Necromancer: it may rise there on the player's side (never the boss)
    if (this.cards.necro && !this.isBoss(victim)) this.raise(victim, position);
    const level = this.cards.blast ?? 0;
    if (chained || !level) return;
    const radius = BLAST_RADIUS[level];
    const power = CARD_LEVELS.blast[level];
    for (const p of this.reds()) {
      if (!p.isAlive || p.playerID === victimID) continue;
      const d = Math.hypot(p.currentCF.position.x - position.x, p.currentCF.position.y - position.y);
      if (d >= radius + p.radius || game.map.rayTest(position.clone(), p.currentCF.position.clone(), new Vec3())) continue;
      // (never under a fifth: from the middle of a Core or a big boss, the rim of the blast came out below nothing and healed it)
      p.hitSV(WEAPON_GRENADE, me, power * Math.max(0.2, 1 - d / (radius * 1.5)));
      if (!p.isAlive) this.blastKills.add(p.playerID);
    }
    // A ring of fire out to the blast's reach (a few at once at most), and the fire and the sound
    this.renderer.blastRing(position.x, position.y, radius);
    this.ctx.onKillBlast(position, radius);
  }

  // ---------------------------------------------------------------- the Horde's energy and levels

  /** A fallen enemy's energy (HORDE.energy, LEVELS.energy) on the floor; with too much there already, into the nearest one. */
  private dropEnergy(victim: Player, at: Vec3): void {
    const E = this.ctx.horde ? HORDE.energy : LEVELS.energy;
    const elite = !!victim.foe || victim.badges.some((b) => b !== 'nuke' && b !== 'mini');
    const value = (this.isBoss(victim) ? E.boss : !this.ctx.horde && (victim.badges.includes('mini') || victim.foe === 'nest') ? LEVELS.energy.mini : elite ? E.elite : E.plain) * (this.ctx.horde ? 1 : (this.ctx.ascension?.energy ?? 1));
    if (this.energyFloor.length >= HORDE.floor.most) {
      let near = this.energyFloor[0];
      let best = Infinity;
      for (const e of this.energyFloor) {
        const d = (e.x - at.x) ** 2 + (e.y - at.y) ** 2;
        if (d < best) {
          best = d;
          near = e;
        }
      }
      near.value += value;
      near.chest = (near.chest ?? 0) + value;
      return;
    }
    // (the enemies' alone fills the chest: a crate's is a share of a level, 16,000 in an epic one on level 25)
    this.energyFloor.push({ x: at.x, y: at.y, value, chest: value, age: 0 });
  }

  /**
   * Every tick: the energy the player walks over is taken; with the Horde Workshop's Magnetism (MAGNET), the energy within
   * its reach flies to him first.
   */
  private updateEnergy(): void {
    const me = this.ctx.me;
    const F = HORDE.floor;
    // (a little one from the start, MAGNET_BASE; the Workshop's Magnetism only widens it)
    const reach = Math.max(MAGNET_BASE, MAGNET[Math.min(MAGNET.length - 1, this.ctx.levels.magnet ?? 0)]);
    const at = me.currentCF.position;
    this.energyFloor = this.energyFloor.filter((e) => {
      e.age += TICK;
      // (where it was a tick ago: drawn in between, render's alpha; flying to the player at 30 Hz it stuttered)
      e.px = e.x;
      e.py = e.y;
      if (!me.isAlive) return true;
      const dx = at.x - e.x;
      const dy = at.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < F.take + me.radius) {
        this.ctx.onEnergy?.(e.value);
        this.chestEnergy += e.chest ?? 0;
        this.gainEnergy(e.value);
        return false;
      }
      if (e.pulled || d < reach) {
        // (faster the farther it starts: it never lags behind a running player; a magnet's from across the map in a second or two)
        const step = Math.min(d, Math.max(F.pull * (e.pulled ? 2 : 1), d * 3) * TICK);
        e.x += (dx / d) * step;
        e.y += (dy / d) * step;
      }
      return true;
    });
  }

  /** Energy taken: the levels it fills, each one's cards after the one on screen. */
  private gainEnergy(n: number): void {
    // (the Collector fills them faster: src/sim/orbTypes.ts)
    this.energy += n * (this.ctx.me.orbType === 'collector' ? COLLECTOR_ENERGY : 1);
    while (this.energy >= this.need(this.level)) {
      this.energy -= this.need(this.level);
      this.level++;
      this.levelsOwed++;
      this.ctx.onLevelUp?.(this.level);
    }
    this.levelCards();
  }

  /** The energy from `level` to the next: the Horde's curve or the Waves' (fewer enemies, fewer levels). */
  private need(level: number): number {
    return this.ctx.horde ? energyToNext(level) : wavesEnergyToNext(level);
  }

  /** The next level up's three cards, unless an offer is on screen (its pick brings them). */
  private levelCards(): void {
    if (this.offer || this.levelsOwed <= 0 || this.over) return;
    this.levelsOwed--;
    this.offerCards(undefined, this.level - this.levelsOwed);
  }

  /**
   * The Missiles card: `n` bazooka rockets falling from the sky at an angle around the player (MISSILE_RANGE),
   * their blast sparing him. Spread out (13/10/2026, they all fell on the same spot): one on each enemy around
   * first, then on the floor around them, never two closer than MISSILE_GAP.
   */
  private missiles(n: number): void {
    const { game, me } = this.ctx;
    const at = me.currentCF.position;
    const targets = this.reds()
      .filter((p) => p.isAlive && Math.hypot(p.currentCF.position.x - at.x, p.currentCF.position.y - at.y) < MISSILE_RANGE)
      .sort(() => Math.random() - 0.5);
    if (!targets.length) {
      // Nobody around yet: the volley waits a little
      this.missileClock = MISSILE_EVERY - 2;
      return;
    }
    const points: Vec3[] = [];
    const apart = (x: number, y: number) => points.every((q) => Math.hypot(q.x - x, q.y - y) >= MISSILE_GAP);
    for (const t of targets) {
      const p = t.currentCF.position;
      if (points.length < n && apart(p.x, p.y)) points.push(new Vec3(p.x, p.y, 0));
    }
    for (let tries = 0; points.length < n && tries < n * 12; tries++) {
      const c = targets[tries % targets.length].currentCF.position;
      const a = Math.random() * Math.PI * 2;
      const r = 1 + Math.random() * 1.6;
      const x = c.x + Math.cos(a) * r;
      const y = c.y + Math.sin(a) * r;
      if (game.map.cellAt(Math.floor(x), Math.floor(y))?.passable && apart(x, y)) points.push(new Vec3(x, y, 0));
    }
    for (let i = 0; i < points.length; i++) {
      const to = points[i];
      const from = new Vec3(to.x - 2.5 + Math.random(), to.y + 2.5 + Math.random(), 7 + i * 0.6);
      if (!game.spawnProjectile(from, to.sub(from).normalizeIn().mul(4), me.playerID, PROJECTILE_ROCKET, WEAPON_BAZOOKA)) continue;
      game.projectiles[game.projectiles.length - 1].rain = true;
    }
    track('waves_ability', { ability: 'missiles', wave: this.wave });
  }

  /**
   * The player fired (the game's 'fire' event, its weapon only): the Silver bullet card loads with the
   * firing time (the same for every weapon), and a full load fires a silver bullet along the aim.
   */
  onFire(weaponID: number, origin: Vec3, direction: Vec3): void {
    const me = this.ctx.me;
    const every = CARD_LEVELS.silver[this.cards.silver ?? 0];
    if (this.over || !every || !me.isAlive || weaponID !== me.weapon?.weaponID) return;
    this.silverCharge += weaponDefs[weaponID].fireDelay / me.fireBoost;
    if (this.silverCharge < every) return;
    this.silverCharge = 0;
    // An ordinary enemy of the wave drops (its toughness undone); the tanks and the boss lose a share. Half of the
    // damage bonuses and no critical hit, as the grenades (Erick, 02/11/2026: measured in the wave's lives it grows with
    // the wave already, and with all the bonuses it took down anything)
    const { p1, p2 } = this.ctx.game.silverShot(me, origin, direction, SILVER_LIFE / this.lifeUnit, WAVES.grenadeBonus, false);
    this.ctx.onSilver(p1, p2);
  }

  /** The Necromancer card: maybe the enemy just killed rises there, on the player's side, for a while. */
  private raise(victim: Player, position: Vec3): void {
    const level = this.cards.necro ?? 0;
    if (this.elapsed - this.risenAt < NECRO_GAP) return;
    if (Math.random() >= CARD_LEVELS.necro[level]) return;
    if (this.risen.filter((r) => r.p.isAlive).length >= NECRO_MAX[level]) return;
    const { game, me, bots } = this.ctx;
    let r = this.risen.find((x) => !x.p.isAlive);
    if (!r) {
      const p = game.addPlayer(this.ctx.undeadName, true);
      if (!p) return;
      p.teamID = PLAYER_TEAM_BLUE;
      p.ghost = true;
      // The enemy's Orb, in a ghostly green (not the player's blue)
      p.teamTint = UNDEAD_TINT;
      p.takesLifePacks = false;
      p.lifePackChance = 0;
      p.grenadeDropChance = 0;
      p.weaponDropChance = 0;
      r = { p, left: 0 };
      this.risen.push(r);
    }
    const p = r.p;
    p.skin = victim.skin;
    p.radius = 0.25;
    p.lives = 1;
    p.spawnRequested = false;
    p.timeToSpawn = 0;
    // As tough and as strong as the wave's enemies, with the weapon it had
    p.damageScale = this.spec.toughness;
    p.damageBoost = this.spec.hitBoost;
    p.speedBoost = 1;
    const bot = new BotController(p, Math.min(1, this.spec.skill + 0.1), { primary: victim.weapon?.weaponID ?? this.ctx.startWeapon, secondary: WEAPON_KNIVES });
    bot.escort = me;
    bot.escortSide = this.risen.indexOf(r) % 2 === 0 ? 1 : -1;
    bot.escortSlack = SHADOW_ALLY.slack;
    bot.escortGap = SHADOW_ALLY.gap;
    const i = bots.findIndex((b) => b.player === p);
    if (i >= 0) bots[i] = bot;
    else bots.push(bot);
    game.requestSpawn(p);
    if (!p.isAlive) return;
    // Up where it fell
    p.currentCF.position.set(position.x, position.y, 0.25);
    p.lastCF.position.copy(p.currentCF.position);
    p.currentCF.vel.set(0, 0, 0);
    r.left = NECRO_TIME;
    this.risenAt = this.elapsed;
    this.ctx.onRise(p.currentCF.position.clone(), false);
  }

  /** A risen enemy goes back to dust: gone without a death (no kill, no line in the feed, nothing dropped). */
  private vanish(p: Player): void {
    this.ctx.onRise(p.currentCF.position.clone(), true);
    this.remove(p);
  }

  /** A babo out of the run at once, without a death (no kill, no line in the feed, nothing dropped). */
  private remove(p: Player): void {
    p.status = PLAYER_STATUS_DEAD;
    p.lives = 0;
    p.fellAt = null;
    p.currentCF.position.set(-999, -999, 0);
    p.lastCF.position.copy(p.currentCF.position);
  }

  /**
   * The Shadow ally's strength, from the player's as it is now (the Workshop, the run's power-ups, the cards): the
   * card level's share (CARD_LEVELS.shadow: 50%, 75%, 100%) of each of his bonuses (damage, attack speed, speed,
   * protection from his defence and life, criticals, poison, ice). Never stronger than him.
   */
  private allyStrength(p: Player): void {
    const me = this.ctx.me;
    const share = CARD_LEVELS.shadow[this.cards.shadow ?? 0] ?? 0;
    const part = (mine: number) => 1 + (mine - 1) * share;
    // What reaches him of a blow (defence, timed shield, a bigger life bar), from his own base
    const protect = Math.min(1, me.armorBoost / me.lifeMax);
    p.damageScale = me.damageScale * (1 - (1 - protect) * share);
    p.armorBoost = 1;
    p.damageBoost = part(me.damageBoost);
    p.fireBoost = part(me.fireBoost);
    p.speedBoost = part(me.speedBoost);
    p.critChance = me.critChance * share;
    p.poisonShot = me.poisonShot * share;
    p.iceShot = me.iceShot * share;
    p.grenadeBonus = me.grenadeBonus;
  }

  /** The Shadow card: one ally (its level is its strength), back beside the player when it fell. */
  private reviveAllies(): void {
    const { game, me, bots } = this.ctx;
    // With the player only (it comes back when he spawns)
    if (!me.isAlive) return;
    const want = this.cards.shadow ? 1 : 0;
    while (this.allies.length < want) {
      const p = game.addPlayer(this.ctx.allyName, true);
      if (!p) break;
      p.teamID = PLAYER_TEAM_BLUE;
      // The player walks and shoots through them (they bumped him and took his bullets)
      p.ghost = true;
      // Not his Orb nor his blue: an Orb of their own, in a light cyan blue (he lost himself among them);
      // never the eye, the bosses' Orb
      do p.skin = this.ctx.randomSkin();
      while (p.skin.skin === 'skin14');
      p.teamTint = SHADOW_TINT;
      p.takesLifePacks = false;
      p.lifePackChance = 0;
      p.grenadeDropChance = 0;
      p.weaponDropChance = 0;
      p.lives = 0;
      this.allies.push(p);
    }
    this.allies.forEach((p, k) => {
      if (p.isAlive) return;
      p.lives = 1;
      p.radius = 0.25;
      p.spawnRequested = false;
      p.timeToSpawn = 0;
      // As strong as the player, a little less (kept so every tick: allyStrength)
      this.allyStrength(p);
      p.speedBoost = 1;
      const bot = new BotController(p, Math.min(1, Math.max(SHADOW_ALLY.skill, this.spec.skill + 0.1)), { primary: this.ctx.startWeapon, secondary: WEAPON_KNIVES });
      bot.escort = me;
      bot.escortSide = k % 2 === 0 ? 1 : -1;
      // Off to fight whoever is in sight near the player, a step away from him otherwise
      bot.escortSlack = SHADOW_ALLY.slack;
      bot.escortGap = SHADOW_ALLY.gap;
      const i = bots.findIndex((b) => b.player === p);
      if (i >= 0) bots[i] = bot;
      else bots.push(bot);
      game.requestSpawn(p);
      // Right beside the player when the floor there is free
      const x = me.currentCF.position.x + bot.escortSide * 0.8;
      const y = me.currentCF.position.y - 0.3 * k;
      const cell = game.map.cellAt(Math.floor(x), Math.floor(y));
      if (p.isAlive && me.isAlive && cell?.passable) {
        p.currentCF.position.set(x, y, 0.25);
        p.lastCF.position.copy(p.currentCF.position);
      }
    });
  }

  /** The Workshop's dash: the way the keys go (else towards the aim), past the speed limit for a moment. */
  private dash(): void {
    const me = this.ctx.me;
    const i = me.input;
    let dir = new Vec3((i.right ? 1 : 0) - (i.left ? 1 : 0), (i.up ? 1 : 0) - (i.down ? 1 : 0), 0);
    if (dir.lengthSq() < 1e-6) dir = me.currentCF.mousePosOnMap.sub(me.currentCF.position);
    me.dash(dir);
    this.dashWait = DASH_COOLDOWN[this.ctx.levels.dash];
    track('waves_ability', { ability: 'dash', wave: this.wave });
    this.ctx.onDash();
  }

  /** The Workshop's shock wave: hurts and throws back the enemies around (in sight), breaks the crates near. */
  private shock(): void {
    const { game, me } = this.ctx;
    const pos = me.currentCF.position.clone();
    for (const p of this.reds()) {
      if (!p.isAlive) continue;
      const d = Math.hypot(p.currentCF.position.x - pos.x, p.currentCF.position.y - pos.y);
      if (d >= SHOCK.radius + p.radius || game.map.rayTest(pos.clone(), p.currentCF.position.clone(), new Vec3())) continue;
      const away = new Vec3(p.currentCF.position.x - pos.x, p.currentCF.position.y - pos.y, 0);
      if (away.lengthSq() > 1e-6) p.currentCF.vel.addIn(away.normalizeIn().mul(SHOCK.push));
      p.hitSV(WEAPON_NUCLEAR, me, (SHOCK.lives / this.lifeUnit) * (1 - d / (SHOCK.radius * 1.5)));
    }
    for (const c of [...game.crates]) {
      if (Math.hypot(c.position.x - pos.x, c.position.y - pos.y) < SHOCK.radius) game.hitCrate(c, 10, me);
    }
    this.shockWait = SHOCK_COOLDOWN[this.ctx.levels.shock];
    track('waves_ability', { ability: 'shock', wave: this.wave });
    this.ctx.onShock(pos);
  }

  /** The Phoenix card: the player rose, the enemies in sight around him pushed away (unhurt: the blasts are the Supernova's). */
  private phoenixPush(): void {
    const { game, me } = this.ctx;
    const pos = me.currentCF.position.clone();
    for (const p of this.reds()) {
      if (!p.isAlive) continue;
      const away = new Vec3(p.currentCF.position.x - pos.x, p.currentCF.position.y - pos.y, 0);
      const d = away.length();
      if (d < 1e-3 || d >= PHOENIX.radius || game.map.rayTest(pos.clone(), p.currentCF.position.clone(), new Vec3())) continue;
      p.currentCF.vel.addIn(away.mul(PHOENIX.push / d));
    }
    this.renderer.blastRing(pos.x, pos.y, PHOENIX.radius);
    this.ctx.onPhoenix?.(pos);
  }

  /** Reborn in Fury: a blast of fire around the player, the enemies in sight within `radius` lose `lives` of an ordinary one. */
  private blastAround(radius: number, lives: number): void {
    const { game, me } = this.ctx;
    const pos = me.currentCF.position.clone();
    for (const p of this.reds()) {
      if (!p.isAlive) continue;
      const d = Math.hypot(p.currentCF.position.x - pos.x, p.currentCF.position.y - pos.y);
      if (d >= radius || game.map.rayTest(pos.clone(), p.currentCF.position.clone(), new Vec3())) continue;
      p.hitSV(WEAPON_COCKTAIL_MOLOTOV, me, lives / this.lifeUnit, WAVES.grenadeBonus, false);
    }
    for (const c of [...game.crates]) {
      if (Math.hypot(c.position.x - pos.x, c.position.y - pos.y) < radius) game.hitCrate(c, 10, me);
    }
    this.renderer.blastRing(pos.x, pos.y, radius);
  }

  /** The Orbital card: `beams` beams turning around the player, through the walls, burning the enemies they touch. */
  private updateOrbital(beams: number): void {
    const { me } = this.ctx;
    if (!beams || !me.isAlive) {
      this.orbital = null;
      return;
    }
    if (!this.orbital) {
      if (this.phase !== 'fight') return;
      this.orbitalClock += TICK;
      if (this.orbitalClock < ORBITAL.every) return;
      this.orbitalClock = 0;
      this.orbital = { angle: Math.random() * Math.PI * 2, left: ORBITAL.time };
      this.orbitalHit.clear();
      this.ctx.onOrbital?.(me.currentCF.position.clone());
    }
    const o = this.orbital;
    o.angle += (ORBITAL.turn * Math.PI) / 180 * TICK;
    o.left -= TICK;
    const at = me.currentCF.position;
    const now = this.elapsed;
    for (const p of this.reds()) {
      if (!p.isAlive || (this.orbitalHit.get(p) ?? -Infinity) > now) continue;
      const dx = p.currentCF.position.x - at.x;
      const dy = p.currentCF.position.y - at.y;
      for (let k = 0; k < beams; k++) {
        const a = o.angle + (k * Math.PI * 2) / beams;
        const along = dx * Math.cos(a) + dy * Math.sin(a);
        const across = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a));
        if (along < ORBITAL.from - p.radius || along > ORBITAL.length + p.radius || across > ORBITAL.width / 2 + p.radius) continue;
        this.orbitalHit.set(p, now + ORBITAL.gap);
        p.hitSV(WEAPON_COCKTAIL_MOLOTOV, me, ORBITAL.lives / this.lifeUnit, WAVES.grenadeBonus, false);
        break;
      }
    }
    if (o.left <= 0) this.orbital = null;
  }

  /**
   * The tech crate's (POD): the ordinary enemies nearest to it, by the way there, attack it, a share of those standing, each
   * from a place of its own on the ring round it (SIEGE); whoever got there stays. None left without the crate.
   */
  private sendRaiders(): void {
    const { pod } = this;
    if (!pod && !this.raiding) return;
    if (pod && (this.raidClock += TICK) < 0.5) return;
    this.raidClock = 0;
    this.raiding = !!pod;
    const { game, me, bots } = this.ctx;
    // (who goes for it runs there, and takes less: else the player had them down before they touched it)
    const send = (bot: BotController, raid: BotController['raid']): void => {
      bot.raid = raid;
      bot.player.raider = !!raid;
      bot.player.armorBoost = raid ? POD.guard : 1;
      bot.player.drag = raid ? POD.sprint : 1;
    };
    const able = bots.filter((bot) => {
      const p = bot.player;
      const fit = !!pod && p.isAlive && p.teamID !== me.teamID && !!p.weapon && !p.foe && !bot.charge && !bot.escort && !this.isBoss(p) && !this.minis.some((m) => m.p === p);
      if (bot.raid && (!fit || bot.raid.crate !== pod)) send(bot, null);
      return fit;
    });
    if (!pod) return;
    // The nearest first: who is in its place, then by the way there (who was on its way counts nearer, not to turn back for little)
    const way = floodFrom(game, pod.position);
    const left = (bot: BotController) => {
      if (bot.raid && bot.posted) return 0;
      const { x, y } = bot.player.currentCF.position;
      return (way[Math.floor(y) * game.map.size[0] + Math.floor(x)] ?? Infinity) * (bot.raid ? 0.7 : 1);
    };
    const most = Math.min(podRaiders(this.wave), Math.ceil(able.length * POD.share));
    const nearest = able.map((bot) => ({ bot, left: left(bot) })).filter((a) => a.left < Infinity).sort((a, b) => a.left - b.left);
    const raiders = nearest.slice(0, most).map((a) => a.bot);
    for (const bot of able) if (bot.raid && !raiders.includes(bot)) send(bot, null);
    const taken = new Set(raiders.flatMap((b) => (b.raid ? [b.raid.place] : [])));
    for (const bot of raiders) {
      if (bot.raid) continue;
      const { x, y } = bot.player.currentCF.position;
      let best = -1;
      let least = Infinity;
      for (let i = 0; i < SIEGE.places; i++) {
        const s = siegePlace(pod, i, 0.25);
        // (a wall there, or between: nobody's place)
        if (taken.has(i) || !game.map.cellAt(Math.floor(s.x), Math.floor(s.y))?.passable || game.map.rayTest(pod.position.clone(), new Vec3(s.x, s.y, 0.25), new Vec3())) continue;
        // The nearest to it; beside another's, a little farther: they spread round the crate
        const beside = [i + 1, i + SIEGE.places - 1].filter((k) => taken.has(k % SIEGE.places)).length;
        const cost = Math.hypot(s.x - x, s.y - y) + beside * 1.2;
        if (cost < least) {
          least = cost;
          best = i;
        }
      }
      if (best < 0) return;
      taken.add(best);
      send(bot, { crate: pod, place: best });
    }
  }

  /**
   * The kills that fill the Supernova on this wave: a share of its enemies (0: no such card). A Giants' wave has a few that
   * break into many: it asks what an ordinary one would.
   */
  private novaNeed(): number {
    const share = CARD_LEVELS.supernova[this.cards.supernova ?? 0] ?? 0;
    return share && Math.round(share * Math.max(this.spec.total, waveSpec(this.wave).total));
  }

  /** Supernova: the player's kills charge it; full, every enemy on the screen falls (a boss loses SUPERNOVA.boss of its bar). */
  private updateSupernova(need: number): void {
    const { game, me } = this.ctx;
    if (!need) {
      this.novaBase = me.kills;
      return;
    }
    if (me.kills - this.novaBase < need || !me.isAlive || this.phase !== 'fight') return;
    const pos = me.currentCF.position.clone();
    for (const p of this.reds()) {
      if (!p.isAlive || !this.ctx.onScreen(p.currentCF.position)) continue;
      const share = this.isBoss(p) || this.final?.core === p ? SUPERNOVA.boss : this.minis.some((m) => m.p === p) ? SUPERNOVA.mini : 1;
      p.blastSV(WEAPON_NUCLEAR, me, share);
    }
    for (const c of [...game.crates]) if (this.ctx.onScreen(c.position)) game.hitCrate(c, 10, me);
    this.novaBase = me.kills;
    this.renderer.blastRing(pos.x, pos.y, 12, 'ice');
    this.renderer.blastRing(pos.x, pos.y, 7, 'ice');
    this.ctx.onMythic?.('supernova', pos, true);
  }

  /** Chronos: every CHRONOS.every seconds of fighting the time stands still for the enemies, their shots in the air. */
  private updateChronos(seconds: number): void {
    const { game, me } = this.ctx;
    if (this.chronosLeft > 0) {
      this.chronosLeft -= TICK;
      const on = this.chronosLeft > 0 && me.isAlive;
      if (!on) {
        this.chronosLeft = 0;
        game.heldTeam = null;
        this.ctx.onMythic?.('chronos', me.currentCF.position.clone(), false);
        return;
      }
      for (const p of this.reds()) {
        if (!p.isAlive) continue;
        if (this.isBoss(p) || this.final?.core === p) {
          p.chill = Math.max(p.chill, CHRONOS.boss);
          p.chillLeft = Math.max(p.chillLeft, TICK * 2);
          continue;
        }
        p.frozenLeft = Math.max(p.frozenLeft, this.chronosLeft);
        p.currentCF.vel.set(0, 0, 0);
        if (!this.frozen.has(p)) this.frozen.set(p, { x: p.currentCF.position.x, y: p.currentCF.position.y });
      }
      return;
    }
    if (!seconds || !me.isAlive || this.phase !== 'fight') return;
    this.chronosClock += TICK;
    if (this.chronosClock < CHRONOS.every) return;
    this.chronosClock = 0;
    this.chronosLeft = seconds;
    game.heldTeam = PLAYER_TEAM_RED;
    this.ctx.onMythic?.('chronos', me.currentCF.position.clone(), true);
  }

  /** Avatar: every AVATAR.every seconds of fighting, bigger, darker, untouchable, crushing the enemies it touches. */
  private updateAvatar(seconds: number): void {
    const { me } = this.ctx;
    if (this.avatarLeft > 0) {
      this.avatarLeft -= TICK;
      if (this.avatarLeft <= 0 || !me.isAlive) {
        this.avatarLeft = 0;
        me.radius = 0.25;
        me.wallRadius = 0;
        me.shade = 1;
        this.ctx.onMythic?.('avatar', me.currentCF.position.clone(), false);
        return;
      }
      me.radius = AVATAR.radius;
      me.wallRadius = 0.25;
      me.shade = AVATAR.shade;
      me.immuneTime = Math.max(me.immuneTime, 0.5);
      const at = me.currentCF.position;
      const now = this.elapsed;
      for (const p of this.reds()) {
        if (!p.isAlive || (this.crushed.get(p) ?? -Infinity) > now) continue;
        const dx = p.currentCF.position.x - at.x;
        const dy = p.currentCF.position.y - at.y;
        const d = Math.hypot(dx, dy);
        if (d > me.radius + p.radius + 0.08) continue;
        this.crushed.set(p, now + AVATAR.gap);
        p.hitSV(WEAPON_NUCLEAR, me, AVATAR.lives / this.lifeUnit, WAVES.grenadeBonus, false);
        // It explodes there: the others round the touch hurt too (AVATAR.blast, .splash), a blast at most every boomGap
        if (now >= this.avatarBoomAt) {
          this.avatarBoomAt = now + AVATAR.boomGap;
          const hit = new Vec3(at.x + (dx / Math.max(d, 1e-4)) * me.radius, at.y + (dy / Math.max(d, 1e-4)) * me.radius, 0.25);
          for (const q of this.reds()) {
            if (q === p || !q.isAlive) continue;
            const e = Math.hypot(q.currentCF.position.x - hit.x, q.currentCF.position.y - hit.y);
            if (e >= AVATAR.blast + q.radius) continue;
            q.hitSV(WEAPON_NUCLEAR, me, (AVATAR.splash / this.lifeUnit) * Math.max(0.3, 1 - e / (AVATAR.blast * 1.5)), WAVES.grenadeBonus, false);
          }
          this.renderer.blastRing(hit.x, hit.y, AVATAR.blast);
          this.ctx.onKillBlast(hit, AVATAR.blast);
        }
        if (p.isAlive && !this.isBoss(p) && d > 1e-4) {
          p.currentCF.vel.x += (dx / d) * AVATAR.push;
          p.currentCF.vel.y += (dy / d) * AVATAR.push;
        }
      }
      return;
    }
    if (!seconds || !me.isAlive || this.phase !== 'fight') return;
    this.avatarClock += TICK;
    if (this.avatarClock < AVATAR.every) return;
    this.avatarClock = 0;
    this.avatarLeft = seconds;
    this.crushed.clear();
    this.ctx.onMythic?.('avatar', me.currentCF.position.clone(), true);
  }

  /** The HUD's buttons of the mythic cards that come by themselves. */
  private mythicHud(): WavesHud['mythics'] {
    const out: WavesHud['mythics'] = [];
    if (this.cards.phoenix) {
      const got = PHOENIX.waves - Math.max(0, this.phoenixFrom - this.wave);
      const ready = this.ctx.me.phoenix > 0;
      out.push({ id: 'phoenix', on: false, ready: ready ? 1 : Math.min(0.99, Math.max(0, got) / PHOENIX.waves), label: ready ? '✓' : `${Math.max(0, got)}/${PHOENIX.waves}` });
    }
    const nova = this.novaNeed();
    if (nova) {
      const got = Math.max(0, this.ctx.me.kills - this.novaBase);
      out.push({ id: 'supernova', on: false, ready: Math.min(1, got / nova), label: String(Math.max(0, nova - got)) });
    }
    if (this.cards.chronos)
      out.push(this.chronosLeft > 0 ? { id: 'chronos', on: true, ready: 1, label: `${Math.ceil(this.chronosLeft)} s` } : { id: 'chronos', on: false, ready: this.chronosClock / CHRONOS.every, label: `${Math.ceil(CHRONOS.every - this.chronosClock)} s` });
    if (this.cards.avatar)
      out.push(this.avatarLeft > 0 ? { id: 'avatar', on: true, ready: 1, label: `${Math.ceil(this.avatarLeft)} s` } : { id: 'avatar', on: false, ready: this.avatarClock / AVATAR.every, label: `${Math.ceil(AVATAR.every - this.avatarClock)} s` });
    return out;
  }

  /** The bomb: a big blast around the player that hurts only the enemies, all of those on the screen (and breaks crates). */
  private bomb(): void {
    const { game, me } = this.ctx;
    const pos = me.currentCF.position.clone();
    const { radius, lives } = BOMB;
    for (const p of this.reds()) {
      if (!p.isAlive) continue;
      const d = Math.hypot(p.currentCF.position.x - pos.x, p.currentCF.position.y - pos.y);
      const inSight = d < radius && !game.map.rayTest(pos.clone(), p.currentCF.position.clone(), new Vec3());
      if (!inSight && !this.ctx.onScreen(p.currentCF.position)) continue;
      // (half of the damage bonuses and no critical hit, as the grenades and the Silver bullet; not the shock wave's Q:
      // Erick, it may kill the tanks for now)
      p.hitSV(WEAPON_NUCLEAR, me, lives / this.lifeUnit, WAVES.grenadeBonus, false);
    }
    for (const c of [...game.crates]) {
      if (Math.hypot(c.position.x - pos.x, c.position.y - pos.y) < radius) game.hitCrate(c, 10, me);
    }
    // Its reach on the floor, as the Blast card's ring
    this.renderer.blastRing(pos.x, pos.y, radius);
    this.ctx.onBomb(pos);
  }

  // ---------------------------------------------------------------- end, HUD, drawing

  /**
   * The player leaves before the end (the menu, a closed page): the wave being fought counts as
   * reached, kept here (the record, the Cores) and returned for the account.
   */
  leave(): WavesEnd | null {
    if (this.over || this.wave < this.ctx.startWave) return null;
    return this.finish();
  }

  /** The demo's last boss down (DEMO): the run ends with the demo's summary. */
  private demoDone = false;
  /** The player's own cards' drones, blades and field not drawn (the demo's finale: blown up with him). */
  armsHidden = false;
  /** The demo's finale playing (onDemoFinale): the run stands still. */
  private finale = false;

  private end(): void {
    steamPresence({ steam_display: '#Menu', wave: null });
    this.ctx.onEnd(this.finish());
  }

  /** The ranking's time and the checkpoints' as they stand (the end told to the server before it is one). */
  get soFar(): { record: number; time: number | null; splits: Record<number, number>; bosses: number; seconds: number } {
    const wave = recordWave(this.ctx.startWave, Math.max(this.ctx.startWave, this.wave), this.bosses);
    const splits: Record<number, number> = {};
    for (const [n, sec] of Object.entries(this.splits)) if (Number(n) <= wave + 1) splits[Number(n)] = sec;
    return { record: wave, time: this.tested ? null : (this.reachedTimes.get(wave) ?? null), splits: this.tested ? {} : splits, bosses: this.bosses, seconds: this.elapsed };
  }

  /** The run is over: the record and the Cores are saved (not for a tester's run: it counts for nothing). */
  private finish(): WavesEnd {
    this.over = true;
    this.events?.stop();
    const kills = this.ctx.me.kills;
    // (the kills of every run together: the KILLS_10000 achievement)
    if (this.counts) addWavesKills(kills);
    const reached = Math.max(this.ctx.startWave, this.wave);
    if (this.ctx.horde) return this.finishHorde(reached, kills);
    // The record never past a boss that didn't fall (its time and checkpoints with it)
    const wave = recordWave(this.ctx.startWave, reached, this.bosses);
    const test = this.tested;
    const time = test ? null : (this.reachedTimes.get(wave) ?? null);
    const splits: Record<number, number> = {};
    for (const [n, sec] of Object.entries(this.splits)) if (Number(n) <= wave + 1) splits[Number(n)] = sec;
    const isBest = !test && wave >= this.ctx.startWave && saveWavesRun(wave, kills, time, splits, wavesPower(this.ctx.levels, this.ctx.startWeapon).power);
    const cores = test
      ? { waves: 0, waveCores: 0, kills, killCores: 0, bosses: this.bosses, bossCores: 0, recordCores: 0, challengeCores: 0, bonusCores: 0, ascendCores: 0, total: 0 }
      : runCores(this.ctx.startWave, reached, kills, this.bosses, isBest, (this.events?.cores ?? 0) + (this.won ? FINAL.cores : 0), this.ctx.levels.coreBonus ?? 0, this.ctx.ascension?.heat ?? 0);
    const before = this.record?.wave ?? 0;
    const startTime = this.ctx.startWave === 1 ? 0 : (this.record?.splits[this.ctx.startWave] ?? 0);
    const playTime = time === null ? 0 : Math.max(0, time - startTime - WAVES.deathPenalty * this.deathsBefore);
    const splitsBefore = { ...(this.record?.splits ?? {}) };
    const chest = this.counts ? Math.round(this.chestEnergy) : null;
    if (chest) fillChest(chest);
    return {
      wave: reached,
      recordWave: wave,
      kills,
      seconds: this.elapsed,
      isBest,
      best: isBest ? null : this.record,
      startWave: this.ctx.startWave,
      recordBefore: before,
      cores,
      progress: test ? loadProgress() : addCores(cores.total),
      unlocked: test ? [] : prizesWon(before, wave),
      cards: this.cardList(),
      test,
      time,
      deaths: this.deathsBefore,
      splits: test ? {} : splits,
      startTime,
      playTime,
      splitsBefore,
      demo: this.demoDone,
      won: this.won,
      nuked: this.nuked,
      allDeaths: this.ctx.me.deaths,
      power: wavesPower(this.ctx.levels, this.ctx.startWeapon).power,
      chest,
    };
  }

  /** The Horde's run is over: its Essence and best saved (a tester's run: nothing), the Waves' untouched. */
  private finishHorde(reached: number, kills: number): WavesEnd {
    const test = this.tested;
    const before = loadHorde();
    const isBest = !test && hordeIsBest(reached, this.level, before);
    const essence = runEssence(test ? 1 : reached, test ? 0 : kills, test ? 0 : this.bosses, test ? 1 : this.level, isBest);
    const progress = test ? before : saveHordeRun(essence.total, reached, this.level);
    return {
      wave: reached,
      recordWave: reached,
      kills,
      seconds: this.elapsed,
      isBest,
      best: null,
      startWave: 1,
      recordBefore: 0,
      cores: { waves: 0, waveCores: 0, kills, killCores: 0, bosses: this.bosses, bossCores: 0, recordCores: 0, challengeCores: 0, bonusCores: 0, ascendCores: 0, total: 0 },
      progress: loadProgress(),
      unlocked: [],
      cards: this.cardList(),
      test,
      time: null,
      deaths: this.deathsBefore,
      splits: {},
      startTime: 0,
      playTime: 0,
      splitsBefore: {},
      horde: { level: this.level, essence, progress, isBest, bestWave: before.bestWave, bestLevel: before.bestLevel },
    };
  }

  hud(): WavesHud {
    const me = this.ctx.me;
    const reds = this.reds();
    const standing = reds.filter((p) => this.holding(p)).length;
    const left = this.phase === 'fight' ? this.pending + standing + (this.bossPending ? 1 : 0) : 0;
    return {
      wave: Math.max(this.ctx.startWave, this.wave),
      boss: this.spec.boss && this.phase === 'fight',
      phase: this.phase,
      breakLeft: Math.max(0, this.breakLeft),
      waveLeft: Math.max(0, this.waveLeft),
      timer: !this.script,
      left,
      // (a Summoner's bots, the ones left over from the last wave: never fewer in all than are left)
      total: this.script ? this.scriptTotal : Math.max(left, this.spec.total + (this.spec.boss ? 1 + WAVES.escorts : 0)),
      lives: me.lives + (me.isAlive ? 1 : 0),
      livesFull: this.livesFull,
      kills: me.kills,
      powers: (Object.keys(this.timers) as TimedPower[]).filter((k) => this.timers[k] > 0).map((k) => ({ kind: k, left: this.timers[k] })),
      perms: PERM_KINDS.filter((k) => this.perms[k] > 0).map((k) => ({ kind: k, level: this.perms[k], full: this.perms[k] >= this.permCap })),
      abilities: [
        ...(this.ctx.levels.dash > 0 ? [{ kind: 'dash' as const, ready: 1 - this.dashWait / DASH_COOLDOWN[this.ctx.levels.dash] }] : []),
        ...(this.ctx.levels.shock > 0 ? [{ kind: 'shock' as const, ready: 1 - this.shockWait / SHOCK_COOLDOWN[this.ctx.levels.shock] }] : []),
        ...(this.ctx.levels.overload > 0 ? [{ kind: 'overload' as const, ready: 1 - this.overloadWait / OVERLOAD.cooldown[this.ctx.levels.overload], on: this.overloadLeft > 0, left: this.overloadLeft / OVERLOAD.seconds }] : []),
        ...((this.ctx.levels.turret ?? 0) > 0 && this.arms ? [{ kind: 'turret' as const, ready: 1 - this.turretWait / TURRET.cooldown[this.ctx.levels.turret] }] : []),
      ],
      barrier: me.barrierMax > 0 ? { now: me.barrier, max: me.barrierMax } : null,
      reflector: !this.cards.reflect
        ? null
        : me.reflectTime > 0
          ? { on: true, left: me.reflectTime, ready: 1 }
          : { on: false, left: REFLECT_EVERY - this.reflectClock, ready: this.reflectClock / REFLECT_EVERY },
      mythics: this.mythicHud(),
      cards: this.cardList(),
      bossLives: [...this.bossOrbs, ...(this.final?.towers ?? []).map((t) => ({ p: t.p, wave: FINAL.wave }))]
        .filter((b) => b.p.isAlive || b.p.lives > 0)
        .sort((a, b) => a.wave - b.wave)
        .map((b) => ({ name: b.p.name, life: b.p.isAlive ? b.p.life : 1, wave: b.wave })),
      // (the tutorial's run counts for nothing: no record, scale or Cores to show)
      record: this.script || this.ctx.horde ? null : (this.record?.wave ?? null),
      // How much tougher and harder hitting the wave's bots are than on wave 1
      scale: this.script ? { life: 1, hit: 1 } : { life: 1 / this.spec.toughness, hit: this.spec.hitBoost },
      // (the Swarm's and the Giants' waves too: no names over a crowd of small ones)
      swarm: !!this.ctx.horde || this.events?.mod === 'swarm' || this.events?.mod === 'giant',
      horde: this.leveling
        ? { level: this.level, energy: this.energy, need: this.need(this.level), essence: this.tested || !this.ctx.horde ? 0 : runEssence(Math.max(1, this.wave), me.kills, this.bosses, this.level, false).total }
        : null,
      cores: this.script || this.ctx.horde ? 0 : runCores(this.ctx.startWave, Math.max(this.ctx.startWave, this.wave), me.kills, this.bosses, false, this.events?.cores ?? 0, this.ctx.levels.coreBonus ?? 0, this.ctx.ascension?.heat ?? 0).total,
      events: this.events?.hud ?? null,
      final: this.final ? { left: Math.max(0, this.final.left), towers: this.final.towers.filter((t) => t.p.isAlive).length } : null,
      over: this.over,
    };
  }

  private cardList(): { id: CardID; level: number }[] {
    return (Object.keys(this.cards) as CardID[]).map((id) => ({ id, level: this.cards[id]! }));
  }

  /** The tech crate to defend (POD), while it stands. */
  get pod(): Crate | null {
    return this.events?.goal?.pod ?? null;
  }

  /** The wave being fought, for analytics. */
  get waveNumber(): number {
    return Math.max(this.ctx.startWave, this.wave);
  }

  /** `drawn`: where the player is drawn (between two ticks), `alpha` how far past the last tick. */
  render(dt: number, time: number, drawn?: { x: number; y: number }, alpha = 0): void {
    // What turns around the player goes round the player as drawn, turned on since the tick (at 30 Hz it shook)
    const at = drawn ?? this.ctx.me.currentCF.position;
    const lead = alpha * TICK;
    // The Orbital card's beams turning around the player
    const o = this.orbital;
    const beams = o ? CARD_LEVELS.orbital[this.cards.orbital ?? 0] : 0;
    const turned = o && o.left > 0 ? ((ORBITAL.turn * Math.PI) / 180) * lead : 0;
    this.renderer.orbitalBeams(
      Array.from({ length: beams }, (_, k) => ({ x: at.x, y: at.y, angle: o!.angle + turned + (k * Math.PI * 2) / beams, from: ORBITAL.from, length: ORBITAL.length, fade: Math.min(1, o!.left / 0.3, (ORBITAL.time - o!.left) / 0.2) })),
      time,
    );
    // The nuke bots armed: their reach on the floor, pulsing faster as the fuse runs out
    const zones = (
      this.nukers
        .filter((n) => n.fuse >= 0 && n.p.isAlive)
        .map((n) => {
          const r = n.kami ? WAVE_MODS.kamikaze.radius : WAVES.nuke.radius;
          return { x: n.p.currentCF.position.x, y: n.p.currentCF.position.y, radius: r, k: 1 - n.fuse / (n.kami ? WAVE_MODS.kamikaze.fuse : WAVES.nuke.fuse) };
        })
    );
    // (the Core's scene: the Core pulsing red on the floor, ClientGame.startCoreIntro)
    const core = this.final?.core;
    if (this.corePulse > 0 && core?.isAlive) zones.push({ x: core.currentCF.position.x, y: core.currentCF.position.y, radius: core.radius * 2.2, k: 0.35 + 0.4 * this.corePulse });
    this.renderer.nukeZones(zones, time);
    // The bosses' attacks: their warnings on the floor
    for (const b of this.bossOrbs) b.moves?.render(time);
    for (const t of this.final?.towers ?? []) t.moves.render(time);
    for (const m of this.minis) m.moves.render(time);
    const dashes = this.foes?.lines() ?? [];
    if (dashes.length || this.foeMarks) {
      this.foeMarks ??= new VesuviusRenderer(this.ctx.scene);
      this.foeMarks.render({ lines: dashes, circles: [], ring: null, beam: null, lava: null }, time);
    }
    this.events?.render(time);
    this.renderer.goalZone(this.events?.zone ?? null, time);
    this.renderer.blackHole(this.hole ? { x: this.hole.x, y: this.hole.y, radius: this.hole.radius, k: this.hole.left / NEW_CARDS.hole.time } : null, time);
    // Enemies hit by the poison or ice shots: a ring under them
    const marks = this.reds()
      .filter((p) => p.isAlive && (p.poisonLeft > 0 || p.chillLeft > 0 || p.burnLeft > 0))
      .map((p) => ({ id: p.playerID, x: p.currentCF.position.x, y: p.currentCF.position.y, poison: p.poisonLeft > 0, ice: p.chillLeft > 0, burn: p.burnLeft > 0 }));
    this.renderer.render(this.ctx.game.crates, this.powers, marks, dt, time);
    this.energyRenderer?.render(this.energyFloor, time, alpha);
    if (this.arms) this.armsRenderer?.render(this.armsHidden ? { drones: [], blades: [], aura: null } : this.arms.look, at, lead, time);
  }

  dispose(): void {
    window.removeEventListener('pagehide', this.onPageHide);
    this.renderer.dispose();
    this.energyRenderer?.dispose();
    this.armsRenderer?.dispose();
    for (const b of this.bossOrbs) b.marks?.dispose();
    for (const t of this.final?.towers ?? []) t.marks.dispose();
    for (const m of this.minis) m.marks.dispose();
    this.foeMarks?.dispose();
    this.events?.dispose();
  }

  /** A permanent power-up on the floor there (a mini-boss down, a challenge done); none when they are all at the limit. */
  private dropPerm(x: number, y: number): void {
    const kind = rollPerm(this.full);
    if (kind) this.powers.push({ id: this.nextPowerID++, kind, x, y, age: 0, life: WAVES.powerOnFloor });
  }
}

