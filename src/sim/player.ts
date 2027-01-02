// Port of Player.cpp / PlayerUpdate.cpp (simulation side).
import type { CrownTier } from './crowns';
import type { Finish } from './finishes';
import { BOMBER_DAMAGE, BOMBER_GRENADES, GLASS_CRIT, RUNNER_SPEED, SOLDIER_DAMAGE, TANK_ARMOR, type OrbType } from './orbTypes';
import { newFeats, onDeath, onKill } from './feats';
import {
  GAME_TYPE_CTF,
  GAME_TYPE_DM,
  GAME_TYPE_SND,
  GAME_TYPE_TDM,
  ITEM_GRENADE,
  PLAYER_STATUS_ALIVE,
  PLAYER_STATUS_DEAD,
  PLAYER_STATUS_LOADING,
  PLAYER_TEAM_BLUE,
  PLAYER_TEAM_RED,
  PLAYER_TEAM_SPECTATOR,
  PROJECTILE_DIRECT,
  PROJECTILE_DROPED_GRENADE,
  PROJECTILE_DROPED_WEAPON,
  PROJECTILE_LIFE_PACK,
  PROJECTILE_ROCKET,
  SERVER_TYPE_PRO,
  WEAPON_BAZOOKA,
  WEAPON_CHAIN_GUN,
  WEAPON_COCKTAIL_MOLOTOV,
  WEAPON_DUAL_MACHINE_GUN,
  WEAPON_FLAME_THROWER,
  WEAPON_GRENADE,
  WEAPON_KNIVES,
  WEAPON_PHOTON_RIFLE,
  WEAPON_SHOTGUN,
  WEAPON_SMG,
  WEAPON_SNIPER,
  PI,
  TICK,
} from './constants';
import { CoordFrame } from './coordFrame';
import { HANDLING, sv, weaponDefs } from './gameVar';
import { nextSim, type NextBody, type NextCircle, type NextGun, type NextGunSpec } from './hooks';
import { angleFromDir } from './helpers';
import { emptyInput, type PlayerInput } from './input';
import { Vec3, randRange, rotateAboutAxis } from './vec';
import { Weapon, WEAPON_MODEL_SCALE } from './weapon';
import type { Game } from './game';

const Z_AXIS = new Vec3(0, 0, 1);
/** Frames of position history kept for lag compensation (1.5 s). */
const HISTORY_FRAMES = 45;
/**
 * Client: the other babos are drawn this many frames (100 ms) behind their newest keyframe, between two
 * keyframes already here (Player.playBack). Following the newest one at once (CoordFrame::interpolate, the
 * original), a keyframe a little early or late changed their speed on screen: they moved in jerks, the bots
 * most (Erick, 14/10/2026). The keyframes come every 2 frames; one frame more covers their jitter.
 */
const NET_DELAY_FRAMES = 3;

/** Client: a keyframe of a babo driven elsewhere, on its own timeline (its frameID). */
interface NetKey {
  frame: number;
  pos: Vec3;
  vel: Vec3;
  mouse: Vec3;
}

/** The little bot dropped by the "Nuke Bot" secondary weapon (CMiniBot with nukeBot = true). */
export class MiniBot {
  nukeBot = true;
  currentCF = new CoordFrame();
  lastCF = new CoordFrame();
  destination = new Vec3();
  seekingTime = 5;
}

/** Skin customisation (cl_skin, cl_redDecal, cl_greenDecal, cl_blueDecal). */
export interface SkinInfo {
  skin: string;
  redDecal: [number, number, number];
  greenDecal: [number, number, number];
  blueDecal: [number, number, number];
  /** What the Orb is made of (src/sim/finishes.ts), a look only its own player sees: the drawing in that finish's tones, not in the three colours. */
  finish?: Finish;
}

export const DEFAULT_SKIN: SkinInfo = {
  skin: 'skin10',
  redDecal: [0.5, 0.5, 1],
  greenDecal: [0, 0, 1],
  blueDecal: [0, 0, 0.5],
};

/** Player::updateSkin: the decal colours of each team in team games. */
export const TEAM_DECALS: Record<number, Omit<SkinInfo, 'skin'>> = {
  [PLAYER_TEAM_BLUE]: { redDecal: [0.5, 0.5, 1], greenDecal: [0, 0, 1], blueDecal: [0, 0, 0.5] },
  [PLAYER_TEAM_RED]: { redDecal: [1, 0.5, 0.5], greenDecal: [1, 0, 0], blueDecal: [0.5, 0, 0] },
};

/**
 * The waves' dash (Player.dash): its speed (times the movement speed boost to DASH_GROWTH) and how long the speed limit
 * stays this many times higher. 04/11/2026 (Erick: ~15% farther, and growing with the movement speed): 9 whatever the
 * boost and a limit 3 times up until then; 10.65 times the whole boost for a day, then half of that gain (05/11/2026,
 * Erick). Measured from standing: 2.78 cells without a boost (2.59 before 04/11, 2.97 on it), 3.82 with x1.6 (2.88,
 * 4.76), 4.45 with x2 (3.08, 5.95).
 */
export const DASH_SPEED = 9.8;
export const DASH_GROWTH = 0.6;
const DASH_TIME = 0.22;
const DASH_TOP = 3.5;
/** The waves' recharging shield: seconds without a hit before it comes back, and seconds to fill up again. */
const BARRIER_WAIT = 4;
const BARRIER_REFILL = 2;
/**
 * The waves' Parallel shot card: its two volleys, one on each side, start this far beside the shot (cells) and
 * open by this angle (degrees), to reach the orbs beside the one aimed at: half a cell away and more from 4
 * cells off (13/10/2026: the Double shot is for one target, the Parallel for several at once).
 */
const PARALLEL_OFFSET = 0.18;
const PARALLEL_SPREAD = 5;
/** The bazooka's extra rockets of the waves' cards: their size against a rocket's (the model and the blast). */
const CARD_ROCKET_SIZE = 0.6;

/** The waves' poison and ice shots: how long a hit poisons, and how long it slows. */
const POISON_SECONDS = 3;
const CHILL_SECONDS = 1.5;
/** The waves' Burning card: seconds a hit burns (NEW_CARDS.burn in src/client/wavesCards.ts). */
const BURN_SECONDS = 3;

/** The weapons whose hits carry the waves' poison and ice (the bullets: not fire, blasts or knives). */
/** The Waves' special enemies (Player.foe). */
export type FoeKind = 'guard' | 'healer' | 'nest' | 'leech' | 'dasher' | 'drone' | 'bubble' | 'thief';
/** The Shield-bearer's shield: bullets from within this many degrees of where it faces are blocked (Player.guardBlock). */
export const GUARD_ARC = 65;

const AILING_WEAPONS = new Set([WEAPON_SMG, WEAPON_SHOTGUN, WEAPON_SNIPER, WEAPON_DUAL_MACHINE_GUN, WEAPON_CHAIN_GUN, WEAPON_PHOTON_RIFLE]);

/** The waves' Reaper card on a boss below its share of the life: times the damage (it never falls to it at once). */
export const REAPER_BOSS = 3;
/** The waves' Phoenix card: the seconds untouchable once it saved the babo. */
export const PHOENIX_IMMUNE = 3;

/** The Workshop's Execution works below this share of the target's life (src/client/wavesProgress.ts EXECUTE_BELOW: the same). */
const EXECUTE_BELOW = 0.25;
/** A frozen Orb (the Frost Nova card) in ice tones, whatever its skin or team (13/12/2026, Erick: "paint them light blue"). */
const FROZEN_TINT: Omit<SkinInfo, 'skin'> = { redDecal: [0.85, 0.97, 1], greenDecal: [0.55, 0.85, 1], blueDecal: [0.35, 0.65, 0.95] };

export class Player {
  readonly game: Game;
  readonly playerID: number;
  name = 'Orb';
  /** Player ID shown next to the name on the score table (online only; see NetPlayerInfo.tag). */
  tag = '';
  teamID = PLAYER_TEAM_SPECTATOR;
  status = PLAYER_STATUS_LOADING;
  isBot = false;
  skin: SkinInfo = { ...DEFAULT_SKIN };

  life = 1;
  // Stats
  dmg = 0;
  kills = 0;
  deaths = 0;
  score = 0;
  ping = 0;
  /** CTF: own flag brought back home, enemy flag picked up (Player::returns, flagAttempts). */
  returns = 0;
  /** Multi-kills, sprees, revenges... of this match (src/sim/feats.ts). */
  feats = newFeats();
  flagAttempts = 0;

  currentCF = new CoordFrame();
  lastCF = new CoordFrame();
  /** Where it last fell (kill): a fallen Orb itself stands off the map, currentCF says nothing about it any more. */
  fellAt: Vec3 | null = null;

  weapon: Weapon | null = null;
  meleeWeapon: Weapon | null = null;
  nextSpawnWeapon = WEAPON_SMG;
  nextMeleeWeapon = WEAPON_KNIVES;

