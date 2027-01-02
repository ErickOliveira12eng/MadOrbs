// The game in the browser: ties the simulation (src/sim) to rendering, audio, input and UI.
// Mirrors the client side of the original (Client.cpp / ClientRecv.cpp / Game::update client parts).
//
// Two modes:
//  - offline: the whole simulation runs here, against bots;
//  - online:  the simulation runs in 'client' mode: our babo is driven here and sent to the server
//             every 2 frames, the server's snapshots and events drive everything else.
import { demoEvent, demoTutorial } from './demoEvents';
import { QUALITY_SCALE, graphics, graphicsVersion } from './graphics';
import type { CrownTier } from '../sim/crowns';
import type { OrbType } from '../sim/orbTypes';
import * as THREE from 'three';
import {
  GAME_BLUE_WIN,
  GAME_DRAW,
  GAME_PLAYING,
  GAME_RED_WIN,
  ITEM_GRENADE,
  ITEM_LIFE_PACK,
  ITEM_WEAPON,
  PLAYER_STATUS_ALIVE,
  PLAYER_TEAM_AUTO_ASSIGN,
  PLAYER_TEAM_BLUE,
  PLAYER_TEAM_RED,
  PLAYER_TEAM_SPECTATOR,
  GAME_TYPE_CTF,
  GAME_TYPE_DM,
  GAME_TYPE_TDM,
  WEAPON_KNIVES,
  WEAPON_SMG,
  PROJECTILE_COCKTAIL_MOLOTOV,
  PROJECTILE_DIRECT,
  PROJECTILE_DROPED_GRENADE,
  PROJECTILE_DROPED_WEAPON,
  PROJECTILE_FLAME,
  PROJECTILE_GRENADE,
  PROJECTILE_LIFE_PACK,
  PROJECTILE_ROCKET,
  SOUND_MOLOTOV,
  SOUND_OVERHEAT,
  SOUND_PHOTON_START,
  TICK,
  WEAPON_BAZOOKA,
  WEAPON_COCKTAIL_MOLOTOV,
  WEAPON_FLAME_THROWER,
  WEAPON_GRENADE,
  WEAPON_NUCLEAR,
  WEAPON_PHOTON_RIFLE,
  WEAPON_SHIELD,
  WEAPON_SNIPER,
} from '../sim/constants';
import { BOSS, BOT_SPEED, HEALTH_PACKS, loadProgress, nextLevel, saveWin, starsFor, type CampaignLevel } from './campaign';
import { bestKills, saveBestKills } from './records';
import { chestIsOpen, type OpenChest } from './chest/band';
import { loadAnnouncer, playAnnouncer } from './featSounds';
import { applyFeatCounts, isAnnouncedToAll } from '../sim/feats';
import type { GameEvent } from '../sim/events';
import { Game, type ClientNet } from '../sim/game';
import { CLASSIC_HANDLING, HANDLING, NORMAL_PACE, sv, weaponDefs } from '../sim/gameVar';
import { useNextSim, type NextSim } from '../sim/hooks';
import { BotController, BOT_NAMES, randomSkin } from '../sim/bot';
import { GameMap, THEME_LAVA, WEATHER_RAIN, loadMap } from '../sim/map';
import { MiniBot, type Player, type SkinInfo } from '../sim/player';
import { Projectile } from '../sim/projectile';
import { Vec3, distanceSquared, rotateAboutAxis } from '../sim/vec';
import { WEAPON_MODEL_SCALE } from '../sim/weapon';
import { weaponDummies } from '../sim/weaponDummies';
import {
  CF_SEND_INTERVAL,
  MAX_CHAT_LENGTH,
  decodeEvent,
  ROOM_GAME_TYPE,
  v3,
  type NetEvent,
  type NetPlayerInfo,
  type NetPlayerState,
  type NetProjectile,
  type NetRoom,
  type NetTeams,
  type NetVote,
  type RoomMode,
  type ServerMessage,
} from '../net/protocol';
import { SOUND_GAP, SOUND_VARY, audio } from './audio/audio';
import { preloadAssets } from './assets';
import { GameCamera, LENS_HEIGHT } from './camera';
import { addGameLights, createRenderer, SeenScene } from './engine/renderer';
import { crosshair, CROSSHAIR_COLORS } from './crosshair';
import { Effects, type BrassEjection, type ShotRole } from './fx/effects';
import { bindings, Input, isTyping } from './input';
import { Connection, defaultServerUrl, privateRoomUrl, type WelcomeMessage } from './net/connection';
import { loadMapPictures, MapRenderer } from './render/mapRender';
import { BaboVisual, prepareSkins, skinReady } from './render/baboRenderer';
import { FlagRenderer } from './render/flagRenderer';
import { ProjectileRenderer } from './render/projectileRenderer';
import { Flats } from './render/flats';
import { ownMaterial } from './render/parts';
import { gunPort } from './render/guns';
import { crateWear, propShape } from './render/props';
import { gameSounds } from './sounds';
import { barShare, dangerOf } from './danger';
import { desktop } from './desktop';
import { openFeedback } from './feedback';
import type { OrbPictureFn } from './hud/hudArt';
import { HudLayer, type CampaignHud, type HudFrame } from './hud/hudLayer';
import { weaponInfo } from './hud/weaponInfo';
import type { RoomView } from './hud/weaponPicker';
import { WavesRun, type DemoFinale, type WavesEnd } from './wavesRun';
import { PHOENIX, cardDef, type CardID } from './wavesCards';
import { enemyLooks } from './wavesFoes';
import { rehearse } from './rehearsal';
import { FINAL, POWERS, WAVES, bossKind, coreBossWave, type PermKind, type PowerKind } from './waves';
import type { CheckpointBuild, Levels, UpgradeID } from './wavesProgress';
import type { Ascension } from './ascension';
import { wavesPower } from './wavesPower';
import { VES, VesuviusRun, type VesuviusEnd } from './vesuviusRun';
import { VESUVIUS_LIVES, type ForgeLevels } from './vesuviusProgress';
import { reportVesuviusRun } from './vesuviusReport';
import { endWavesRun, keepWavesRun, newRunId, reportWavesRun } from './wavesReport';
import { PvpTutorial, WavesTutorial, type Tutorial, type TutorialCard, type TutorialHost, type TutorialKind } from './tutorial';
import { ViewOverlay, scopeAlpha } from './ui/viewOverlay';
import { AimLine } from './ui/aimLine';
import { STAGE_H, VIEW_ASPECT, fitView, type ViewRect } from './view';
import { modeName, modeOfGameType, teamName } from './modes';
import { track } from './analytics';
import { t, type Key } from '../i18n';

const Z_AXIS = new Vec3(0, 0, 1);
/**
 * The Horde energy sound (the life pack's, sped up: Erick, 15/11/2026): `rate` its speed, a semitone up each pickup in a row,
 * up to `top`; back down after `reset` s; `big` the speed for a big one (a boss's, merged ones); at most `most` a second.
 */
// (20/11/2026, Erick: irritating; softer and lower: slower and lower-pitched, a smaller climb, its highs cut, fewer a
// second, quieter: rate 1.8, top 7, most 25 and volume 170 before)
const ENERGY_RUN = { rate: 1.4, big: 1.1, top: 4, reset: 0.6, most: 14, volume: 95, lowpass: 2600 };

export interface ClientGameOptions {
  playerName: string;
  skin: SkinInfo;
  /** The Survival crown the player wears (online: asked of the server, which checks the account's record). */
  crown?: CrownTier | null;
  /** The Orb type's gear (testers, offline only for now). */
  orbType?: OrbType | null;
  /** Game mode: the room joined online, the rules offline. */
  mode: RoomMode;
  /** Called when the game ends (menu, disconnect); `reason` explains an unexpected end. */
  onQuit?: (reason?: string) => void;
  /** The Esc menu opened or closed (the page shows its sound button meanwhile). */
  onMenuVisibility?: (visible: boolean) => void;
  /** M key: music on/off. */
  onToggleMusic?: () => void;
  /** Draws a player's orb for the HUD (the start screen's OrbStudio). */
  orbPicture?: OrbPictureFn;
  // --- offline only
  mapName?: string;
  botCount?: number;
  botSkill?: number;
  /** Maps played in rotation after the first one. */
  mapRotation?: string[];
  // --- online only
  serverUrl?: string;
  /** The signed-in player's session (Supabase access token): the server checks it (also on a waves run's report). */
  authToken?: string;
  /** The most kills we made in one online match of this mode, before this game (records.ts, account). */
  bestKills?: number;
  /** A private room (its code; key: we made it, so we are its host). Its matches set no record. */
  privateRoom?: { code: string; key?: string };
  // --- campaign (offline)
  /** A campaign level: Team Deathmatch alone against the bots, nobody respawns (src/client/campaign.ts). */
  campaign?: CampaignLevel;
  /** A campaign level won (the account keeps it too); `signedIn`: else the end (a campaign level, a waves run) says how to keep the progress. */
  onCampaignWin?: (level: CampaignLevel, seconds: number) => void;
  signedIn?: boolean;
  /** The end of a campaign level: what the player chose (next level, again, back to the menu). */
  onCampaignAction?: (action: 'next' | 'retry' | 'menu', level: CampaignLevel) => void;
  /** Debug: the mouse wheel zooms the view in and out (offline modes only; the accounts allowed). */
  debugZoom?: boolean;
  /** Debug: the original movement and recoil (CLASSIC_HANDLING), to compare with today's (offline modes only; the accounts allowed). */
  classicHandling?: boolean;
  /** Debug: the testers' new simulation (src/client/nextSim.ts, src/sim/hooks.ts), offline modes only. */
  nextSim?: NextSim | null;
  /**
   * The waves mode (offline, src/client/waves.ts) instead of a training match: the wave to begin on,
   * the weapon to spawn with, the Workshop's levels (src/client/wavesProgress.ts).
   */
  /** `horde`: the Horde (src/client/horde.ts), the waves with smaller enemies, energy and levels, its own Workshop's `levels`. */
  waves?: { startWave: number; startWeapon: number; levels: Levels; horde?: boolean; ascension?: Ascension };
  /** The end of a waves run: what the player chose (again, the Workshop, or back to the menu). */
  onWavesAction?: (action: 'retry' | 'shop' | 'menu' | 'signin') => void;
  /** A waves run ended (or was left): the account keeps the best one and the Cores. */
  onWavesEnd?: (end: WavesEnd) => void;
  /** The waves: a checkpoint beaten, its build saved (the account's copy). */
  onWavesBuild?: (wave: number, build: CheckpointBuild) => void;
  /** The end of a waves run: open the skins' chest (src/menu/chest.ts); resolves when its window closes. */
  onChest?: OpenChest;
  /** The Vesuvius (offline, src/client/vesuviusRun.ts) on its map: the Forge's levels, the weapon to go in with. */
  vesuvius?: { levels: ForgeLevels; weapon: number; level: number };
  /** The end of a Vesuvius run: what the player chose (again, the Forge, or back to the menu). */
  onVesuviusAction?: (action: 'retry' | 'forge' | 'menu') => void;
  /** A Vesuvius run ended (or was left): the account keeps the Obsidian, the best time. */
  onVesuviusEnd?: (end: VesuviusEnd) => void;
  /**
   * The testers' tools on the waves' Esc screen (the DEBUG_USER_IDS accounts): any card at any level, any
   * wave. A run they changed counts for nothing.
   */
  testTools?: boolean;
  /**
   * A tutorial (src/client/tutorial.ts) instead of a match: the waves' (with `waves`, on their map) or the shooting
   * range's (Deathmatch, RANGE_MAP). Nothing hurts the player, nothing counts.
   */
  tutorial?: TutorialKind;
  /** The tutorial's end card: play for real, or back to the menu. */
  onTutorialAction?: (action: 'play' | 'menu') => void;
  /** The tutorial's last lesson was done. */
  onTutorialDone?: () => void;
}

/** The demo's finale (ClientGame.startFinale), in real seconds: the slow motion, the camera, the chain, the player, the end. */
/** Wave 50's Core showing up (ClientGame.startCoreIntro), in real seconds. */
const CORE_INTRO = { slow: 0.05, slowIn: 0.35, camIn: 1.4, text: 0.7, back: 4.2, end: 5.4, zoom: 1.3, clock: 3.9, shake: 0.045, muffle: 0.85, beep: 1 };
/** The NUCLEAR ALERT's last seconds (FINAL): the nuke's siren every second from `from` seconds left, every half a second from `fast`. */
const NUKE_ALARM = { from: 20, fast: 10 };

const FINALE = { slow: 0.22, slowIn: 0.5, zoom: 0.6, zoomIn: 1.8, chainFrom: 0.7, chainTo: 2.6, player: 3, banner: 3.5, end: 8, booms: [0.15, 0.9] };
/** Wave 50's Core falling (DemoFinale.scene 'boss'): the same slow motion, shorter, the camera a little closer, the HUD on. */
const BOSS_SCENE = { slow: 0.2, slowIn: 0.3, zoom: 0.8, zoomIn: 1.2, chainFrom: 0.9, chainTo: 2.8, player: Infinity, banner: Infinity, end: 4.2, booms: [0.1, 0.8] };

/** What the match's first picture shows, brought under the loading screen: the floor came in black, and our Orb bare. (3 s at most: a picture that hangs never holds a match.) */
const firstSight = (map: GameMap, skin: SkinInfo): Promise<unknown> =>
  Promise.race([Promise.all([loadMapPictures(map), skinReady(skin)]), new Promise((done) => setTimeout(done, 3000))]);

export class ClientGame {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new SeenScene();
  private readonly cam = new GameCamera();
  private readonly input: Input;
  private readonly hud: HudLayer;
  private readonly overlay: ViewOverlay;
  private readonly aim: AimLine;
  private readonly effects: Effects;
  private readonly projectileRenderer: ProjectileRenderer;
  private readonly flats: Flats;
  private readonly flagRenderer: FlagRenderer;
  private readonly opts: ClientGameOptions;
  private readonly sounds = gameSounds();
  /** The Horde's energy sound: how far its pitch climbed in this run of pickups (ENERGY_RUN), and when it last played. */
  private energyRun = { step: 0, at: -1e9 };
  private game!: Game;
  private mapRenderer: MapRenderer | null = null;
  private me!: Player;
  private bots: BotController[] = [];
  private babos = new Map<number, BaboVisual>();
  private flameTimers = new Map<number, number>();
  private acc = 0;
  private lastTime = 0;
  private running = false;
  private rafId = 0;
  private mouseWorld = new Vec3();
  private requireFreshPress = true;
  private mapIndex = 0;
  private loadingMap = false;
  private resizeObserver: ResizeObserver;
  /** Part of the canvas the 3D view uses, in CSS pixels: VIEW_ASPECT, centred with black bars. */
  private view: ViewRect = { x: 0, y: 0, w: 1, h: 1 };
  // --- online
  private conn: Connection | null = null;
  private sendCounter = 0;
  private spawnRequestTime = 0;
  private chat = { active: false, text: '' };
  private svBackup: typeof sv | null = null;
  /** The handling before the debug's original one (opts.classicHandling), put back on leaving. */
  private handlingBackup: typeof HANDLING | null = null;
  private pendingMap: string | null = null;
  /** The private room we play in (online), null in a public one. */
  private room: NetRoom | null = null;
  /** Hits our shots made on our screen, per victim (time), waiting for the server's 'hit'. */
  private predictedHits = new Map<number, number[]>();
  /**
   * Our rockets, grenades and molotovs fly on our screen from the click (Game.predictProjectile);
   * each is paired with the server's copy when it arrives, which then stays hidden.
   */
  private predictedLaunches: { type: number; ghost: Projectile; at: number; serverID: number }[] = [];
  /** Blasts (radius) and molotov crashes (-1) our predicted projectiles showed: the server's repeat is skipped. */
  private predictedBlasts: { position: Vec3; radius: number; at: number }[] = [];