  timeToSpawn = sv.sv_timeToSpawn;
  immuneTime = 0;
  /** Spawns with the immunity of sv_spawnImmunityTime; the waves' enemies don't (Erick, 26/10/2026: hurt the moment they spawn). */
  spawnImmune = true;
  /** Spawns left (the campaign: 1, nobody comes back); Infinity elsewhere. */
  lives = Infinity;
  /** Size of the babo for hits and walls (the campaign's bosses are bigger). */
  radius = 0.25;
  /** Share of the damage taken (the campaign's bosses take less). */
  damageScale = 1;
  /**
   * Picks up what lies on the floor: life packs and dropped grenades. The bots of the campaign and
   * of the waves don't (the map's packs and what fallen bots drop are the player's).
   */
  takesLifePacks = true;
  /** The chance this player drops a life pack when killed (always in the original; the waves' bots: less). */
  lifePackChance = 1;
  /**
   * The chance this player drops a grenade when killed: 1 drops every grenade left (the original);
   * below 1, one grenade at that chance (the waves' bots: the life pack's chance).
   */
  grenadeDropChance = 1;
  /** The chance this player drops its weapon when killed (always in the original; the waves' bots: the life pack's). */
  weaponDropChance = 1;
  /** Grenades this player can carry (the original's 3; the waves' Workshop makes the bag bigger). */
  /** The grenade bag (3 in the original; the Workshop's grenades make it bigger), the Bomber's two more on top. */
  get maxGrenades(): number {
    return this.grenadeBag + (this.orbType === 'bomber' ? BOMBER_GRENADES : 0);
  }
  set maxGrenades(n: number) {
    this.grenadeBag = n;
  }
  private grenadeBag = 3;
  /** Spawns only at the spawn points near the map's edges, never the middle ones (the waves' bots). */
  edgeSpawn = false;
  /**
   * Size against the walls when smaller than `radius` (0: the same): a huge boss is hit and drawn at
   * its size but still goes through the one-cell passages (the waves' boss).
   */
  wallRadius = 0;
  /** The waves' dash (the Workshop): seconds the speed limit stays lifted after a dash. */
  /**
   * The share of its speed it keeps (1: all): the waves' player in an armed nuke bot's reach wades (WAVES.nuke.drag), an
   * enemy on its way to the tech crate runs (POD.sprint). Not while it dashes: the dash still gets it out.
   */
  drag = 1;
  dashLeft = 0;
  /** The installed simulation (src/sim/hooks.ts): this babo as its body, its gun for the weapon in hand, its circle. */
  private nextBody: NextBody | null = null;
  private nextGun: NextGun | null = null;
  /** The gun in hand never overheats (the new simulation's chain gun, since 17/12/2026): the HUD shows no heat. */
  get coolGun(): boolean {
    return !!this.nextGun && !this.nextGun.spec.heat;
  }
  private nextGunFor: Weapon | null = null;
  readonly circle: NextCircle = { x: 0, y: 0, r: 0.25 };
  /** Its shot is being applied (the damage given is final: no photon or flame formula on it, hitSV). */
  nextShot = false;
  /** The installed simulation's photon beam in the air (its damage while it lingers, Game.updatePhotonBeam). */
  nextBeam: NextGunSpec | null = null;
  /** The installed simulation's shot the Double shot card fires again a moment later (its bullets and its gun). */
  private nextAgain: { bullets: { angle: number; range: number }[]; spec: NextGunSpec } | null = null;
  /**
   * The waves' recharging shield (the Workshop): what it still absorbs, at most `barrierMax` (in life),
   * and the seconds before it starts to come back after a hit.
   */
  barrier = 0;
  barrierMax = 0;
  barrierWait = 0;
  /**
   * The waves' cards (src/client/wavesCards.ts): the chance of a second volley right after a shot, the
   * side and the two diagonal volleys' share of the damage (0: none), enemies a bullet goes through,
   * the chance of double damage, the chance a hit misses this player. Zero elsewhere.
   */
  extraShotChance = 0;
  parallelShot = 0;
  fanShot = 0;
  pierce = 0;
  /** The waves' Ricochet card: enemies a hit jumps on to (Game.ricochetChain). */
  ricochet = 0;
  /**
   * The waves' Reflector card: seconds left of the shield that sends the enemies' bullets back (nothing
   * of theirs gets through meanwhile), and how long this one lasts (for the drawing).
   */
  reflectTime = 0;
  reflectSpan = 0;
  /** The share of the enemies' damage the Reflector's shield stops while it stands (its level: 50%, 75%, all). */
  reflectBlock = 1;
  /**
   * The waves' Reaper card: an enemy hit below this share of its life falls (0: none); one that can't be (a boss,
   * `executable` false) takes REAPER_BOSS times the damage there instead.
   */
  reaper = 0;
  executable = true;
  /**
   * The waves' Phoenix card: a blow that would kill this one leaves it `phoenixLife` of its life instead (`phoenix`
   * times, the run gives one, then another PHOENIX.waves waves after its use), untouchable PHOENIX_IMMUNE seconds; `phoenixRose` tells the run (the push).
   */
  phoenix = 0;
  phoenixLife = 1;
  phoenixRose = false;
  critChance = 0;
  dodgeChance = 0;
  /** Damage share of the volley being fired now (the cards' extra volleys). */
  shotScale = 1;
  /** A volley of the waves' cards is being fired now: its shots are drawn in gold (the 'shoot' event's `card`). */
  cardShot = false;
  /** The Parallel card's volleys fly without a spread of their own: they open exactly PARALLEL_SPREAD. */
  cardSteady = false;
  /** Times its weapons' spread (the waves' boss: a better shot than anyone, WAVES.boss.spread). */
  spreadScale = 1;
  /** Times its weapons' recoil (the waves' boss: none, its chain gun pushed it back and it seemed to run away). */
  recoilScale = 1;
  /** Times the push of the bullets that hit it (the waves' armed nuke bot: none, too slow to keep coming against it). */
  knockScale = 1;
  /** Seconds shown over its head, 0: none (the waves' nuke bot about to blow up). */
  countdown = 0;
  /** Times the damage of its gun's own hits (the waves: the shot cards its weapon makes little of, turned into damage). */
  weaponBoost = 1;
  /** What a critical hit multiplies (the Workshop's Critical Damage, the full game's: 2 + 0.15 a level). */
  critMult = 2;
  /** More damage on a target below EXECUTE_BELOW of its life (the Workshop's Execution), 0: none. */
  executeBonus = 0;
  /**
   * The waves' allies (the Shadow card, the Necromancer's risen): their own side walks and shoots through
   * them, and they through it (Game.performPlayerCollisions, Game.passesThrough).
   */
  ghost = false;
  /**
   * Colours in place of the team's (displaySkin): the waves' allies, so the player tells himself from them
   * (they were the same blue). Null: the team's.
   */
  teamTint: Omit<SkinInfo, 'skin'> | null = null;
  /** Its own colours even in a team game (the waves' player, Erick, 29/10/2026: not the team's blue). */
  ownColors = false;
  /** The Survival crown it wears (src/sim/crowns.ts), a look only; online, the one the server allowed. */
  crown: CrownTier | null = null;
  /** The Orb type (src/sim/orbTypes.ts): its gear and, for the Soldier, its bonus; the testers' for now, offline. */
  orbType: OrbType | null = null;
  /**
   * The Waves' special enemies (Erick, 20/12/2026; src/client/wavesFoes.ts): what it is (its gear), offline only. The
   * Shield-bearer's shield faces `guardAngle` (degrees, as the aim; it turns slower than the aim) and stops `guardBlock`
   * of the bullets that hit it from within `GUARD_ARC` of it.
   */
  foe: FoeKind | null = null;
  /** What the crate the waves' Thief runs away with holds (a power-up's name, src/client/waves.ts), drawn on it; null: none. */
  loot: string | null = null;
  /** One of those who attack the Waves' tech crate (src/client/wavesRun.ts): a helmet on, nobody else matters to it. */
  raider = false;
  guardAngle = 0;
  guardBlock = 0;
  /** The Leech stuck on its prey (src/client/wavesFoes.ts): nothing bumps it, and it bumps nothing. */
  clinging = false;
  /** The bonus of the main weapon's own hits: the shot cards' (weaponBoost) and the Soldier's. */
  get mainBoost(): number {
    return this.weaponBoost * (this.orbType === 'soldier' ? SOLDIER_DAMAGE : 1);
  }
  /** The bonus of its own blows with `weaponID`: the main weapon's (mainBoost), the Bomber's grenades and molotovs. */
  boostFor(weaponID: number): number {
    if (this.weapon && weaponID === this.weapon.weaponID) return this.mainBoost;
    if (weaponID !== WEAPON_GRENADE && weaponID !== WEAPON_COCKTAIL_MOLOTOV) return 1;
    return this.explosiveBoost * (this.orbType === 'bomber' ? BOMBER_DAMAGE : 1);
  }
  /** The Waves' Workshop's Explosives: its grenades' and molotovs' damage (1 elsewhere). */
  explosiveBoost = 1;
  /** Its chance of a critical hit: the cards' and the Glass's. */
  get critOdds(): number {
    return this.critChance + (this.orbType === 'glass' ? GLASS_CRIT : 0);
  }
  /** The Runner's movement bonus (1 for the others). */
  get typeSpeed(): number {
    return this.orbType === 'runner' ? RUNNER_SPEED : 1;
  }
  /** What a blow takes from it: the waves' armour and the Tank's. */
  get armor(): number {
    return this.armorBoost * (this.orbType === 'tank' ? TANK_ARMOR : 1);
  }
  /** Seconds before the Double shot card's second volley (0: none waiting). */
  private extraShotIn = 0;
  /** Marks shown before the name over the orb (the waves' elites: 'fast', 'brute', 'sniper', 'tank'). */
  badges: readonly string[] = [];
  /**
   * The tutorials' targets (src/client/tutorial.ts, offline): only these weapons hurt it, the others' hits are an
   * 'immune' event (shown over it). Null: anything hurts it, as always online.
   */
  hurtOnlyBy: readonly number[] | null = null;
  /**
   * How much life a full bar holds (1: the original's 100 points; the waves' Workshop Life: up to 1.5, 150).
   * `life` stays the share of the bar: what reaches it after the recharging shield is divided by this, and
   * the heals given as a share of the bar heal as much of it.
   */
  lifeMax = 1;
  /**
   * The damage numbers over this Orb: points of its bar times this (1: a bar is 100 points). The Vesuvius's boss
   * (src/client/vesuviusRun.ts) has a bar of many, its numbers are its points.
   */
  pointScale = 1;
  /** Power-ups of the waves mode (src/client/wavesRun.ts): damage dealt, damage taken, moving and firing. */
  damageBoost = 1;
  armorBoost = 1;
  speedBoost = 1;
  fireBoost = 1;
  /**
   * The share of the damage bonuses (damageBoost) this player's grenades get: the waves' player gets half
   * (WAVES.grenadeBonus; Erick, 19/10/2026: with the Workshop's damage a grenade killed wave 20 at a blow). Grenades
   * and molotovs are never critical hits (Game.radiusHit).
   */
  grenadeBonus = 1;
  /**
   * The waves' poison and ice shots: what this player's hits do (poison: life per second for
   * POISON_SECONDS; ice: share of speed lost for CHILL_SECONDS), and what this player suffers now.
   */
  poisonShot = 0;
  iceShot = 0;
  /** The waves' ice shots don't slow it (the Fast wave's enemies, WAVE_MODS.fast). */
  iceImmune = false;
  /** The waves' second wind: blows that would kill that leave half the life instead (each one used up). */
  secondWind = 0;
  poisonLeft = 0;
  poisonDps = 0;
  poisonFrom: Player | null = null;
  /**
   * The waves' Burning card (29/11/2026): the chance this player's bullets set alight, and the share of the hit a
   * second for BURN_SECONDS; what this player suffers now (its life a second, already past its defence), apart from the
   * poison (they add up).
   */
  burnChance = 0;
  burnShare = 0;
  burnLeft = 0;
  burnDps = 0;
  burnFrom: Player | null = null;
  /** The waves' Boss Slayer card: more damage on the bosses, the mini-bosses and the elites (those with a badge). */
  slayer = 0;
  /** The waves' Short Fuse card: this player's grenades' and molotovs' reach times this. */
  throwScale = 1;
  /** The waves: the fire of this one's own molotovs leaves them (and their side) alone (a player's feedback, Erick, 10/12/2026). */
  ownFireSafe = false;
  /** How much of the fire's damage (the molotov's, the lava bombs') this babo takes: the waves set 0.5 on the player and 0.75 on the enemies (Erick, 17/12/2026). */
  fireTaken = 1;
  /**
   * The waves' Frost Nova card: seconds this enemy stays frozen (no moving, no shooting; Player.chill 1 alongside).
   */
  frozenLeft = 0;
  /**
   * The waves' Explosive Shot card: the next hit of this player's gun blows up where it lands (WavesRun reads `boomAt`
   * and makes the blast); Grenade Cluster: small grenades each of his grenades throws out when it blows up.
   */
  boomReady = false;
  boomAt: Vec3 | null = null;
  clusterCount = 0;
  /** The waves' Bouncing Bullets card: bounces off the walls a bullet makes, and those left this second (the PC's limit). */
  bounces = 0;
  bounceBudget = 0;
  /** The share of its damage a bullet keeps off the wall (the card's level: Erick, 29/11/2026, one bounce, more damage). */
  bounceKeep = 0;
  chillLeft = 0;
  chill = 0;
  protection = 0;
  timeDead = 0;
  timeAlive = 0;
  timeIdle = 0;
  timeInServer = 0;
  timePlayedCurGame = 0;
  deadSince = 0;
  spawnRequested = false;

  screenHit = 0;
  firedShowDelay = 0;
  grenadeDelay = 0;
  /**
   * Seconds a grenade or molotov thrown stops the gun: the original, the throw's whole delay (1 s); the waves (Erick,
   * 01/11/2026: a throw held the gun back too long) only the throw itself. The next throw still waits its delay.
   */
  throwPause = Infinity;
  /** The gun waiting for a throw to end (throwPause). */
  private gunWait = 0;
  meleeDelay = 0;
  nbGrenadeLeft = 2;
  nbMolotovLeft = 1;
  fireFrameDelay = 0;
  lastShootWasNade = false;
  shootShakeDis = new Vec3();

  rocketInAir = false;
  detonateRocket = false;
  mfElapsedSinceLastShot = 9999;
  secondsFired = 0;
  shotCount = 0;
  /** Server-side fire-rate check for network requests (see Game.handleShootRequest). */
  shotTokens = 3;
  shotRate = 0.1;

  // Network keyframes of a remotely driven babo (CoordFrame netCF0 / netCF1 / cFProgression)
  netCF0 = new CoordFrame();
  netCF1 = new CoordFrame();
  cFProgression = 0;
  /** Client: the keyframes received (oldest first), and the frame of the babo's timeline drawn now (playBack). */
  private netKeys: NetKey[] = [];
  private playFrame = 0;
  /** Client ping in network frames (33 ms), shown in the score table. */
  pingFrames = 0;
  // Server: where this babo was, one sample per frame, to check shots against what the shooter
  // saw (lag compensation, see Game.handleShootNet)
  private historyFrames = new Int32Array(HISTORY_FRAMES);
  private historyPos = new Float64Array(HISTORY_FRAMES * 3);
  private historyLen = 0;
  private historyHead = 0;

  // Photon rifle beam (server): damages what crosses it for 1 second
  incShot = 0;
  p1 = new Vec3();
  p2 = new Vec3();

  minibot: MiniBot | null = null;

  /** Input for this tick (set by the controlling client / bot before Game.update). */
  input: PlayerInput = emptyInput();
  private initedMouseClic = false;
  /** True when the player's own machine drives its movement (always true in local play). */
  locallyControlled = true;

  constructor(game: Game, playerID: number) {
    this.game = game;
    this.playerID = playerID;
  }

  get isAlive(): boolean {
    return this.status === PLAYER_STATUS_ALIVE;
  }

  get isDead(): boolean {
    return this.status === PLAYER_STATUS_DEAD;
  }

  /**
   * Player::updateSkin: in team games the babo wears its team's colours (the skin's pattern stays),
   * elsewhere the colours its player chose.
   */
  get displaySkin(): SkinInfo {
    const s = this.baseSkin;
    if (this.shade >= 1) return s;
    const k = this.shade;
    const dim = (c: [number, number, number]): [number, number, number] => [c[0] * k, c[1] * k, c[2] * k];
    return { ...s, redDecal: dim(s.redDecal), greenDecal: dim(s.greenDecal), blueDecal: dim(s.blueDecal) };
  }

  /** The waves' Avatar card: the babo's colours darker (1: as they are). */
  shade = 1;

  private get baseSkin(): SkinInfo {
    if (this.frozenLeft > 0) return { skin: this.skin.skin, ...FROZEN_TINT };
    if (!this.game.isTeamGame || this.ownColors) return this.skin;
    if (this.teamTint) return { skin: this.skin.skin, ...this.teamTint };
    if (this.teamID === PLAYER_TEAM_BLUE) return { skin: this.skin.skin, ...TEAM_DECALS[PLAYER_TEAM_BLUE] };
    if (this.teamID === PLAYER_TEAM_RED) return { skin: this.skin.skin, ...TEAM_DECALS[PLAYER_TEAM_RED] };
    return this.skin;
  }

  /** Player::update */
  update(delay: number): void {
    const game = this.game;
    if (this.status === PLAYER_STATUS_ALIVE && (this.poisonLeft > 0 || this.chillLeft > 0 || this.burnLeft > 0)) this.updateAilments(delay);
    if (this.teamID !== PLAYER_TEAM_SPECTATOR) this.timeIdle += delay;
    else this.timeIdle = 0;

    const turn = game.usesNext ? nextSim!.turn : undefined;
    let lenShake = turn ? 0 : this.shootShakeDis.length();
    if (lenShake > 0) {
      this.shootShakeDis.normalizeIn();
      lenShake -= delay;
      if (lenShake < 0) lenShake = 0;
      this.shootShakeDis.mulIn(lenShake);
    }

    // The waves' Double shot card: the second volley
    if (this.extraShotIn > 0) {
      this.extraShotIn -= delay;
      if (this.extraShotIn <= 0 && this.isAlive && this.weapon) {
        const { origin, direction } = this.weapon.firingOriginAndDirection(this);
        // Seen and heard: the second volley flashes and sounds like a shot of its own
        this.game.events.push({ type: 'fire', playerID: this.playerID, weaponID: this.weapon.weaponID, nuzzleID: this.weapon.firingNuzzle, origin: origin.clone(), direction: direction.clone(), extra: true });
        const again = this.nextAgain;
        this.nextAgain = null;
        if (again && this.game.usesNext) {
          // The installed simulation's shot again, and its cards' volleys (not one more Double shot)
          this.cardShot = true;
          this.game.fireNext(this, origin, Math.atan2(direction.y, direction.x), again.bullets, again.spec);
          this.nextVolleys(origin, direction, again.bullets, again.spec, false);
          this.cardShot = false;
        } else if (this.weapon.projectileType === PROJECTILE_ROCKET) {
          // The bazooka: a second, smaller rocket (and the other cards' rockets with it)
          this.cardRocket(origin, direction, 1);
          this.cardRockets(origin, direction, false);
        } else {
          this.cardShot = true;
          this.game.shoot(origin, direction, 0, 0, this, PROJECTILE_DIRECT);
          this.cardVolleys(origin, direction, false);
          this.cardShot = false;
        }
      }
    }
    // The waves' dash and recharging shield
    if (this.dashLeft > 0) this.dashLeft = Math.max(0, this.dashLeft - delay);
    if (this.reflectTime > 0) this.reflectTime = Math.max(0, this.reflectTime - delay);
    if (this.barrierMax > 0) {
      if (this.barrierWait > 0) this.barrierWait -= delay;
      else this.barrier = Math.min(this.barrierMax, this.barrier + (this.barrierMax / BARRIER_REFILL) * delay);
    }

    this.mfElapsedSinceLastShot += delay;
    this.shotTokens = Math.min(3, this.shotTokens + delay / Math.max(0.05, this.shotRate));
    if (turn) {
      // The installed simulation's clocks (src/next/turn.ts)
      const c = {
        protection: this.protection,
        immune: this.immuneTime,
        throwWait: this.grenadeDelay,
        meleeWait: this.meleeDelay,
        flash: this.firedShowDelay,
        flashFrames: this.fireFrameDelay,
        hurt: this.screenHit,
        shake: this.shootShakeDis,
      };
      turn.tickClocks(c, delay);
      this.protection = c.protection;
      this.immuneTime = c.immune;
      this.grenadeDelay = c.throwWait;
      this.meleeDelay = c.meleeWait;
      this.firedShowDelay = c.flash;
      this.fireFrameDelay = c.flashFrames;
      this.screenHit = c.hurt;
    }
    if (!turn && this.protection > 0) {
      this.protection -= delay;
      if (this.protection < 0) this.protection = 0;
    }
    if (!turn && this.immuneTime > 0) {
      this.immuneTime -= delay;
      if (this.immuneTime < 0) this.immuneTime = 0;
    }
    if (!turn && this.fireFrameDelay > 0) this.fireFrameDelay--;

    this.lastCF.copyFrom(this.currentCF);
    this.currentCF.frameID++;
    if (this.minibot) {
      this.minibot.lastCF.copyFrom(this.minibot.currentCF);
      this.minibot.currentCF.frameID++;
    }

    if (!turn && this.screenHit > 0) {
      this.screenHit -= delay * 0.25;
      if (this.screenHit < 0) this.screenHit = 0;
    }
    if (!turn && this.firedShowDelay > 0) {
      this.firedShowDelay -= delay;
      if (this.firedShowDelay < 0) this.firedShowDelay = 0;
    }
    if (this.gunWait > 0) this.gunWait = Math.max(0, this.gunWait - delay);
    if (!turn && this.grenadeDelay > 0) {
      this.grenadeDelay -= delay;
      if (this.grenadeDelay < 0) this.grenadeDelay = 0;
    }
    if (!turn && this.meleeDelay > 0) {
      this.meleeDelay -= delay;
      if (this.meleeDelay < 0) this.meleeDelay = 0;
    }

    // Complete shotgun reload (one shell every sixth of the reload: 3 s, shorter with the waves' attack speed)
    const w = this.weapon;
    if (w && w.fullReload && w.weaponID === WEAPON_SHOTGUN) {
      if (w.shotInc > 0) {
        // The shells in so far, by the share of the reload gone, the last one at 6/7 of it, before the next shot can go
        // (the original's "% 17" test on the 3 s skipped some at other lengths)
        const inSoFar = Math.min(6, Math.floor((1 - w.currentFireDelay / w.reloadTime) * 7 + 1e-6));
        while (w.shotInc > 0 && w.shotInc > 6 - inSoFar) {
          w.shotInc--;
          game.events.push({ type: 'shotgunReload', playerID: this.playerID, position: this.currentCF.position.clone() });
        }
      } else {
        w.fullReload = false;
      }
    }

    if (this.weapon) this.weapon.update(delay);
    if (this.meleeWeapon) this.meleeWeapon.update(delay);

    if (this.status === PLAYER_STATUS_DEAD) this.timeDead += delay;
    this.timeInServer += delay;

    if (this.status === PLAYER_STATUS_ALIVE) {
      this.timeAlive += delay;
      this.timePlayedCurGame += delay;

      const arms = game.usesNext ? nextSim!.arms : undefined;
      if (this.minibot && arms) {
        // The installed simulation's nuke bot (src/next/arms.ts): where it was put, turning to a rival
        const bot = this.minibot;
        const rivals = game.players.filter(
          (p): p is Player => !!p && p.isAlive && p !== this && (p.teamID !== this.teamID || game.gameType === GAME_TYPE_DM || game.gameType === GAME_TYPE_SND),
        );
        const grid = game.nextGrid;
        const i = arms.botTarget(bot.currentCF.position, rivals.map((p) => p.currentCF.position), (a, c) => !nextSim!.rayHit(grid, a, c));
        if (i >= 0) bot.currentCF.mousePosOnMap.copy(rivals[i].currentCF.position);
        const dir = bot.currentCF.mousePosOnMap.sub(bot.currentCF.position);
        dir.z = 0;
        if (dir.lengthSq() > 0) bot.currentCF.angle = angleFromDir(dir);
      } else if (this.minibot) {
        const bot = this.minibot;
        bot.currentCF.position.addScaledIn(bot.currentCF.vel, delay);
        let size = bot.currentCF.vel.length();
        if (size > 0) {
          size -= delay * 8;
          if (size < 0) size = 0;
          bot.currentCF.vel.normalizeIn().mulIn(size);
        }
        bot.currentCF.position.z = 0.15;
        this.minibotThink(delay);
      }

      if (!this.locallyControlled) {
        // A babo driven by another machine: follow its keyframes (CoordFrame::interpolate)
        this.interpolate(delay);
        this.currentCF.position.z = 0.25;
      } else if (game.usesNext) {
        // The installed simulation moves it (src/sim/hooks.ts): the keys on the velocity, then among the walls
        const b = this.syncBody();
        const i = this.input;
        nextSim!.steer(b, (i.right ? 1 : 0) - (i.left ? 1 : 0), (i.up ? 1 : 0) - (i.down ? 1 : 0), this.pace, delay, game.nextGrid);
        nextSim!.move(b, game.nextGrid, delay);
        this.takeBody(b);
        this.currentCF.position.z = 0.25;
        this.controlIt(delay);
      } else {
        // Move with the velocity
        this.currentCF.position.addScaledIn(this.currentCF.vel, delay);
        // Slow down (friction; HANDLING.grip: as much more as the speed boosts)
        let size = this.currentCF.vel.length();
        if (size > 0) {
          if (game.map.themeName === 'snow' && sv.sv_slideOnIce && this.onSplatter()) size -= delay * 1;
          else size -= delay * 4 * (HANDLING.grip ? this.pace : 1);
          if (size < 0) size = 0;
          this.currentCF.vel.normalizeIn().mulIn(size);
        }
        this.currentCF.position.z = 0.25;
        this.controlIt(delay);
      }

      // We are alive, so the respawn delay restarts
      this.timeToSpawn = sv.sv_timeToSpawn;

      // Orientation towards the mouse
      this.updateAngle();
    } else if ((this.teamID === PLAYER_TEAM_BLUE || this.teamID === PLAYER_TEAM_RED) && this.status === PLAYER_STATUS_DEAD && this.timeToSpawn >= 0) {
      if (turn) {
        const c = { wait: this.timeToSpawn, asked: this.spawnRequested };
        const ask = turn.comeBack(c, delay, !!sv.sv_forceRespawn, this.input.shootPressed);
        this.timeToSpawn = c.wait;
        this.spawnRequested = c.asked;
        if (ask) game.requestSpawn(this);
      } else {
        this.timeToSpawn -= delay;
        if (this.timeToSpawn <= 0) {
          this.timeToSpawn = 0;
          if ((sv.sv_forceRespawn || this.input.shootPressed) && !this.spawnRequested) {
            this.spawnRequested = true;
            game.requestSpawn(this);
          }
        }
      }
    }
  }