  private constructor(container: HTMLElement, opts: ClientGameOptions, online: boolean) {
    this.container = container;
    this.opts = opts;
    this.renderer = createRenderer();
    this.renderer.setClearColor(0x000000, 1);
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.cursor = 'none';
    this.input = new Input(this.renderer.domElement);
    addGameLights(this.scene);
    this.effects = new Effects(this.scene, { showCasing: true, showGroundMark: true });
    this.effects.setCasing(propShape('casing'), ownMaterial());
    this.flats = new Flats(this.scene, this.effects.textures);
    this.projectileRenderer = new ProjectileRenderer(this.scene);
    this.flagRenderer = new FlagRenderer(this.scene);
    this.overlay = new ViewOverlay(this.renderer.domElement, VIEW_ASPECT);
    this.aim = new AimLine(this.scene);
    this.hud = new HudLayer(container, { orbPicture: opts.orbPicture, online });
    // The banner of the death screen and the Esc menu loads now (the campaign has its own, at its end)
    if (!opts.campaign) this.hud.preloadSideAd();

    const menu = this.hud.picker;
    menu.serverName = online ? '' : t('pick.offline');
    menu.onWeaponSelect = (choice) => {
      this.me.nextSpawnWeapon = choice.primary;
      this.me.nextMeleeWeapon = choice.secondary;
      track('weapon_select', { primary: weaponDefs[choice.primary]?.name ?? String(choice.primary), secondary: weaponDefs[choice.secondary]?.name ?? String(choice.secondary), mode: this.opts.mode, online: this.online });
    };
    menu.onTeamSelect = (team) => this.selectTeam(team);
    this.hud.onVote = (i) => this.castVote(i);
    menu.onVisibilityChange = (visible) => {
      if (!visible) {
        // The mouse is captured again by the first click in the arena, not by the click that closed
        // the menu: the browser puts the cursor back where the capture started when Escape frees it,
        // and that was the "back to the game" button.
        this.requireFreshPress = true;
      } else {
        this.closeChat();
        this.input.exitPointerLock();
      }
      this.opts.onMenuVisibility?.(visible);
    };
    menu.onQuit = () => this.quit();
    menu.room = () => this.roomView();
    menu.onRoomAction = (a, extra) => this.conn?.send({ t: 'host', a, ...extra });
    // Pressing Escape while the mouse is captured releases it: open the menu like k_menuAccess. Not when the
    // game itself lets the mouse go (the waves' cards after a boss, a tutorial's card: only the cards show)
    const freeMouse = () => !!this.camp?.over || !!this.waves?.over || !!this.waves?.choosing || !!this.waves?.awaitingChoice || !!this.vesuvius?.over || !!this.tutorial?.waiting;
    this.input.onPointerLockChange = (locked) => {
      if (!locked && this.running && !menu.visible && !freeMouse()) menu.show();
    };
    // Capture the mouse on a click in the arena (also after the menu closes, see onVisibilityChange)
    const capture = () => {
      if (this.running && !menu.visible && !this.input.locked && !freeMouse()) this.input.requestPointerLock();
    };
    this.renderer.domElement.addEventListener('mousedown', capture, { signal: this.input.signal });
    window.addEventListener('keydown', this.onChatKey, true);
    // Leaving the window (minimized, Alt+Tab; on the site another tab): the sound fades and the run pauses (onAway)
    window.addEventListener('blur', this.onAway);
    window.addEventListener('focus', this.onAway);
    document.addEventListener('visibilitychange', this.onAway);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  /** Offline game against bots. */
  static async create(container: HTMLElement, opts: ClientGameOptions, onProgress?: (text: string) => void): Promise<ClientGame> {
    onProgress?.(t('loading.assets'));
    await preloadAssets((d, total) => onProgress?.(t('loading.assetsN', { d, t: total })));
    onProgress?.(t('loading.map'));
    const name = opts.mapName ?? 'DM-Arena';
    const map = await loadMap(name);
    const cg = new ClientGame(container, opts, false);
    await Promise.all([cg.hud.ready, firstSight(map, opts.skin)]);
    cg.startOffline(map);
    return cg;
  }

  /** Online game on the server this page comes from (or `opts.serverUrl`). */
  static async createOnline(container: HTMLElement, opts: ClientGameOptions, onProgress?: (text: string) => void): Promise<ClientGame> {
    onProgress?.(t('loading.assets'));
    await preloadAssets((d, total) => onProgress?.(t('loading.assetsN', { d, t: total })));
    onProgress?.(t('loading.connecting'));
    const url = opts.privateRoom ? privateRoomUrl(opts.privateRoom.code) : (opts.serverUrl ?? defaultServerUrl(opts.mode));
    const { conn, welcome } = await Connection.open(url, opts.playerName, opts.skin, opts.authToken, opts.privateRoom?.key, opts.crown ?? null);
    try {
      onProgress?.(t('loading.mapName', { map: welcome.map }));
      const map = await loadMap(welcome.map);
      const cg = new ClientGame(container, opts, true);
      await Promise.all([cg.hud.ready, firstSight(map, opts.skin)]);
      cg.startOnline(map, conn, welcome);
      return cg;
    } catch (e) {
      conn.close();
      throw e;
    }
  }

  get online(): boolean {
    return this.conn !== null;
  }

  // ---------------------------------------------------------------- setup

  private startOffline(map: GameMap): void {
    // The testers' new simulation runs this match (src/sim/hooks.ts), shown by a tag over the view
    if (this.opts.nextSim) {
      useNextSim(this.opts.nextSim);
    }
    if (this.opts.classicHandling) {
      this.handlingBackup = { ...HANDLING };
      Object.assign(HANDLING, CLASSIC_HANDLING);
    }
    if (this.opts.campaign) {
      this.startCampaign(map, this.opts.campaign);
      return;
    }
    if (this.opts.tutorial === 'pvp') {
      this.startRange(map);
      return;
    }
    if (this.opts.waves) {
      this.startWaves(map, this.opts.waves);
      return;
    }
    if (this.opts.vesuvius) {
      this.startVesuvius(map, this.opts.vesuvius);
      return;
    }
    this.game = new Game(map, { gameType: ROOM_GAME_TYPE[this.opts.mode], onMapChangeRequest: () => void this.nextMap(), pace: NORMAL_PACE });
    this.me = this.game.addPlayer(this.opts.playerName || 'Orb')!;
    this.me.skin = this.opts.skin;
    this.me.crown = this.opts.crown ?? null;
    this.me.orbType = this.opts.orbType ?? null;
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < (this.opts.botCount ?? 0); i++) {
      const p = this.game.addPlayer(names[i % names.length], true);
      if (!p) break;
      p.skin = randomSkin();
      this.bots.push(new BotController(p, this.opts.botSkill ?? 0.5));
    }
    this.onMapLoaded(map);
    this.beginLoop();
  }

  // ---------------------------------------------------------------- campaign

  // ---------------------------------------------------------------- waves

  /** A run of the waves mode, or null. */
  private waves: WavesRun | null = null;
  /** The waves' Blast card: when its last light blasts were drawn (a few a second at most). */
  private blastTimes: number[] = [];