  /** Is the player on a "splatter" cell (ice, lava, water puddle...)? */
  onSplatter(): boolean {
    const map = this.game.map;
    const x = Math.trunc(this.currentCF.position.x - 0.5);
    const y = Math.trunc(this.currentCF.position.y - 0.5);
    if (x < 0 || y < 0 || x >= map.size[0] || y >= map.size[1]) return false;
    return map.cells[y * map.size[0] + x].splater[0] > 0.5;
  }

  /** Orientation (PlayerUpdate.cpp "On l'oriente") — cl_preciseCursor aims from the muzzle. */
  updateAngle(): void {
    const w = this.weapon;
    let dirVect = this.currentCF.mousePosOnMap.sub(this.currentCF.position);
    if (w && w.nuzzleFlashes.length > 0) {
      const f = w.nuzzleFlashes[Math.min(w.firingNuzzle, w.nuzzleFlashes.length - 1)];
      const shotOrigin = rotateAboutAxis(Vec3.from(f.position).mul(WEAPON_MODEL_SCALE), this.currentCF.angle, Z_AXIS).add(this.currentCF.position);
      const fromMuzzle = this.currentCF.mousePosOnMap.sub(shotOrigin);
      // cl_preciseCursor = true (default)
      if (!(w.weaponID === WEAPON_DUAL_MACHINE_GUN || dirVect.length() <= 1.5)) dirVect = fromMuzzle;
    }
    dirVect.z = 0;
    if (dirVect.lengthSq() > 0) this.currentCF.angle = angleFromDir(dirVect);
  }

  /** The speed power-ups and the ice shots' chill (the waves): the acceleration, the top speed and (HANDLING.grip) the friction. */
  get pace(): number {
    return this.game.pace * this.speedBoost * this.typeSpeed * (1 - this.chill) * (this.dashLeft > 0 ? 1 : this.drag);
  }

  /** The part of its weapon's original recoil each shot gives (HANDLING; the waves' rapid fire: less per shot, the same per second). */
  get recoilShare(): number {
    return HANDLING.recoil / (HANDLING.steadyRecoil ? this.fireBoost : 1);
  }

  /** This babo as the installed simulation's body (its position and velocity now). */
  syncBody(): NextBody {
    const b = (this.nextBody ??= { x: 0, y: 0, vx: 0, vy: 0, r: 0.25, dashLeft: 0 });
    const cf = this.currentCF;
    b.x = cf.position.x;
    b.y = cf.position.y;
    b.vx = cf.vel.x;
    b.vy = cf.vel.y;
    b.r = this.wallRadius || this.radius;
    return b;
  }

  /** The body's position and velocity back on this babo. */
  takeBody(b: NextBody): void {
    const cf = this.currentCF;
    cf.position.x = b.x;
    cf.position.y = b.y;
    cf.vel.x = b.vx;
    cf.vel.y = b.vy;
  }

  /** The weapon in hand ready to fire at once: loaded, cool, no wait (BotController.pounce). */
  readyWeapon(): void {
    const w = this.weapon;
    if (!w) return;
    w.currentFireDelay = 0;
    w.shotInc = 0;
    w.overHeated = false;
    w.chainOverHeat = 1;
    if (this.nextGunFor === w) this.nextGun?.ready();
  }

  /** Its circle where it is now (the installed simulation's fires). */
  syncCircle(): void {
    this.circle.x = this.currentCF.position.x;
    this.circle.y = this.currentCF.position.y;
    this.circle.r = this.radius;
  }

  /**
   * The installed simulation's gun for the weapon in hand (none for the bazooka, the knives...: this game's code), its
   * trigger stepped every tick: the shots it lets out, each with this game's flash, sound, recoil and its own bullets.
   */
  private nextTrigger(delay: number, held: boolean): boolean {
    const w = this.weapon;
    if (!w || !nextSim) return false;
    if (this.nextGunFor !== w) {
      // A gun taken in hand (a switch, a pick up, a spawn): it waits what is left of the switch's second, counted from
      // the switch as this game's weapon counts it (the step below takes this tick off)
      this.nextGunFor = w;
      this.nextGun = nextSim.gunFor(w.weaponID);
      if (this.nextGun) this.nextGun.wait = Math.max(0, w.currentFireDelay) + delay * this.fireBoost;
    }
    const gun = this.nextGun;
    if (!gun) return false;
    const game = this.game;
    // The bazooka with its rocket in the air: its clock runs, and a new click (a moment after the launch) sets it off
    if (gun.spec.launch && this.rocketInAir) {
      gun.step(delay * this.fireBoost, false, 0, this.fireBoost);
      if (held && this.input.shootPressed && gun.spec.interval - gun.wait >= gun.spec.launch.detonate * this.fireBoost ** (gun.spec.rateExp ?? 1)) {
        this.firedShowDelay = 2;
        const { origin, direction } = w.firingOriginAndDirection(this);
        game.shoot(origin, direction, 0, w.damage, this, PROJECTILE_ROCKET);
      }
      return true;
    }
    const wasHot = gun.overheated;
    const wasCharging = gun.charged > 0;
    // (the waves' attack speed: its clock runs faster)
    const out = gun.step(delay * this.fireBoost, held, Math.hypot(this.currentCF.vel.x, this.currentCF.vel.y), this.fireBoost);
    // The shotgun's shells (the HUD's pips: this game's shotInc) and the sound of each one going in during the reload
    const mag = gun.spec.magazine;
    if (mag) {
      const shown = gun.loaded();
      const before = mag.size - w.shotInc;
      if (before < mag.size && shown > before && out.shots.length === 0) {
        for (let i = before; i < shown; i++) game.events.push({ type: 'shotgunReload', playerID: this.playerID, position: this.currentCF.position.clone() });
      }
      w.shotInc = mag.size - shown;
    }
    if (!wasCharging && gun.charged > 0) {
      game.events.push({ type: 'photonCharge', playerID: this.playerID, position: this.currentCF.position.clone() });
    }
    if (!wasHot && gun.overheated) game.events.push({ type: 'overheat', playerID: this.playerID, position: this.currentCF.position.clone() });
    // (the HUD's heat bar: this game's chainOverHeat goes from 1, cold, to 0, overheated)
    w.overHeated = gun.overheated;
    w.chainOverHeat = 1 - Math.min(1, gun.heat);
    for (const bullets of out.shots) {
      this.firedShowDelay = 2;
      const flashes = w.nuzzleFlashes.length;
      w.firingNuzzle = flashes ? (w.firingNuzzle + 1) % flashes : 0;
      this.currentCF.position.z = 0.25;
      const { origin, direction } = w.firingOriginAndDirection(this);
      // The push back (the waves' attack speed: no harder a second; the boss: none)
      const recoil = gun.spec.recoil * this.recoilScale / (HANDLING.steadyRecoil ? this.fireBoost : 1);
      this.currentCF.vel.subIn(direction.mul(recoil));
      this.shootShakeDis = direction.mul(-recoil);
      if (this.fireFrameDelay === 0) this.fireFrameDelay = 2;
      game.events.push({ type: 'fire', playerID: this.playerID, weaponID: w.weaponID, nuzzleID: w.firingNuzzle, origin, direction });
      if (gun.spec.launch) {
        // The bazooka: a rocket (its flight is the installed simulation's too), and the waves' cards' rockets with it
        game.shoot(origin, direction, 0, w.damage, this, PROJECTILE_ROCKET);
        if (game.mode === 'local' && this.mfElapsedSinceLastShot === 0) this.cardRockets(origin, direction);
        continue;
      }
      game.fireNext(this, origin, Math.atan2(direction.y, direction.x), bullets, gun.spec);
      // The waves' cards: their volleys with this gun
      if (game.mode === 'local') this.nextVolleys(origin, direction, bullets, gun.spec);
    }
    return true;
  }

  /** Player::controlIt — reads the tick input. */
  controlIt(delay: number): void {
    const input = this.input;
    const game = this.game;
    this.currentCF.mousePosOnMap.copy(input.mousePosOnMap);
    // The installed simulation moved it already (Player.update): no acceleration, brake nor limit here
    const next = game.usesNext;

    // The waves: speed power-ups, and the ice shots' chill
    const pace = this.pace;
    let accel = 12.5 * pace;
    const ice = game.map.themeName === 'snow' && sv.sv_slideOnIce && this.onSplatter();
    if (ice) accel = 4.0;

    // Not in the original: an axis with no key, or the opposite one, brakes (HANDLING; not on ice, nor in the dash)
    if (!next && HANDLING.brake > 0 && !ice && this.dashLeft <= 0) {
      const brake = delay * HANDLING.brake * (HANDLING.grip ? pace : 1);
      const vel = this.currentCF.vel;
      const wantX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const wantY = (input.up ? 1 : 0) - (input.down ? 1 : 0);
      if (vel.x * wantX <= 0) vel.x = Math.sign(vel.x) * Math.max(0, Math.abs(vel.x) - brake);
      if (vel.y * wantY <= 0) vel.y = Math.sign(vel.y) * Math.max(0, Math.abs(vel.y) - brake);
    }

    // Absolute movement (scope mode was never enabled in the shipped game)
    if (!next) {
      if (input.up) this.currentCF.vel.y += delay * accel;
      if (input.down) this.currentCF.vel.y -= delay * accel;
      if (input.right) this.currentCF.vel.x += delay * accel;
      if (input.left) this.currentCF.vel.x -= delay * accel;
    }

    // Shooting
    if (!input.shoot && this.weapon) this.weapon.charge = 0;
    if (input.shootPressed) this.initedMouseClic = true;
    // Not in the original: with a rocket in the air, the remote detonation needs a new click. Holding
    // the button blew the rocket up 0.25 s after launch, right in front of the shooter (bots hold it).
    const holdingOverRocket = this.weapon?.weaponID === WEAPON_BAZOOKA && this.rocketInAir && !input.shootPressed;
    // The installed simulation's guns (the bullet ones), stepped every tick; the others go on below
    const held = input.shoot && this.initedMouseClic && !holdingOverRocket && this.gunWait === 0 && this.meleeDelay === 0;
    if (next && this.nextTrigger(delay, held && this.frozenLeft <= 0)) {
      /* fired, or not, by its gun */
    } else if (input.shoot && this.initedMouseClic && !holdingOverRocket && this.frozenLeft <= 0) {
      if (this.weapon && this.gunWait === 0 && this.meleeDelay === 0) {
        this.firedShowDelay = 2;
        this.weapon.shoot(this);
      }
    }

    const turn = next ? nextSim!.turn : undefined;
    // (frozen, its hands are too: until 27/12/2026 an enemy in the Frost Nova's ice still threw its grenade)
    const free = this.frozenLeft <= 0;
    const uses = turn
      ? turn.useHands(
          {
            melee: input.melee && free,
            grenade: input.throwGrenadePressed && free,
            molotov: input.throwMolotovPressed && free,
            throwWait: this.grenadeDelay,
            meleeWait: this.meleeDelay,
            grenades: this.nbGrenadeLeft,
            molotovs: this.nbMolotovLeft,
            armed: !!this.weapon,
            second: !!this.meleeWeapon,
            minibot: !!this.minibot,
            secondOn: !!sv.sv_enableSecondary,
            molotovOn: !!sv.sv_enableMolotov,
          },
          { melee: this.meleeWeapon?.fireDelay ?? 0, grenade: weaponDefs[WEAPON_GRENADE].fireDelay, molotov: weaponDefs[WEAPON_COCKTAIL_MOLOTOV].fireDelay },
        )
      : null;
    if (uses) {
      // The installed simulation's keys (src/next/turn.ts)
      for (const u of uses) {
        if (u === 'melee') {
          this.firedShowDelay = 2;
          if (game.mode === 'client') game.net?.melee();
          else this.meleeWeapon!.shootMeleeSV(this);
          this.meleeDelay = this.meleeWeapon!.fireDelay;
          continue;
        }
        const id = u === 'grenade' ? WEAPON_GRENADE : WEAPON_COCKTAIL_MOLOTOV;
        this.lastShootWasNade = u === 'grenade';
        if (game.mode === 'client') {
          if (u === 'grenade') this.nbGrenadeLeft--;
          else this.nbMolotovLeft--;
        }
        this.grenadeDelay = weaponDefs[id].fireDelay;
        this.gunWait = Math.min(this.grenadeDelay, this.throwPause);
        this.throwProjectileWeapon(id);
      }
    }

    // Secondary fire (melee weapon)
    if (!uses && free && !this.minibot && input.melee && this.grenadeDelay === 0 && this.meleeDelay === 0 && sv.sv_enableSecondary) {
      if (this.meleeWeapon) {
        this.firedShowDelay = 2;
        // NET_CLSV_SVCL_PLAYER_SHOOT_MELEE: the server runs it and tells everybody (feedback included)
        if (game.mode === 'client') game.net?.melee();
        else this.meleeWeapon.shootMeleeSV(this);
        this.meleeDelay = this.meleeWeapon.fireDelay;
      }
    }

    // Grenade. Not in the original: thrown while the weapon is between two shots too (Erick, 27/10/2026: the
    // shotgun's long reload held the grenade and the molotov back; the original waited for currentFireDelay)
    if (!uses && free && input.throwGrenadePressed && this.grenadeDelay === 0 && this.nbGrenadeLeft > 0 && this.meleeDelay === 0) {
      if (this.weapon) {
        this.lastShootWasNade = true;
        // The shooter's client counts its own grenades (the server keeps its own count)
        if (game.mode === 'client') this.nbGrenadeLeft--;
        this.grenadeDelay = weaponDefs[WEAPON_GRENADE].fireDelay;
        this.gunWait = Math.min(this.grenadeDelay, this.throwPause);
        this.throwProjectileWeapon(WEAPON_GRENADE);
      }
    }

    // Molotov cocktail
    if (!uses && free && input.throwMolotovPressed && this.grenadeDelay === 0 && this.nbMolotovLeft > 0 && sv.sv_enableMolotov) {
      if (this.weapon) {
        this.lastShootWasNade = false;
        if (game.mode === 'client') this.nbMolotovLeft--;
        this.grenadeDelay = weaponDefs[WEAPON_COCKTAIL_MOLOTOV].fireDelay;
        this.gunWait = Math.min(this.grenadeDelay, this.throwPause);
        this.throwProjectileWeapon(WEAPON_COCKTAIL_MOLOTOV);
      }
    }

    // Pick up a weapon on the ground
    if (input.pickUpPressed) game.pickupRequest(this);

    // Clamp the velocity ("Upgrade, faster ! haha"; the installed simulation keeps its own limit)
    if (next) return;
    const size = this.currentCF.vel.length();
    // (lifted for a moment by the waves' dash)
    const top = 3.25 * pace * (this.dashLeft > 0 ? DASH_TOP : 1);
    if (size > top) this.currentCF.vel.normalizeIn().mulIn(top);
  }

  /**
   * gameVar.weapons[WEAPON_GRENADE]->shoot(this): the grenade/molotov "weapon" uses the Hand model,
   * whose dummies give the throw origin. No recoil (reculVel = -1 is only used with nuzzles).
   */
  private throwProjectileWeapon(weaponID: number): void {
    const w = new Weapon(weaponID);
    w.owner = this;
    w.shoot(this);
  }

  /**
   * Player::setCoordFrame — a keyframe of a babo driven elsewhere (its own client, or the server
   * for the others). Out-of-order keyframes are ignored.
   */
  setCoordFrame(frameID: number, position: Vec3, vel: Vec3, mousePosOnMap: Vec3): void {
    if (this.game.mode === 'client') {
      const last = this.netKeys[this.netKeys.length - 1];
      if (last && frameID <= last.frame) {
        // An old or repeated one; far behind: its timeline started over (it rejoined, a new map)
        if (last.frame - frameID < 60) return;
        this.resetNetKeys();
      }
      this.netKeys.push({ frame: frameID, pos: position.clone(), vel: vel.clone(), mouse: mousePosOnMap.clone() });
      if (this.netKeys.length > 16) this.netKeys.shift();
      return;
    }
    if (this.netCF1.frameID > frameID) return;
    if (this.netCF1.frameID === frameID && frameID !== 0) return;
    // Our last keyframe becomes where we are now
    this.netCF0.copyFrom(this.currentCF);
    this.netCF0.frameID = this.netCF1.frameID;
    this.cFProgression = 0;
    this.currentCF.vel.copy(vel);
    this.netCF1.frameID = frameID;
    this.netCF1.position.copy(position);
    this.netCF1.vel.copy(vel);
    this.netCF1.mousePosOnMap.copy(mousePosOnMap);
    if (this.netCF0.frameID === 0) this.netCF0.copyFrom(this.netCF1);
  }

  /** Client: the keyframes start over (a spawn, a new map). */
  resetNetKeys(): void {
    this.netKeys.length = 0;
    this.playFrame = 0;
    this.netCF1.frameID = 0;
  }

  /**
   * Client: the babo where its timeline was NET_DELAY_FRAMES before its newest keyframe: a cubic spline between
   * the two keyframes around that frame (their velocities as tangents, like CoordFrame::interpolate), past the
   * newest one its velocity for a moment. The timeline moves a frame a tick, and eases back when the keyframes
   * come faster or slower (another clock, a stall); far off, it jumps.
   */
  private playBack(): void {
    const keys = this.netKeys;
    if (!keys.length) return;
    const newest = keys[keys.length - 1];
    const target = newest.frame - NET_DELAY_FRAMES;
    this.playFrame += 1;
    const off = target - this.playFrame;
    if (Math.abs(off) > 15) this.playFrame = target;
    else this.playFrame += off * 0.1;
    const f = this.playFrame;
    const cf = this.currentCF;
    const next = keys.findIndex((k) => k.frame >= f);
    if (next < 0) {
      // Past the newest keyframe: its velocity a little, then wait
      cf.position.copy(newest.pos).addScaledIn(newest.vel, Math.min(f - newest.frame, 10) * TICK);
      cf.vel.copy(newest.vel);
      cf.mousePosOnMap.copy(newest.mouse);
    } else if (next === 0) {
      cf.position.copy(keys[0].pos);
      cf.vel.copy(keys[0].vel);
      cf.mousePosOnMap.copy(keys[0].mouse);
    } else {
      const a = keys[next - 1];
      const b = keys[next];
      const t = (f - a.frame) / (b.frame - a.frame);
      const reach = ((b.frame - a.frame) * TICK) / 3;
      cf.position = cubicSpline(a.pos, a.pos.add(a.vel.mul(reach)), b.pos.sub(b.vel.mul(reach)), b.pos, t);
      cf.vel = a.vel.add(b.vel.sub(a.vel).mul(t));
      cf.mousePosOnMap = a.mouse.add(b.mouse.sub(a.mouse).mul(t));
      // The keyframes behind are done with
      if (next > 1) keys.splice(0, next - 1);
    }
  }