  /**
   * The waves mode: Team Deathmatch with us alone on blue (three lives and the SMG, more with the
   * Workshop) against the waves of bots on red; no score or time limit, no team balance. WavesRun
   * does the rest.
   */
  private startWaves(map: GameMap, setup: NonNullable<ClientGameOptions['waves']>): void {
    this.svBackup = { ...sv };
    sv.sv_scoreLimit = 0;
    sv.sv_winLimit = 0;
    sv.sv_gameTimeLimit = 0;
    sv.sv_autoBalance = false;
    // Back in the fight by itself after the death countdown: waiting dead can't stall the run (the
    // wave clocks stop meanwhile, and whoever stays still is hunted down and loses the lives)
    sv.sv_forceRespawn = true;
    sv.sv_timeToSpawn = WAVES.respawnSeconds;
    this.game = new Game(map, { gameType: GAME_TYPE_TDM, onMapChangeRequest: () => {}, maxPlayers: WAVES.maxOrbs });
    this.me = this.game.addPlayer(this.opts.playerName || 'Orb')!;
    this.me.skin = this.opts.skin;
    this.me.crown = this.opts.crown ?? null;
    this.me.orbType = this.opts.orbType ?? null;
    this.me.teamID = PLAYER_TEAM_BLUE;
    // (the Ascension's "one life": died, it's over)
    this.me.lives = setup.ascension?.oneLife && !setup.horde ? 1 : WAVES.lives + setup.levels.lives;
    // (nothing hurts the player in the tutorial)
    this.me.damageScale = this.opts.tutorial ? 0 : WAVES.playerDamage;
    this.me.nextSpawnWeapon = setup.startWeapon;
    this.me.nextMeleeWeapon = WEAPON_KNIVES;
    prepareSkins([this.me.displaySkin, ...enemyLooks()], (tex) => {
      if (!this.renderer.getContext().isContextLost()) this.renderer.initTexture(tex);
    });
    const banner = (c1: string, c2: string) => ({ c1, c2, glow: `${c2}77` });
    this.waves = new WavesRun({
      game: this.game,
      me: this.me,
      bots: this.bots,
      scene: this.scene,
      names: [...BOT_NAMES].sort(() => Math.random() - 0.5),
      bossName: (kind) => (kind === 'tower' ? t('final.tower') : kind === 'core' ? t('final.coreName') : t(`boss.${kind}` as const)),
      // The end of the Waves (FINAL): the Core wakes up; the bomb drops on the player
      onFinal: (what, at) => {
        if (what === 'intro') return this.startCoreIntro(at);
        if (what === 'core') {
          this.hud.announceText(t('final.coreUp'), t('final.coreUpSub'), banner('#ffe0c0', '#ff5a14'), 2.8);
          audio.play(this.sounds.siren, 220);
          this.cam.viewShake = Math.max(this.cam.viewShake, 0.8);
          return;
        }
        const up = new Vec3(0, 0, 1);
        this.effects.spawnExplosion(at, up, 7);
        this.effects.spawnExplosion(at.add(new Vec3(1.5, 0.5, 0)), up, 4);
        this.effects.spawnExplosion(at.add(new Vec3(-1.2, -0.8, 0)), up, 4);
        this.hud.nukeFlash();
        audio.play(this.sounds.weapon[WEAPON_BAZOOKA], 255);
        this.cam.viewShake = 2.5;
      },
      onBossLaunch: (position) => audio.play3D(this.sounds.weapon[WEAPON_BAZOOKA], 8, position, 200),
      onBossBeam: (position) => audio.play3D(this.sounds.weapon[WEAPON_PHOTON_RIFLE], 10, position, 255),
      onEnergy: (value) => this.energySound(value),
      randomSkin,
      onWave: (spec) => {
        // The server notes when each wave starts (its check of the run's end)
        if (this.wavesRunId) {
          reportWavesRun({ phase: 'wave', id: this.wavesRunId, wave: spec.n });
          // (and the end so far kept, for a crash or the program closed: next time it goes to the server)
          keepWavesRun(this.wavesEndReport('closed'));
        }
        if (this.waves?.finalOn && spec.n !== FINAL.wave) {
          // (wave 50's Core: its own scene, startCoreIntro, when it shows up)
        } else if (this.waves?.finalOn) this.hud.announceText(t('final.alarm'), t('final.startSub'), banner('#ffd0d0', '#d81f3f'), 3.4);
        else this.hud.announceText(t('waves.wave', { n: spec.n }), spec.boss ? (coreBossWave(spec.n) ? t('final.coreUpSub') : t(`boss.${bossKind(spec.n)}.hint` as const)) : t('waves.start'), spec.boss ? banner('#ffd0d0', '#d81f3f') : banner('#ffe2b8', '#ff8a1c'), 2.4);
        audio.play(this.sounds.siren, 200);
      },
      onCleared: (n) => {
        this.hud.announceText(t('waves.cleared', { n }), t('waves.breakHint'), banner('#c8ffd4', '#2fd35c'), 2.6);
      },
      onPower: (kind: PowerKind, weaponID?: number) => {
        const sub =
          kind === 'weapon' && weaponID !== undefined
            ? t('power.weapon.sub', { weapon: weaponInfo(weaponID).name })
            : kind === 'extraLife' && this.waves?.livesFull
              ? t('power.extraLife.max', { n: WAVES.maxLives })
              : t(`power.${kind}.sub` as const);
        this.hud.announceText(t(`power.${kind}` as const), sub, banner('#ffffff', POWERS[kind].color), 1.6);
        audio.play(kind === 'life' || kind === 'extraLife' ? this.sounds.lifePack : this.sounds.equip, 255);
        this.tutorial?.onPower(kind);
      },
      onWeaponDrop: (weaponID) => {
        this.hud.announceText(weaponInfo(weaponID).name, t('waves.weaponDrop'), banner('#ffffff', POWERS.weapon.color), 2);
        audio.play(this.sounds.equip, 200);
      },
      onBomb: (position) => this.effects.spawnExplosion(position, new Vec3(0, 0, 1), 4),
      onDemoFinale: (finale) => this.startFinale(finale),
      // The Waves won: go on into the endless waves, or end the run here (the victory counts either way)
      onVictory: () => {
        this.input.exitPointerLock();
        this.renderer.domElement.style.cursor = 'auto';
        const w = this.waves;
        if (!w) return;
        this.hud.showVictoryChoice({ wave: w.waveNumber, kills: this.me.kills }, (endless) => {
          if (!endless) return w.finishWon();
          this.me.hurtOnlyBy = null;
          w.goEndless();
          this.renderer.domElement.style.cursor = 'none';
          this.input.requestPointerLock();
        });
      },
      onCheckpointBuild: (wave, build) => this.opts.onWavesBuild?.(wave, build),
      onScreen: (position) => {
        const v = this.cam.project(position, 1, 1);
        return v.visible && v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1;
      },
      onCards: (offer, afterWave, levelUp, crate) => {
        // The cards in the middle of the screen, with the system's cursor (and a banner under them)
        this.input.exitPointerLock();
        this.renderer.domElement.style.cursor = 'auto';
        audio.play(this.sounds.equip, 255);
        this.hud.showCards(
          offer.map(({ id, up }) => ({ id, up, level: this.waves?.cardLevel(id) ?? 0 })),
          (i) => {
            this.hud.hideCards();
            // The pick may bring the next offer (the boss's and wave 15's at once)
            this.waves?.pick(i);
            if (this.waves?.choosing) return;
            this.renderer.domElement.style.cursor = 'none';
            this.input.requestPointerLock();
          },
          afterWave,
          // The Workshop's Reroll cards (none bought: no button)
          this.waves && this.waves.rerollsBought > 0 ? { left: this.waves.rerollsLeft, onReroll: () => void this.waves?.reroll() } : undefined,
          levelUp,
          crate,
        );
      },
      onKillBlast: (position, radius) => {
        // Drawn light, and at most a few a second (the damage is always there)
        const now = performance.now();
        this.blastTimes = this.blastTimes.filter((t) => now - t < 1000);
        if (this.blastTimes.length >= 6) return;
        this.blastTimes.push(now);
        this.effects.spawnBlastLight(position, radius);
      },
      allyName: t('waves.allyName'),
      undeadName: t('waves.undeadName'),
      onSilver: (p1, p2) => {
        this.effects.spawnSilverTrail(p1, p2);
        audio.play3D(this.sounds.weapon[WEAPON_SNIPER], 5, p1, 255);
      },
      onReflect: () => audio.play3D(this.sounds.weapon[WEAPON_SHIELD], 5, this.me.currentCF.position, 255),
      onRise: (position, gone) => this.effects.spawnRisePuff(position, gone),
      // (no sound: the equip one it used sounded like taking a weapon, and the game has no whoosh; Erick, 05/11/2026)
      onDash: () => {},
      onShock: (position) => {
        this.effects.spawnExplosion(position, new Vec3(0, 0, 1), 3);
        this.cam.viewShake = Math.max(this.cam.viewShake, 0.8);
      },
      onPhoenix: () => {
        this.hud.rebirth(t('waves.phoenix'), t('waves.phoenixSub', { n: PHOENIX.waves }));
        this.cam.viewShake = Math.max(this.cam.viewShake, 0.6);
        audio.play(this.sounds.weapon[WEAPON_SHIELD], 255);
        audio.play(this.sounds.lifePack, 255);
      },
      // (its own colour and word: he lost a life and is back, where the Phoenix kept him from losing one)
      onRebirth: (position) => {
        this.hud.rebirth(t('up.rebirth'), t('waves.rebirthSub'), 'fury');
        this.effects.spawnExplosion(position, new Vec3(0, 0, 1), 2.5);
        audio.play(this.sounds.weapon[WEAPON_SHIELD], 255);
      },
      onOrbital: (position) => audio.play3D(this.sounds.weapon[WEAPON_PHOTON_RIFLE], 8, position, 255),
      // The mythic cards of 13/12/2026: the Supernova's blast, Chronos's stopped time (the view drained of colour), the Avatar
      onMythic: (kind, position, on) => {
        const up = new Vec3(0, 0, 1);
        if (kind === 'supernova') {
          this.effects.spawnExplosion(position, up, 8, true);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            this.effects.spawnExplosion(position.add(new Vec3(Math.cos(a) * 3, Math.sin(a) * 3, 0)), up, 4, true);
          }
          this.hud.nukeFlash(true, 'nova');
          this.cam.viewShake = Math.max(this.cam.viewShake, 1.6);
          audio.play(this.sounds.weapon[WEAPON_NUCLEAR], 255, false, 'clear');
          return;
        }
        if (kind === 'chronos') {
          this.renderer.domElement.style.filter = on ? 'saturate(0.2) contrast(1.08) brightness(0.95)' : '';
          audio.play(this.sounds.weapon[WEAPON_SHIELD], 255);
          return;
        }
        if (on) {
          this.effects.spawnExplosion(position, up, 2);
          audio.play(this.sounds.weapon[WEAPON_SHIELD], 255);
        }
      },
      onCardPicked: (pick) => {
        if (this.wavesRunId) reportWavesRun({ phase: 'card', id: this.wavesRunId, ...pick });
      },
      onBlackHole: (position) => audio.play3D(this.sounds.weapon[WEAPON_SHIELD], 8, position, 255),
      onFrostNova: (position) => audio.play3D(this.sounds.weapon[WEAPON_SHIELD], 8, position, 230),
      // The Horde's own cards (src/client/hordeArms.ts): their shots in the cards' gold, a quiet sound at most a few a second
      onArmsShot: (p1, p2) => {
        const dir = p2.sub(p1);
        const normal = dir.lengthSq() > 1e-6 ? dir.normalizeIn().mul(-1) : new Vec3(0, 0, 1);
        this.effects.spawnImpact(p1, p2, normal, WEAPON_SMG, 0.6, 'me', true);
        if (audio.ready('armsShot', 1 / 12)) audio.play3D(this.sounds.weapon[WEAPON_SMG], 4, p1, 90, false, 'sfx', 0.08);
      },
      onArmsRockets: (position) => audio.play3D(this.sounds.weapon[WEAPON_BAZOOKA], 6, position, 150),
      onArmsBolt: (position) => audio.play3D(this.sounds.weapon[WEAPON_PHOTON_RIFLE], 8, position, 200),
      // The waves between the bosses (src/client/wavesEvents.ts): a modifier, a mini-boss, a challenge begins, is done or lost
      onWaveEvent: (key, params) => {
        const look = key === 'goal.pod' || key === 'pod.done' ? banner('#dcfbff', '#16c8ea') : key === 'thief' ? banner('#e3f2ff', '#3f9bff') : key === 'goal.done' ? banner('#fff4c8', '#ffc21a') : key === 'pod.low' || key === 'pod.fail' ? banner('#ffd9d4', '#ff3a2c') : key === 'goal.fail' || key === 'thief.gone' ? banner('#e8e8ee', '#8890a8') : key.startsWith('goal.') ? banner('#fff4c8', '#ffb000') : banner('#ffd8c8', '#ff5a2e');
        this.hud.announceText(t(`wev.${key}` as Key), t(`wev.${key}.sub` as Key, params) + (params?.loot ? ` · ${t(`power.${params.loot}` as Key)}` : ''), look, key === 'mini' || key.startsWith('mod.') ? 2.6 : 2.2, undefined,
          // (the tech crate's: how it ended, or about to, outdates what was said of it)
          key === 'goal.pod' || key.startsWith('pod.') ? { topic: 'pod', outdates: key !== 'goal.pod' && key !== 'pod.hit' } : undefined);
        if (key === 'goal.done' || key === 'pod.done') audio.play(this.sounds.lifePack, 220);
        if (key === 'pod.hit' || key === 'pod.low') audio.play(this.sounds.alert, 160);
      },
      onCrateReward: (tier, what) => {
        // (the metal crate's choice of cards says it itself)
        if (tier === 4) return void audio.play(this.sounds.lifePack, 200);
        const look = tier === 2 ? banner('#f4e3ff', '#b05cff') : banner('#e3f2ff', '#3f9bff');
        // (an epic card offer says it itself)
        if (what !== 'cards') this.hud.announceText(t(tier === 2 ? 'horde.crateEpic' : 'horde.crateRare'), t(what === 'perms' ? 'horde.cratePerms' : 'horde.crateEnergy'), look, 2);
        audio.play(this.sounds.lifePack, 200);
      },
      onEnd: (end) => this.endWaves(end),
      ...setup,
      tutorial: this.opts.tutorial === 'waves',
    });
    this.onMapLoaded(map);
    this.beginLoop();
    // We start right away, no weapon menu; Esc is a pause screen (always the same weapons)
    this.hud.picker.pauseOnly = true;
    // (the demo's feedback box from the pause, with the wave: src/client/feedback.ts)
    this.hud.picker.onFeedback = () => openFeedback('pause', this.waves?.waveNumber ?? 0);
    // The testers' tools beside it (the cards, the wave)
    const run = this.waves;
    this.hud.picker.tools = this.opts.testTools && !this.opts.tutorial
      ? {
          wave: () => run.waveNumber,
          goToWave: (n, clear) => run.goToWave(n, clear),
          cards: () => run.cardLevels().map((c) => ({ ...c, name: t(`card.${c.id}`), tone: cardDef(c.id).rarity })),
          setCard: (id, level) => run.setCard(id as CardID, level),
          perms: () => run.permLevels().map((p) => ({ ...p, name: t(`power.${p.id}`) })),
          setPerm: (id, level) => run.setPerm(id as PermKind, level),
          powers: () =>
            (Object.keys(POWERS) as PowerKind[]).filter((k) => !POWERS[k].perm).map((k) => ({ id: k, name: t(`power.${k}`), color: POWERS[k].color })),
          takePower: (id) => run.testPower(id as PowerKind),
          levels: () => run.workshopLevels().map((u) => ({ ...u, name: t(`up.${u.id}`) })),
          setLevel: (id, level) => run.setWorkshopLevel(id as UpgradeID, level),
        }
      : null;
    this.hud.picker.hide();
    this.game.requestSpawn(this.me);
    if (this.opts.tutorial === 'waves') {
      this.startTutorial(new WavesTutorial(this.tutorialHost()));
      return;
    }
    // The banner of the end panel loads now
    this.hud.preloadCampaignAd();
  }

  // ---------------------------------------------------------------- the Vesuvius

  /** A Vesuvius run, or null. */
  private vesuvius: VesuviusRun | null = null;
  /** The run told to the server (src/client/vesuviusReport.ts), signed in only: its id ('' : none, or its end sent). */
  private vesuviusRunId = '';

  /**
   * The Vesuvius: Team Deathmatch with us alone on blue (the Forge's lives, its weapon) against the volcano in the
   * middle and the enemies from the edges on red; no score or time limit, no team balance. VesuviusRun does the rest.
   */
  private startVesuvius(map: GameMap, setup: NonNullable<ClientGameOptions['vesuvius']>): void {
    this.svBackup = { ...sv };
    sv.sv_scoreLimit = 0;
    sv.sv_winLimit = 0;
    sv.sv_gameTimeLimit = 0;
    sv.sv_autoBalance = false;
    sv.sv_forceRespawn = true;
    sv.sv_timeToSpawn = VES.respawn;
    this.game = new Game(map, { gameType: GAME_TYPE_TDM, onMapChangeRequest: () => {}, maxPlayers: 64 });
    this.me = this.game.addPlayer(this.opts.playerName || 'Orb')!;
    this.me.skin = this.opts.skin;
    this.me.crown = this.opts.crown ?? null;
    this.me.orbType = this.opts.orbType ?? null;
    this.me.teamID = PLAYER_TEAM_BLUE;
    this.me.lives = VESUVIUS_LIVES + setup.levels.lives;
    this.me.damageScale = VES.playerDamage;
    this.me.nextSpawnWeapon = setup.weapon;
    this.me.nextMeleeWeapon = WEAPON_KNIVES;
    const banner = (c1: string, c2: string) => ({ c1, c2, glow: `${c2}77` });
    this.vesuvius = new VesuviusRun({
      level: setup.level,
      game: this.game,
      me: this.me,
      bots: this.bots,
      scene: this.scene,
      names: [...BOT_NAMES].sort(() => Math.random() - 0.5),
      bossName: t('vesuvius.name'),
      randomSkin,
      levels: setup.levels,
      weapon: setup.weapon,
      onPhase: (phase) => {
        // The server notes when each phase begins (its check of a win)
        if (this.vesuviusRunId) reportVesuviusRun({ phase: 'phase', id: this.vesuviusRunId, n: phase });
        this.hud.announceText(t('vesuvius.phase', { n: phase }), t(phase === 2 ? 'vesuvius.phase2' : 'vesuvius.phase3'), banner('#ffd9b0', '#ff5a14'), 3);
        audio.play(this.sounds.siren, 220);
        this.cam.viewShake = Math.max(this.cam.viewShake, 1.2);
      },
      onWin: (position) => {
        this.effects.spawnExplosion(position, new Vec3(0, 0, 1), 4);
        this.cam.viewShake = Math.max(this.cam.viewShake, 1.5);
        this.hud.announceText(t('vesuvius.won'), t('vesuvius.wonSub'), banner('#fff1b8', '#ffb020'), 3);
      },
      onLaunch: (position) => audio.play3D(this.sounds.weapon[WEAPON_BAZOOKA], 8, position, 200),
      onBeam: (position) => audio.play3D(this.sounds.weapon[WEAPON_PHOTON_RIFLE], 10, position, 255),
      // (no sound: the equip one it used sounded like taking a weapon, and the game has no whoosh; Erick, 05/11/2026)
      onDash: () => {},
      onPower: (kind) => {
        this.hud.announceText(t(`power.${kind}` as const), t(`power.${kind}.sub` as const), banner('#ffffff', POWERS[kind].color), 1.6);
        audio.play(kind === 'life' ? this.sounds.lifePack : this.sounds.equip, 255);
      },
      onClosed: (end) => this.reportVesuviusEnd('closed', end),
      onEnd: (end) => this.endVesuvius(end),
    });
    this.onMapLoaded(map);
    this.beginLoop();
    // No weapon menu: Esc is a pause screen (the same weapon at every spawn)
    this.hud.picker.pauseOnly = true;
    this.hud.picker.tools = null;
    this.hud.picker.hide();
    this.game.requestSpawn(this.me);
    // The banner of the end panel loads now
    this.hud.preloadCampaignAd();
  }

  /**
   * The run's end told to the server (a win is checked there before it reaches the ranking; every run goes to the admin
   * page's numbers): won or died (`end`, the run's own numbers), left by the menu, or the tab closing. Once.
   */
  private reportVesuviusEnd(result: 'died' | 'quit' | 'closed', end: VesuviusEnd | null): void {
    if (!this.vesuviusRunId) return;
    const won = !!end?.won;
    reportVesuviusRun({
      phase: 'end',
      id: this.vesuviusRunId,
      won,
      result: won ? 'won' : result,
      reached: end?.phase ?? this.vesuvius?.phaseNumber ?? 1,
      share: end?.share ?? 0,
      seconds: end?.seconds ?? 0,
      deaths: end?.deaths ?? this.me.deaths,
      kills: end?.kills ?? this.me.kills,
      obsidian: end?.obsidian.total ?? 0,
      fps: this.fps(),
    });
    this.vesuviusRunId = '';
  }

  private endVesuvius(end: VesuviusEnd): void {
    this.reportVesuviusEnd('died', end);
    this.opts.onVesuviusEnd?.(end);
    this.input.exitPointerLock();
    this.renderer.domElement.style.cursor = 'auto';
    this.hud.showVesuviusEnd({ ...end, onAction: (action) => this.opts.onVesuviusAction?.(action) });
  }

  // ---------------------------------------------------------------- tutorials

  /** The tutorial being played (src/client/tutorial.ts), or null. */
  private tutorial: Tutorial | null = null;

  /**
   * The PvP tutorial's shooting range: Deathmatch with the player and the tutorial's targets, no limits. The
   * weapons lie on the floor, so Esc is a pause screen.
   */
  private startRange(map: GameMap): void {
    this.svBackup = { ...sv };
    sv.sv_scoreLimit = 0;
    sv.sv_winLimit = 0;
    sv.sv_gameTimeLimit = 0;
    // (the PvP tutorial: a normal match's pace)
    this.game = new Game(map, { gameType: GAME_TYPE_DM, onMapChangeRequest: () => {}, pace: NORMAL_PACE });
    this.me = this.game.addPlayer(this.opts.playerName || 'Orb')!;
    this.me.skin = this.opts.skin;
    this.me.crown = this.opts.crown ?? null;
    this.me.orbType = this.opts.orbType ?? null;
    // Nothing hurts the player here (the targets don't shoot; its own rockets and grenades neither)
    this.me.damageScale = 0;
    this.me.nextSpawnWeapon = WEAPON_SMG;
    this.me.nextMeleeWeapon = WEAPON_KNIVES;
    this.onMapLoaded(map);
    this.beginLoop();
    this.hud.picker.pauseOnly = true;
    this.hud.picker.hide();
    this.game.requestSpawn(this.me);
    this.startTutorial(new PvpTutorial(this.tutorialHost()));
  }

  private startTutorial(tutorial: Tutorial): void {
    this.tutorial = tutorial;
    tutorial.start();
    // Where the tutorial put the player
    this.cam.setCameraPos(this.me.currentCF.position);
  }

  private tutorialHost(): TutorialHost {
    return {
      game: this.game,
      me: this.me,
      bots: this.bots,
      waves: this.waves,
      names: [...BOT_NAMES].sort(() => Math.random() - 0.5),
      randomSkin,
      showCard: (card) => this.showTutorialCard(card),
      onGoal: () => audio.play(this.sounds.flagReturn, 200),
      onDone: () => this.opts.onTutorialDone?.(),
      snapCamera: () => this.cam.setCameraPos(this.me.currentCF.position),
    };
  }

  /** A tutorial's card in the middle of the screen: the game waits, with the system's cursor for its buttons. */
  private showTutorialCard(card: TutorialCard): void {
    this.input.exitPointerLock();
    this.renderer.domElement.style.cursor = 'auto';
    this.hud.showTutorialCard(card, (action) => {
      this.hud.hideTutorialCard();
      if (action === 'leave') this.quit();
      else if (action === 'play' || action === 'menu') this.opts.onTutorialAction?.(action);
      else {
        // 'next', 'practice': the game goes on (the click on the card isn't a shot)
        this.renderer.domElement.style.cursor = 'none';
        this.requireFreshPress = true;
        this.tutorial?.resume();
        this.input.requestPointerLock();
      }
    });
  }

  /**
   * The run's end told to the server: died (`end`, the run's own numbers), left by the menu, or the tab closing (the
   * numbers as they are). Once.
   */
  private reportWavesEnd(result: 'died' | 'quit' | 'closed', end?: WavesEnd | null): void {
    const run = this.waves;
    if (!this.wavesRunId || !run) return;
    const report = this.wavesEndReport(result, end);
    this.wavesRunId = '';
    window.removeEventListener('pagehide', this.onPageHide);
    endWavesRun(report);
  }

  private wavesEndReport(result: 'died' | 'quit' | 'closed', end?: WavesEnd | null): Parameters<typeof endWavesRun>[0] {
    const run = this.waves!;
    const now = run.soFar;
    return {
      phase: 'end',
      id: this.wavesRunId,
      wave: end?.wave ?? run.waveNumber,
      record: end?.recordWave ?? now.record,
      kills: end?.kills ?? this.me.kills,
      seconds: Math.round(end?.seconds ?? now.seconds),
      cores: end?.cores.total ?? 0,
      bosses: end?.cores.bosses ?? now.bosses,
      cards: end?.cards ?? run.cardLevels().filter((c) => c.level > 0).map((c) => ({ id: c.id, level: c.level })),
      result: end?.demo || end?.won ? 'finished' : result,
      deaths: run.deathWaves.slice(),
      best: end?.isBest ?? false,
      test: end?.test ?? run.tested,
      fps: this.fps(),
      time: end ? end.time : now.time,
      splits: end ? end.splits : now.splits,
    };
  }

  /**
   * The Horde's energy taken: the life pack's sound sped up (ENERGY_RUN), a semitone higher for each one taken in a row,
   * back down after a pause; a big one (a boss's, merged ones) slower. At most ENERGY_RUN.most a second.
   */
  private energySound(value: number): void {
    const now = performance.now();
    if (now - this.energyRun.at > ENERGY_RUN.reset * 1000) this.energyRun.step = 0;
    if (!audio.ready('energy', 1 / ENERGY_RUN.most)) return;
    this.energyRun.at = now;
    const rate = value >= 10 ? ENERGY_RUN.big : ENERGY_RUN.rate * Math.pow(2, Math.min(ENERGY_RUN.top, this.energyRun.step) / 12);
    this.energyRun.step++;
    audio.playSoft(this.sounds.lifePack, ENERGY_RUN.volume, rate, ENERGY_RUN.lowpass);
  }

  private endWaves(end: WavesEnd): void {
    this.reportWavesEnd('died', end);
    if (end.horde) track('horde_end', { wave: end.wave, level: end.horde.level, kills: end.kills, seconds: Math.round(end.seconds), new_best: end.horde.isBest, essence: end.horde.essence.total, fps: this.fps() });
    else track('waves_end', { wave: end.wave, kills: end.kills, seconds: Math.round(end.seconds), new_best: end.isBest, start_wave: end.startWave, cores: end.cores.total, fps: this.fps() });
    // A tester's run counts for nothing: the account keeps what it had
    if (!end.test) this.opts.onWavesEnd?.(end);
    // The mouse comes back for the buttons, with the system's cursor
    this.input.exitPointerLock();
    this.renderer.domElement.style.cursor = 'auto';
    // (the demo's last boss down: the demo's own summary, src/client/demo.ts)
    if (end.demo && !end.test) demoEvent('finish', 'end', end.wave);
    const { onChest } = this.opts;
    if (end.demo) this.hud.showDemoEnd({ ...end, onChest, onAction: (action) => this.opts.onWavesAction?.(action) });
    else this.hud.showWavesEnd({ ...end, skin: this.me.skin, guest: !this.opts.signedIn, onChest, onAction: (action) => this.opts.onWavesAction?.(action) });
  }

  /** When our own Mission Failed feat was announced (the campaign's loss doesn't say it twice). */
  private missionFailedAt = -1e9;
  /** Analytics (src/client/analytics.ts): when the match or level began, frames drawn since (the
   * average fps), the round state seen last, and whether its end was sent. */
  private matchAt = 0;
  /** The waves run told to the server (src/client/wavesReport.ts): its id, and the closing tab's last word */
  private wavesRunId = '';
  private readonly onPageHide = () => this.reportWavesEnd('closed');
  private frames = 0;
  private lastRound = GAME_PLAYING;
  private matchEnded = false;
  /**
   * Online: bots filled the room during this match, and our kills on people, the ones that count for the
   * record and the account (src/server/gameServer.ts countDeath).
   */
  private matchBots = false;
  private peopleKills = 0;

  /** The level being played: its clock, the boss and its guards, and how it ended. */
  private camp: {
    level: CampaignLevel;
    /** Seconds since the player spawned (stops at the end). */
    elapsed: number;
    started: boolean;
    boss: Player | null;
    guards: BotController[];
    nextGuard: number;
    over: 'won' | 'lost' | null;
    overAt: number;
    /** The health packs on the map, and when the next one comes. */
    packs: Projectile[];
    nextPack: number;
  } | null = null;

  /**
   * A campaign level: Team Deathmatch with us alone on blue and the bots on red, everybody with the
   * chapter's weapon and a single life; no score or time limit, no team balance.
   */
  private startCampaign(map: GameMap, level: CampaignLevel): void {
    this.svBackup = { ...sv };
    sv.sv_scoreLimit = 0;
    sv.sv_winLimit = 0;
    sv.sv_gameTimeLimit = 0;
    sv.sv_autoBalance = false;
    sv.sv_forceRespawn = false;
    this.game = new Game(map, { gameType: GAME_TYPE_TDM, onMapChangeRequest: () => {} });
    const weapon = level.chapter.weaponID;
    this.me = this.game.addPlayer(this.opts.playerName || 'Orb')!;
    this.me.skin = this.opts.skin;
    this.me.crown = this.opts.crown ?? null;
    this.me.orbType = this.opts.orbType ?? null;
    this.me.teamID = PLAYER_TEAM_BLUE;
    this.me.lives = 1;
    this.me.damageScale = level.playerDamage;
    this.me.nextSpawnWeapon = weapon;
    this.me.nextMeleeWeapon = WEAPON_KNIVES;
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const loadout = { primary: weapon, secondary: WEAPON_KNIVES };
    const guards: BotController[] = [];
    for (let i = 0; i < level.bots; i++) {
      const p = this.game.addPlayer(names[i % names.length], true);
      if (!p) break;
      p.teamID = PLAYER_TEAM_RED;
      p.lives = 1;
      p.skin = randomSkin();
      const bot = new BotController(p, level.skill, loadout);
      this.bots.push(bot);
      guards.push(bot);
    }
    let boss: Player | null = null;
    if (level.boss) {
      boss = this.game.addPlayer(t(`campaign.boss.${level.chapter.weaponKey}` as const), true);
      if (boss) {
        boss.teamID = PLAYER_TEAM_RED;
        boss.lives = 1;
        boss.radius = BOSS.radius;
        boss.damageScale = BOSS.damageScale;
        // No healing: the map's life packs and the ones its guards drop stay for the player
        boss.takesLifePacks = false;
        // Every boss is the eye (skin14), in the red team's colours
        boss.skin = { ...randomSkin(), skin: 'skin14' };
        this.bots.push(new BotController(boss, Math.min(1, level.skill + 0.1), loadout));
      }
    }
    // Like the waves: the bots hunt the player down when nobody is in sight, a little slower than the player
    for (const b of this.bots) {
      b.hunt = this.me;
      b.player.speedBoost = BOT_SPEED;
      // What lies on the floor (the map's life packs, what fallen bots drop) is the player's
      b.player.takesLifePacks = false;
    }
    this.camp = { level, elapsed: 0, started: false, boss, guards: level.boss ? guards : [], nextGuard: BOSS.guardEvery, over: null, overAt: 0, packs: [], nextPack: -1 };
    this.onMapLoaded(map);
    this.beginLoop();
    // We start right away, no weapon menu; the bots too, far from us
    this.hud.picker.hide();
    this.game.requestSpawn(this.me);
    for (const b of this.bots) this.game.requestSpawn(b.player);
    // The banner of the level's end loads now, while it is played
    this.hud.preloadCampaignAd();
  }

  /** Every tick of a campaign level: the clock, the boss's guards, the win and the loss. */
  private updateCampaign(): void {
    const c = this.camp;
    if (!c || c.over) return;
    const game = this.game;
    if (!c.started && this.me.isAlive) c.started = true;
    if (!c.started) return;
    c.elapsed += TICK;
    // A few health packs to get away and come back to: all of them at the start, then one comes
    // back a while after it is taken
    if (c.nextPack < 0) {
      for (let i = 0; i < HEALTH_PACKS.count; i++) this.dropHealthPack();
      c.nextPack = HEALTH_PACKS.every;
    }
    c.packs = c.packs.filter((p) => !p.needToBeDeleted);
    if (c.packs.length < HEALTH_PACKS.count) {
      c.nextPack -= TICK;
      if (c.nextPack <= 0) {
        this.dropHealthPack();
        c.nextPack = HEALTH_PACKS.every;
      }
    }
    // Boss: a guard comes back now and then while it lives
    if (c.boss && c.boss.isAlive && c.guards.length) {
      c.nextGuard -= TICK;
      if (c.nextGuard <= 0) {
        c.nextGuard = BOSS.guardEvery;
        const alive = c.guards.filter((g) => g.player.isAlive).length;
        const down = c.guards.find((g) => !g.player.isAlive && g.player.lives <= 0);
        if (alive < BOSS.maxGuards && down) {
          down.player.lives = 1;
          down.player.spawnRequested = false;
          down.player.timeToSpawn = 0;
        }
      }
    }
    const reds = game.players.filter((p): p is Player => !!p && p.teamID === PLAYER_TEAM_RED);
    const redsLeft = reds.filter((p) => p.isAlive || p.lives > 0).length;
    if (!this.me.isAlive && this.me.lives <= 0) this.endCampaign('lost');
    else if (c.boss ? !c.boss.isAlive && c.boss.lives <= 0 : redsLeft === 0) this.endCampaign('won');
  }

  /** A health pack on a free floor cell, away from us and from the other packs; it doesn't expire. */
  private dropHealthPack(): void {
    const c = this.camp!;
    const map = this.game.map;
    const [w, h] = map.size;
    const me = this.me.currentCF.position;
    const far = (x: number, y: number, d: number) =>
      Math.hypot(x - me.x, y - me.y) >= d && c.packs.every((p) => Math.hypot(x - p.currentCF.position.x, y - p.currentCF.position.y) >= d);
    for (let tries = 0; tries < 200; tries++) {
      const x = Math.floor(Math.random() * w);
      const y = Math.floor(Math.random() * h);
      // Far away if the map allows it, closer on a small one
      if (!map.cells[y * w + x]?.passable || !far(x + 0.5, y + 0.5, tries < 100 ? 5 : tries < 170 ? 2.5 : 0.8)) continue;
      if (!this.game.spawnProjectile(new Vec3(x + 0.5, y + 0.5, 0.3), new Vec3(), this.me.playerID, PROJECTILE_LIFE_PACK, 0)) return;
      const pack = this.game.projectiles[this.game.projectiles.length - 1];
      pack.duration = Infinity;
      c.packs.push(pack);
      return;
    }
  }

  private endCampaign(result: 'won' | 'lost'): void {
    const c = this.camp!;
    c.over = result;
    c.overAt = performance.now();
    const best = loadProgress()[c.level.id];
    const isBest = result === 'won' && saveWin(c.level, c.elapsed);
    track('campaign_level_end', {
      ...this.levelInfo(),
      result,
      seconds: Math.round(c.elapsed),
      stars: result === 'won' ? starsFor(c.level, c.elapsed) : 0,
      new_best: isBest,
      kills: this.me.kills,
      fps: this.fps(),
    });
    if (result === 'won') this.opts.onCampaignWin?.(c.level, c.elapsed);
    const next = nextLevel(c.level);
    // "Mission failed", unless the feat (a streak lost) just said it
    if (result === 'lost' && performance.now() - this.missionFailedAt > 1500) playAnnouncer('missionFailed');
    if (result === 'won') playAnnouncer('objectiveCompleted');
    // The mouse comes back for the buttons, with the system's cursor
    this.input.exitPointerLock();
    this.renderer.domElement.style.cursor = 'auto';
    this.hud.showCampaignEnd({
      won: result === 'won',
      level: c.level,
      seconds: c.elapsed,
      stars: result === 'won' ? starsFor(c.level, c.elapsed) : 0,
      best: isBest ? null : (best ?? null),
      isBest,
      hasNext: result === 'won' && !!next,
      guest: !this.opts.signedIn,
      onAction: (action) => this.opts.onCampaignAction?.(action, action === 'next' && next ? next : c.level),
    });
  }

  /** The campaign's header on the HUD: the level, the clock, the bots left and the boss's life. */
  private campaignHud(): CampaignHud | null {
    const c = this.camp;
    if (!c) return null;
    const reds = this.game.players.filter((p): p is Player => !!p && p.teamID === PLAYER_TEAM_RED && p !== c.boss);
    return {
      level: c.level,
      seconds: c.elapsed,
      botsLeft: reds.filter((p) => p.isAlive || p.lives > 0).length,
      botsTotal: c.boss ? reds.length : c.level.bots,
      // Not born yet: a full bar
      boss: c.boss ? { name: c.boss.name, life: c.boss.isAlive ? c.boss.life : c.boss.lives > 0 ? 1 : 0 } : null,
      enemies: this.game.players
        .filter((p): p is Player => !!p && p.teamID === PLAYER_TEAM_RED)
        .sort((a, b) => Number(b === c.boss) - Number(a === c.boss))
        .map((p) => ({
          name: p.name,
          skin: p.displaySkin,
          // Not born yet, or a guard coming back: still to beat
          alive: p.isAlive || p.lives > 0,
          boss: p === c.boss,
          life: p.isAlive ? p.life : 1,
        })),
      over: !!c.over,
    };
  }

  private startOnline(map: GameMap, conn: Connection, welcome: WelcomeMessage): void {
    this.conn = conn;
    // The server's rules drive our simulation too
    this.svBackup = { ...sv };
    sv.sv_timeToSpawn = welcome.rules.timeToSpawn;
    sv.sv_scoreLimit = welcome.rules.scoreLimit;
    sv.sv_winLimit = welcome.rules.winLimit;
    sv.sv_gameTimeLimit = welcome.rules.gameTimeLimit;
    sv.sv_enableMolotov = welcome.rules.enableMolotov;
    sv.sv_enableSecondary = welcome.rules.enableSecondary;
    sv.sv_forceRespawn = welcome.rules.forceRespawn;

    this.game = new Game(map, { mode: 'client', net: this.makeNet(conn), gameType: welcome.gameType, pace: NORMAL_PACE });
    this.applyTeams(welcome.teams);
    welcome.flags.forEach(([state, x, y], i) => this.game.applyFlag(i, state, new Vec3(x, y, 0)));
    this.applyPlayers(welcome.players);
    if (welcome.vote) this.setVote(welcome.vote);
    this.me = this.game.players[welcome.id]!;
    this.me.locallyControlled = true;
    this.me.skin = this.opts.skin;
    this.me.crown = this.opts.crown ?? null;
    this.me.orbType = this.opts.orbType ?? null;
    this.me.timeToSpawn = 0;
    for (const p of welcome.projectiles) this.addNetProjectile(p);
    this.game.gameTimeLeft = welcome.gt;
    this.game.roundState = welcome.rs;
    this.game.events.drain(); // join messages of the players already there
    this.hud.picker.serverName = welcome.server;
    this.room = welcome.room ?? null;
    conn.onClose = (reason) => this.quit(reason);
    this.onMapLoaded(map);
    this.beginLoop();
  }

  /** A match begins: the announcer's "Start". */
  private announceStart(): void {
    // The waves mode has no announcer voice (Erick's call: its banners and the siren say enough), but this "Start"
    // when a run begins, on the wave it begins on (Erick, 23/10/2026: wave 1 or a checkpoint)
    playAnnouncer('start');
  }

  private beginLoop(): void {
    this.newMatch();
    this.hud.setGameType(this.game.gameType);
    // A private room's matches set no record
    if (this.online) this.hud.setRecord(this.room ? null : (this.opts.bestKills ?? bestKills(this.opts.mode)));
    loadAnnouncer();
    // Offline the match starts now; online only when joining in its first seconds
    if (!this.online || this.game.gameTimeLeft > sv.sv_gameTimeLimit - 5) setTimeout(() => this.announceStart(), 600);
    // Like the original, the weapon menu opens when joining
    this.hud.picker.show();
    this.rehearse();
    this.running = true;
    // One tick already due: the Orbs are in the very first picture. And the real time for it, not the browser's: after the
    // rehearsal it hands over one from before it, and the match stood still, with no Orb of ours, until its clock caught up (0.4 s)
    this.lastTime = performance.now() - TICK * 1000 - 1;
    this.rafId = requestAnimationFrame(() => this.frame(performance.now()));
  }

  /** The samples of what the fight brings in, kept until it ends (rehearsal.ts). */
  private samples: THREE.Object3D | null = null;
  /** Still under the loading screen: what the fight brings in drawn once, the HUD's WebGL parts too. */
  private rehearse(): void {
    const { renderer, view } = this;
    const { labels } = this.hud;
    this.samples = rehearse(renderer, this.scene, this.cam.camera);
    this.overlay.render(renderer, { scope: 1, mouseX: 0, mouseY: 0, screenHit: 1, danger: 1, menuOpen: false });
    labels.begin((view.h / STAGE_H) * renderer.getPixelRatio());
    labels.light = { x: 0, y: 0, clear: 1, dark: 2 };
    labels.bar(0, 0, false, 1, 1, 'hi', '');
    labels.render(renderer, view, view.w, view.h);
    labels.light = null;
    // (reading a pixel back waits for the card to finish all of it: else it held the match's first second instead)
    const gl = renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** What our 'client' game sends to the server. */
  private makeNet(conn: Connection): ClientNet {
    return {
      shoot: (o, n, w, b) => conn.send({ t: 'shoot', o: v3(o), n, w, b: b.map((bullet) => bullet.map((x) => Math.round(x * 1000) / 1000)) }),
      projectile: (k, o, d, n, w) => conn.send({ t: 'proj', k, o: v3(o), d: v3(d), n, w }),
      melee: () => conn.send({ t: 'melee' }),
      pickup: () => conn.send({ t: 'pickup' }),
      spawn: (w, m) => {
        this.spawnRequestTime = performance.now();
        conn.send({ t: 'spawn', w, m });
      },
      sound: (id, p) => conn.send({ t: 'snd', id, p: v3(p) }),
    };
  }

  private onMapLoaded(map: GameMap): void {
    this.mapRenderer?.dispose();
    this.mapRenderer = new MapRenderer(map);
    this.scene.add(this.mapRenderer.group);
    this.mapRenderer.applyFog(this.scene, 7 * LENS_HEIGHT);
    this.effects.clear();
    this.effects.setMap(map);
    this.effects.setWeather(map.weather);
    this.projectileRenderer.clear();
    this.flameTimers.clear();
    this.cam.setMapSize(map.size);
    this.cam.setCameraPos(new Vec3(map.size[0] / 2, map.size[1] / 2, 0));
    this.hud.setMap(map);
    // Game::createMap: s_inGameMusic plays Music.ogg at volume 60
    void audio.playMusic(this.sounds.gameMusic, 60);
  }

  private async nextMap(): Promise<void> {
    if (this.loadingMap) return;
    this.loadingMap = true;
    const rotation = this.opts.mapRotation?.length ? this.opts.mapRotation : [this.game.map.name];
    this.mapIndex = (this.mapIndex + 1) % rotation.length;
    try {
      const map = await loadMap(rotation[this.mapIndex]);
      this.game.changeMap(map);
    } finally {
      this.loadingMap = false;
    }
  }

  /** The end-of-match map vote (online): the maps offered and their votes, or null when it closes. */
  private vote: NetVote | null = null;
  private myVote = -1;

  private setVote(vote: NetVote | null): void {
    // A new vote (other maps): our choice starts over
    if (!vote || !this.vote || vote.maps.join() !== this.vote.maps.join()) this.myVote = -1;
    this.vote = vote ? { maps: vote.maps, counts: vote.counts } : null;
    this.hud.setVote(this.vote ? { ...this.vote, mine: this.myVote } : null);
  }

  private castVote(i: number): void {
    if (!this.vote || !this.conn || i < 0 || i >= this.vote.maps.length || i === this.myVote) return;
    this.myVote = i;
    this.conn.send({ t: 'vote', i });
    track('map_vote', { map: this.vote.maps[i], mode: this.opts.mode });
    this.hud.setVote({ ...this.vote, mine: i });
    audio.play(this.sounds.chat, 120);
  }

  /** The server moved to another map: load it, then reset our game on it. */
  private async changeMapOnline(name: string): Promise<void> {
    this.pendingMap = name;
    try {
      const map = await loadMap(name);
      if (!this.running || this.pendingMap !== name) return;
      this.game.changeMap(map);
      for (const p of this.game.players) if (p && p !== this.me) p.resetNetKeys();
    } catch (e) {
      console.error('map load failed', e);
    } finally {
      if (this.pendingMap === name) this.pendingMap = null;
    }
  }

  private selectTeam(team: number): void {
    if (this.online) return; // teams are auto-assigned on the server
    if (team === PLAYER_TEAM_SPECTATOR) {
      this.me.kill(true);
      this.me.teamID = PLAYER_TEAM_SPECTATOR;
    } else if (team === PLAYER_TEAM_AUTO_ASSIGN && this.me.teamID === PLAYER_TEAM_SPECTATOR) {
      this.game.assignPlayerTeam(this.me);
      this.me.timeToSpawn = 0;
      this.me.spawnRequested = false;
    }
  }

  /** The image's resolution (graphics.ts quality): the screen's pixels, at most twice the page's, times its share. */
  private gfxVersion = -1;
  private applyGraphics(): void {
    this.gfxVersion = graphicsVersion;
    const ratio = Math.min(window.devicePixelRatio || 1, 2) * QUALITY_SCALE[graphics().quality];
    if (this.renderer.getPixelRatio() !== ratio) {
      this.renderer.setPixelRatio(ratio);
      this.resize();
    }
  }

  /** The frames a second in the view's top left (graphics.ts showFps), counted over each second. */
  private fpsMeter: HTMLElement | null = null;
  private fpsCount = 0;
  private fpsSince = 0;
  private updateFpsMeter(now: number, show: boolean): void {
    if (!show) {
      this.fpsMeter?.remove();
      this.fpsMeter = null;
      return;
    }
    if (!this.fpsMeter) {
      this.fpsMeter = document.createElement('div');
      this.fpsMeter.className = 'fps-meter';
      this.container.append(this.fpsMeter);
      this.fpsSince = now;
      this.fpsCount = 0;
    }
    this.fpsCount++;
    if (now - this.fpsSince < 1000) return;
    this.fpsMeter.textContent = `${Math.round((this.fpsCount * 1000) / (now - this.fpsSince))} FPS`;
    this.fpsMeter.style.left = `${this.view.x + 10}px`;
    this.fpsMeter.style.top = `${this.view.y + 10}px`;
    this.fpsSince = now;
    this.fpsCount = 0;
  }

  private resize(): void {
    const w = this.container.clientWidth;
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    // Everybody sees the same area of the map, whatever the screen shape
    this.view = fitView(w, h);
    this.cam.setAspect(VIEW_ASPECT);
    this.hud.setView(this.view);
    // The page's own fixed controls (sound button and panel, notices) stay inside the view, not
    // in the black bars (the container fills the window)
    const root = document.documentElement.style;
    root.setProperty('--view-x', `${this.view.x}px`);
    root.setProperty('--view-y', `${this.view.y}px`);
  }

  quit(reason?: string): void {
    if (!this.running) return;
    // Left before the end (the menu, a closed connection): how long it lasted
    const seconds = Math.round((performance.now() - this.matchAt) / 1000);
    if (this.tutorial) {
      this.tutorial.left();
      // (the waves tutorial's run counts for nothing: it keeps nothing)
      this.waves?.leave();
    } else if (this.camp && !this.camp.over) track('campaign_level_quit', { ...this.levelInfo(), seconds });
    else if (this.waves && !this.waves.over) {
      track(this.opts.waves?.horde ? 'horde_quit' : 'waves_quit', { wave: this.waves.waveNumber, kills: this.me.kills, seconds });
      // Leaving counts: the wave reached goes to the record and to the account
      const left = this.waves.leave();
      this.reportWavesEnd('quit', left);
      if (left && !left.test) this.opts.onWavesEnd?.(left);
    } else if (this.vesuvius && !this.vesuvius.over) {
      track('vesuvius_quit', { phase: this.vesuvius.phaseNumber, kills: this.me.kills, seconds });
      // What the run earned stays (the Obsidian), here and in the account
      const left = this.vesuvius.leave();
      this.reportVesuviusEnd('quit', left);
      if (left) this.opts.onVesuviusEnd?.(left);
    }
    else if (!this.camp && !this.waves && !this.vesuvius && !this.matchEnded) track('match_quit', { ...this.matchInfo(), seconds, kills: this.me.kills, deaths: this.me.deaths, reason: reason ? 'closed' : 'menu' });
    this.running = false;
    if (this.conn) {
      this.conn.onClose = undefined;
      this.conn.close();
    }
    if (this.svBackup) Object.assign(sv, this.svBackup);
    if (this.handlingBackup) Object.assign(HANDLING, this.handlingBackup);
    useNextSim(null);
    window.removeEventListener('keydown', this.onChatKey, true);
    window.removeEventListener('blur', this.onAway);
    window.removeEventListener('focus', this.onAway);
    document.removeEventListener('visibilitychange', this.onAway);
    audio.stopMusic();
    audio.setDanger(0, null);
    cancelAnimationFrame(this.rafId);
    this.input.exitPointerLock();
    this.resizeObserver.disconnect();
    document.documentElement.style.removeProperty('--view-x');
    document.documentElement.style.removeProperty('--view-y');
    for (const b of this.babos.values()) b.dispose();
    this.babos.clear();
    this.mapRenderer?.dispose();
    this.flagRenderer.dispose();
    this.waves?.dispose();
    this.vesuvius?.dispose();
    this.flats.dispose();
    this.effects.dispose();
    this.hud.dispose();
    this.overlay.dispose();
    this.aim.dispose();
    this.samples = null;
    this.input.dispose();
    this.renderer.dispose();
    // (the browser keeps 16 contexts at most and drops the oldest, the start screen's: this one goes now, with all it holds)
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.fpsMeter?.remove();
    this.opts.onQuit?.(reason);
  }

  // ---------------------------------------------------------------- chat (online)

  private onChatKey = (e: KeyboardEvent): void => {
    if (!this.running) return;
    if (!this.chat.active) {
      if (e.code === 'KeyM' && !e.repeat && !isTyping(e.target)) {
        this.opts.onToggleMusic?.();
        return;
      }
      if (this.online && e.code === bindings.chatAll && !e.repeat && !this.hud.picker.visible) {
        this.chat.active = true;
        this.chat.text = '';
        this.input.enabled = false;
        e.preventDefault();
      }
      return;
    }
    e.preventDefault();
    if (e.key === 'Enter') {
      const text = this.chat.text.trim();
      if (text) this.conn?.send({ t: 'chat', text });
      this.closeChat();
    } else if (e.key === 'Escape') {
      this.closeChat();
      this.input.endTick(); // don't let this Escape open the menu
    } else if (e.key === 'Backspace') {
      this.chat.text = this.chat.text.slice(0, -1);
    } else if (e.key.length === 1 && this.chat.text.length < MAX_CHAT_LENGTH) {
      this.chat.text += e.key;
    }
  };

  private closeChat(): void {
    if (!this.chat.active) return;
    this.chat.active = false;
    this.chat.text = '';
    this.input.enabled = true;
  }

  // ---------------------------------------------------------------- analytics

  /** The mode, online or training, and the map: on every match event (and a private room's). */
  private matchInfo(): Record<string, string | number | boolean> {
    return { mode: this.waves ? 'waves' : this.vesuvius ? 'vesuvius' : this.opts.mode, online: this.online, map: this.game.map.name, ...(this.room ? { private_room: true } : {}) };
  }

  /** The private room's tab of the Esc menu (null in a public room). */
  private roomView(): RoomView | null {
    const room = this.room;
    if (!room || !this.game) return null;
    const game = this.game;
    const ctf = game.gameType === GAME_TYPE_CTF;
    const host = game.players[room.host] ?? null;
    const players = game.players
      .filter((p): p is Player => !!p)
      .map((p) => ({ id: p.playerID, name: p.name, tag: p.tag, team: p.teamID, host: p.playerID === room.host, me: p === this.me }))
      .sort((a, b) => Number(b.host) - Number(a.host) || a.team - b.team || a.name.localeCompare(b.name));
    return {
      code: room.code,
      link: `${location.origin}/r/${room.code}`,
      host: host?.name ?? '',
      isHost: !!host && host === this.me,
      warmup: room.warmup,
      locked: room.locked,
      teams: game.isTeamGame,
      mode: modeName(modeOfGameType(game.gameType)),
      map: game.map.name,
      maps: room.maps,
      goal: room.scoreLimit > 0 ? t(ctf ? 'room.goalCaptures' : 'room.goalKills', { n: room.scoreLimit }) : t('room.noLimit'),
      time: room.timeLimit > 0 ? t('room.minutes', { n: room.timeLimit }) : t('room.noLimit'),
      maxPlayers: room.maxPlayers,
      players,
    };
  }

  /** The campaign level being played, for its events. */
  private levelInfo(): Record<string, string | number | boolean> {
    const l = this.camp!.level;
    return { level_id: l.id, chapter: l.chapter.n, level: l.n, boss: l.boss, weapon: l.chapter.weaponKey };
  }

  private fps(): number {
    const s = (performance.now() - this.matchAt) / 1000;
    return s > 1 ? Math.round(this.frames / s) : 0;
  }

  /** A match (or a campaign level) begins: its start event, and its clock for the end. */
  private newMatch(map?: string): void {
    this.matchAt = performance.now();
    this.frames = 0;
    this.matchEnded = false;
    this.peopleKills = 0;
    this.matchBots = this.online && this.game.players.some((p) => p?.isBot);
    if (this.camp) track('campaign_level_start', this.levelInfo());
    else if (this.opts.tutorial) {
      track('tutorial_start', { kind: this.opts.tutorial });
      if (this.opts.tutorial === 'waves') demoTutorial('start');
    }
    else if (this.waves && this.opts.waves?.horde) track('horde_start', { map: this.game.map.name });
    else if (this.waves && this.opts.waves) {
      const w = this.opts.waves;
      track('waves_start', { map: this.game.map.name, start_wave: w.startWave, weapon: w.startWeapon, heat: w.ascension?.heat ?? 0 });
      this.wavesRunId = newRunId();
      reportWavesRun(
        {
          phase: 'start',
          id: this.wavesRunId,
          startWave: w.startWave,
          weapon: w.startWeapon,
          power: wavesPower(w.levels, w.startWeapon).power,
          levels: { ...w.levels },
          type: this.opts.orbType ?? 'default',
          heat: w.ascension?.heat ?? 0,
        },
        this.opts.authToken,
      );
      window.addEventListener('pagehide', this.onPageHide);
    } else if (this.vesuvius && this.opts.vesuvius) {
      track('vesuvius_start', { weapon: this.opts.vesuvius.weapon });
      // Signed in: the server keeps its clock of the run (only an account's win can be ranked)
      if (this.opts.authToken) {
        this.vesuviusRunId = newRunId();
        const v = this.opts.vesuvius;
        reportVesuviusRun({ phase: 'start', id: this.vesuviusRunId, weapon: v.weapon, levels: { ...v.levels }, level: v.level }, this.opts.authToken);
      }
    }
    else track('match_start', { ...this.matchInfo(), ...(map ? { map } : {}), bots: this.online ? this.botsNow() : (this.opts.botCount ?? 0) });
  }

  /** The round ended (time or score limit): how it went for us. */
  private trackMatchEnd(round: number): void {
    this.matchEnded = true;
    const me = this.me;
    const players = this.game.players.filter((p): p is Player => !!p && p.teamID !== PLAYER_TEAM_SPECTATOR);
    const place = 1 + players.filter((p) => p !== me && p.score > me.score).length;
    const won = this.game.isTeamGame
      ? (round === GAME_BLUE_WIN && me.teamID === PLAYER_TEAM_BLUE) || (round === GAME_RED_WIN && me.teamID === PLAYER_TEAM_RED)
      : round !== GAME_DRAW && place === 1;
    track('match_end', {
      ...this.matchInfo(),
      kills: me.kills,
      deaths: me.deaths,
      score: me.score,
      place,
      players: players.length,
      won,
      draw: round === GAME_DRAW,
      minutes: Math.round((performance.now() - this.matchAt) / 6000) / 10,
      fps: this.fps(),
      // Online with the bots that fill the room: how many at the end, and our kills on people
      ...(this.online && this.matchBots ? { bots: this.botsNow(), people_kills: Math.max(0, this.peopleKills) } : {}),
    });
  }

  /** The bots in the game now (online: the ones filling the room). */
  private botsNow(): number {
    return this.game.players.filter((p) => p?.isBot).length;
  }

  // ---------------------------------------------------------------- loop

  /**
   * The waves mode and the tutorials stop while their pause screen (Esc) is up, while the boss's cards wait for a
   * choice, and while a tutorial's card waits for the player.
   */
  /**
   * The window left (Erick, 28/11/2026): a run that stops for its pause screen (the Waves, the Vesuvius, the tutorials)
   * opens it, and waits for "Back" (the sound fades out meanwhile: src/main.ts). In the desktop
   * program any other window in front counts; on the site, only another tab (a click outside the page doesn't).
   */
  // ---------------------------------------------------------------- the demo's finale
  /**
   * The demo's last boss down (Erick, 29/11/2026: "a zoom in slow motion and everything blows up, me too; congratulations,
   * you beat the demo"): the game slows down (FINALE.slow), the camera closes in on the player, every enemy blows up one
   * after the other from where the boss fell, then the player in a huge blast with a white flash, and the
   * congratulations over the screen; then the demo's summary. Its clock is real time (the slow motion doesn't stretch it).
   */
  private finale: { f: DemoFinale; start: number; queue: Player[]; total: number; zoom: number; scale: number; me: boolean; banner: boolean; prev: Player['hurtOnlyBy']; booms: number } | null = null;

  private blownUp = false;

  private startFinale(f: DemoFinale): void {
    const queue = f.targets();
    // (nothing hurts him any more: the finale is his; the Core's scene gives it back)
    const prev = this.me.hurtOnlyBy;
    this.me.hurtOnlyBy = [];
    this.hud.picker.hide();
    this.finale = { f, start: performance.now(), queue, total: queue.length, zoom: this.cam.zoom, scale: 1, me: false, banner: false, prev, booms: 0 };
    if (!f.scene) this.hud.finale(true);
    this.cam.viewShake = Math.max(this.cam.viewShake, f.scene ? 1.4 : 1);
  }

  private updateFinale(now: number): void {
    const F = this.finale!;
    const T = F.f.scene ? BOSS_SCENE : FINALE;
    const s = (now - F.start) / 1000;
    const up = new Vec3(0, 0, 1);
    F.scale = 1 - (1 - T.slow) * Math.min(1, s / T.slowIn);
    const k = Math.min(1, s / T.zoomIn);
    this.cam.setZoom(F.zoom * (1 - (1 - T.zoom) * (1 - (1 - k) * (1 - k))));
    // The boss itself going down: two big blasts where it fell, the screen shaking
    while (F.booms < T.booms.length && s >= T.booms[F.booms]) {
      const big = F.booms === 0 ? 5 : 3.5;
      F.booms++;
      this.effects.spawnExplosion(F.f.at.clone(), up, big);
      this.effects.spawnBlood(F.f.at.clone(), 2);
      this.cam.viewShake = Math.max(this.cam.viewShake, 1.2);
    }
    // The enemies, nearest the boss first, faster and faster
    while (F.queue.length) {
      const i = F.total - F.queue.length;
      const due = T.chainFrom + (T.chainTo - T.chainFrom) * Math.sqrt(F.total > 1 ? i / (F.total - 1) : 0);
      if (s < due) break;
      const p = F.queue.shift()!;
      if (!p.isAlive) continue;
      const at = p.currentCF.position.clone();
      this.effects.spawnExplosion(at, up, 1.4 + Math.random() * 0.9);
      this.effects.spawnBlood(at, 2);
      F.f.remove(p);
      this.cam.viewShake = Math.max(this.cam.viewShake, 0.45);
    }
    // The player
    if (!F.me && s >= T.player && !F.f.victory) {
      F.me = true;
      this.blownUp = true;
      if (this.waves) this.waves.armsHidden = true;
      const at = this.me.currentCF.position.clone();
      this.effects.spawnExplosion(at, up, 6);
      this.effects.spawnBlood(at, 2);
      this.effects.spawnBlood(at, 2);
      this.hud.finaleFlash();
      this.cam.viewShake = 2.5;
    }
    if (!F.banner && s >= T.banner) {
      F.banner = true;
      this.hud.finaleBanner(F.f.victory);
    }
    if (s >= T.end) {
      this.finale = null;
      this.cam.setZoom(F.zoom);
      if (F.f.scene) this.me.hurtOnlyBy = F.prev;
      else this.hud.finale(false);
      F.f.done();
    }
  }

  // ---------------------------------------------------------------- wave 50's Core
  /**
   * Wave 50's Core shows up (Erick, 13/12/2026: it wasn't clear it had to be killed; "a super slow motion, the camera goes
   * to it and says that if it isn't killed in X, a nuclear bomb blows up"): the game almost stops (CORE_INTRO.slow), the
   * camera goes to the Core and back, the bars and the warning over the screen. Real-time clock; the alert's clock barely
   * moves meanwhile (the game's time).
   */
  private coreIntro: { at: Vec3; start: number; scale: number; zoom: number; shown: boolean; clock: boolean; beep: number } | null = null;
  /** The NUCLEAR ALERT's next siren, in its seconds left (NUKE_ALARM). */
  private alarmNext: number | null = null;

  /** The demo's finale or the Core's scene: no pause, no input, no heartbeat. */
  private get cinema(): boolean {
    return !!this.finale || !!this.coreIntro;
  }

  private startCoreIntro(at: Vec3): void {
    this.hud.picker.hide();
    this.coreIntro = { at, start: performance.now(), scale: 1, zoom: this.cam.zoom, shown: false, clock: false, beep: CORE_INTRO.text };
    this.hud.finale(true);
    audio.play(this.sounds.siren, 255, false, 'clear');
  }

  private updateCoreIntro(now: number, dt: number): void {
    const C = this.coreIntro!;
    const s = (now - C.start) / 1000;
    const I = CORE_INTRO;
    const into = Math.min(1, s / I.slowIn);
    const out = Math.max(0, Math.min(1, (s - I.back) / (I.end - I.back)));
    C.scale = 1 - (1 - I.slow) * into * (1 - out);
    if (!C.shown && s >= I.text) {
      C.shown = true;
      const left = Math.ceil(this.waves?.finalLeft ?? FINAL.mid.seconds);
      this.hud.finaleAlert(t('final.alarm'), t('final.introSub', { t: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` }));
      this.cam.viewShake = Math.max(this.cam.viewShake, 0.7);
    }
    if (s >= I.back && C.shown) this.hud.finaleAlertOut();
    // The nuke's siren clean over the muffled game (audio 'clear') while the warning is up
    if (s >= C.beep && s < I.back) {
      audio.play(this.sounds.weapon[WEAPON_NUCLEAR], 255, false, 'clear');
      C.beep += I.beep;
    }
    // The alert's clock big in the middle, then flying to its place at the top as the HUD comes back
    if (!C.clock && s >= I.clock) {
      C.clock = true;
      const left = Math.ceil(this.waves?.finalLeft ?? FINAL.mid.seconds);
      this.hud.alarmClockFly(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, (I.end - I.clock) * 1000);
    }
    if (this.waves) this.waves.corePulse = s < I.back ? Math.min(1, s / I.camIn) : Math.max(0, 1 - (s - I.back) / (I.end - I.back));
    if (s >= I.end) {
      this.cam.setZoom(C.zoom);
      if (this.waves) this.waves.corePulse = 0;
      this.coreIntro = null;
      this.hud.finale(false);
    }
  }

  /**
   * The camera during the Core's scene: there and back, pulling up a little (CORE_INTRO.zoom). Moved every drawn frame
   * with the frame's time (13/12/2026, Erick: it ran at ~10 fps: its 30 Hz steps were drawn with the slowed game's
   * in-between, which barely moves), never by the game's ticks.
   */
  private aimCoreIntro(dt: number): void {
    const C = this.coreIntro!;
    const s = (performance.now() - C.start) / 1000;
    const I = CORE_INTRO;
    const go = Math.min(1, s / I.camIn);
    const back = Math.max(0, Math.min(1, (s - I.back) / (I.end - I.back - 0.2)));
    const ease = (x: number) => x * x * (3 - 2 * x);
    const k = ease(go) * (1 - ease(back));
    const look = this.cam.camLookAt;
    look.set(look.x + (C.at.x - look.x) * k, look.y + (C.at.y - look.y) * k, look.z);
    this.cam.setZoom(C.zoom * (1 + (I.zoom - 1) * k));
    this.cam.tick(Math.min(dt, 0.05), this.me);
  }

  /** A light, steady tremor while the camera is on the Core (two sines, smooth at any frame rate). */
  private shakeCoreIntro(now: number): void {
    const C = this.coreIntro!;
    const s = (now - C.start) / 1000;
    const I = CORE_INTRO;
    const k = Math.min(1, s / I.camIn) * Math.max(0, Math.min(1, (I.end - s) / (I.end - I.back)));
    const a = I.shake * k;
    const c = this.cam.camera;
    c.position.x += a * (Math.sin(s * 71) + 0.6 * Math.sin(s * 113 + 1.3));
    c.position.y += a * (Math.sin(s * 83 + 0.7) + 0.6 * Math.sin(s * 127 + 2.1));
    c.lookAt(c.position.x, c.position.y, 0);
    c.updateMatrixWorld();
  }

  /** The NUCLEAR ALERT's last seconds (Erick, 13/12/2026): the nuke's siren, faster at the very end (NUKE_ALARM). */
  private nukeAlarm(): void {
    const left = this.waves?.finalLeft;
    if (left == null || left <= 0 || left > NUKE_ALARM.from) {
      this.alarmNext = null;
      return;
    }
    if (this.alarmNext !== null && left > this.alarmNext) return;
    audio.play(this.sounds.weapon[WEAPON_NUCLEAR], 255, false, 'clear');
    this.alarmNext = left - (left <= NUKE_ALARM.fast ? 0.5 : 1);
  }

  private readonly onAway = (): void => {
    const away = document.hidden || (desktop && !document.hasFocus());
    if (!away || !this.running || this.cinema) return;
    const stops = (!!this.waves && !this.waves.over) || (!!this.vesuvius && !this.vesuvius.over) || !!this.tutorial;
    if (stops && !this.hud.picker.visible && !this.waves?.choosing && !this.tutorial?.waiting) this.hud.picker.show();
  };

  private get paused(): boolean {
    if (this.tutorial?.waiting) return true;
    const stops = (!!this.waves && !this.waves.over) || (!!this.vesuvius && !this.vesuvius.over) || !!this.tutorial;
    return stops && (this.hud.picker.visible || !!this.waves?.choosing || !!this.waves?.awaitingChoice);
  }

  private frame(now: number): void {
    if (!this.running) return;
    this.rafId = requestAnimationFrame((t) => this.frame(t));
    // (the clock never goes back: a page that was held can be handed a time from before)
    now = Math.max(now, this.lastTime);
    // (the skins' chest being opened over the run's end: nothing of the game shows)
    if (chestIsOpen()) {
      this.lastTime = now;
      return;
    }
    // The graphics options (src/client/graphics.ts): a frame too soon for the cap is skipped whole (the clock carries
    // on to the next one); the resolution again when it changed
    const gfx = graphics();
    if (gfx.fps && now - this.lastTime < 1000 / gfx.fps - 1) return;
    if (this.gfxVersion !== graphicsVersion) this.applyGraphics();
    this.frames++;
    this.updateFpsMeter(now, gfx.showFps);
    let dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    if (dt > 0.25) dt = 0.25;
    // (the demo's finale: the slow motion, and its own clock)
    if (this.finale) this.updateFinale(now);
    if (this.coreIntro) this.updateCoreIntro(now, dt);
    this.acc += dt * (this.finale?.scale ?? this.coreIntro?.scale ?? 1);

    // Client::render: the camera target follows the babo and the aim point
    this.cam.followPlayer(this.me);
    if (this.coreIntro) this.aimCoreIntro(dt);
    while (this.acc >= TICK && this.running) {
      this.tick();
      this.acc -= TICK;
    }
    if (!this.running) return;
    // Paused: the last tick as it stands. Between the last two ticks it would keep flickering back and
    // forth (the boss's blast shaking the view, the babos that were moving)
    const alpha = this.paused ? 1 : this.acc / TICK;
    this.cam.apply(this.coreIntro ? 1 : alpha);
    if (this.coreIntro) this.shakeCoreIntro(now);

    // GameRender.cpp: find the mouse position on the ground with the current camera
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const view = this.view;
    this.cam.unproject(this.input.mouseX - view.x, this.input.mouseY - view.y, view.w, view.h, this.mouseWorld);
    const menuOpen = this.hud.picker.visible;
    if (this.me.isAlive && !menuOpen) this.me.currentCF.mousePosOnMap.copy(this.mouseWorld);

    this.flats.begin();
    const { players } = this.game;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      // (the demo's finale: the player blown up, gone until the summary is left)
      if (p) this.babos.get(p.playerID)?.render(p, alpha, this.flats, this.blownUp && p === this.me);
    }
    this.projectileRenderer.render(this.shownProjectiles(), alpha, this.flats);
    this.flats.end();
    this.flagRenderer.render(this.game, dt, (id) => {
      const carrier = this.game.players[id];
      const v = this.babos.get(id);
      return carrier && carrier.isAlive && v ? { position: v.renderPosition, angle: carrier.currentCF.angle } : null;
    });
    this.waves?.render(dt, now / 1000, this.me.isAlive ? this.babos.get(this.me.playerID)?.renderPosition : undefined, alpha);
    this.vesuvius?.render(dt, now / 1000);
    this.effects.render(this.cam.camera, alpha);
    const me = this.me;
    const scope = me.isAlive && me.weapon?.weaponID === WEAPON_SNIPER ? scopeAlpha(this.cam.renderHeight) : 0;
    this.aim.show(this.hud.aiming && !menuOpen && !this.cinema ? this.aimLine() : null, view, this.renderer.getPixelRatio(), CROSSHAIR_COLORS[crosshair().color], 1 - scope);
    this.renderer.setViewport(view.x, h - view.y - view.h, view.w, view.h);
    this.renderer.render(this.scene, this.cam.camera);
    this.renderer.setViewport(0, 0, w, h);

    // Low life: the sounds muffled and the heart beating (audio.setDanger), the red edges stronger (the overlay's `danger`)
    const danger = this.dangerNow(menuOpen);
    // (the Core's scene: the game muffled while it's slowed, the sirens clean over it)
    const ci = this.coreIntro;
    if (ci) audio.setDanger(CORE_INTRO.muffle * (1 - ci.scale) / (1 - CORE_INTRO.slow), null);
    else audio.setDanger(danger, this.sounds.heartbeat);
    this.overlay.render(this.renderer, { scope, mouseX: this.input.mouseX, mouseY: this.input.mouseY, screenHit: me.screenHit, danger, menuOpen });
    const { labels } = this.hud;
    labels.begin((view.h / STAGE_H) * this.renderer.getPixelRatio());
    this.hud.update(dt, this.hudFrame(scope));
    labels.render(this.renderer, view, w, h);
  }

  /** How close to death we are for the heartbeat and the edges (src/client/danger.ts): none when dead, paused, in a menu or at the finale. */
  private dangerNow(menuOpen: boolean): number {
    const me = this.me;
    if (!this.running || !me.isAlive || menuOpen || this.paused || this.cinema || this.blownUp) return 0;
    return dangerOf(barShare(me));
  }

  private tick(): void {
    const game = this.game;
    const me = this.me;
    const input = this.input;

    if (this.conn) this.applyServerMessages();
    if (!this.running) return;
    if (this.paused) {
      // Esc closes the pause screen as its button says (the rest of the tick waited, and the key went unread)
      if (this.hud.picker.visible && (input.rawPressed(bindings.menuAccess) || input.rawPressed(bindings.pause)) && !this.chat.active) this.hud.picker.hide();
      input.endTick();
      return;
    }
    // The round's end (time or score limit), for analytics; the campaign has its own
    if (game.roundState !== this.lastRound) {
      this.lastRound = game.roundState;
      const over = game.roundState === GAME_BLUE_WIN || game.roundState === GAME_RED_WIN || game.roundState === GAME_DRAW;
      if (over && !this.camp && !this.waves && !this.vesuvius && !this.matchEnded) this.trackMatchEnd(game.roundState);
    }

    const menuOpen = this.hud.picker.visible;
    // (P also with the mouse captured: the menu showing frees it, WeaponPicker's onVisibilityChange; Escape frees it itself)
    if (((input.rawPressed(bindings.menuAccess) && !input.locked) || input.rawPressed(bindings.pause)) && !this.chat.active && !this.cinema) {
      this.hud.picker.toggle();
    }

    // --- Our input (Player::controlIt reads dki states)
    const inp = me.input;
    const playing = !menuOpen && !this.chat.active && !this.cinema;
    // The death screen's weapon cards, clicked with the game's cursor while the mouse is captured:
    // that click must not also respawn us
    const cardClick = playing && input.locked && !me.isAlive && input.wasPressed(bindings.shoot) && this.hud.clickAt(input.mouseX, input.mouseY);
    // The map vote at the end of a match: the game's cursor clicks its cards, or keys 1, 2, 3
    const voting = playing && this.vote !== null && game.roundState !== GAME_PLAYING;
    const voteClick = voting && input.locked && input.wasPressed(bindings.shoot) && this.hud.clickAt(input.mouseX, input.mouseY);
    if (voting) {
      for (let k = 1; k <= this.vote!.maps.length; k++) if (input.rawPressed(`Digit${k}`) || input.rawPressed(`Numpad${k}`)) this.castVote(k - 1);
    }
    if (this.requireFreshPress && !input.isDown(bindings.shoot)) this.requireFreshPress = false;
    if (cardClick || voteClick) this.requireFreshPress = true;
    const canShoot = playing && !this.requireFreshPress;
    inp.up = playing && input.isDown(bindings.moveUp);
    inp.down = playing && input.isDown(bindings.moveDown);
    inp.left = playing && input.isDown(bindings.moveLeft);
    inp.right = playing && input.isDown(bindings.moveRight);
    inp.shoot = canShoot && input.isDown(bindings.shoot);
    inp.shootPressed = canShoot && input.wasPressed(bindings.shoot);
    inp.melee = playing && input.isDown(bindings.melee);
    inp.throwGrenadePressed = playing && input.wasPressed(bindings.throwGrenade);
    inp.throwMolotovPressed = playing && input.wasPressed(bindings.throwMolotov);
    inp.pickUpPressed = playing && input.wasPressed(bindings.pickUp);
    inp.mousePosOnMap.copy(me.isAlive ? me.currentCF.mousePosOnMap : this.mouseWorld);
    inp.camPosZ = this.cam.camPos.z;

    for (const b of this.bots) b.think(TICK);
    game.update(TICK);
    for (const e of game.events.drain()) this.handleEvent(e, false);
    this.updateCampaign();
    // The Workshop's abilities: Shift dashes, Q sends a shock wave
    // (the keys the player chose, src/client/input.ts; either Shift for the dash while it is the default)
    const dash = input.wasPressed(bindings.dash) || (bindings.dash === 'ShiftLeft' && input.wasPressed('ShiftRight'));
    this.waves?.update({ dash, shock: input.wasPressed(bindings.shock), overload: input.wasPressed(bindings.overload), turret: input.wasPressed(bindings.turret) });
    this.vesuvius?.update({ dash });
    this.tutorial?.update();

    if (this.conn) {
      // NET_CLSV_SVCL_PLAYER_COORD_FRAME every sv_minSendInterval frames
      this.sendCounter++;
      if (me.isAlive && this.sendCounter >= CF_SEND_INTERVAL) {
        this.sendCounter = 0;
        const cf = me.currentCF;
        this.conn.send({ t: 'cf', f: cf.frameID, p: v3(cf.position), v: v3(cf.vel), m: [cf.mousePosOnMap.x, cf.mousePosOnMap.y], z: this.cam.camPos.z });
      }
      // Our spawn request got no answer (too early, round over...): allow asking again
      if (me.spawnRequested && !me.isAlive && performance.now() - this.spawnRequestTime > 1500) me.spawnRequested = false;
    }

    // --- Visual state after the tick
    for (let i = 0; i < game.players.length; i++) {
      const p = game.players[i];
      if (!p) continue;
      let v = this.babos.get(p.playerID);
      if (!v) {
        v = new BaboVisual(this.scene);
        this.babos.set(p.playerID, v);
      }
      v.tick(p, TICK);
    }
    for (const [id, v] of this.babos) {
      if (!game.players[id]) {
        v.dispose();
        this.babos.delete(id);
      }
    }
    this.projectileRenderer.tick(this.shownProjectiles());
    this.projectileEffects();
    this.mapEffects();
    this.effects.update(TICK, this.cam.eye, this.cam.camera);
    this.mapRenderer?.update(TICK);

    const spectator =
      me.teamID === PLAYER_TEAM_SPECTATOR && playing
        ? {
            x: (input.isDown(bindings.moveRight) ? 10 : 0) - (input.isDown(bindings.moveLeft) ? 10 : 0),
            y: (input.isDown(bindings.moveUp) ? 10 : 0) - (input.isDown(bindings.moveDown) ? 10 : 0),
          }
        : undefined;
    // Debug zoom: the wheel (a notch is about 15%), offline only: online it would show more than the others see
    if (this.opts.debugZoom && !this.online && input.wheel) this.cam.setZoom(this.cam.zoom * Math.pow(1.0015, input.wheel));
    if (!this.coreIntro) this.cam.tick(TICK, me, spectator);
    audio.setListener(this.cam.camPos);
    this.nukeAlarm();
    input.endTick();
  }

  // ---------------------------------------------------------------- server messages (online)

  private applyServerMessages(): void {
    for (const msg of this.conn!.drain()) {
      switch (msg.t) {
        case 'tick':
          this.applyTick(msg);
          break;
        case 'players':
          this.applyPlayers(msg.list);
          this.hud.picker.refreshRoom();
          break;
        case 'room':
          this.room = msg.room;
          // The warm-up ended: the match's limits
          if (msg.rules) {
            sv.sv_scoreLimit = msg.rules.scoreLimit;
            sv.sv_winLimit = msg.rules.winLimit;
            sv.sv_gameTimeLimit = msg.rules.gameTimeLimit;
          }
          this.hud.picker.refreshRoom();
          break;
        case 'vote':
          this.setVote(msg);
          break;
        case 'scores':
          for (const [id, kills, deaths, score, dmg, ping, returns, ...feats] of msg.s) {
            const p = this.game.players[id];
            if (!p) continue;
            p.kills = kills;
            p.deaths = deaths;
            p.score = score;
            p.dmg = dmg;
            p.pingFrames = ping;
            p.returns = returns ?? 0;
            applyFeatCounts(p.feats, feats);
          }
          if (msg.ts) this.applyTeams(msg.ts);
          break;
      }
      if (!this.running) return;
    }
  }

  private applyTick(msg: Extract<ServerMessage, { t: 'tick' }>): void {
    const game = this.game;
    if (msg.gt !== undefined) game.gameTimeLeft = msg.gt;
    if (msg.rs !== undefined && this.pendingMap === null) game.roundState = msg.rs;
    for (const ne of msg.e ?? []) this.handleEvent(decodeEvent(ne), true, ne);
    for (const s of msg.pr ?? []) {
      const p = game.getProjectile(s[0]);
      if (!p) continue;
      p.currentCF.position.set(s[1], s[2], s[3]);
      p.currentCF.vel.set(s[4], s[5], s[6]);
      p.currentCF.angle = s[7];
    }
    for (const s of msg.p ?? []) this.applyPlayerState(s);
  }

  /** The team scores the server keeps (frags in TDM, captures in CTF). */
  private applyTeams([blueScore, redScore, blueWin, redWin]: NetTeams): void {
    const g = this.game;
    g.blueScore = blueScore;
    g.redScore = redScore;
    g.blueWin = blueWin;
    g.redWin = redWin;
  }

  /** Players list (join, leave, names, skins, teams). */
  private applyPlayers(list: NetPlayerInfo[]): void {
    const game = this.game;
    const present = new Set<number>();
    for (const info of list) {
      present.add(info.id);
      let p = game.players[info.id];
      if (!p || (p !== this.me && p.isBot !== info.bot && p.name !== info.name)) {
        if (p) game.removePlayer(info.id);
        p = game.addRemotePlayer(info.id, info.name, info.team, info.bot);
      }
      p.name = info.name;
      p.tag = info.tag ?? '';
      p.teamID = info.team;
      // The crown the server allowed (ours too)
      p.crown = info.crown ?? null;
      if (p !== this.me) {
        p.skin = info.skin;
        p.isBot = info.bot;
      }
      // Bots fill the room (the server's updateBots): this match's kills on them count for nothing
      if (info.bot) this.matchBots = true;
    }
    for (const p of game.players) {
      if (p && p !== this.me && !present.has(p.playerID)) game.removePlayer(p.playerID);
    }
  }

  private applyPlayerState(s: NetPlayerState): void {
    const [id, status, frameID, x, y, z, vx, vy, mx, my, life, weaponID, meleeID, flags, bx, by] = s;
    const p = this.game.players[id];
    if (!p) return;
    p.life = life;
    // Nuke bot (ours too)
    if (flags & 2) {
      if (!p.minibot) {
        p.minibot = new MiniBot();
        p.minibot.currentCF.position.set(bx, by, 0.15);
        p.minibot.lastCF.copyFrom(p.minibot.currentCF);
      } else p.minibot.currentCF.position.set(bx, by, 0.15);
    } else p.minibot = null;
    if (p === this.me) {
      // The server decides deaths; spawns come with their event
      if (status !== PLAYER_STATUS_ALIVE && p.isAlive) p.kill(true);
      return;
    }
    if (status === PLAYER_STATUS_ALIVE && !p.isAlive) {
      p.nextSpawnWeapon = weaponID >= 0 ? weaponID : p.nextSpawnWeapon;
      p.nextMeleeWeapon = meleeID >= 0 ? meleeID : p.nextMeleeWeapon;
      p.spawn(new Vec3(x, y, 0.25));
    } else if (status !== PLAYER_STATUS_ALIVE && p.isAlive) {
      p.kill(true);
    }
    if (!p.isAlive) return;
    if (weaponID >= 0 && p.weapon?.weaponID !== weaponID) p.switchWeapon(weaponID);
    if (meleeID >= 0 && p.meleeWeapon?.weaponID !== meleeID) p.switchMeleeWeapon(meleeID);
    p.setCoordFrame(frameID, new Vec3(x, y, z), new Vec3(vx, vy, 0), new Vec3(mx, my, 0));
    if (flags & 1) p.firedShowDelay = Math.max(p.firedShowDelay, 0.5);
  }

  private addNetProjectile(n: NetProjectile): Projectile | null {
    if (this.game.getProjectile(n.id)) return null;
    const p = Projectile.fromNetwork(n.id, n.k, n.from, n.w, Vec3.from(n.p), Vec3.from(n.v), n.a, n.r);
    this.game.projectiles.push(p);
    return p;
  }

  /** Projectile launched by another player: what their weapon did on our screen (ClientRecv). */
  private remoteLaunchEffects(proj: Projectile, nuzzleID: number, origin: Vec3): void {
    const shooter = this.game.players[proj.fromID];
    if (!shooter || shooter === this.me) return;
    const type = proj.projectileType;
    if (type === PROJECTILE_LIFE_PACK || type === PROJECTILE_DROPED_WEAPON || type === PROJECTILE_DROPED_GRENADE || type === PROJECTILE_FLAME) return;
    shooter.firedShowDelay = 2;
    if (type === PROJECTILE_ROCKET && shooter.weapon?.weaponID === WEAPON_BAZOOKA) {
      // Weapon::shoot(playerShoot): nuzzle flash, sound, firing smoke
      this.babos.get(shooter.playerID)?.fire(WEAPON_BAZOOKA, nuzzleID);
      audio.play3D(this.sounds.weapon[WEAPON_BAZOOKA], 5, origin, 150);
      this.effects.firingSmoke(origin, rotateAboutAxis(new Vec3(0, 1, 0), shooter.currentCF.angle, Z_AXIS), 45);
    } else if (type === PROJECTILE_GRENADE || type === PROJECTILE_COCKTAIL_MOLOTOV) {
      audio.play3D(this.sounds.weapon[WEAPON_GRENADE], 5, origin, 255);
    }
  }

  /** The projectiles to draw: the server's copies of the ones we predicted stay hidden. */
  private shownProjectiles(): Projectile[] {
    const all = this.game.projectiles;
    return all.some((p) => p.hidden) ? all.filter((p) => !p.hidden) : all;
  }

  /** The server's copy of a projectile we fired: hidden when ours already flies (or flew). */
  private pairPredicted(proj: Projectile): void {
    const now = performance.now();
    // Launches the server never answered (refused) are forgotten
    this.predictedLaunches = this.predictedLaunches.filter((l) => l.serverID >= 0 || now - l.at < 2000);
    const launch = this.predictedLaunches.find((l) => l.serverID < 0 && l.type === proj.projectileType);
    if (launch) {
      launch.serverID = proj.uniqueID;
      proj.hidden = true;
    } else if (proj.projectileType === PROJECTILE_ROCKET) {
      this.me.rocketInAir = true; // launched by the server without our prediction
    }
  }

  /** The server's copy is gone: if ours still flies, the server's hit something ours missed. */
  private serverCopyRemoved(uniqueID: number): void {
    const k = this.predictedLaunches.findIndex((l) => l.serverID === uniqueID);
    if (k < 0) return;
    const { ghost } = this.predictedLaunches[k];
    this.predictedLaunches.splice(k, 1);
    const i = this.game.projectiles.indexOf(ghost);
    if (i < 0 || ghost.needToBeDeleted) return;
    this.game.projectiles.splice(i, 1);
    if (ghost.projectileType === PROJECTILE_ROCKET) this.me.rocketInAir = false;
  }

  /** True (and forgotten) when our predicted projectiles already showed this blast or crash. */
  private takePredictedBlast(position: Vec3, radius: number): boolean {
    const now = performance.now();
    this.predictedBlasts = this.predictedBlasts.filter((b) => now - b.at < 2000);
    const i = this.predictedBlasts.findIndex((b) => b.radius === radius && distanceSquared(b.position, position) < 1.5 * 1.5);
    if (i < 0) return false;
    this.predictedBlasts.splice(i, 1);
    return true;
  }

  private hasPredicted(type: number): boolean {
    return this.game.projectiles.some((p) => p.predicted && p.projectileType === type && !p.needToBeDeleted);
  }

  // ---------------------------------------------------------------- effects every tick

  /** Client-side particles spawned by projectiles every tick (Projectile::update, remoteEntity). */
  private projectileEffects(): void {
    const game = this.game;
    for (const p of this.shownProjectiles()) {
      const pos = p.currentCF.position;
      const owner = game.players[p.fromID];
      switch (p.projectileType) {
        case PROJECTILE_ROCKET: {
          // The waves' card rockets leave a gold trail; the Vesuvius's (the red team's) a red one, thinner
          const volcano = p.rain && owner?.teamID === PLAYER_TEAM_RED;
          this.effects.rocketSmoke(pos, game.gameType, owner ? owner.teamID : null, p.rain && !volcano, volcano ? 0.3 * p.size : 1);
          break;
        }
        case PROJECTILE_GRENADE:
          this.effects.grenadeTrail(pos, game.gameType, owner ? owner.teamID : null);
          break;
        case PROJECTILE_COCKTAIL_MOLOTOV:
          this.effects.molotovFire(pos, p.currentCF.vel, p.rotation);
          break;
        case PROJECTILE_FLAME: {
          const t = this.flameTimers.get(p.uniqueID) ?? 0;
          this.flameTimers.set(p.uniqueID, this.effects.flameProjectile(pos, t));
          break;
        }
      }
    }
    // The Waves' tech crate falling apart
    const pod = this.waves?.pod;
    if (pod) this.effects.crateSmoke(pod.position, crateWear(pod.life / pod.maxLife));
  }

  /** Game::update client part: rain drips, lava steam under the babos. */
  private mapEffects(): void {
    const game = this.game;
    const map = game.map;
    if (map.weather === WEATHER_RAIN) {
      this.effects.rainDrips(this.cam.camPos);
      for (const p of game.players) {
        if (p && p.isAlive && p.onSplatter() && p.currentCF.vel.length() >= 2.25) this.effects.playerDrip(p.currentCF.position);
      }
    }
    if (map.theme === THEME_LAVA) {
      for (const p of game.players) {
        if (p && p.isAlive && Math.floor(Math.random() * 32768) % 50 === 5 && p.onSplatter()) this.effects.lavaSteam(p.currentCF.position);
      }
    }
  }

  // ---------------------------------------------------------------- events

  /**
   * Reactions to the simulation events. `fromServer`: the event came from the online server
   * (then the state changes it carries are applied here, like ClientRecv did).
   */
  private handleEvent(e: GameEvent, fromServer: boolean, raw?: NetEvent): void {
    const game = this.game;
    const me = this.me;
    const S = this.sounds;
    const online = this.online;
    // A tutorial follows the kills, the pickups, the hits (offline)
    if (this.tutorial && !fromServer) this.tutorial.onEvent(e);
    switch (e.type) {
      case 'fire': {
        const p = game.players[e.playerID];
        if (!p) break;
        this.babos.get(p.playerID)?.fire(e.weaponID, e.nuzzleID);
        // Each Orb's gun at most SOUND_GAP.fire apart (the Waves' attack speed and Double shot went far past it)
        // and the others' guns, all of them together, at most SOUND_GAP.crowdFire apart (a hundred bots of a late wave
        // each under its own limit still made a wall of shots: Erick, 22/12/2026); the player's own gun never waits on them
        if (audio.ready(`fire${p.playerID}`, SOUND_GAP.fire) && (p === me || audio.ready('crowdFire', SOUND_GAP.crowdFire))) audio.play3D(S.weapon[e.weaponID], 5, p.currentCF.position, 255, false, 'sfx', SOUND_VARY.fire);
        // The waves' Silver bullet card loads with the player's firing (not the Double shot's second volley)
        if (this.waves && !online && p === me && !e.extra) this.waves.onFire(e.weaponID, e.origin, e.direction);
        if (e.weaponID === WEAPON_GRENADE || e.weaponID === 9) {
          this.effects.firingSmoke(e.origin, e.direction, 45);
          break;
        }
        const brass = this.brassFor(p, e.weaponID, e.nuzzleID);
        this.effects.weaponFireLocal(e.weaponID, weaponDefs[e.weaponID].damage, e.origin, e.direction, brass);
        break;
      }
      case 'shoot': {
        const shooter = game.players[e.playerID];
        const damage = weaponDefs[e.weaponID]?.damage ?? 0;
        if (fromServer && shooter === me) {
          // Our own shot: drawn when we fired (Game.predictShot), the server's copy is for the others
        } else if (online && shooter && shooter !== me) {
          // Weapon::shoot(net_svcl_player_shoot): another player's shot as seen by us
          shooter.firedShowDelay = 2;
          if (e.weaponID !== WEAPON_FLAME_THROWER) this.babos.get(shooter.playerID)?.fire(e.weaponID, e.nuzzleID);
          const brass = this.brassFor(shooter, e.weaponID, e.nuzzleID);
          this.effects.weaponFireRemote(e.weaponID, damage, this.shotRole(shooter), e.p1, e.p2, e.normal, shooter.currentCF.angle, brass, S.weapon[e.weaponID]);
        } else if (e.weaponID === WEAPON_FLAME_THROWER) this.effects.flameThrowerFire(e.p1, e.p2, e.normal);
        else this.effects.spawnImpact(e.p1, e.p2, e.normal, e.weaponID, damage, this.shotRole(shooter), !!e.card);
        // We got hit: we get pushed (ClientRecv NET_SVCL_PLAYER_SHOOT)
        if (fromServer && e.hitPlayerID === me.playerID && me.isAlive) {
          const dir = e.p2.sub(e.p1).normalizeIn();
          me.currentCF.vel.addIn(dir.mul(damage * 2));
        }
        break;
      }
      case 'photonCharge':
        audio.play3D(S.photonStart, 5, e.position, 150);
        break;
      case 'overheat':
        audio.play3D(S.overHeat, 5, e.position, 150);
        break;
      case 'shotgunReload':
        audio.play3D(S.shotgunReload, 5, e.position, 230);
        break;
      case 'melee': {
        const p = game.players[e.playerID];
        if (!p) break;
        if (fromServer) p.meleeWeapon?.shootMelee();
        const pos = e.weaponID === WEAPON_NUCLEAR && p.minibot ? p.minibot.currentCF.position : p.currentCF.position;
        audio.play3D(S.weapon[e.weaponID], 5, pos, 255);
        break;
      }
      case 'switchWeapon': {
        const p = game.players[e.playerID];
        if (p) audio.play3D(S.equip, 1, p.currentCF.position, 255);
        break;
      }
      case 'grenadeRebound':
        // Our own grenade's bounces were heard on our predicted one
        if (fromServer && game.projectiles.some((p) => p.hidden && distanceSquared(p.currentCF.position, e.position) < 1.5 * 1.5)) break;
        audio.play3D(S.grenadeRebond, 1, e.position, 200);
        break;
      case 'projectileSpawn': {
        let proj: Projectile | null | undefined = game.getProjectile(e.uniqueID);
        if (fromServer && raw?.proj) {
          proj = this.addNetProjectile(raw.proj as NetProjectile);
          if (proj) this.remoteLaunchEffects(proj, e.nuzzleID, e.launchPosition);
          if (proj && proj.fromID === me.playerID) this.pairPredicted(proj);
        } else if (proj?.predicted) {
          this.predictedLaunches.push({ type: proj.projectileType, ghost: proj, at: performance.now(), serverID: -1 });
        }
        if (proj && !proj.hidden && proj.projectileType === PROJECTILE_ROCKET) {
          this.effects.rocketLaunchSmoke(proj.currentCF.position, proj.currentCF.vel.mul(1 / 2.5));
        }
        break;
      }
      case 'projectileRemoved':
        if (fromServer) {
          const i = game.projectiles.findIndex((p) => p.uniqueID === e.uniqueID);
          if (i >= 0) game.projectiles.splice(i, 1);
          this.serverCopyRemoved(e.uniqueID);
        }
        this.flameTimers.delete(e.uniqueID);
        break;
      case 'explosion':
        // Online, the blasts of our predicted projectiles show at once and the server's repeat is skipped
        if (!fromServer && this.online) this.predictedBlasts.push({ position: e.position.clone(), radius: e.radius, at: performance.now() });
        if (!(fromServer && this.takePredictedBlast(e.position, e.radius))) this.effects.spawnExplosion(e.position, e.normal, e.radius);
        if (fromServer && e.playerID === me.playerID && !this.hasPredicted(PROJECTILE_ROCKET)) me.rocketInAir = false;
        break;
      case 'sound':
        if (e.playerID !== undefined && e.playerID === me.playerID) break; // we already heard it
        if (e.soundID === SOUND_MOLOTOV) {
          // Same as the blasts: our predicted molotov already crashed on our screen
          if (!fromServer && this.online) this.predictedBlasts.push({ position: e.position.clone(), radius: -1, at: performance.now() });
          if (!(fromServer && this.takePredictedBlast(e.position, -1))) audio.play3D(S.cocktailMolotov, e.range, e.position, e.volume);
        }
        else if (e.soundID === SOUND_PHOTON_START) audio.play3D(S.photonStart, e.range, e.position, e.volume);
        else if (e.soundID === SOUND_OVERHEAT) audio.play3D(S.overHeat, e.range, e.position, e.volume);
        break;
      case 'hitPredicted': {
        // Our shot touched this babo on our screen: blood and hit marker now, the server confirms
        this.effects.playerHit(e.position, weaponDefs[e.weaponID]?.damage ?? 0.1);
        this.hud.hitMarker();
        if (audio.ready('hitMarker', SOUND_GAP.hitMarker)) audio.play(S.hitConfirm, 250);
        const pending = this.predictedHits.get(e.playerID) ?? [];
        pending.push(performance.now());
        this.predictedHits.set(e.playerID, pending);
        break;
      }
      case 'hit': {
        const victim = game.players[e.playerID];
        // The damage numbers: ours on the others (a crit, the poison, fire each their colour)
        if (victim && e.fromID === me.playerID && e.playerID !== me.playerID && e.damage > 0) {
          this.hud.damage(victim, e.damage, e.burn ? 'burn' : e.dot ? 'poison' : e.weaponID === WEAPON_FLAME_THROWER || e.weaponID === WEAPON_COCKTAIL_MOLOTOV ? 'burn' : e.crit ? 'crit' : 'hit');
        }
        // The waves' poison: a little every tick, shown by its own effect (wavesRenderer), silent here
        if (e.dot) break;
        if (fromServer && victim) {
          victim.life = e.life;
          if (victim === me) {
            me.screenHit += e.damage;
            if (me.screenHit > 1) me.screenHit = 1;
            if (e.damage > 1) me.screenHit = 0;
          }
        }
        // Our direct shots already showed their hits when we fired
        const shown = fromServer && e.fromID === me.playerID && weaponDefs[e.weaponID]?.projectileType === PROJECTILE_DIRECT && this.takePredictedHit(e.playerID);
        if (!shown) {
          this.effects.playerHit(e.position, e.damage);
          if (e.fromID === me.playerID && e.playerID !== me.playerID) {
            this.hud.hitMarker();
            if (audio.ready('hitMarker', SOUND_GAP.hitMarker)) audio.play(S.hitConfirm, 250);
          }
        }
        if (e.playerID === me.playerID && (e.weaponID === WEAPON_BAZOOKA || e.weaponID === WEAPON_GRENADE || e.weaponID === WEAPON_NUCLEAR)) {
          const realDamage = e.weaponID === WEAPON_BAZOOKA ? sv.sv_zookaDamage : weaponDefs[e.weaponID].damage;
          this.cam.viewShake += 2 - e.life / realDamage;
        }
        break;
      }
      case 'dodge': {
        // The waves' Dodge card: a hit on us that missed
        const target = game.players[e.playerID];
        if (target === me) this.hud.dodge(me);
        break;
      }
      case 'guarded': {
        // A Shield-bearer's shield stopped our bullets: a clang of metal (the damage numbers show how little got through)
        if (e.fromID === me.playerID && audio.ready('guarded', 1 / 8)) audio.play3D(this.effects.sfx_ric[Math.floor(Math.random() * 5)], 4, e.position, 220, false, 'sfx', 0.08);
        break;
      }
      case 'immune': {
        // A tutorial's target that our weapon can't hurt (only a grenade, a molotov, the Bomb...)
        const target = game.players[e.playerID];
        if (target && e.fromID === me.playerID) this.hud.immune(target);
        break;
      }
      case 'death': {
        this.effects.playerDeath(e.position);
        // The waves' Blast card (offline: the run decides)
        if (this.waves && !online) this.waves.onEnemyDown(e.playerID, e.fromID, e.position);
        const victim = game.players[e.playerID];
        const killer = game.players[e.fromID];
        if (fromServer && victim && victim.isAlive) {
          victim.kill(true);
          if (victim === me) me.spawnRequested = false;
        }
        // Player::hit: the kill message (the killer may have left already)
        if (victim) this.hud.kill(killer ?? null, victim, e.weaponID, me);
        // Online, our kills that count: on people (a suicide takes one away, as the score does)
        if (online && victim && e.fromID === me.playerID) {
          if (victim === me) {
            if (game.gameType !== GAME_TYPE_CTF) this.peopleKills--;
          } else if (!victim.isBot && !e.friendlyFire) this.peopleKills++;
        }
        break;
      }
      case 'spawn': {
        const p = game.players[e.playerID];
        if (fromServer && p) {
          // NET_SVCL_PLAYER_SPAWN: the server chose the place
          p.nextSpawnWeapon = e.weaponID;
          p.nextMeleeWeapon = e.meleeID;
          p.spawn(e.position);
        }
        if (e.playerID === me.playerID) this.cam.setCameraPos(me.currentCF.position);
        break;
      }
      case 'pickup': {
        const p = game.players[e.playerID];
        if (fromServer && p) {
          // NET_SVCL_PICKUP_ITEM
          if (e.itemType === ITEM_LIFE_PACK) p.life = Math.min(1, p.life + 0.5);
          else if (e.itemType === ITEM_WEAPON) p.switchWeapon(e.itemFlag);
          else if (e.itemType === ITEM_GRENADE) p.nbGrenadeLeft = Math.min(3, p.nbGrenadeLeft + 1);
        }
        if (e.playerID === me.playerID) {
          if (e.itemType === ITEM_LIFE_PACK) audio.play(S.lifePack, 255);
          else if (e.itemType === ITEM_WEAPON || e.itemType === ITEM_GRENADE) audio.play(S.equip, 255);
        }
        break;
      }
      case 'nukeBeep': {
        const p = game.players[e.playerID];
        if (p?.minibot) audio.play3D(S.weapon[WEAPON_NUCLEAR], 5, p.minibot.currentCF.position, 255);
        break;
      }
      case 'crate': {
        // The waves mode: a crate hit (it shakes) or broken (splinters, a power-up); the tech crate throws sparks and, lost, blows up
        const from = game.players[e.fromID]?.currentCF.position;
        if (this.waves?.pod?.id === e.crateID) {
          if (e.broken) this.effects.spawnExplosion(e.position, new Vec3(0, 0, 1), 1.2);
          else if (from && audio.ready('podSparks', 1 / 10)) this.effects.crateSparks(e.position, from);
          if (!e.broken && audio.ready('pod', SOUND_GAP.impact)) audio.play3D(this.sounds.grenadeRebond, 6, e.position, 140, false, 'sfx', SOUND_VARY.impact);
        } else audio.play3D(this.sounds.grenadeRebond, 6, e.position, e.broken ? 255 : 140);
        this.waves?.onCrate(e.crateID, e.position, e.broken, from);
        this.vesuvius?.onCrate(e.crateID, e.position, e.broken);
        break;
      }
      case 'playerJoin': {
        const p = game.players[e.playerID];
        // Offline the page says who joined; not in the campaign, the waves or the tutorials (the bots are the game itself)
        if (p && !online && !this.camp && !this.waves && !this.vesuvius && !this.opts.tutorial) this.hud.addChat(null, t('chat.joined', { name: p.name }));
        break;
      }
      case 'chat': {
        const p = game.players[e.playerID];
        // The server's own lines come as a kind and a name, written here in our language
        if (e.sys === 'join') this.hud.addChat(null, e.team !== undefined && e.team >= 0 ? t('chat.joinedTeam', { name: e.text, team: teamName(e.team) }) : t('chat.joined', { name: e.text }));
        else if (e.sys === 'leave') this.hud.addChat(null, t('chat.left', { name: e.text }));
        else if (e.sys === 'admin') this.hud.addChat(t('chat.admin'), e.text, 'admin');
        else if (e.sys === 'host') this.hud.addChat(null, t('chat.host', { name: e.text }));
        else if (e.sys === 'start') this.hud.addChat(null, t('chat.start'));
        else if (e.sys === 'kick') this.hud.addChat(null, t('chat.kick', { name: e.text }));
        else if (e.sys === 'lock' || e.sys === 'unlock') this.hud.addChat(null, t(e.sys === 'lock' ? 'chat.lock' : 'chat.unlock'));
        else this.hud.addChat(p ? p.name : null, e.text);
        audio.play(S.chat, 150);
        break;
      }
      case 'feat': {
        // Not in the campaign (dying ends the level there, the announcer has its own lines), nor in the
        // waves (killing a lot is the mode itself: "Unstoppable" all the time; Erick's call), nor in the
        // tutorials (their targets)
        if (this.camp || this.waves || this.vesuvius || this.opts.tutorial) break;
        // The big ones for everybody, the others only for the one who made them
        const who = game.players[e.playerID] ?? null;
        if (who !== me && !isAnnouncedToAll(e.feat)) break;
        const kind = e.feat;
        if (who === me) track('kill_feat', { feat: kind, n: e.n, ...this.matchInfo() });
        if (kind === 'missionFailed' && who === me) this.missionFailedAt = performance.now();
        this.hud.announce(kind, who, game.players[e.victimID] ?? null, e.n, () => playAnnouncer(kind));
        break;
      }
      case 'mapChange': {
        // The match that just ended may hold a new personal record (online, 30 s played at least; not in a
        // private room); with bots in the room, only the kills on people count
        const kills = this.matchBots ? this.peopleKills : me.kills;
        if (this.online && !this.room && me.timePlayedCurGame >= 30 && kills > 0) {
          saveBestKills(this.opts.mode, kills);
          this.hud.setRecord(Math.max(this.opts.bestKills ?? 0, bestKills(this.opts.mode)));
        }
        this.announceStart();
        this.newMatch(e.mapName);
        if (fromServer) {
          this.setVote(null);
          void this.changeMapOnline(e.mapName);
          break;
        }
        this.onMapLoaded(game.map);
        this.hud.resetMatch();
        for (const b of this.babos.values()) b.dispose();
        this.babos.clear();
        break;
      }
      case 'roundState':
        if (fromServer) game.roundState = e.state;
        break;
      case 'flag': {
        // ClientRecv NET_SVCL_CHANGE_FLAG_STATE / NET_SVCL_DROP_FLAG
        if (fromServer) game.applyFlag(e.flagID, e.state, e.position);
        const p = game.players[e.playerID] ?? null;
        if (e.reason === 'took' && p) audio.play(p.teamID === me.teamID ? S.flagTookFriend : S.flagTookEnemy, 255);
        else if (e.reason === 'returned') audio.play(S.flagReturn, 255);
        else if (e.reason === 'captured' && p && (p.teamID === 0 || p.teamID === 1)) audio.play(S.cheer[p.teamID], 255);
        this.hud.flagEvent(e.reason, e.flagID, p, me);
        break;
      }
      case 'teamChange': {
        const p = game.players[e.playerID];
        if (!p) break;
        if (fromServer) p.teamID = e.teamID;
        this.hud.addChat(null, t('chat.balanced', { name: p.name, team: teamName(e.teamID) }));
        break;
      }
    }
  }

  /** Consumes one hit we predicted on this victim (recent ones only). */
  private takePredictedHit(victimID: number): boolean {
    const pending = this.predictedHits.get(victimID);
    if (!pending) return false;
    const now = performance.now();
    while (pending.length && now - pending[0] > 1500) pending.shift();
    if (!pending.length) return false;
    pending.shift();
    return true;
  }

  /**
   * Whose a shot is, for its trail (Effects.spawnImpact, SHOT_LOOK): the player's own, a teammate's in a team game
   * (the waves' Shadows and undead too), else an enemy's (everyone else in Deathmatch).
   */
  private shotRole(shooter: Player | null | undefined): ShotRole {
    const me = this.me;
    if (shooter === me) return 'me';
    return shooter && this.game.gameType !== GAME_TYPE_DM && shooter.teamID === me.teamID ? 'ally' : 'enemy';
  }

  /** Casing ejection data (Weapon::shoot, ejectingBrass dummy). */
  private brassFor(p: Player, weaponID: number, nuzzleID: number): BrassEjection | null {
    const ejects = weaponDummies[weaponID]?.ejects ?? [];
    const d = ejects[nuzzleID] ?? ejects[0];
    if (!d) return null;
    const angle = p.currentCF.angle;
    const pos = rotateAboutAxis(Vec3.from(gunPort(weaponID, nuzzleID) ?? d.position).mul(WEAPON_MODEL_SCALE), angle, Z_AXIS).add(p.currentCF.position).sub(new Vec3(0, 0, 0.25));
    const up = new Vec3(d.matrix[6], d.matrix[7], d.matrix[8]);
    const right = new Vec3(d.matrix[0], d.matrix[1], d.matrix[2]);
    return { pos, dir: rotateAboutAxis(up, angle, Z_AXIS), right: rotateAboutAxis(right, angle, Z_AXIS) };
  }

  // ---------------------------------------------------------------- HUD

  /**
   * The aim line (crosshair.ts, on by default): from our Orb's edge to the crosshair, on the screen, stopping where a shot
   * would: the first wall, the first enemy (not for the photon rifle and the flames, which go through them) and the
   * flames' reach. Null: nothing to draw.
   */
  private aimLine(): { x1: number; y1: number; x2: number; y2: number } | null {
    const me = this.me;
    const weapon = me.weapon;
    if (!crosshair().line || !me.isAlive || !weapon) return null;
    const from = this.babos.get(me.playerID)?.renderPosition ?? me.currentCF.position;
    const to = this.mouseWorld;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const far = Math.hypot(dx, dy);
    const start = me.radius + 0.3;
    if (far < start + 0.2) return null;
    const ux = dx / far;
    const uy = dy / far;
    let end = far;
    const wall = new Vec3(to.x, to.y, from.z);
    if (this.game.map.rayTest(new Vec3(from.x, from.y, from.z), wall, new Vec3())) end = Math.min(end, Math.hypot(wall.x - from.x, wall.y - from.y));
    const flames = weapon.weaponID === WEAPON_FLAME_THROWER;
    if (flames) end = Math.min(end, start + sv.sv_ftMaxRange);
    if (!flames && weapon.weaponID !== WEAPON_PHOTON_RIFLE) {
      const { players } = this.game;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (!p || p === me || !p.isAlive || this.shotRole(p) !== 'enemy') continue;
        const foe = this.babos.get(p.playerID)?.renderPosition ?? p.currentCF.position;
        const along = (foe.x - from.x) * ux + (foe.y - from.y) * uy;
        const off = Math.abs((foe.x - from.x) * uy - (foe.y - from.y) * ux);
        if (along > 0 && off < p.radius) end = Math.min(end, along - Math.sqrt(p.radius * p.radius - off * off));
      }
    }
    const at = (d: number) => new Vec3(from.x + ux * d, from.y + uy * d, from.z + ((to.z - from.z) * d) / far);
    // It is drawn over the arena: where a wall's top hides the floor, the line ends at the top's edge
    const eye = this.cam.camera.position;
    const hidden = (d: number) => this.game.map.rayTest(at(d), new Vec3(eye.x, eye.y, eye.z), new Vec3());
    if (end > start && hidden(end - 0.02)) {
      let seen = start;
      for (let i = 0; i < 6; i++) {
        const mid = (seen + end) / 2;
        if (hidden(mid)) end = mid;
        else seen = mid;
      }
      end = seen;
    }
    if (end < start + 0.2) return null;
    const view = this.view;
    const point = (d: number) => this.cam.project(at(d), view.w, view.h);
    const a = point(start);
    const b = point(end);
    if (!a.visible || !b.visible) return null;
    return { x1: a.x + view.x, y1: a.y + view.y, x2: b.x + view.x, y2: b.y + view.y };
  }

  /** What the HTML HUD shows this frame. */
  private hudFrame(scope: number): HudFrame {
    const view = this.view;
    const top = new Vec3();
    const pod = this.waves?.pod?.position;
    const over = pod && this.cam.project(top.set(pod.x, pod.y + 0.5, 0.75), view.w, view.h);
    return {
      game: this.game,
      players: this.game.players,
      me: this.me,
      online: this.online,
      timeLeft: this.game.gameTimeLeft,
      roundState: this.game.roundState,
      pingMs: this.conn ? this.conn.rtt : null,
      mouseX: this.input.mouseX,
      mouseY: this.input.mouseY,
      showScores: this.input.isDown(bindings.showScore) && !this.chat.active,
      campaign: this.campaignHud(),
      waves: this.waves?.hud() ?? null,
      vesuvius: this.vesuvius?.hud() ?? null,
      tutorial: this.tutorial?.hud() ?? null,
      warmup: this.room?.warmup ? { host: this.room.host === this.me.playerID } : null,
      vsPeople: this.online && !this.room && this.matchBots ? { kills: Math.max(0, this.peopleKills) } : null,
      chatInput: this.chat.active ? this.chat.text : null,
      scope,
      crate: over?.visible ? { x: over.x + view.x, y: over.y + view.y } : null,
      // Player::renderName: where a babo is on the screen (its drawn position), and just above it
      project: (p) => {
        const v = this.babos.get(p.playerID);
        const pos = v ? v.renderPosition : p.currentCF.position;
        const c = this.cam.project(pos, view.w, view.h);
        if (!c.visible) return null;
        const t = this.cam.project(top.set(pos.x, pos.y + 0.3, pos.z + 0.25), view.w, view.h);
        // (and just under it, on the floor: the shooting range's damage and DPS)
        const b = this.cam.project(top.set(pos.x, pos.y - p.radius - 0.05, 0), view.w, view.h);
        return { x: c.x + view.x, y: c.y + view.y, top: t.y + view.y, bottom: b.y + view.y };
      },
    };
  }
}