  /** CoordFrame::interpolate (cl_cubicMotion): cubic spline to the last keyframe, then dead reckoning. */
  private interpolate(delay: number): void {
    // In the browser the other babos play back their keyframes a moment late, smoothly (the server keeps this)
    if (this.game.mode === 'client') {
      this.playBack();
      return;
    }
    const cf = this.currentCF;
    const from = this.netCF0;
    const to = this.netCF1;
    this.cFProgression++;
    const size = to.frameID - from.frameID;
    if (this.cFProgression > size) {
      if (this.cFProgression < 15) {
        // Keep going with the velocity
        cf.position.addScaledIn(cf.vel, delay);
      } else {
        cf.position.copy(to.position);
      }
    } else if (this.cFProgression >= 0 && size > 0) {
      const t = this.cFProgression / size;
      const animTime = size / (30 * 3);
      cf.position = cubicSpline(from.position, from.position.add(from.vel.mul(animTime)), to.position.sub(to.vel.mul(animTime)), to.position, t);
      cf.mousePosOnMap = cubicSpline(
        from.mousePosOnMap,
        from.mousePosOnMap.add(to.mousePosOnMap.sub(from.mousePosOnMap).mul(animTime)),
        to.mousePosOnMap.sub(from.mousePosOnMap.sub(to.mousePosOnMap).mul(animTime)),
        to.mousePosOnMap,
        t,
      );
    } else {
      cf.position.copy(to.position);
      cf.mousePosOnMap.copy(to.mousePosOnMap);
    }
  }

  /** Server: remembers where the babo is at this frame (lag compensation). */
  recordHistory(frame: number): void {
    const i = this.historyHead;
    const p = this.currentCF.position;
    this.historyFrames[i] = frame;
    this.historyPos[i * 3] = p.x;
    this.historyPos[i * 3 + 1] = p.y;
    this.historyPos[i * 3 + 2] = p.z;
    this.historyHead = (i + 1) % HISTORY_FRAMES;
    if (this.historyLen < HISTORY_FRAMES) this.historyLen++;
  }

  /** Was the babo's centre, now or at some frame since `fromFrame`, somewhere `test` accepts? */
  wasNear(fromFrame: number, test: (centre: Vec3) => boolean): boolean {
    if (test(this.currentCF.position)) return true;
    const c = new Vec3();
    for (let k = 0; k < this.historyLen; k++) {
      const i = (this.historyHead - 1 - k + HISTORY_FRAMES) % HISTORY_FRAMES;
      if (this.historyFrames[i] < fromFrame) break;
      c.set(this.historyPos[i * 3], this.historyPos[i * 3 + 1], this.historyPos[i * 3 + 2]);
      if (test(c)) return true;
    }
    return false;
  }

  /** Player::spawn */
  spawn(spawnPoint: Vec3): void {
    this.historyLen = 0;
    this.status = PLAYER_STATUS_ALIVE;
    this.life = 1;
    this.timeToSpawn = sv.sv_timeToSpawn;
    this.immuneTime = this.spawnImmune ? sv.sv_spawnImmunityTime : 0;
    this.timeDead = 0;
    this.timeAlive = 0;
    this.timeIdle = 0;
    this.spawnRequested = false;
    this.poisonLeft = 0;
    this.poisonDps = 0;
    this.burnLeft = 0;
    this.burnDps = 0;
    this.chillLeft = 0;
    this.chill = 0;
    this.frozenLeft = 0;
    this.currentCF.position.copy(spawnPoint);
    this.currentCF.vel.set(0, 0, 0);
    this.currentCF.angle = 0;
    this.lastCF.copyFrom(this.currentCF);
    this.netCF0.copyFrom(this.currentCF);
    this.netCF1.copyFrom(this.currentCF);
    this.netCF0.frameID = 0;
    this.netCF1.frameID = 0;
    this.cFProgression = 0;
    this.netKeys.length = 0;
    this.playFrame = 0;
    this.shotTokens = 3;
    this.grenadeDelay = 0;
    this.gunWait = 0;
    this.meleeDelay = 0;
    this.nbGrenadeLeft = 2 + (this.orbType === 'bomber' ? BOMBER_GRENADES : 0);
    this.nbMolotovLeft = 1;
    this.screenHit = 0;
    this.rocketInAir = false;
    this.detonateRocket = false;
    this.initedMouseClic = false;
    this.switchWeapon(this.nextSpawnWeapon);
    this.switchMeleeWeapon(this.nextMeleeWeapon);
  }

  /** Player::reinit — reset the stats. */
  reinit(): void {
    this.timeIdle = 0;
    this.dmg = 0;
    this.kills = 0;
    this.deaths = 0;
    this.score = 0;
    this.returns = 0;
    this.feats = newFeats();
    this.flagAttempts = 0;
    this.timePlayedCurGame = 0;
  }

  /** Player::switchWeapon */
  switchWeapon(newWeaponID: number, forceSwitch = false): void {
    if (this.weapon && forceSwitch && this.weapon.weaponID === newWeaponID) return;
    this.weapon = new Weapon(newWeaponID);
    this.weapon.currentFireDelay = 1; // one second delay when switching weapons
    this.weapon.owner = this;
    this.shotCount = 0;
    this.game.events.push({ type: 'switchWeapon', playerID: this.playerID, weaponID: newWeaponID });
  }

  /** Player::switchMeleeWeapon */
  switchMeleeWeapon(newWeaponID: number, forceSwitch = false): void {
    if (this.meleeWeapon && forceSwitch && this.meleeWeapon.weaponID === newWeaponID) return;
    this.meleeWeapon = new Weapon(newWeaponID);
    this.meleeWeapon.currentFireDelay = 0;
    this.meleeWeapon.owner = this;
  }

  /** Player::kill */
  kill(silenceDeath: boolean): void {
    this.status = PLAYER_STATUS_DEAD;
    this.deadSince = 0;
    void silenceDeath;
    this.minibot = null;
    // Si il avait le flag, on le laisse tomber
    this.game.dropFlags(this);
    if (this.currentCF.position.x > -900) this.fellAt = this.currentCF.position.clone();
    this.currentCF.position.set(-999, -999, 0);
  }

  /** Player::SpawnNukeBotSV */
  spawnNukeBotSV(): void {
    if (this.minibot) return;
    const bot = new MiniBot();
    const botPos = this.currentCF.position.clone();
    botPos.z = 0.15;
    bot.currentCF.position.copy(botPos);
    bot.currentCF.mousePosOnMap.copy(botPos);
    bot.currentCF.mousePosOnMap.z = 0;
    bot.lastCF.copyFrom(bot.currentCF);
    bot.destination.copy(botPos);
    this.minibot = bot;
    this.game.events.push({ type: 'nukeBotSpawn', playerID: this.playerID });
  }

  /** CMiniBot::Think (nuke bot: only aims at the closest visible enemy, never shoots). */
  private minibotThink(_delay: number): void {
    const bot = this.minibot!;
    const game = this.game;
    let closest: Player | null = null;
    let closestDis = 10000;
    for (const p of game.players) {
      if (!p || !p.isAlive || p === this) continue;
      if (!(p.teamID !== this.teamID || game.gameType === GAME_TYPE_DM || game.gameType === GAME_TYPE_SND)) continue;
      const d = bot.currentCF.position.sub(p.currentCF.position).lengthSq();
      if (d < 36 && d < closestDis) {
        const shootDir = p.currentCF.position.sub(bot.currentCF.position).normalizeIn();
        const mountOffset = rotateAboutAxis(shootDir, -90, Z_AXIS).normalizeIn().mulIn(0.1);
        const origin = bot.currentCF.position.add(mountOffset);
        const normal = new Vec3();
        if (!game.map.rayTest(origin, p.currentCF.position.clone(), normal)) {
          closestDis = d;
          closest = p;
        }
      }
    }
    if (closest) bot.currentCF.mousePosOnMap.copy(closest.currentCF.position);
    // Orientation
    const dir = bot.currentCF.mousePosOnMap.sub(bot.currentCF.position);
    dir.z = 0;
    if (dir.lengthSq() > 0) bot.currentCF.angle = angleFromDir(dir);
  }

  /**
   * Player::hitSV — server-side damage. `damage < 0` means "use the weapon's damage". `bonus`: the share of the
   * shooter's damage bonuses it gets (a grenade: Player.grenadeBonus); `canCrit`: false for what can't be a
   * critical hit (the grenade and the molotov). Returns true if the player died.
   */
  hitSV(fromWeaponID: number, from: Player, damage = -1, bonus = 1, canCrit = true): boolean {
    const game = this.game;
    // A tutorial's target that only some weapons take down (the grenade's lesson, the Bomb's)
    if (this.hurtOnlyBy && !this.hurtOnlyBy.includes(fromWeaponID)) {
      if (from !== this && this.status === PLAYER_STATUS_ALIVE) game.events.push({ type: 'immune', playerID: this.playerID, fromID: from.playerID, position: this.currentCF.position.clone() });
      return false;
    }
    // (a blow that is no number, a mistake somewhere: nothing, rather than a life that nothing can take any more)
    if (Number.isNaN(damage) || Number.isNaN(bonus)) {
      console.error(`hitSV: weapon ${fromWeaponID} hit for ${damage} x ${bonus}`);
      return false;
    }
    let cdamage = damage;
    const fromDef = weaponDefs[fromWeaponID];
    if (damage === -1) {
      if (sv.sv_serverType === SERVER_TYPE_PRO) {
        switch (fromWeaponID) {
          case WEAPON_SMG:
            cdamage = sv.sv_smgDamage;
            break;
          case WEAPON_SNIPER:
            cdamage = sv.sv_sniperDamage;
            break;
          case WEAPON_SHOTGUN:
            cdamage = sv.sv_shottyDamage;
            break;
          case WEAPON_DUAL_MACHINE_GUN:
            cdamage = sv.sv_dmgDamage;
            break;
          case WEAPON_CHAIN_GUN:
            cdamage = sv.sv_cgDamage;
            break;
          default:
            cdamage = fromDef.damage;
        }
      } else cdamage = fromDef.damage;
    }
    if (fromWeaponID === WEAPON_PHOTON_RIFLE && sv.sv_serverType === SERVER_TYPE_PRO && from !== this && !from.nextShot) {
      const shotFrom = from.weapon ? from.weapon.shotFrom : from.currentCF.position;
      const distance = this.currentCF.position.sub(shotFrom).length();
      switch (sv.sv_photonType) {
        case 1: // a+(pi/2-arctan(x-b)c)d
          cdamage = cdamage * (sv.sv_photonVerticalShift + sv.sv_photonDamageCoefficient * (PI / 2 - Math.atan((distance - sv.sv_photonHorizontalShift) * sv.sv_photonDistMult)));
          break;
        case 2: {
          const d = distance === 0 ? 1e-30 : distance;
          cdamage = cdamage * (sv.sv_photonVerticalShift + sv.sv_photonDamageCoefficient / ((d - sv.sv_photonHorizontalShift) * sv.sv_photonDistMult));
          break;
        }
        case 3:
          cdamage = cdamage * (sv.sv_photonVerticalShift + sv.sv_photonDamageCoefficient / (1 + Math.pow((distance - sv.sv_photonHorizontalShift) * sv.sv_photonDistMult, 2)));
          break;
        default:
          cdamage = cdamage * sv.sv_photonDamageCoefficient;
      }
    }
    if (fromWeaponID === WEAPON_FLAME_THROWER && sv.sv_serverType === SERVER_TYPE_PRO && from !== this && !from.nextShot) {
      cdamage = sv.sv_ftDamage;
      const shotFrom = from.weapon ? from.weapon.shotFrom : from.currentCF.position;
      const distance = this.currentCF.position.sub(shotFrom).length();
      cdamage = (1 - distance / sv.sv_ftMaxRange) * cdamage;
    }

    // The Shield-bearer (Player.foe 'guard'): the bullets that hit its shield, from the front, mostly stop there
    if (this.guardBlock > 0 && from !== this && from.teamID !== this.teamID && AILING_WEAPONS.has(fromWeaponID)) {
      const to = angleFromDir(from.currentCF.position.sub(this.currentCF.position));
      const off = Math.abs(((to - this.guardAngle + 540) % 360) - 180);
      if (off < GUARD_ARC) {
        cdamage *= 1 - this.guardBlock;
        if (this.status === PLAYER_STATUS_ALIVE) game.events.push({ type: 'guarded', playerID: this.playerID, fromID: from.playerID, position: this.currentCF.position.clone() });
      }
    }
    let crit = false;
    if (game.usesNext) {
      // The installed simulation's damage (src/sim/hooks.ts): what of the blow lands
      const landed = nextSim!.land(
        {
          alive: this.status === PLAYER_STATUS_ALIVE,
          life: this.life,
          lifeMax: this.lifeMax,
          toughness: this.damageScale * this.armor,
          dodge: this.dodgeChance,
          dashing: this.dashLeft > 0,
          reflect: this.reflectTime > 0 ? this.reflectBlock : 0,
          shielded: this.protection > 0.6,
          immune: this.immuneTime > 0.3,
          barrier: this.barrier,
          barrierMax: this.barrierMax,
          executable: this.executable,
        },
        {
          damage: cdamage,
          self: from === this,
          enemy: from.teamID !== this.teamID,
          boost: (1 + (from.damageBoost - 1) * bonus) * from.shotScale * from.boostFor(fromWeaponID) * this.slainBy(from),
          crit: canCrit ? from.critOdds : 0,
          critMult: from.critMult,
          reaper: from.reaper,
        },
        Math.random,
      );
      if (landed.kind === 'dodged') {
        game.events.push({ type: 'dodge', playerID: this.playerID, fromID: from.playerID, position: this.currentCF.position.clone() });
        return false;
      }
      if (landed.soaked) {
        this.barrier = landed.barrier;
        this.barrierWait = BARRIER_WAIT;
      }
      if (landed.kind === 'missed') return false;
      cdamage = landed.share;
      crit = landed.crit;
    } else {
      // A tougher babo (the campaign's bosses); the waves' power-ups (fury on the shooter, shield here)
      cdamage *= this.damageScale * this.armor;
      if (from !== this) cdamage *= (1 + (from.damageBoost - 1) * bonus) * from.shotScale * this.slainBy(from);
      if (from !== this) cdamage *= from.boostFor(fromWeaponID);
      // The waves' cards: a critical hit (double damage), a dodged one (both shown: the damage numbers)
      crit = from !== this && canCrit && from.critOdds > 0 && Math.random() < from.critOdds;
      if (crit) cdamage *= from.critMult;
      // The Reaper card on a boss below its share: more damage (the others fall: below)
      if (from !== this && from.reaper > 0 && !this.executable && this.life < from.reaper) cdamage *= REAPER_BOSS;
      if (from !== this && this.dodgeChance > 0 && this.status === PLAYER_STATUS_ALIVE && Math.random() < this.dodgeChance) {
        game.events.push({ type: 'dodge', playerID: this.playerID, fromID: from.playerID, position: this.currentCF.position.clone() });
        return false;
      }
      // The waves' dash (the Workshop): nothing of the enemies' lands while it lasts (DASH_TIME)
      if (from !== this && this.dashLeft > 0 && from.teamID !== this.teamID && this.status === PLAYER_STATUS_ALIVE) return false;
      // The Reflector card's shield: its share of the enemies' damage stopped, all of it at its top level (their bullets go
      // back too: Game.applyBullet)
      if (from !== this && this.reflectTime > 0 && from.teamID !== this.teamID && this.status === PLAYER_STATUS_ALIVE) {
        if (this.reflectBlock >= 1) return false;
        cdamage *= 1 - this.reflectBlock;
      }
      // Shield protection
      if (this.protection > 0.6) cdamage *= 0.5;
      // Spawn immunity
      if (this.immuneTime > 0.3) cdamage = 0;
      // The waves' recharging shield takes the blow first, and waits a moment before coming back
      if (this.barrierMax > 0 && cdamage > 0 && this.status === PLAYER_STATUS_ALIVE) {
        const taken = Math.min(this.barrier, cdamage);
        this.barrier -= taken;
        cdamage -= taken;
        this.barrierWait = BARRIER_WAIT;
      }
      // A bigger life bar (the waves' Workshop): the same blow takes a smaller share of it
      cdamage /= this.lifeMax;

      if (this.status !== PLAYER_STATUS_ALIVE) return false;
    }

    const sameTeamRules = from.teamID === this.teamID && game.gameType !== GAME_TYPE_DM && game.gameType !== GAME_TYPE_SND;
    if (sameTeamRules) {
      if (sv.sv_friendlyFire || from.playerID === this.playerID) {
        this.applyDamage(cdamage, from, fromWeaponID, false, crit);
      }
      if (sv.sv_reflectedDamage && from.playerID !== this.playerID) from.hitSV(fromWeaponID, from, cdamage);
      if (this.life <= Number.EPSILON) {
        this.dieSV(from, fromWeaponID, true);
        return true;
      }
    } else {
      this.applyDamage(cdamage, from, fromWeaponID, false, crit);
      // (the Explosive Shot card: the shooter's gun loaded, this hit is the one that blows up)
      if (cdamage > 0 && from !== this && from.boomReady && from.weapon && fromWeaponID === from.weapon.weaponID && !from.cardShot) {
        from.boomReady = false;
        from.boomAt = this.currentCF.position.clone();
      }
      // The Reaper card: below its share of the life, the hit takes the rest
      if (cdamage > 0 && from !== this && from.reaper > 0 && this.executable && this.life > Number.EPSILON && this.life < from.reaper) this.applyDamage(this.life, from, fromWeaponID, false, crit);
      if (this.life <= Number.EPSILON && !this.secondChance()) {
        this.dieSV(from, fromWeaponID, false);
        return true;
      }
      // The waves' poison and ice shots stick to whoever they hurt: bullets only (18/10/2026, Erick: not the
      // fire, the grenades, the rockets' blasts, the knives)
      if (cdamage > 0 && from !== this && AILING_WEAPONS.has(fromWeaponID)) {
        if (from.poisonShot > 0) {
          this.poisonLeft = POISON_SECONDS;
          this.poisonDps = Math.max(this.poisonDps, from.poisonShot);
          this.poisonFrom = from;
        }
        if (from.iceShot > 0 && !this.iceImmune) {
          this.chillLeft = CHILL_SECONDS;
          this.chill = Math.max(this.chill, from.iceShot);
        }
        // (the Burning card: a share of this very hit a second, the strongest one burning)
        if (from.burnChance > 0 && Math.random() < from.burnChance) {
          this.burnLeft = BURN_SECONDS;
          this.burnDps = Math.max(this.burnDps, cdamage * from.burnShare);
          this.burnFrom = from;
        }
      }
    }
    return false;
  }

  /**
   * A blast that takes `share` of this babo's whole health, its life bar and the waves' energy shield both full (the
   * shield goes first), whatever its defence: the waves' nuke bot (WAVES.nuke; Erick, 02/11/2026: through the
   * defence and the shield a run at wave 51 lost nothing of it). No dodge nor Reflector against it; the dash and the
   * spawn's immunity still keep it off, and a second wind still saves. Returns true if the babo died.
   */
  blastSV(fromWeaponID: number, from: Player, share: number): boolean {
    if (this.status !== PLAYER_STATUS_ALIVE || this.immuneTime > 0.3) return false;
    if (from !== this && this.dashLeft > 0 && from.teamID !== this.teamID) return false;
    let points = share * (this.lifeMax + this.barrierMax);
    if (this.barrierMax > 0) {
      const taken = Math.min(this.barrier, points);
      this.barrier -= taken;
      points -= taken;
      this.barrierWait = BARRIER_WAIT;
    }
    this.applyDamage(points / this.lifeMax, from, fromWeaponID);
    if (this.life <= Number.EPSILON && !this.secondChance()) {
      this.dieSV(from, fromWeaponID, false);
      return true;
    }
    return false;
  }

  /**
   * Dead at once, whatever the life, the defence, the shields, the second winds and the immunity (the Waves' end, the
   * nuke that drops when the NUCLEAR ALERT runs out: src/client/wavesRun.ts).
   */
  killSV(from: Player, fromWeaponID: number): void {
    if (this.status !== PLAYER_STATUS_ALIVE) return;
    this.barrier = 0;
    this.applyDamage(Math.max(this.life, 0) + 1, from, fromWeaponID);
    this.life = 0;
    this.dieSV(from, fromWeaponID, false);
  }

  /** The waves' Boss Slayer card of `from` on this babo: a boss (not executable), a mini-boss, an elite, a nuke bot. */
  private slainBy(from: Player): number {
    const slay = from !== this && from.slayer > 0 && (this.badges.length > 0 || !this.executable) ? 1 + from.slayer : 1;
    // (the Workshop's Execution on a target nearly down: EXECUTE_BELOW, src/client/wavesProgress.ts)
    return slay * (from !== this && from.executeBonus > 0 && this.life < EXECUTE_BELOW ? 1 + from.executeBonus : 1);
  }

  /** The waves' poison (life lost every tick, the poisoner gets the kill), the Burning card's fire, the chill wearing off. */
  private updateAilments(delay: number): void {
    if (this.chillLeft > 0) {
      this.chillLeft -= delay;
      if (this.chillLeft <= 0) this.chill = 0;
    }
    if (this.frozenLeft > 0) this.frozenLeft -= delay;
    if (this.burnLeft > 0) {
      this.burnLeft -= delay;
      const by = this.burnFrom;
      if (this.burnLeft <= 0 || !by) this.burnDps = 0;
      else if (this.immuneTime <= 0.3) {
        this.applyDamage(this.burnDps * delay, by, WEAPON_FLAME_THROWER, true, false, true);
        if (this.life <= Number.EPSILON && !this.secondChance()) {
          this.dieSV(by, WEAPON_FLAME_THROWER, false);
          return;
        }
      }
    }
    if (this.poisonLeft <= 0) return;
    this.poisonLeft -= delay;
    const from = this.poisonFrom;
    if (this.poisonLeft <= 0 || !from || this.immuneTime > 0.3) {
      if (this.poisonLeft <= 0) this.poisonDps = 0;
      return;
    }
    this.applyDamage((this.poisonDps * delay * this.damageScale * this.armor) / this.lifeMax, from, from.weapon?.weaponID ?? WEAPON_SMG, true);
    if (this.life <= Number.EPSILON && !this.secondChance()) this.dieSV(from, from.weapon?.weaponID ?? WEAPON_SMG, false);
  }

  /** A blow that would kill, with a second wind left: half the life back and a moment of immunity instead. */
  private secondChance(): boolean {
    // The Phoenix card; `secondWind` is the Vesuvius boss's (the Workshop's left on 28/12/2026)
    if (this.phoenix > 0) {
      this.phoenix--;
      this.life = Math.max(0.05, this.phoenixLife);
      this.immuneTime = Math.max(this.immuneTime, PHOENIX_IMMUNE);
      this.phoenixRose = true;
      return true;
    }
    if (this.secondWind <= 0) return false;
    this.secondWind--;
    this.life = 0.5;
    this.immuneTime = Math.max(this.immuneTime, 1.5);
    return true;
  }

  /** `dot`: a little of a damage over time (the waves' poison): no blood, sound or hit marker for it. */
  private applyDamage(cdamage: number, from: Player, fromWeaponID: number, dot = false, crit = false, burn = false): void {
    if (from !== this) from.dmg += cdamage < this.life ? cdamage : this.life;
    this.life -= cdamage;
    if (!dot) {
      this.screenHit += cdamage;
      if (this.screenHit > 1) this.screenHit = 1;
      if (cdamage > 1) this.screenHit = 0;
    }
    this.game.events.push({ type: 'hit', playerID: this.playerID, fromID: from.playerID, weaponID: fromWeaponID, damage: cdamage, life: this.life, position: this.currentCF.position.clone(), ...(dot ? { dot: true } : {}), ...(burn ? { burn: true } : {}), ...(crit ? { crit: true } : {}) });
  }

  /** Death on the server: drop life pack, weapon and grenades, update scores (Player::hitSV). */
  private dieSV(from: Player, fromWeaponID: number, friendlyFire: boolean): void {
    const game = this.game;
    const dropVel = (): Vec3 => {
      if (game.usesNext) {
        const v = this.currentCF.vel;
        const t = nextSim!.toss(v.x, v.y, v.z, Math.random);
        return new Vec3(t.vx, t.vy, t.vz);
      }
      let v = new Vec3(0, 0, 1);
      v = rotateAboutAxis(v, randRange(-45, 45), new Vec3(1, 0, 0));
      v = rotateAboutAxis(v, randRange(0, 360), Z_AXIS).mul(3);
      return v.add(this.currentCF.vel.mul(0.25));
    };
    if (this.lifePackChance >= 1 || Math.random() < this.lifePackChance * game.lifeDropScale) game.spawnProjectile(this.currentCF.position.clone(), dropVel(), this.playerID, PROJECTILE_LIFE_PACK, 0);
    if (this.weapon && (this.weaponDropChance >= 1 || Math.random() < this.weaponDropChance)) {
      game.spawnProjectile(this.currentCF.position.clone(), dropVel(), this.playerID, PROJECTILE_DROPED_WEAPON, this.weapon.weaponID);
    }
    if (this.grenadeDropChance >= 1) {
      for (let i = 0; i < this.nbGrenadeLeft; ++i) {
        game.spawnProjectile(this.currentCF.position.clone(), dropVel(), this.playerID, PROJECTILE_DROPED_GRENADE, 0);
      }
    } else if (this.nbGrenadeLeft > 0 && Math.random() < this.grenadeDropChance) {
      game.spawnProjectile(this.currentCF.position.clone(), dropVel(), this.playerID, PROJECTILE_DROPED_GRENADE, 0);
    }
    game.events.push({ type: 'death', playerID: this.playerID, fromID: from.playerID, weaponID: fromWeaponID, friendlyFire, position: this.currentCF.position.clone() });
    this.kill(true);

    if (game.usesNext) {
      // The installed simulation's rules (src/sim/hooks.ts): what the death is worth
      const mode = game.gameType === GAME_TYPE_TDM ? 'tdm' : game.gameType === GAME_TYPE_CTF ? 'ctf' : 'dm';
      const s = nextSim!.scoreDeath(mode, from === this, friendlyFire);
      from.kills += s.killer.kills;
      from.deaths += s.killer.deaths;
      from.score += s.killer.score;
      this.kills += s.victim.kills;
      this.deaths += s.victim.deaths;
      this.score += s.victim.score;
      if (from.teamID === PLAYER_TEAM_BLUE) game.blueScore += s.team;
      else if (from.teamID === PLAYER_TEAM_RED) game.redScore += s.team;
      if (friendlyFire || from === this) onDeath(game, this);
      else onKill(game, from, this);
      return;
    }

    if (friendlyFire) {
      // Friendly kill: the killer loses points (TDM)
      if (game.gameType === GAME_TYPE_TDM) {
        if (from.teamID === PLAYER_TEAM_BLUE) game.blueScore--;
        else if (from.teamID === PLAYER_TEAM_RED) game.redScore--;
      }
      from.deaths++;
      if (game.gameType !== GAME_TYPE_CTF) from.score--; // CTF scores are captures only
      onDeath(game, this);
      return;
    }
    if (from !== this) {
      if (from.teamID === PLAYER_TEAM_BLUE && game.gameType !== GAME_TYPE_CTF) game.blueScore++;
      else if (from.teamID === PLAYER_TEAM_RED && game.gameType !== GAME_TYPE_CTF) game.redScore++;
      if (game.gameType !== GAME_TYPE_CTF) from.score++;
      from.kills++;
      this.deaths++;
      onKill(game, from, this);
    } else {
      onDeath(game, this);
      from.deaths++;
      if (game.gameType !== GAME_TYPE_CTF) {
        from.kills--;
        from.score--;
      }
    }
  }

  /**
   * The waves' cards, after a direct shot: the side volley (Parallel), the two diagonal ones (Fan), each
   * at its share of the damage; and maybe a second volley a moment later (Double shot, not for that one).
   */
  cardVolleys(origin: Vec3, direction: Vec3, mayRepeat = true): void {
    const game = this.game;
    const volley = (o: Vec3, d: Vec3, scale: number): void => {
      this.shotScale = scale;
      this.cardShot = true;
      game.shoot(o, d, 0, 0, this, PROJECTILE_DIRECT);
      this.cardShot = false;
      this.shotScale = 1;
    };
    if (this.parallelShot > 0) {
      const left = new Vec3(-direction.y, direction.x, 0);
      this.cardSteady = true;
      for (const side of [-1, 1]) volley(origin.add(left.mul(PARALLEL_OFFSET * side)), rotateAboutAxis(direction, PARALLEL_SPREAD * side, Z_AXIS), this.parallelShot);
      this.cardSteady = false;
    }
    if (this.fanShot > 0) for (const a of [-22, 22]) volley(origin, rotateAboutAxis(direction, a, Z_AXIS), this.fanShot);
    if (mayRepeat && this.extraShotChance > 0 && this.extraShotIn <= 0 && Math.random() < this.extraShotChance) this.extraShotIn = 0.09;
  }

  /**
   * The waves' cards with the installed simulation's gun (src/sim/hooks.ts): the same volleys as cardVolleys, from its
   * bullets. Parallel: two beside the shot, opening PARALLEL_SPREAD, steady (each bullet on its fan's angle, no
   * spread); Fan: the shot again at 22° either way; Double shot: the whole shot again a moment later (Player.update).
   */
  private nextVolleys(origin: Vec3, direction: Vec3, bullets: { angle: number; range: number }[], spec: NextGunSpec, mayRepeat = true): void {
    const game = this.game;
    const aim = Math.atan2(direction.y, direction.x);
    const deg = Math.PI / 180;
    const volley = (o: Vec3, off: number, bs: { angle: number; range: number }[], scale: number): void => {
      this.shotScale = scale;
      this.cardShot = true;
      game.fireNext(this, o, aim + off, bs, spec);
      this.cardShot = false;
      this.shotScale = 1;
    };
    if (this.parallelShot > 0) {
      const left = new Vec3(-direction.y, direction.x, 0);
      const steady = (spec.fan.length ? spec.fan : [0]).map((a, i) => ({ angle: a * deg, range: bullets[i]?.range ?? spec.range }));
      for (const side of [-1, 1]) volley(origin.add(left.mul(PARALLEL_OFFSET * side)), PARALLEL_SPREAD * side * deg, steady, this.parallelShot);
    }
    if (this.fanShot > 0) for (const a of [-22, 22]) volley(origin, a * deg, bullets, this.fanShot);
    if (mayRepeat && this.extraShotChance > 0 && this.extraShotIn <= 0 && Math.random() < this.extraShotChance) {
      this.extraShotIn = 0.09;
      this.nextAgain = { bullets, spec };
    }
  }

  /**
   * The waves' cards with the bazooka (rockets, not bullets): smaller rockets (CARD_ROCKET_SIZE, blast
   * included) at their card's share of the damage: Parallel two beside the rocket, opening a little, Fan
   * two at an angle; and maybe a second one a moment later (Double shot, not for that one).
   */
  cardRockets(origin: Vec3, direction: Vec3, mayRepeat = true): void {
    if (this.parallelShot > 0) {
      const left = new Vec3(-direction.y, direction.x, 0);
      for (const side of [-1, 1]) this.cardRocket(origin.add(left.mul(PARALLEL_OFFSET * side)), rotateAboutAxis(direction, PARALLEL_SPREAD * side, Z_AXIS), this.parallelShot);
    }
    if (this.fanShot > 0) for (const a of [-22, 22]) this.cardRocket(origin, rotateAboutAxis(direction, a, Z_AXIS), this.fanShot);
    if (mayRepeat && this.extraShotChance > 0 && this.extraShotIn <= 0 && Math.random() < this.extraShotChance) this.extraShotIn = 0.15;
  }

  /** One of the cards' smaller rockets: not this player's rocket (no remote detonation), its blast spares him. */
  private cardRocket(origin: Vec3, direction: Vec3, share: number): void {
    const game = this.game;
    if (!game.spawnProjectile(origin, direction, this.playerID, PROJECTILE_ROCKET, WEAPON_BAZOOKA)) return;
    const p = game.projectiles[game.projectiles.length - 1];
    p.rain = true;
    p.size = CARD_ROCKET_SIZE;
    p.share = share;
  }

  /** The waves' dash (the Workshop): a burst of speed this way, past the usual limit for a moment. */
  dash(dir: Vec3): void {
    const d = new Vec3(dir.x, dir.y, 0);
    if (d.lengthSq() < 1e-6) return;
    d.normalizeIn();
    // The installed simulation's dash (src/sim/hooks.ts); the dash's untouchable moment stays this game's (hitSV)
    if (this.game.usesNext) {
      const b = this.syncBody();
      nextSim!.dash(b, d.x, d.y, this.speedBoost, undefined, this.game.pace);
      this.takeBody(b);
      this.dashLeft = DASH_TIME;
      return;
    }
    // (as fast as the movement speed boosts make it: the game's pace and the speed boost, not a nuke's drag)
    const speed = DASH_SPEED * this.game.pace * this.speedBoost ** DASH_GROWTH;
    this.currentCF.vel.x = d.x * speed;
    this.currentCF.vel.y = d.y * speed;
    this.dashLeft = DASH_TIME;
  }

  /** Grenade pickup (dropped grenades). */
  giveGrenade(): void {
    this.nbGrenadeLeft += 1;
    if (this.nbGrenadeLeft > this.maxGrenades) this.nbGrenadeLeft = this.maxGrenades;
    this.game.events.push({ type: 'pickup', playerID: this.playerID, itemType: ITEM_GRENADE, itemFlag: 0 });
  }
}

/** Helper.cpp cubicSpline (Bezier). */
function cubicSpline(x0: Vec3, x1: Vec3, x2: Vec3, x3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return x0.mul(u * u * u).add(x1.mul(3 * t * u * u)).add(x2.mul(3 * t * t * u)).add(x3.mul(t * t * t));
}
