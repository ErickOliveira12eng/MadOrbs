// The in-game HUD, in HTML over the game view: kill feed, clock, scores, chat, minimap, life,
// weapons, names over the orbs, crosshair, death screen, score table and the Esc weapon menu.
// What it shows comes from the original (ClientRender.cpp, GameRender.cpp, GameShowStats.cpp:
// the same data, the same rules for the minimap and the respawn); the layout is new.
//
// Everything is laid out in a stage 900 design pixels high, scaled to the game view. While the
// mouse is captured (pointer lock) the page gets no clicks: the death screen's weapon cards are
// then clicked through clickAt() with the game's own cursor.
import { uiSound } from '../uiSounds';
import { chestBand, chestIsOpen, clickAt, type OpenChest } from '../chest/band';
import { pickTip, tipLine } from '../tips';
import { DANGER_BELOW } from '../danger';
import { feedbackForm } from '../feedback';
import { wishlistClick } from '../demoEvents';
import { starsFor, type CampaignLevel } from '../campaign';
import type { FeatKind } from '../../sim/feats';
import { drawMapPreview } from '../mapPreview';
import { adBlockFound, adsAllowed, mountAd, refreshAd } from '../ads';
import type { WavesEnd, WavesHud } from '../wavesRun';
import { VES, type VesuviusEnd, type VesuviusHud } from '../vesuviusRun';
import { forgeAffordable, obsidianBalance } from '../vesuviusProgress';
import { essenceBalance, hordeAffordable } from '../hordeProgress';
import type { TutorialAction, TutorialCard, TutorialHud } from '../tutorial';
import { WAVES, WAVE_MODS, type WaveMod } from '../waves';
import { MILESTONES, affordable, balance, checkpoints, nextMilestone } from '../wavesProgress';
import { ownLook } from '../skins';
import { orbName, prizeArt, prizeName, prizeText } from '../wavesPrize';
import { cardDef, cardValue, type CardID } from '../wavesCards';
import { powerIconUrl } from '../powerIcons';
import { loadMap } from '../../sim/map';
import './hud.css';
import { arrowSvg } from '../arrowCursor';
import {
  FLAG_DROPPED, FLAG_ON_POD, GAME_BLUE_WIN, GAME_DRAW, GAME_PLAYING, GAME_RED_WIN, GAME_TYPE_CTF, GAME_TYPE_DM,
  PLAYER_TEAM_BLUE, PLAYER_TEAM_RED, PLAYER_TEAM_SPECTATOR, PROJECTILE_DROPED_WEAPON, WEAPON_CHAIN_GUN, WEAPON_COCKTAIL_MOLOTOV, WEAPON_GRENADE, WEAPON_SHOTGUN,
} from '../../sim/constants';
import type { FlagReason } from '../../sim/events';
import type { Game } from '../../sim/game';
import { sv, weaponDefs } from '../../sim/gameVar';
import type { GameMap } from '../../sim/map';
import type { Player, SkinInfo } from '../../sim/player';
import { flagName, modeName, modeOfGameType, teamName } from '../modes';
import { bigNum, capitalize, num, t, type Key } from '../../i18n';
import { STAGE_H, type ViewRect } from '../view';
import { OrbLabels, type DamageKind } from '../ui/orbLabels';
import { HudArt, type OrbPictureFn } from './hudArt';
import { esc, mouseIcon, pingColor, plain, signalIcon, weaponIcon } from './icons';
import { bindings, keyLabel } from '../input';
import { WeaponPicker, type PauseView } from './weaponPicker';
import { CROSSHAIR_SIZES, crosshair as crosshairLook, crosshairShapes, type Crosshair } from '../crosshair';
import { enabledPrimaries, enabledSecondaries, weaponInfo } from './weaponInfo';

const FEED_LIFE = 8;
const CHAT_LIFE = 10; // TimedMessage in the original
const MINIMAP_SIZE = 146;
const RING_C = 2 * Math.PI * 17;
const RESPAWN_C = 2 * Math.PI * 30;

/** A player on the screen, in canvas CSS pixels: the centre of the orb, the top of it and just under it. */
export interface ScreenPoint {
  x: number;
  y: number;
  top: number;
  bottom: number;
}

/** What the HUD reads every frame. */
/** A campaign level as the HUD shows it (ClientGame.campaignHud). */
export interface CampaignHud {
  level: CampaignLevel;
  /** Seconds since the start. */
  seconds: number;
  botsLeft: number;
  botsTotal: number;
  boss: { name: string; life: number } | null;
  /** The red team, the boss first: who is still standing. */
  enemies: { name: string; skin: SkinInfo | null; alive: boolean; boss: boolean; life: number }[];
  /** Won or lost: the end panel is up. */
  over: boolean;
}

/** The end of a campaign level (ClientGame.endCampaign). */
export interface CampaignEnd {
  won: boolean;
  level: CampaignLevel;
  seconds: number;
  stars: number;
  /** The best time before this one, when this one isn't better. */
  best: number | null;
  isBest: boolean;
  hasNext: boolean;
  /** Not signed in: a line on keeping the progress with an account. */
  guest: boolean;
  onAction: (action: 'next' | 'retry' | 'menu') => void;
}

export interface HudFrame {
  /** Game type, team scores, flags. */
  game: Game;
  players: readonly (Player | null)[];
  me: Player;
  online: boolean;
  /** game.gameTimeLeft, seconds. */
  timeLeft: number;
  roundState: number;
  /** Round trip to the server (online). */
  pingMs: number | null;
  /** Cursor in canvas CSS pixels. */
  mouseX: number;
  mouseY: number;
  /** Tab held. */
  showScores: boolean;
  /** A campaign level (offline), else null. */
  campaign: CampaignHud | null;
  /** A run of the waves mode (offline), else null. */
  waves: WavesHud | null;
  /** A Vesuvius run (offline), else null. */
  vesuvius: VesuviusHud | null;
  /** A tutorial (offline, src/client/tutorial.ts), else null. */
  tutorial: TutorialHud | null;
  /** A private room's warm-up (host: we run the room), else null. */
  warmup: { host: boolean } | null;
  /** Online with bots in this match: our kills on people, the ones that count (record, stats); else null. */
  vsPeople: { kills: number } | null;
  /** The chat line being typed, or null. */
  chatInput: string | null;
  /** Sniper scope opacity: the crosshair fades out behind it. */
  scope: number;
  /** Just over the Waves' tech crate on the screen, or null: none. */
  crate: { x: number; y: number } | null;
  project: (p: Player) => ScreenPoint | null;
}

/** A life bar's white trail, what the last hits took: how much life it still shows, and until when it holds. */
interface LifeTrail {
  life: number;
  holdUntil: number;
}
/** It holds 0.45 s after a hit, then goes down to the life; a heal moves it up at once. */
function followLife(trail: LifeTrail | undefined, life: number, now: number, dt: number): LifeTrail {
  if (!trail || life > trail.life) return { life, holdUntil: 0 };
  if (life < trail.life - 0.001 && trail.holdUntil < now - 0.05) trail.holdUntil = now + 0.45;
  if (now > trail.holdUntil) trail.life = Math.max(life, trail.life - dt * 1.2);
  return trail;
}
/** A life bar's colour (.h-tbar, .h-cratebar, .h-podlife). */
const lifeTone = (life: number): 'hi' | 'mid' | 'lo' => (life > 0.6 ? 'hi' : life > 0.3 ? 'mid' : 'lo');

/** A kill, or something that happened to a CTF flag. Teams are -1 outside team games. */
type FeedEntry =
  | { kind: 'kill'; killer: string | null; killerTeam: number; killerMe: boolean; victim: string; victimTeam: number; victimMe: boolean; weaponID: number; t: number }
  | { kind: 'flag'; who: string; team: number; me: boolean; good: boolean; reason: FlagReason; flagID: number; t: number };

interface ChatEntry {
  name: string | null;
  text: string;
  t: number;
  /** 'admin': a message from the admin page (src/server/admin.ts). */
  kind?: 'admin';
}

interface DeathInfo {
  killerID: number;
  killerName: string;
  killerSkin: SkinInfo | null;
  weaponID: number;
  suicide: boolean;
  /** How many times this killer got us in this match. */
  count: number;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${pad2(Math.floor(seconds) % 60)}`;
const rgb = (c: readonly number[]): string => `rgb(${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(',')})`;

/** Sets a property only when it changes (the HUD is updated every frame). */
function setText(el: HTMLElement, s: string): void {
  if (el.textContent !== s) el.textContent = s;
}
const htmlCache = new WeakMap<HTMLElement, string>();
function setHTML(el: HTMLElement, s: string): void {
  if (htmlCache.get(el) === s) return;
  htmlCache.set(el, s);
  el.innerHTML = s;
}
/**
 * What a board was last written from, number by number: while none of it changes, its text isn't made again (the waves'
 * two boards, written out whole every frame to find them the same, were a good part of the memory a late wave threw away).
 */
class Written {
  private readonly was: (string | number | boolean | null | undefined)[] = [];
  private n = 0;
  private fresh = false;
  start(): this {
    this.n = 0;
    this.fresh = false;
    return this;
  }
  with(v: string | number | boolean | null | undefined): this {
    if (this.was[this.n] !== v || this.n >= this.was.length) {
      this.was[this.n] = v;
      this.fresh = true;
    }
    this.n++;
    return this;
  }
  /** Anything of it changed since the last time. */
  get changed(): boolean {
    if (this.was.length !== this.n) {
      this.was.length = this.n;
      this.fresh = true;
    }
    return this.fresh;
  }
}
/** Shows or hides with the `hidden` attribute (SVG elements have no `hidden` property). */
function show(el: Element, on: boolean): void {
  if (el.hasAttribute('hidden') === on) el.toggleAttribute('hidden', !on);
}
function setStyle(el: HTMLElement | SVGElement, prop: string, v: string): void {
  if (el.style.getPropertyValue(prop) !== v) el.style.setProperty(prop, v);
}

/** Players ranked like GameShowStats.cpp: by score, the earlier one first on ties. */
function ranked(players: readonly (Player | null)[]): Player[] {
  return players.filter((p): p is Player => !!p && p.teamID !== PLAYER_TEAM_SPECTATOR).sort((a, b) => b.score - a.score);
}

/** Team colour class of a player in team games ("t0" blue, "t1" red), "" otherwise. */
const teamClass = (game: Game, teamID: number): 't0' | 't1' | '' => (!game.isTeamGame ? '' : teamID === PLAYER_TEAM_BLUE ? 't0' : teamID === PLAYER_TEAM_RED ? 't1' : '');

/** The team scores that count: captures in CTF, frags in TDM. */
function teamScores(game: Game): [blue: number, red: number, limit: number] {
  return game.gameType === GAME_TYPE_CTF ? [game.blueWin, game.redWin, sv.sv_winLimit] : [game.blueScore, game.redScore, sv.sv_scoreLimit];
}

/** How much narrower the weapon's box is with its icon only (.h-wbox.compact: 196 to 76 px). */
const WBOX_NARROW = 120;

export class HudLayer {
  readonly root: HTMLElement;
  readonly picker: WeaponPicker;
  readonly art: HudArt;
  /** Resolves once the weapon pictures are ready. */
  readonly ready: Promise<void>;

  private readonly stage: HTMLElement;
  private readonly r: Record<string, HTMLElement> = {};
  /** The crosshair drawn (src/client/crosshair.ts, chosen in the Esc menu) and its size. */
  private xhairDrawn: Crosshair | null = null;
  private xhairScale = 1;
  /** The crosshair is on the screen: the aim line with it (ui/aimLine.ts). */
  aiming = false;
  /** The bars, the elites' marks, the damage numbers and the Darkness, drawn with the view (by ClientGame, after `update`). */
  readonly labels: OrbLabels;
  private readonly tagEls: HTMLElement[] = [];
  /** The shooting range's lines under its targets; the keys of a tutorial's card (Enter). */
  private readonly meterEls: HTMLElement[] = [];
  private tutKeys: ((e: KeyboardEvent) => void) | null = null;
  /** The damage numbers on screen (damage, dodge). */
  private damages: DamageNumber[] = [];
  /** Each name tag's life bar: the white trail of the last damage; the tech crate's. */
  private readonly hpTrail = new Map<number, LifeTrail>();
  private crateTrail: LifeTrail | undefined;
  private crateBar: HTMLElement | null = null;
  private crateMark: HTMLElement | null = null;
  private hpTime = 0;
  /** Our own Orb's bar over it (updateOwnBar): what it shows now, on its way to what it is, and how much of it is seen. */
  private readonly own = { green: 1, grey: 0, seen: 0 };
  private view: ViewRect = { x: 0, y: 0, w: 1, h: 1 };
  private k = 1;
  private time = 0;
  private hit = 0;
  private feed: FeedEntry[] = [];
  private chat: ChatEntry[] = [];
  private nemesis = new Map<number, number>();
  private death: DeathInfo | null = null;
  private life = { kills: 0, dmgAtSpawn: 0, start: 0, length: 0 };
  private wasAlive = false;
  private reload: { total: number } | null = null;
  private reloadPrev = 0;
  private roundOverAt: number | null = null;
  private mapName = '';
  private mapSize: [number, number] = [1, 1];
  private walls: HTMLCanvasElement | null = null;
  /** When the minimap is drawn next (`time`). */
  private miniAt = 0;
  private isWall: ((x: number, y: number) => boolean) | null = null;
  private deadScreen = false;
  private hovered: HTMLElement | null = null;
  /** The end-of-match map vote (online), with our choice (-1: none yet). */
  private vote: { maps: string[]; counts: number[]; mine: number } | null = null;
  private voting = false;
  private voteHtml = '';
  /** Top views of the maps offered (data URLs; null while loading). */
  private readonly previews = new Map<string, string | null>();
  /** A map card of the vote was clicked. */
  onVote?: (index: number) => void;
  /**
   * Our record of kills in one match before this one (online; null offline, where records don't
   * count): the end of a match says "new personal record" when it is beaten.
   */
  private recordBefore: number | null = null;
  private mineHtml = '';
  private readonly headerWritten = new Written();
  private readonly boardWritten = new Written();
  /** When the header's height is next looked at (updateWavesHeader). */
  private headerMeasure = 0;
  /** Kill feat announcements waiting, and the one on screen (until `until`, HUD time). */
  private rebirthEl: { el: HTMLElement; ring: SVGElement; fill: SVGElement; total: number; until: number; seen: number } | null = null;
  private featQueue: { html: string; dur: number; prio: number; onShow?: () => void; topic?: string }[] = [];
  private featShown: { html: string; until: number; topic?: string } | null = null;
  /** Team modes: names take their team's colour. */
  private teamGame = false;
  /** The banner on the right (death screen, Esc menu): showing now, and when it was loaded (HUD time, -1: not yet). */
  private sideAdOn = false;
  private sideAdAt = -1;
  /** The last frame seen (the waves' pause screen draws its stats from it). */
  private lastFrame: HudFrame | null = null;

  constructor(
    private readonly container: HTMLElement,
    opts: { orbPicture?: OrbPictureFn; online: boolean },
  ) {
    this.art = new HudArt(opts.orbPicture);
    this.root = document.createElement('div');
    this.root.className = 'mo-hud';
    this.labels = new OrbLabels(this.root, BADGE_ICON);
    this.stage = document.createElement('div');
    this.stage.className = 'h-stage';
    this.stage.innerHTML = this.template(opts.online);
    this.root.appendChild(this.stage);
    container.appendChild(this.root);
    for (const el of this.stage.querySelectorAll<HTMLElement>('[data-r]')) this.r[el.dataset.r!] = el;
    this.picker = new WeaponPicker(this.stage, this.art);
    this.picker.canSpectate = !opts.online;
    // The waves' pause screen: the run and the player's build in two columns (Erick, 13/12/2026: version B of the board)
    this.picker.pauseView = () => {
      const f = this.lastFrame;
      if (!f?.waves || f.waves.over) return null;
      return this.pauseView(f);
    };
    this.ready = this.art.load().then(() => {
      for (const [key, name] of [['grenImg', 'grenade'], ['moloImg', 'molotov']] as const) {
        const url = this.art.icon(name);
        const img = this.r[key] as HTMLImageElement;
        if (url) img.src = url;
        else img.hidden = true;
      }
      if (this.picker.visible) this.picker.render();
    });
    this.r.chips.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.h-chip');
      if (b) this.picker.select(b.dataset.slot as 'primary' | 'secondary', Number(b.dataset.id));
    });
    this.r.vote.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.h-vcard');
      if (b) this.onVote?.(Number(b.dataset.i));
    });
  }

  private template(online: boolean): string {
    return `
<div class="h-tags" data-r="tags"></div>
<div class="h-meters" data-r="meters"></div>
<div class="h-kring" data-r="kring" hidden></div>
<span class="h-tag killer" data-r="ktag" hidden></span>
<svg class="h-xhair" data-r="xhair" viewBox="-28 -28 56 56" aria-hidden="true">
  <circle data-r="reload" r="21" fill="none" stroke="#9dffb0" stroke-width="3" stroke-linecap="round" stroke-dasharray="${2 * Math.PI * 21} ${2 * Math.PI * 21}" transform="rotate(-90)" opacity=".9"/>
  <g data-r="xshape"></g>
  <g data-r="hitmark" stroke="#ff4d4d" stroke-width="3" stroke-linecap="round" stroke-opacity="0"><path d="M6 6L11 11M-6 6L-11 11M6 -6L11 -11M-6 -6L-11 -11"/></g>
</svg>
${arrowSvg()}

<div class="h-abs h-feed" data-r="feed"></div>
<div class="h-abs h-match" data-r="match"></div>
<div class="h-abs h-carry" data-r="carry" hidden></div>
<div class="h-abs h-panel h-board" data-r="board"></div>

<div class="h-abs h-chat" data-r="chat"></div>
<div class="h-abs h-panel h-minimap" data-r="minimap"><canvas data-r="mini"></canvas></div>
<div class="h-abs h-pickhint" data-r="pickHint" hidden></div>
<div class="h-abs h-panel h-health" data-r="health">
  <svg class="plus" viewBox="0 0 24 24" aria-hidden="true"><rect data-r="plus" x="1" y="1" width="22" height="22" rx="7" fill="#47b800"/><path d="M12 6v12M6 12h12" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg>
  <b class="h-hp" data-r="hp"></b>
  <div class="h-hpcol"><span class="h-label">${t('hud.health')}</span><div class="h-shbar" data-r="shbar" hidden><i data-r="shfill"></i></div><div class="h-hpbar"><i data-r="hpbar"></i><span class="tk" style="left:25%"></span><span class="tk" style="left:50%"></span><span class="tk" style="left:75%"></span></div></div>
</div>
<div class="h-abs h-weapons" data-r="weapons">
  <div class="h-panel h-wbox"><div class="h-wtop"><span data-r="wicon"></span><span class="h-wextra" data-r="wextra"></span></div><div class="name" data-r="wname"></div></div>
  <div class="h-panel h-slot" data-r="sec">
    <div class="h-cd"><svg class="ring" viewBox="0 0 38 38" aria-hidden="true"><circle cx="19" cy="19" r="17" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="3"/><circle data-r="secRing" cx="19" cy="19" r="17" fill="none" stroke="#7aa2ff" stroke-width="3" stroke-linecap="round" stroke-dasharray="${RING_C}" stroke-dashoffset="0"/></svg><span data-r="secIcon"></span></div>
    <span class="h-key">${keyLabel(bindings.melee)}</span>
  </div>
  <div class="h-panel h-slot" data-r="gren"><img data-r="grenImg" alt="${t('hud.grenades')}"><div class="cnt"><span data-r="grenN"></span>${slotKey(bindings.throwGrenade)}</div><i class="h-cool" data-r="grenCool" hidden></i></div>
  <div class="h-panel h-slot" data-r="molo"><img data-r="moloImg" alt="Molotov"><div class="cnt"><span data-r="moloN"></span>${slotKey(bindings.throwMolotov)}</div><i class="h-cool" data-r="moloCool" hidden></i></div>
  <div class="h-panel h-slot h-abil" data-r="dash" hidden title="${t('up.dash')}">${ABILITY_ICON.dash}<span class="h-key">${keyLabel(bindings.dash)}</span><i class="h-cool" data-r="dashCool" hidden></i></div>
  <div class="h-panel h-slot h-abil" data-r="shock" hidden title="${t('up.shock')}">${ABILITY_ICON.shock}<span class="h-key">${keyLabel(bindings.shock)}</span><i class="h-cool" data-r="shockCool" hidden></i></div>
  <div class="h-panel h-slot h-abil" data-r="overload" hidden title="${t('up.overload')}">${ABILITY_ICON.overload}<span class="h-key">${keyLabel(bindings.overload)}</span><i class="h-cool" data-r="overloadCool" hidden></i><i class="h-act" data-r="overloadAct" hidden><b data-r="overloadActFill"></b></i></div>
  <div class="h-panel h-slot h-abil" data-r="turret" hidden title="${t('up.turret')}">${ABILITY_ICON.turret}<span class="h-key">${keyLabel(bindings.turret)}</span><i class="h-cool" data-r="turretCool" hidden></i></div>
  <div class="h-myths" data-r="myths"></div>
  <div class="h-panel h-slot h-abil h-refl" data-r="refl" hidden title="${t('card.reflect')}">${cardIcon('reflect', 'h-abico')}<span class="h-key" data-r="reflLeft"></span><i class="h-cool" data-r="reflCool" hidden></i></div>
</div>
<div class="h-abs h-panel h-spec" data-r="spec" hidden>${t('hud.spectating')} <span>${t('hud.specHint')}</span></div>

<div class="h-abs h-panel h-dead" data-r="deadCard" hidden></div>
<div class="h-abs h-panel h-respawn" data-r="respawn" hidden></div>
<div class="h-abs h-panel h-next" data-r="next" hidden>
  <div class="h-nhead"><span class="h-label">${t('hud.nextLife')}</span><span class="hint">${t('hud.nextHint', { esc: `<span class="h-key">${keyLabel(bindings.pause)}</span>` })}</span></div>
  <div class="h-chips" data-r="chips"></div>
</div>

<div class="h-abs h-feat" data-r="feat" hidden></div>
<div class="h-abs h-panel h-tut" data-r="tut" hidden></div>
<div class="h-abs h-tutcard" data-r="tutcard" hidden></div>
<div class="h-abs h-campend" data-r="campend" hidden><div class="h-campcard" data-r="campcard"></div><div class="h-campad" data-r="campad" hidden><span>${t('ads.label')}</span><div></div></div></div>
<div class="h-abs h-sidead" data-r="sidead" hidden><span>${t('ads.label')}</span><div></div></div>
<div class="h-abs h-banner" data-r="banner" hidden></div>
<div class="h-abs h-endside" data-r="endside" hidden>
  <div class="h-panel h-mine" data-r="mine"></div>
  <div class="h-panel h-vote" data-r="vote" hidden></div>
</div>
<div class="h-abs h-panel h-wstats" data-r="wstats" hidden></div>
<div class="h-abs h-panel h-scores" data-r="scores" hidden>
  <div class="h-thead"><div><h2>${t('table.title')}</h2><p data-r="tsub"></p></div><div class="h-tclock" data-r="tclock"></div></div>
  <table class="h-table"><thead data-r="thead"></thead><tbody data-r="table"></tbody></table>
  <div class="h-tfoot" data-r="tfoot"></div>
</div>`;
  }

  // ---------------------------------------------------------------- setup

  /** The game view in the canvas (CSS pixels): the HUD covers it and scales with its height. */
  setView(view: ViewRect): void {
    this.view = view;
    this.k = view.h / STAGE_H;
    const s = this.root.style;
    s.left = `${view.x}px`;
    s.top = `${view.y}px`;
    s.width = `${view.w}px`;
    s.height = `${view.h}px`;
    this.stage.style.width = `${view.w / this.k}px`;
    this.stage.style.transform = `scale(${this.k})`;
    // Things kept at their real size whatever the scale (the banner at the end of a campaign level)
    this.stage.style.setProperty('--hud-k', String(this.k));
    this.sizeMinimap();
  }

  /** A new map: its name and the minimap walls (Map::regenTex). */
  setMap(map: GameMap): void {
    this.mapName = map.name;
    this.picker.mapName = map.name;
    this.mapSize = [map.size[0], map.size[1]];
    this.isWall = (x, y) => !map.cells[y * map.size[0] + x]?.passable;
    this.sizeMinimap();
  }

  /** Scores and grudges start over (map change). */
  resetMatch(): void {
    this.feed = [];
    this.nemesis.clear();
    this.death = null;
  }

  private sizeMinimap(): void {
    const cv = this.r.mini as HTMLCanvasElement;
    const px = Math.max(16, Math.round(MINIMAP_SIZE * this.k * (window.devicePixelRatio || 1)));
    cv.width = cv.height = px;
    this.miniAt = 0;
    if (!this.isWall) return;
    // Walls in white at 50%, like the original minimap texture
    const [w, h] = this.mapSize;
    const cell = px / Math.max(w, h);
    const ox = (px - w * cell) / 2;
    const oy = (px - h * cell) / 2;
    const walls = document.createElement('canvas');
    walls.width = walls.height = px;
    // In memory: a GPU reset (a long pause) wiped a GPU canvas, and the minimap lost its walls
    const ctx = walls.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(ox, oy, w * cell, h * cell);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (this.isWall(x, y)) ctx.fillRect(ox + x * cell, oy + (h - 1 - y) * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }
    this.walls = walls;
  }

  // ---------------------------------------------------------------- events

  /** A death (Player::hit): the kill feed, our grudges and the stats of our life. */
  kill(killer: Player | null, victim: Player, weaponID: number, me: Player): void {
    const other = killer && killer !== victim ? killer : null;
    const team = (p: Player | null): number => (p && p.game.isTeamGame ? p.teamID : -1);
    this.feed.push({
      kind: 'kill',
      killer: other ? other.name : null,
      killerTeam: team(other),
      killerMe: other === me,
      victim: victim.name,
      victimTeam: team(victim),
      victimMe: victim === me,
      weaponID,
      t: this.time,
    });
    if (this.feed.length > 5) this.feed.shift();
    if (victim === me) {
      let count = 0;
      if (other) {
        count = (this.nemesis.get(other.playerID) ?? 0) + 1;
        this.nemesis.set(other.playerID, count);
      }
      this.death = {
        killerID: other ? other.playerID : -1,
        killerName: other ? other.name : me.name,
        killerSkin: other ? other.displaySkin : null,
        weaponID,
        suicide: !other,
        count,
      };
    } else if (other === me) {
      this.life.kills++;
    }
  }

  /** CTF (ClientRecv NET_SVCL_CHANGE_FLAG_STATE): "Fulano pegou a bandeira vermelha" in the feed. */
  flagEvent(reason: FlagReason, flagID: number, player: Player | null, me: Player): void {
    this.feed.push({
      kind: 'flag',
      who: player ? (player === me ? t('feed.you') : player.name) : t('feed.someone'),
      team: player ? player.teamID : -1,
      me: player === me,
      // Good news for our team: we took, returned or captured, or they dropped it
      good: !!player && (player.teamID === me.teamID) === (reason !== 'dropped'),
      reason,
      flagID,
      t: this.time,
    });
    if (this.feed.length > 5) this.feed.shift();
  }

  /** The game type: the weapon menu's header says which mode this is. */
  setGameType(gameType: number): void {
    this.picker.modeName = modeName(modeOfGameType(gameType));
    this.teamGame = modeOfGameType(gameType) !== 'dm';
  }

  /** A chat line; `name` null for the server's own messages; `kind` 'admin' stands out. */
  addChat(name: string | null, text: string, kind?: 'admin'): void {
    this.chat.push({ name, text: plain(text), t: this.time, kind });
    if (this.chat.length > 6) this.chat.shift();
  }

  /** Client::hitIndicator: our shot hit someone. */
  hitMarker(): void {
    this.hit = 1;
  }

  /**
   * A click with the game's cursor while the mouse is captured (canvas CSS pixels). Returns true
   * when it pressed a card of the death screen (the click must not respawn us then).
   */
  clickAt(x: number, y: number): boolean {
    const el = this.cardAt(x, y);
    if (!el) return false;
    el.click();
    return true;
  }

  private cardAt(x: number, y: number): HTMLElement | null {
    // The death screen's weapon cards, or the map vote's cards
    const selector = this.deadScreen ? '.h-chip' : this.voting ? '.h-vcard' : null;
    if (!selector) return null;
    const rect = this.container.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + x, rect.top + y);
    return hit ? (hit.closest(selector) as HTMLElement | null) : null;
  }

  /**
   * A kill feat (src/sim/feats.ts) to announce at the top of the screen: its name, who made it below
   * (avatar and name) and a line about it. Several in a row wait in a queue.
   */
  announce(kind: FeatKind, who: Player | null, victim: Player | null, n?: number, onShow?: () => void): void {
    const style = FEAT_STYLE[kind];
    const name = who ? `<span class="who">${this.avatar(who.displaySkin)}<b class="${this.teamGame ? `t${who.teamID}` : ''}">${esc(who.name)}</b></span>` : '';
    const v = victim ? esc(victim.name) : '';
    const sub =
      kind === 'missionFailed'
        ? victim && victim !== who
          ? t('feat.subMissionFailedBy', { name: v, n: n ?? 0 })
          : t('feat.subMissionFailed', { n: n ?? 0 })
        : kind === 'revenge'
          ? t('feat.subRevenge', { victim: v })
          : kind === 'firstBlood'
            ? t('feat.subFirstBlood')
            : style.streak && n
              ? t('feat.subStreak', { n })
              : '';
    const html =
      `<div class="ft" style="--c1:${style.c1};--c2:${style.c2};--glow:${style.glow}">${t(`feat.${kind}` as const)}</div>` +
      name +
      (sub ? `<div class="fs">${sub}</div>` : '');
    if (this.featQueue.length >= 4) {
      // Too many at once: the least important waiting one goes
      let low = 0;
      for (let i = 1; i < this.featQueue.length; i++) if (this.featQueue[i].prio < this.featQueue[low].prio) low = i;
      if (this.featQueue[low].prio > style.prio) return;
      this.featQueue.splice(low, 1);
    }
    this.featQueue.push({ html, dur: style.dur, prio: style.prio, onShow });
  }

  /**
   * One announcement at a time, each with its voice. `visible`: false while the score table or the
   * menu covers the top: the queue goes on (the voices keep their timing), the banner just isn't shown.
   */
  private updateFeat(playing: boolean, visible: boolean): void {
    if (!playing) {
      this.featQueue = [];
      this.featShown = null;
      show(this.r.feat, false);
      return;
    }
    if (this.featShown && this.time >= this.featShown.until) this.featShown = null;
    if (!this.featShown && this.featQueue.length) {
      const next = this.featQueue.shift()!;
      this.featShown = { html: next.html, until: this.time + next.dur, topic: next.topic };
      next.onShow?.();
      // A new element each time: its entrance animation plays again
      setHTML(this.r.feat, `<div class="fbox">${next.html}</div>`);
    }
    show(this.r.feat, visible && !!this.featShown);
  }

  /** The campaign's header: the clock, the stars still possible, the bots left, the boss's life. */
  private updateCampaignHeader(c: CampaignHud): void {
    const l = c.level;
    const now = starsFor(l, c.seconds);
    const stars = [1, 2, 3].map((i) => `<i class="${i <= now ? 'on' : ''}">★</i>`).join('');
    const next = now === 3 ? l.stars3 : now === 2 ? l.stars2 : 0;
    let html =
      `<div class="h-clock">${clock(c.seconds)}</div>` +
      `<div class="h-mode">${(l.boss ? t('campaign.bossTitle', { c: l.chapter.n }) : t('campaign.levelTitle', { c: l.chapter.n, n: l.n }))} · ${t(`w.${l.chapter.weaponKey}.name` as const)}</div>` +
      `<div class="h-camp"><span class="stars">${stars}</span>${next ? `<span>${t('campaign.until', { time: clock(next) })}</span>` : ''}</div>`;
    if (c.boss) {
      html += `<div class="h-boss"><b>${esc(c.boss.name)}</b><span><i style="width:${Math.round(Math.max(0, c.boss.life) * 100)}%"></i></span></div>`;
    }
    setHTML(this.r.match, html);
    // The announcements go down under the boss's bar (they shared the spot)
    this.r.feat.classList.toggle('low', !!c.boss);
  }

  private campEndKeys: ((e: KeyboardEvent) => void) | null = null;
  /** The end of a campaign level: the system's cursor, no crosshair. */
  private cursorFree = false;

  /**
   * A campaign level starts: the banner of its end is loaded now, in its place under the (still
   * invisible) panel, so it is there when the level ends. Moving an ad's frame would load it again.
   */
  preloadCampaignAd(): void {
    const ad = this.r.campad;
    if (!this.adOrPlea(ad.lastElementChild as HTMLElement, 'wide')) return;
    ad.hidden = false;
    this.r.campend.classList.add('preload');
    show(this.r.campend, true);
  }

  /** The end of a campaign level: won (stars, time) or lost, and what to do next. */
  showCampaignEnd(e: CampaignEnd): void {
    const l = e.level;
    const title = `${(l.boss ? t('campaign.bossTitle', { c: l.chapter.n }) : t('campaign.levelTitle', { c: l.chapter.n, n: l.n }))} · ${t(`w.${l.chapter.weaponKey}.name` as const)}`;
    const stars = [1, 2, 3].map((i) => `<i class="${i <= e.stars ? 'on' : ''}">★</i>`).join('');
    const body = e.won
      ? `<div class="stars">${stars}</div><div class="time">${t('campaign.time', { time: clock(e.seconds) })}</div>` +
        (e.isBest ? `<div class="best new">${t('campaign.newBest')}</div>` : e.best ? `<div class="best">${t('campaign.best', { time: clock(e.best) })}</div>` : '') +
        `<div class="thr">${t('campaign.thresholds', { three: clock(l.stars3), two: clock(l.stars2) })}</div>` +
        (e.guest ? `<div class="save">${t('campaign.saveHint')}</div>` : '')
      : `<div class="sub">${t('campaign.lostText')}</div>`;
    // A breath before going on (next level, again): the buttons count down; the levels window at once
    const wait = `<span class="wait">${CAMPAIGN_NEXT_WAIT}</span>`;
    const buttons =
      `<button type="button" data-a="menu"><span class="h-key">Esc</span>${t('campaign.menu')}</button>` +
      (e.won && e.hasNext
        ? `<button type="button" data-a="retry" disabled><span class="h-key">R</span>${t('campaign.retry')}</button><button type="button" class="primary" data-a="next" disabled><span class="h-key">Enter</span>${t('campaign.next')}${wait}</button>`
        : `<button type="button" class="primary" data-a="retry" disabled><span class="h-key">Enter</span>${t(e.won ? 'campaign.retry' : 'campaign.tryAgain')}${wait}</button>`);
    this.openEndPanel(
      `<div class="t ${e.won ? 'won' : 'lost'}">${t(e.won ? 'campaign.won' : 'campaign.lost')}</div><div class="lvl">${title}</div>${body}<div class="btns">${buttons}</div>`,
      e.won && e.hasNext ? 'next' : 'retry',
      (a) => e.onAction(a as 'next' | 'retry' | 'menu'),
    );
  }

  /**
   * The end of a waves run: the wave reached, the kills, the record; the Cores it earned (and what
   * they buy now), the milestones reached, the next one; the Workshop, play again or the menu.
   */
  showWavesEnd(e: WavesEnd & { skin: SkinInfo; guest: boolean; onChest?: OpenChest; onAction: (action: 'retry' | 'shop' | 'menu' | 'signin') => void }): void {
    if (e.horde) return this.showHordeEnd(e, e.horde);
    const kills = t(e.kills === 1 ? 'end.oneKill' : 'end.kills', { n: e.kills });
    const head =
      `<div class="wave-reached"><span>${t('waves.label')}</span><b>${e.wave}</b></div>` +
      `<div class="time">${kills}</div>` +
      // The end of the Waves (FINAL): won, or the bomb
      (e.won ? `<div class="best new">${t('final.wonSub')}</div>` : e.nuked ? `<div class="best boss-up">${t('final.nuked')}</div>` : '') +
      // A boss that didn't fall holds the record before its wave
      (!e.test && !e.nuked && e.recordWave < e.wave ? `<div class="best boss-up">${t('wend.bossUp', { b: e.recordWave + 1, n: e.recordWave })}</div>` : '') +
      // A tester's run (the Esc screen's tools) counts for nothing
      (e.test
        ? `<div class="best">${t('test.run')}</div>`
        : e.isBest
          ? `<div class="best new">${t('waves.newBest')}</div>`
          : e.best
            ? `<div class="best">${e.best.time !== null ? t('waves.recordTime', { n: e.best.wave, time: clock(e.best.time) }) : t('waves.record', { n: e.best.wave })}</div>`
            : '') +
      // A guest, at the moment the run makes him want to keep it (only the campaign's end asked, and it left the game)
      (e.guest && !e.test ? `<div class="save signin"><span>${t('wend.saveHint')}</span><button type="button" data-a="signin">${t('account.signIn')}</button></div>` : '') +
      (e.cards.length
        ? `<div class="h-wcards end">${e.cards.map((c) => `<span class="${cardDef(c.id).rarity}" title="${t(`card.${c.id}`)}">${cardIcon(c.id, 'h-cardmini')}<b>${c.level}</b></span>`).join('')}</div>`
        : '');

    // The Cores: where they came from, the total, the balance
    const c = e.cores;
    const row = (label: string, n: number) => `<div class="wc-row"><span>${label}</span><b>+${bigNum(n)}</b></div>`;
    const canBuy = affordable(e.progress);
    const cores =
      `<div class="wc-box"><div class="wc-head"><span class="wc-ico"></span>${t('wend.cores')}</div>` +
      row(t('wend.waves', { n: c.waves }), c.waveCores) +
      row(t('wend.kills', { n: c.kills }), c.killCores) +
      (c.bosses ? row(t(c.bosses === 1 ? 'wend.boss' : 'wend.bosses', { n: c.bosses }), c.bossCores) : '') +
      (c.recordCores ? row(t('wend.record'), c.recordCores) : '') +
      (c.challengeCores ? row(t('wend.challenges'), c.challengeCores) : '') +
      (c.bonusCores ? row(t('up.coreBonus'), c.bonusCores) : '') +
      (c.ascendCores ? row(t('asc.title'), c.ascendCores) : '') +
      `<div class="wc-total"><span>${t('wend.total')}</span><b>+${bigNum(c.total)}</b></div>` +
      `<div class="wc-bal">${t('wend.balance', { n: bigNum(balance(e.progress)) })}</div></div>`;

    // The milestones: those reached now, the next one with how far it is
    // The ranking's time to reach the wave, added up (Erick, 24/10/2026): the checkpoint it began from, the time
    // played, the deaths' seconds, the total (a record?), and the checkpoints reached with their times (records starred)
    const trow = (label: string, v: string) => `<div class="wc-row"><span>${label}</span><b>${v}</b></div>`;
    const splits = Object.entries(e.splits)
      .map(([n, sec]) => [Number(n), sec] as const)
      .filter(([n]) => n > e.startWave)
      .sort((a, b) => a[0] - b[0]);
    const timeBox = e.test
      ? ''
      : `<div class="wc-box wt-box"><div class="wc-head"><span class="wt-ico">⏱</span>${t('wend.time', { n: e.recordWave })}</div>` +
        (e.time === null
          ? `<div class="wt-none">${t('waves.rankNoTime')}</div>`
          : (e.startWave > 1 ? trow(t('wend.timeStart', { n: e.startWave }), clock(e.startTime)) : '') +
            trow(t('wend.timePlayed'), clock(e.playTime)) +
            (e.deaths ? trow(t('wend.timeDeaths', { n: e.deaths, s: WAVES.deathPenalty }), `+${clock(e.deaths * WAVES.deathPenalty)}`) : '') +
            `<div class="wc-total"><span>${t('wend.total')}${e.isBest ? ` <em class="wt-rec">${t('wend.timeRecord')}</em>` : ''}</span><b>${clock(e.time)}</b></div>` +
            (splits.length
              ? `<div class="wt-splits">${splits
                  .map(([n, sec]) => {
                    const rec = e.splitsBefore[n] === undefined || sec < e.splitsBefore[n];
                    return `<span class="${rec ? 'rec' : ''}">${t('stats.wavesSplit', { n, time: clock(sec) })}${rec ? ' ★' : ''}</span>`;
                  })
                  .join('')}</div>`
              : '')) +
        `</div>`;
    let side = timeBox;
    // One prize: a card; several (a first long run): small chips in a band under both columns, as many a row as fit
    // (Erick, 20/11/2026: two a row in the right column, a long run's made the panel far too tall)
    let band = '';
    // (a prize won: the menu's unlock sound)
    if (e.unlocked.length) uiSound('unlock');
    if (e.unlocked.length === 1) {
      const m = e.unlocked[0];
      side += `<div class="wu-got">${prizeArt(m)}<span><small>${t('wend.unlocked')}</small><b>${'skin' in m ? orbName(m.skin) : prizeText(m)}</b><em>${t('wend.atWave', { n: m.wave })}</em></span></div>`;
    } else if (e.unlocked.length > 1)
      band =
        `<div class="wu-gots wide"><small>${t('wend.unlocked')} · ${e.unlocked.length}</small><div>` +
        e.unlocked
          .map((m) => `<span class="wu-chip">${prizeArt(m)}<span><b>${'skin' in m ? orbName(m.skin) : prizeName(m)}</b><em>${t('workshop.atWave', { n: m.wave })}</em></span></span>`)
          .join('') +
        `</div></div>`;
    const record = Math.max(e.recordWave, e.recordBefore);
    const before = checkpoints(e.recordBefore);
    const newCheckpoint = checkpoints(e.recordWave).filter((w) => w > 1 && !before.includes(w)).pop();
    const next = nextMilestone(record);
    if (next) {
      const prev = MILESTONES.filter((m) => m.wave <= record).pop()?.wave ?? 0;
      const share = Math.max(0, Math.min(1, (record - prev) / (next.wave - prev)));
      side +=
        `<div class="wu-next"><small>${t('wend.next')}</small><div class="wu-line">${prizeArt(next)}<span><b>${prizeText(next)}</b>` +
        `<em>${t(next.wave - record === 1 ? 'wend.nextOne' : 'wend.nextLeft', { n: next.wave, left: next.wave - record })}</em></span></div>` +
        `<span class="wu-bar"><i style="width:${Math.round(share * 100)}%"></i></span></div>`;
    }
    // A new checkpoint: under the Cores (the left column has the room)
    const checkpoint = newCheckpoint ? `<div class="wu-cp">${t('wend.checkpoint', { n: newCheckpoint })}</div>` : '';

    const wait = `<span class="wait">${CAMPAIGN_NEXT_WAIT}</span>`;
    // Nothing bought yet and the Cores pay for some (Erick, 25/11/2026: a player ran five times on Power 100, never in
    // the Workshop): the Workshop is the panel's main button, Enter, with a line on why; else it shows how many
    const nudge = canBuy > 0 && !e.test && Object.values(e.progress.levels).every((v) => !v);
    // (no count on it since 29/11/2026, Erick: with Cores to spare it sat at every upgrade; the balance is above)
    const count = '';
    const buttons =
      `<button type="button" data-a="menu"><span class="h-key">Esc</span>${t('waves.menu')}</button>` +
      (nudge
        ? `<button type="button" data-a="retry" disabled><span class="h-key">R</span>${t('waves.retry')}${wait}</button>` +
          `<button type="button" class="shop primary nudge" data-a="shop"><span class="h-key">Enter</span>${t('waves.shop')}${count}</button>`
        : `<button type="button" class="shop" data-a="shop"><span class="h-key">W</span>${t('waves.shop')}${count}</button>` +
          `<button type="button" class="primary" data-a="retry" disabled><span class="h-key">Enter</span>${t('waves.retry')}${wait}</button>`);
    const tip = nudge ? `<div class="wend-tip">${t('wend.shopTip')}</div>` : '';
    this.openEndPanel(
      // (no "you reached wave n" line: the big wave number under it says it; Erick, 20/11/2026: the panel was too tall)
      (e.won ? `<div class="t won">${t('final.won')}</div>${head}` : `<div class="t lost">${t('waves.over')}</div>${head}`) +
        `${this.chestEnd(e)}<div class="wend-split"><div class="wu-side">${cores}${checkpoint}</div><div class="wu-side">${side}</div></div>${band}${tip}<div class="btns">${buttons}</div>`,
      nudge ? 'shop' : 'retry',
      (a) => e.onAction(a === 'menu' ? 'menu' : a === 'shop' ? 'shop' : a === 'signin' ? 'signin' : 'retry'),
      { KeyW: 'shop' },
    );
    this.r.campcard.classList.add('waves');
    // The Core's icon, and the Orbs won (drawn on demand: asked again a moment later)
    for (const el of this.r.campcard.querySelectorAll<HTMLElement>('.wc-ico')) el.innerHTML = CORE_SVG;
    const fill = () => {
      let missing = false;
      for (const img of this.r.campcard.querySelectorAll<HTMLImageElement>('img[data-orb]')) {
        if (img.src) continue;
        const url = this.art.orb(ownLook(img.dataset.orb!));
        if (url) img.src = url;
        else missing = true;
      }
      if (missing) setTimeout(fill, 250);
    };
    fill();
  }

  /**
   * The demo's end (src/client/demo.ts: wave 20's boss down; Erick, 28/11/2026): the run in numbers (the time, the
   * deaths, the Power it began with, the kills, the wave) and its cards, the full game's wishlist button, and the
   * feedback box right there ("O que está achando?"); the menu or play again.
   */
  showDemoEnd(e: WavesEnd & { onChest?: OpenChest; onAction: (action: 'retry' | 'menu') => void }): void {
    const stat = (label: string, value: string) => `<div class="dm-stat"><small>${label}</small><b>${value}</b></div>`;
    const stats =
      `<div class="dm-stats">` +
      stat(t('waves.label'), String(e.wave)) +
      // (the ranking's time, the checkpoint's best one counted in: from wave 10 it showed only this run's; Erick, 30/11/2026)
      stat(t('demo.time'), clock(e.time ?? e.startTime + e.seconds)) +
      stat(t('demo.deaths'), String(e.allDeaths ?? e.deaths)) +
      stat(t('demo.power'), bigNum(e.power ?? 0)) +
      stat(t('demo.kills'), bigNum(e.kills)) +
      `</div>`;
    const cards = e.cards.length
      ? `<div class="h-wcards end">${e.cards.map((c) => `<span class="${cardDef(c.id).rarity}" title="${t(`card.${c.id}`)}">${cardIcon(c.id, 'h-cardmini')}<b>${c.level}</b></span>`).join('')}</div>`
      : '';
    const wait = `<span class="wait">${CAMPAIGN_NEXT_WAIT}</span>`;
    const buttons =
      `<button type="button" data-a="menu"><span class="h-key">Esc</span>${t('waves.menu')}</button>` +
      `<button type="button" data-a="retry" disabled><span class="h-key">R</span>${t('demo.again')}${wait}</button>` +
      `<button type="button" class="primary dm-wish">${t('demo.wishlist')}</button>`;
    this.openEndPanel(
      `<div class="t won">${t('demo.endTitle')}</div><div class="sub dm-text">${t('demo.endText')}</div>${stats}${cards}${this.chestEnd(e)}` +
        // (what the full game adds, and that the progress goes along: Erick, 30/11/2026)
        `<div class="dm-more">${t('demo.fullList')}</div><div class="dm-carry">${t('demo.carry')}</div>` +
        `<div class="dm-fb"></div><div class="btns">${buttons}</div>`,
      'retry',
      (a) => e.onAction(a === 'menu' ? 'menu' : 'retry'),
    );
    this.r.campcard.classList.add('waves', 'demo-end');
    this.r.campcard.querySelector('.dm-fb')!.append(feedbackForm('end', e.wave));
    // (the wishlist opens the full game's page and the panel stays: no data-a)
    this.r.campcard.querySelector('.dm-wish')!.addEventListener('click', () => wishlistClick('end'));
    requestAnimationFrame(() => this.fitEndPanel());
  }

  /** The skins' chest in a run's end panel (src/client/chest/band.ts): what the run put in it; full, its button opens it. */
  private chestEnd({ chest, onChest }: { chest?: number | null; onChest?: OpenChest }): string {
    if (typeof chest !== 'number' || !onChest) return '';
    this.onChest = async (at) => {
      await onChest(at);
      const band = this.r.campcard.querySelector('.bm.end');
      if (!band) return;
      band.outerHTML = chestBand(chest);
      this.fitEndPanel();
    };
    return chestBand(chest);
  }
  private onChest: OpenChest | null = null;

  /**
   * The end of a Horde run (src/client/hordeProgress.ts): the wave and the level reached, a new best, the cards; the
   * Essence it earned and the balance; the Horde's Workshop, play again or the menu.
   */
  private showHordeEnd(e: WavesEnd & { guest: boolean; onAction: (action: 'retry' | 'shop' | 'menu' | 'signin') => void }, h: NonNullable<WavesEnd['horde']>): void {
    const kills = t(e.kills === 1 ? 'end.oneKill' : 'end.kills', { n: e.kills });
    const head =
      `<div class="wave-reached"><span>${t('waves.label')}</span><b>${e.wave}</b></div>` +
      `<div class="time">${t('horde.level', { n: h.level })} · ${kills}</div>` +
      (e.test
        ? `<div class="best">${t('test.run')}</div>`
        : h.isBest
          ? `<div class="best new">${t('horde.newBest')}</div>`
          : h.bestWave
            ? `<div class="best">${t('horde.best', { n: h.bestWave, l: h.bestLevel })}</div>`
            : '') +
      (e.guest && !e.test ? `<div class="save signin"><span>${t('wend.saveHint')}</span><button type="button" data-a="signin">${t('account.signIn')}</button></div>` : '') +
      (e.cards.length
        ? `<div class="h-wcards end">${e.cards.map((c) => `<span class="${cardDef(c.id).rarity}" title="${t(`card.${c.id}`)}">${cardIcon(c.id, 'h-cardmini')}<b>${c.level}</b></span>`).join('')}</div>`
        : '');
    const o = h.essence;
    const row = (label: string, n: number) => `<div class="wc-row"><span>${label}</span><b>+${bigNum(n)}</b></div>`;
    const canBuy = hordeAffordable(h.progress);
    const box =
      `<div class="wc-box essence"><div class="wc-head"><span class="wc-ico">${ESSENCE_SVG}</span>${t('horde.essence')}</div>` +
      row(t('wend.waves', { n: o.waves }), o.waveEssence) +
      row(t('wend.kills', { n: o.kills }), o.killEssence) +
      (o.bosses ? row(t(o.bosses === 1 ? 'wend.boss' : 'wend.bosses', { n: o.bosses }), o.bossEssence) : '') +
      (o.levelEssence ? row(t('horde.levelsRow', { n: o.level }), o.levelEssence) : '') +
      (o.recordEssence ? row(t('wend.record'), o.recordEssence) : '') +
      `<div class="wc-total"><span>${t('wend.total')}</span><b>+${bigNum(o.total)}</b></div>` +
      `<div class="wc-bal">${t('horde.balance', { n: bigNum(essenceBalance(h.progress)) })}${canBuy ? ` · <b>${t(canBuy === 1 ? 'wend.canBuyOne' : 'wend.canBuy', { n: canBuy })}</b>` : ''}</div></div>`;
    const wait = `<span class="wait">${CAMPAIGN_NEXT_WAIT}</span>`;
    const buttons =
      `<button type="button" data-a="menu"><span class="h-key">Esc</span>${t('waves.menu')}</button>` +
      `<button type="button" class="shop" data-a="shop"><span class="h-key">W</span>${t('waves.shop')}</button>` +
      `<button type="button" class="primary" data-a="retry" disabled><span class="h-key">Enter</span>${t('waves.retry')}${wait}</button>`;
    this.openEndPanel(
      `<div class="t lost">${t('waves.over')}</div><div class="lvl">${t('horde.name')}</div>${head}<div class="wend-split one"><div class="wu-side">${box}</div></div><div class="btns">${buttons}</div>`,
      'retry',
      (a) => e.onAction(a === 'menu' ? 'menu' : a === 'shop' ? 'shop' : a === 'signin' ? 'signin' : 'retry'),
      { KeyW: 'shop' },
    );
    this.r.campcard.classList.add('waves');
  }

  /**
   * The end of a Vesuvius run: won (the time, a record?) or lost (the phase, the share of the bar taken, a tip); the
   * Obsidian it earned and the balance; the Forge, play again or the menu.
   */
  showVesuviusEnd(e: VesuviusEnd & { onAction: (action: 'retry' | 'forge' | 'menu') => void }): void {
    const head = e.won
      ? `<div class="wave-reached"><span>${t('vesuvius.timeLabel')}</span><b>${clock(e.time)}</b></div>` +
        (e.opened ? `<div class="best new">${t('vesuvius.opened', { n: bigNum(e.level + 1) })}</div>` : '') +
        (e.isBest ? `<div class="best new">${t(e.firstWin ? 'vesuvius.firstWin' : 'vesuvius.newBest')}</div>` : e.best !== null ? `<div class="best">${t('vesuvius.best', { time: clock(e.best) })}</div>` : '')
      : `<div class="wave-reached"><span>${t('vesuvius.phaseLabel')}</span><b>${e.phase}</b></div>` +
        `<div class="time">${t('vesuvius.barTaken', { n: Math.round(e.share * 100) })}</div>`;
    const o = e.obsidian;
    const row = (label: string, n: number) => `<div class="wc-row"><span>${label}</span><b>+${bigNum(n)}</b></div>`;
    const canBuy = forgeAffordable(e.progress);
    const box =
      `<div class="wc-box obsidian"><div class="wc-head"><span class="wc-ico">${OBSIDIAN_SVG}</span>${t('vesuvius.obsidian')}</div>` +
      row(t('vesuvius.endBar', { n: Math.round(o.share * 100) }), o.barObsidian) +
      (o.phases ? row(t('vesuvius.endPhases', { n: o.phases }), o.phaseObsidian) : '') +
      (o.kills ? row(t('wend.kills', { n: o.kills }), o.killObsidian) : '') +
      (o.winObsidian ? row(t('vesuvius.endWin'), o.winObsidian) : '') +
      (o.recordObsidian ? row(t('wend.record'), o.recordObsidian) : '') +
      `<div class="wc-total"><span>${t('wend.total')}</span><b>+${bigNum(o.total)}</b></div>` +
      `<div class="wc-bal">${t('vesuvius.balance', { n: bigNum(obsidianBalance(e.progress)) })}${canBuy ? ` · <b>${t(canBuy === 1 ? 'wend.canBuyOne' : 'wend.canBuy', { n: canBuy })}</b>` : ''}</div></div>`;
    const trow = (label: string, v: string) => `<div class="wc-row"><span>${label}</span><b>${v}</b></div>`;
    const side = e.won
      ? `<div class="wc-box wt-box"><div class="wc-head"><span class="wt-ico">⏱</span>${t('vesuvius.timeLabel')}</div>` +
        trow(t('wend.timePlayed'), clock(e.time - e.deaths * VES.deathPenalty)) +
        (e.deaths ? trow(t('wend.timeDeaths', { n: e.deaths, s: VES.deathPenalty }), `+${clock(e.deaths * VES.deathPenalty)}`) : '') +
        `<div class="wc-total"><span>${t('wend.total')}${e.isBest ? ` <em class="wt-rec">${t('wend.timeRecord')}</em>` : ''}</span><b>${clock(e.time)}</b></div></div>`
      : `<div class="wc-box vs-tip"><div class="wc-head">${t('vesuvius.tipTitle')}</div><p>${t(e.phase === 1 ? 'vesuvius.tip1' : e.phase === 2 ? 'vesuvius.tip2' : 'vesuvius.tip3')}</p></div>`;
    const wait = `<span class="wait">${CAMPAIGN_NEXT_WAIT}</span>`;
    const buttons =
      `<button type="button" data-a="menu"><span class="h-key">Esc</span>${t('waves.menu')}</button>` +
      `<button type="button" class="shop" data-a="forge"><span class="h-key">W</span>${t('vesuvius.forge')}</button>` +
      `<button type="button" class="primary" data-a="retry" disabled><span class="h-key">Enter</span>${t(e.opened ? 'vesuvius.nextLevel' : e.won ? 'waves.retry' : 'campaign.tryAgain')}${wait}</button>`;
    this.openEndPanel(
      `<div class="t ${e.won ? 'won' : 'lost'}">${t(e.won ? 'vesuvius.wonTitle' : 'vesuvius.lostTitle')}</div><div class="lvl">${t('vesuvius.name')} · ${t('vesuvius.levelN', { n: bigNum(e.level) })}</div>${head}` +
        `<div class="wend-split"><div class="wu-side">${box}</div><div class="wu-side">${side}</div></div><div class="btns">${buttons}</div>`,
      'retry',
      (a) => e.onAction(a === 'menu' ? 'menu' : a === 'forge' ? 'forge' : 'retry'),
      { KeyW: 'forge' },
    );
    this.r.campcard.classList.add('waves');
  }

  /** The waves' cards waiting for a choice: their keys (1, 2, 3), the moment they start to answer. */
  private cardKeys: ((ev: KeyboardEvent) => void) | null = null;

  /**
   * The boss fell, or wave 5, 15, 25... ended (`wave`: the commons only) (the waves): three cards in the
   * middle of the screen, the game stopped, the banner under them and the system's cursor. A click or the
   * keys 1, 2, 3 take one (after a moment: the shot that killed the boss must not pick a card by itself).
   */
  showCards(offer: { id: CardID; level: number; up: number }[], onPick: (i: number) => void, wave?: number, reroll?: { left: number; onReroll: () => void }, levelUp?: number, crate?: 'epic' | 'metal' | 'mini' | 'core' | 'start'): void {
    const cards = offer
      .map(({ id, level, up }, i) => {
        const def = cardDef(id);
        const next = Math.min(def.max, level + up);
        const lv = level ? t('cards.level', { from: level, to: next }) : t('cards.new');
        // A card of yours two levels at once: a ribbon, and it glows
        const double = next - level > 1;
        return (
          `<button type="button" class="h-card ${def.rarity}${double ? ' double' : ''}" data-card="${i}">` +
          (double ? `<span class="up2">${t('cards.double', { n: next - level })}</span>` : '') +
          `<span class="rar">${t(`cards.${def.rarity}`)}</span>${cardIcon(id)}` +
          `<b>${t(`card.${id}`)}</b><em>${lv}</em>` +
          `<p>${next === 1 && (id === 'pierce' || id === 'ricochet') ? t(`card.${id}.descOne`) : t(`card.${id}.desc`, { v: cardValue(id, next) })}</p>` +
          `<span class="h-key">${i + 1}</span></button>`
        );
      })
      .join('');
    // (the Horde: a level up's cards)
    // (the Horde: a level up's cards; an epic crate's)
    const sub = crate === 'start' ? t('up.startCard.desc') : crate === 'core' ? t('final.coreCards') : crate === 'mini' ? t('waves.miniCards') : crate === 'metal' ? t('waves.metalCards') : crate ? t('horde.crateCards') : levelUp ? t('horde.levelSub') : wave === undefined ? t('cards.sub') : t('cards.subWave', { n: wave });
    const title = crate === 'start' ? t('up.startCard') : crate === 'core' ? t('final.coreDown') : crate === 'mini' ? t('waves.miniDown') : crate === 'metal' ? t('waves.metalCrate') : crate ? t('horde.crateEpic') : levelUp ? t('horde.levelUp', { n: levelUp }) : t('cards.title');
    // The Workshop's Reroll cards: three others (R)
    const swapButton = reroll
      ? `<button type="button" class="h-reroll" data-reroll${reroll.left > 0 ? '' : ' disabled'}><span>${t('cards.reroll', { n: reroll.left })}</span><span class="h-key">R</span></button>`
      : '';
    setHTML(this.r.campcard, `<div class="t">${title}</div><div class="lvl">${sub}</div><div class="h-cards">${cards}</div>${swapButton}`);
    this.r.campcard.classList.remove('waves');
    this.r.campcard.classList.add('cards');
    this.r.campend.classList.remove('preload');
    show(this.r.campend, true);
    const ad = this.r.campad;
    if (ad.hidden && this.adOrPlea(ad.lastElementChild as HTMLElement, 'wide')) ad.hidden = false;
    requestAnimationFrame(() => this.fitEndPanel());
    this.cursorFree = true;
    this.root.classList.add('free-cursor');
    const readyAt = performance.now() + 700;
    const pick = (i: number) => {
      if (performance.now() < readyAt || i < 0 || i >= offer.length) return;
      onPick(i);
    };
    const swap = () => {
      if (performance.now() < readyAt || !reroll || reroll.left <= 0) return;
      reroll.onReroll();
    };
    this.r.campend.onclick = (ev) => {
      const target = ev.target as HTMLElement;
      if (target.closest('[data-reroll]')) {
        swap();
        return;
      }
      const b = target.closest<HTMLElement>('[data-card]');
      if (b) pick(Number(b.dataset.card));
    };
    this.cardKeys = (ev: KeyboardEvent) => {
      if (ev.code === 'KeyR') {
        ev.preventDefault();
        ev.stopPropagation();
        swap();
        return;
      }
      const m = /^(?:Digit|Numpad)([1-3])$/.exec(ev.code);
      if (!m) return;
      ev.preventDefault();
      ev.stopPropagation();
      pick(Number(m[1]) - 1);
    };
    window.addEventListener('keydown', this.cardKeys, true);
  }

  /** The card was taken: the panel goes back to waiting unseen (its banner stays loaded for the end). */
  /**
   * The Waves won (FINAL): VICTORY, the wave and the kills, and the question (as Balatro after its ante 8): go on into
   * the endless waves, or end the run here. The victory counts either way. Both buttons wait a moment (a click meant for
   * the game mustn't answer it); Esc asks again.
   */
  showVictoryChoice(v: { wave: number; kills: number }, onPick: (endless: boolean) => void): void {
    const wait = `<span class="wait">${CAMPAIGN_NEXT_WAIT}</span>`;
    const kills = t(v.kills === 1 ? 'end.oneKill' : 'end.kills', { n: v.kills });
    this.openEndPanel(
      `<div class="t">${t('final.won')}</div><div class="lvl">${t('final.wonSub')}</div>` +
        `<div class="wave-reached"><span>${t('waves.label')}</span><b>${v.wave}</b></div><div class="time">${kills}</div>` +
        `<div class="victory-ask"><b>${t('final.ask')}</b><span>${t('final.askSub')}</span></div>` +
        `<div class="btns"><button type="button" data-a="finish" disabled><span class="h-key">E</span>${t('final.finish')}</button>` +
        `<button type="button" class="primary" data-a="endless" disabled><span class="h-key">Enter</span>${t('final.endless')}${wait}</button></div>`,
      'endless',
      (a) => {
        if (a === 'menu') return this.showVictoryChoice(v, onPick);
        this.hideCards();
        onPick(a === 'endless');
      },
      { KeyE: 'finish' },
    );
  }

  hideCards(): void {
    if (this.cardKeys) window.removeEventListener('keydown', this.cardKeys, true);
    this.cardKeys = null;
    this.r.campend.onclick = null;
    this.r.campcard.classList.remove('cards');
    this.r.campend.classList.add('preload');
    this.cursorFree = false;
    this.root.classList.remove('free-cursor');
  }

  /**
   * The end panel (a campaign level, a waves run): its card, the banner under it, the buttons that
   * wait CAMPAIGN_NEXT_WAIT seconds (all but the menu), the keys (Enter: `primary`, R: again, Esc: menu)
   * and the system's cursor.
   */
  private openEndPanel(card: string, primary: string, onAction: (action: string) => void, keys: Record<string, string> = {}): void {
    const waitUntil = performance.now() + CAMPAIGN_NEXT_WAIT * 1000;
    setHTML(this.r.campcard, card);
    this.r.campcard.classList.remove('waves', 'cards');
    this.r.campend.classList.remove('preload');
    show(this.r.campend, true);
    // The banner under the panel: loaded when the level started (preloadCampaignAd), or now
    const ad = this.r.campad;
    if (ad.hidden && this.adOrPlea(ad.lastElementChild as HTMLElement, 'wide')) ad.hidden = false;
    // (once the caller has finished the panel: the waves' end widens it)
    requestAnimationFrame(() => this.fitEndPanel());
    const waiting = [...this.r.campcard.querySelectorAll<HTMLButtonElement>('button:disabled')];
    const count = this.r.campcard.querySelector<HTMLElement>('.wait');
    const tick = () => {
      const left = Math.ceil((waitUntil - performance.now()) / 1000);
      if (left > 0) {
        if (count) count.textContent = String(left);
        setTimeout(tick, 100);
      } else {
        count?.remove();
        for (const b of waiting) b.disabled = false;
      }
    };
    tick();
    // The system's cursor instead of the game's
    this.cursorFree = true;
    this.root.classList.add('free-cursor');
    const act = (a: string) => {
      if (a !== 'menu' && a !== 'shop' && a !== 'signin' && performance.now() < waitUntil) return;
      if (this.campEndKeys) window.removeEventListener('keydown', this.campEndKeys, true);
      this.campEndKeys = null;
      onAction(a);
    };
    this.r.campend.onclick = (ev) => {
      const el = ev.target as HTMLElement;
      if (el.closest('.bm-open')) return void this.onChest?.(clickAt(ev));
      const b = el.closest<HTMLElement>('[data-a]');
      if (b) act(b.dataset.a!);
    };
    this.campEndKeys = (ev: KeyboardEvent) => {
      // (typing in a box of the panel, the demo's feedback: those keys are the box's; the chest's window has its own)
      const el = ev.target as HTMLElement | null;
      if (chestIsOpen() || el?.closest?.('textarea, input')) return;
      const enter = ev.code === 'Enter' || ev.code === 'NumpadEnter';
      if (enter && el?.closest?.('.bm-open')) return;
      const a = enter ? primary : ev.code === 'KeyR' ? 'retry' : ev.code === 'Escape' ? 'menu' : (keys[ev.code] ?? null);
      if (!a) return;
      ev.preventDefault();
      ev.stopPropagation();
      act(a);
    };
    // A moment before the keys work: the shot or key that ended the level must not skip the panel
    setTimeout(() => {
      if (this.campEndKeys) window.addEventListener('keydown', this.campEndKeys, true);
    }, 600);
  }

  /**
   * The end panel (or the cards) and the banner under it inside the stage: a tall panel shrinks (Erick, 26/10/2026: a
   * run's many cards and upgrades pushed the banner off the screen).
   */
  private fitEndPanel(): void {
    const card = this.r.campcard;
    card.style.zoom = '';
    if (this.r.campend.hidden) return;
    const ad = this.r.campad;
    // In stage pixels: the banner keeps its real size (its rect / the stage's scale), 18 the gap, 24 the margins
    const room = STAGE_H - 24 - (ad.hidden ? 0 : Math.max(ad.getBoundingClientRect().height, 108) / this.k + 18);
    const h = card.offsetHeight;
    if (h > room) card.style.zoom = String(Math.max(0.55, room / h));
  }

  /** A line in the big banner at the top (the waves: a wave starts, is cleared, a power-up taken). */
  // ---------------------------------------------------------------- the demo's finale (ClientGame.startFinale)
  private finaleEl: HTMLElement | null = null;

  /** The finale on: the HUD fades away, its layer over the view; off: gone. */
  finale(on: boolean): void {
    this.root.classList.toggle('finale', on);
    this.finaleEl?.remove();
    this.finaleEl = null;
    if (!on) return;
    this.finaleEl = document.createElement('div');
    this.finaleEl.className = 'h-finale';
    this.finaleEl.innerHTML = '<div class="h-fin-flash"></div><div class="h-fin-bars"></div><div class="h-fin-text"></div>';
    this.root.appendChild(this.finaleEl);
  }

  /** Wave 50's Core showing up (ClientGame.startCoreIntro): the NUCLEAR ALERT's warning in the middle, red. */
  finaleAlert(title: string, sub: string): void {
    const el = this.finaleEl?.querySelector<HTMLElement>('.h-fin-text');
    if (!el) return;
    el.innerHTML = `<b>${esc(title)}</b><span>${esc(sub)}</span>`;
    this.finaleEl!.classList.add('alert', 'banner');
  }

  /** Its warning going away (the camera on its way back). */
  finaleAlertOut(): void {
    this.finaleEl?.classList.add('out');
  }

  /**
   * The Core's scene ending (ClientGame.startCoreIntro): the NUCLEAR ALERT's clock big in the middle of the view, then
   * shrinking into its place in the line at the top (`.h-wev.alarm span`) over `ms`, as the HUD comes back.
   */
  alarmClockFly(text: string, ms: number): void {
    const el = document.createElement('div');
    el.className = 'h-fly-clock';
    el.textContent = text;
    this.root.appendChild(el);
    const rr = this.root.getBoundingClientRect();
    const target = this.root.querySelector<HTMLElement>('.h-wev.alarm span')?.getBoundingClientRect();
    // (its font is the line's: 22 stage pixels; its middle lands on the clock's text, which starts at the span's left edge)
    const size = 22 * this.k;
    el.style.fontSize = `${size}px`;
    const tx = target ? target.left - rr.left + el.offsetWidth / 2 : rr.width / 2;
    const ty = target ? target.top - rr.top + target.height / 2 : 120 * this.k;
    el.style.left = `${tx}px`;
    el.style.top = `${ty}px`;
    const big = (rr.height * 0.16) / size;
    const cx = rr.width / 2 - tx;
    const cy = rr.height / 2 - ty;
    const anim = el.animate(
      [
        { transform: `translate(${cx}px, ${cy}px) translate(-50%, -50%) scale(${big * 0.6})`, opacity: 0, offset: 0 },
        { transform: `translate(${cx}px, ${cy}px) translate(-50%, -50%) scale(${big * 1.05})`, opacity: 1, offset: 0.12 },
        { transform: `translate(${cx}px, ${cy}px) translate(-50%, -50%) scale(${big})`, opacity: 1, offset: 0.35 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1, offset: 0.95 },
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 0, offset: 1 },
      ],
      { duration: ms, easing: 'ease-in-out', fill: 'forwards' },
    );
    anim.onfinish = () => el.remove();
    setTimeout(() => el.remove(), ms + 500);
  }

  /** The bomb of the NUCLEAR ALERT (FINAL): a white flash over the screen, on its own. */
  nukeFlash(short = false, look = ''): void {
    const el = document.createElement('div');
    el.className = `h-finale flash nuke${short ? ' short' : ''} ${look}`;
    el.innerHTML = '<div class="h-fin-flash"></div>';
    this.root.appendChild(el);
    setTimeout(() => el.remove(), short ? 1300 : 3400);
  }

  /**
   * The player was about to fall and didn't (Erick, 28/12/2026: "alive, and he doesn't know why"; the banner was one of the
   * queue's and the Thief's took its place in half a second): the Phoenix card; `fury`: a respawn of
   * Reborn in Fury, in red. The view goes dark but for him, the word large in the middle, the screen's edges alight, and a ring round
   * him that runs out with the seconds nothing can hurt him (updateRebirth).
   */
  rebirth(title: string, sub: string, kind: 'phoenix' | 'fury' = 'phoenix'): void {
    this.rebirthEl?.el.remove();
    const el = document.createElement('div');
    el.className = `h-rebirth ${kind}`;
    el.innerHTML =
      '<div class="rb-dark"></div><div class="rb-edge"></div>' +
      '<svg class="rb-ring" viewBox="0 0 100 100"><circle class="b" cx="50" cy="50" r="44"/><circle class="f" cx="50" cy="50" r="44" pathLength="100"/></svg>' +
      `<div class="rb-text">${kind === 'phoenix' ? `<svg viewBox="0 0 24 24">${CARD_PATHS.phoenix}</svg>` : ''}<b>${esc(title)}</b><span>${esc(sub)}</span></div>`;
    this.root.appendChild(el);
    this.rebirthEl = { el, ring: el.querySelector<SVGElement>('.rb-ring')!, fill: el.querySelector<SVGElement>('.f')!, total: 0, until: performance.now() + 1700, seen: performance.now() };
  }

  /** The rebirth's ring follows the player and empties with his untouchable time. */
  private updateRebirth(me: Player, pt: { x: number; y: number } | null): void {
    const r = this.rebirthEl;
    if (!r) return;
    // (a level may fill just then: the game waits for the card, and so does this, going on from there after the choice)
    const now = performance.now();
    const choosing = !this.r.campend.hidden;
    r.el.classList.toggle('wait', choosing);
    if (choosing) r.until += now - r.seen;
    r.seen = now;
    if (choosing) return;
    // (a blow is stopped until 0.3 s before its end: Player.hitSV)
    const left = me.isAlive ? Math.max(0, me.immuneTime - 0.3) : 0;
    r.total = Math.max(r.total, left);
    if (left <= 0 && now > r.until) {
      r.el.remove();
      this.rebirthEl = null;
      return;
    }
    r.ring.style.visibility = pt && left > 0 ? 'visible' : 'hidden';
    r.el.classList.toggle('safe', left > 0);
    r.fill.style.strokeDashoffset = String(100 * (1 - left / Math.max(0.01, r.total)));
    if (!pt) return;
    r.el.style.setProperty('--x', `${(pt.x - this.view.x).toFixed(1)}px`);
    r.el.style.setProperty('--y', `${(pt.y - this.view.y).toFixed(1)}px`);
  }

  /** The player's blast: a white flash. */
  finaleFlash(): void {
    this.finaleEl?.classList.add('flash');
  }

  /** Congratulations, the demo beaten (`victory`: the full game's Waves won, FINAL). */
  finaleBanner(victory = false): void {
    const el = this.finaleEl?.querySelector<HTMLElement>('.h-fin-text');
    if (!el) return;
    el.innerHTML = victory ? `<b>${t('final.won')}</b><span>${t('final.wonSub')}</span>` : `<b>${t('demo.finaleTitle')}</b><span>${t('demo.finaleSub')}</span>`;
    this.finaleEl!.classList.add('banner');
  }

  /** A banner. `news`: what it is about, and whether it outdates the earlier ones on it: none of them is shown any longer. */
  announceText(title: string, sub: string, color: { c1: string; c2: string; glow: string }, dur = 2.2, onShow?: () => void, news?: { topic: string; outdates: boolean }): void {
    const html = `<div class="ft" style="--c1:${color.c1};--c2:${color.c2};--glow:${color.glow}">${esc(title)}</div>` + (sub ? `<div class="fs">${esc(sub)}</div>` : '');
    if (news?.outdates) {
      this.featQueue = this.featQueue.filter((q) => q.topic !== news.topic);
      if (this.featShown?.topic === news.topic) this.featShown = null;
    }
    if (this.featQueue.length >= 4) this.featQueue.shift();
    this.featQueue.push({ html, dur, prio: 9, onShow, topic: news?.topic });
  }

  /** Everything the waves' header shows, as it shows it (the clocks in whole seconds, the bars in whole hundredths). */
  private headerChanged(w: WavesHud): boolean {
    const k = this.headerWritten.start();
    k.with(w.wave).with(w.phase).with(w.timer).with(w.lives).with(w.livesFull).with(w.kills).with(w.left);
    k.with(w.phase === 'break' ? Math.ceil(w.breakLeft) : Math.ceil(w.waveLeft));
    for (const p of w.powers) k.with(p.kind).with(Math.round((p.left / 15) * 100));
    k.with(w.horde?.level).with(w.horde?.energy).with(w.horde?.need);
    k.with(w.final?.towers).with(w.final && Math.ceil(w.final.left)).with(!!w.final && w.final.left < 30);
    const ev = w.events;
    const g = ev?.goal;
    k.with(ev?.mod).with(g?.kind).with(g?.need).with(g && Math.floor(g.have * 10)).with(g && Math.ceil(g.left));
    k.with(g?.pod?.hit).with(g?.pod && lifeTone(g.pod.life)).with(g?.pod && Math.round(g.pod.life * 100));
    for (const b of w.bossLives) k.with(b.name).with(b.wave).with(Math.round(Math.max(0, b.life) * 100));
    return k.changed;
  }

  /** The waves' header: the wave, what is going on (the break's countdown, the enemies left), the lives, the power-ups on. */
  private updateWavesHeader(w: WavesHud): void {
    // (its height is asked of the page only after a change, or twice a second: asking makes the page lay itself out)
    const changed = this.headerChanged(w);
    if (!changed && this.time < this.headerMeasure) return;
    this.headerMeasure = this.time + 0.5;
    if (changed) this.writeWavesHeader(w);
    // The announcements go under the header, however tall (the Horde's level bar, each boss's bar: they shared the spot)
    const below = this.r.match.offsetTop + this.r.match.offsetHeight + 14;
    this.r.feat.style.top = below > 104 ? `${below}px` : '';
  }

  private writeWavesHeader(w: WavesHud): void {
    const hearts = '♥'.repeat(Math.min(6, Math.max(0, w.lives))) + (w.lives > 6 ? `+${w.lives - 6}` : '') + (w.livesFull ? `<b class="max">${t('waves.livesMax')}</b>` : '');
    // (the tutorial has no clocks: its script brings the waves)
    const left = w.left === 1 ? t('waves.leftOne') : t('waves.left', { n: w.left });
    const doing = w.final
      ? w.final.towers
        ? t('final.towers', { n: w.final.towers })
        : t('final.core')
      : w.phase === 'break'
        ? w.timer
          ? t('waves.nextIn', { s: Math.ceil(w.breakLeft) })
          : t('waves.breakHint')
        : w.timer
          ? `${left} · ${t('waves.nextIn', { s: Math.ceil(w.waveLeft) })}`
          : left;
    const powers = w.powers.length
      ? `<span class="h-powers">` +
        w.powers.map((p) => `<span title="${t(`power.${p.kind}` as Key)}"><img src="${powerIconUrl(p.kind)}" alt="" /><i style="width:${Math.round((p.left / 15) * 100)}%"></i></span>`).join('') +
        `</span>`
      : '';
    let html =
      `<div class="h-wave"><span>${t('waves.label')}</span><b>${w.wave}</b></div>` +
      `<div class="h-mode">${doing}</div>` +
      `<div class="h-camp"><span class="hearts" title="${t('waves.lives')}">${hearts || '—'}</span><span>${t(w.kills === 1 ? 'end.oneKill' : 'end.kills', { n: w.kills })}</span>${powers}</div>`;
    // The Horde: the level, and the energy toward the next one
    if (w.horde) {
      const h = w.horde;
      html += `<div class="h-xp" title="${t('horde.energy', { n: h.energy, need: h.need })}"><b>${t('horde.level', { n: h.level })}</b><span><i style="width:${Math.round(Math.min(1, h.energy / h.need) * 100)}%"></i></span></div>`;
    }
    // The end of the Waves (FINAL): the NUCLEAR ALERT's clock, red and beating faster in its last half minute
    if (w.final) html += `<div class="h-wev alarm${w.final.left < 30 ? ' late' : ''}">${NUKE_ICON}<b>${t('final.alarm')}</b><span>${clock(Math.ceil(w.final.left))}</span></div>`;
    // The waves between the bosses (src/client/wavesEvents.ts): the wave's modifier, or its challenge and how far it is
    const ev = w.events;
    if (ev?.mod && w.phase === 'fight') html += `<div class="h-wev mod">${MOD_ICON[ev.mod]}<b>${t(`wev.mod.${ev.mod}` as Key)}</b><span>${t(`wev.mod.${ev.mod}.sub` as Key)}</span></div>`;
    if (ev?.goal) {
      const g = ev.goal;
      const done = g.kind === 'frenzy' ? `${g.have} / ${g.need}` : g.kind === 'zone' ? `${num(Math.floor(g.have * 10) / 10)} / ${g.need} s` : '';
      html += `<div class="h-wev goal ${g.kind}${g.pod?.hit ? ' hit' : ''}">${GOAL_ICON}<b>${t(`wev.goal.${g.kind}` as Key).replace(/^¡|\s*[!！]$/g, '')}</b><span>${done ? `${done} · ` : ''}${t('wev.goal.left', { s: Math.ceil(g.left) })}</span></div>`;
      // (the tech crate's life, for when it is off the screen)
      if (g.pod) html += `<div class="h-podlife${g.pod.hit ? ' hit' : ''}"><i class="f ${lifeTone(g.pod.life)}" style="width:${Math.round(g.pod.life * 100)}%"></i></div>`;
    }
    // Every boss standing, the oldest first (one may outlive its wave), its wave beside its name
    for (const b of w.bossLives) {
      html += `<div class="h-boss"><b>${esc(b.name)} <small>· ${t('workshop.waveN', { n: b.wave })}</small></b><span><i style="width:${Math.round(Math.max(0, b.life) * 100)}%"></i></span></div>`;
    }
    setHTML(this.r.match, html);
  }

  /** The waves' Tab (Erick, 01/11/2026: the bots' table told nothing): the player's stats. */
  private updateWavesStats(f: HudFrame): void {
    const s = this.wavesStats(f);
    setHTML(this.r.wstats, `<div class="h-thead"><div><h2>${t('wstats.title')}</h2><p>${s.sub}</p></div></div>${s.body}`);
  }

  /**
   * The player's stats in the waves (the Tab, and the pause screen since 02/11/2026) as they are now (life, shield,
   * damage, attack speed, speed, defence, critical, dodge), the run's upgrades by name and level, the cards with what
   * each one does at its level; `sub` is the line under the title (the wave, the kills, the record).
   */
  private wavesStats(f: HudFrame): { sub: string; grid: string; body: string } {
    const w = f.waves!;
    const me = f.me;
    const x = (v: number) => `×${num(Math.round(v * 100) / 100)}`;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const stat = (label: string, value: string, on: boolean) => `<div class="h-wst${on ? ' on' : ''}"><span>${label}</span><b>${value}</b></div>`;
    const defence = 1 - me.armor;
    const stats =
      stat(t('up.life'), `${Math.round(Math.max(0, me.life) * me.lifeMax * 100)} / ${Math.round(me.lifeMax * 100)}`, me.lifeMax > 1) +
      stat(t('up.barrier'), me.barrierMax > 0 ? `${Math.round(me.barrier * 100)} / ${Math.round(me.barrierMax * 100)}` : '—', me.barrierMax > 0) +
      stat(t('up.damage'), x(me.damageBoost * me.mainBoost), me.damageBoost * me.mainBoost > 1) +
      stat(t('up.fire'), x(me.fireBoost), me.fireBoost > 1) +
      stat(t('up.speed'), x(me.speedBoost * me.typeSpeed), me.speedBoost * me.typeSpeed > 1) +
      stat(t('up.armor'), defence > 0.005 ? `−${pct(defence)}` : '0%', defence > 0.005) +
      stat(t('card.crit'), pct(me.critOdds), me.critOdds > 0) +
      stat(t('card.dodge'), pct(me.dodgeChance), me.dodgeChance > 0);
    const perms = w.perms.length
      ? w.perms
          .map((p) => `<div class="h-wsp${p.full ? ' full' : ''}"><img src="${powerIconUrl(p.kind)}" alt="" /><span>${t(`power.${p.kind}` as Key)}</span><b>${t('waves.permLevel', { n: p.level })}</b>${p.full ? `<i class="h-max">${t('waves.livesMax')}</i>` : ''}</div>`)
          .join('')
      : `<div class="h-wsnone">${t('wstats.none')}</div>`;
    const cards = w.cards.length
      ? w.cards
          .map((c) => {
            const def = cardDef(c.id);
            return (
              `<div class="h-wsc ${def.rarity}">${cardIcon(c.id, 'h-cardmini')}<div><b>${t(`card.${c.id}`)} <em>${def.max === Infinity ? t('waves.permLevel', { n: c.level }) : `${c.level}/${def.max}`}</em></b>` +
              `<small>${t(`card.${c.id}.desc`, { v: cardValue(c.id, c.level) })}</small></div></div>`
            );
          })
          .join('')
      : `<div class="h-wsnone">${t('wstats.none')}</div>`;
    const grid = `<div class="h-wsgrid">${stats}</div>`;
    return {
      sub: `${t('waves.label')} ${w.wave} · ${t(w.kills === 1 ? 'end.oneKill' : 'end.kills', { n: w.kills })}${w.record ? ` · ${t('waves.record', { n: w.record })}` : ''}`,
      grid,
      body:
        grid +
        `<div class="h-wscols"><section><h3>${t('waves.upgrades')}</h3><div class="h-wsperms">${perms}</div></section>` +
        `<section><h3>${t('wstats.cards')}</h3><div class="h-wscards">${cards}</div></section></div>`,
    };
  }

  /**
   * The waves' pause (WeaponPicker.renderPauseB): the run's facts for the left column, the stats as the Tab shows them,
   * the cards (icon, level pips, what each one does at its level) and the run's upgrades for the right one's two tabs.
   */
  private pauseView(f: HudFrame): PauseView {
    const w = f.waves!;
    const stats = this.wavesStats(f).grid;
    const facts: PauseView['facts'] = [{ label: t('demo.kills'), value: bigNum(w.kills) }];
    if (w.horde) facts.push({ label: t('vesuvius.levelLabel'), value: String(w.horde.level) });
    if (w.record) facts.push({ label: t('account.record'), value: `${t('waves.label')} ${w.record}` });
    if (w.cores) facts.push({ label: t('workshop.cores'), value: `+${bigNum(w.cores)}`, cls: 'cores' });
    return {
      wave: w.wave,
      facts,
      stats,
      cards: w.cards.map((c) => {
        const def = cardDef(c.id);
        const capped = def.max !== Infinity && def.max <= 6;
        return {
          id: c.id,
          icon: cardIcon(c.id, 'h-pcico'),
          name: t(`card.${c.id}`),
          rarity: def.rarity,
          rarityName: t(`cards.${def.rarity}` as Key),
          level: capped ? `${c.level}/${def.max}` : t('waves.permLevel', { n: c.level }),
          pips: capped ? def.max : 0,
          on: c.level,
          desc: t(`card.${c.id}.desc`, { v: cardValue(c.id, c.level) }),
        };
      }),
      perms: w.perms.map((p) => ({ icon: powerIconUrl(p.kind), name: t(`power.${p.kind}` as Key), level: t('waves.permLevel', { n: p.level }), full: p.full })),
    };
  }

  /** The waves' corner panel: the enemies of the wave still to beat, the record. */
  private updateWavesBoard(w: WavesHud): void {
    const k = this.boardWritten.start();
    k.with(w.phase).with(w.left).with(w.total).with(w.record).with(w.cores).with(w.horde?.essence);
    k.with(w.perms.length);
    for (const p of w.perms) k.with(p.kind).with(p.level).with(p.full);
    for (const c of w.cards) k.with(c.id).with(c.level);
    if (!k.changed) return;
    let html = `<div class="h-bhead"><span class="h-label">${t('campaign.enemies')}</span><span class="sp"></span></div>`;
    html +=
      w.phase === 'fight'
        ? `<div class="h-ecount"><b>${w.left}</b><span>/ ${w.total}</span><small>${t('waves.toBeat')}</small></div>`
        : `<div class="h-wbreak">${t('waves.breakHint')}</div>`;
    // (the waves' strength against wave 1's, "Life ×7 · Damage ×4.3", left the panel on 28/10/2026: Erick)
    // The permanent power-ups taken, by level (Erick, 28/10/2026: the percentages, 7% a level of speed, read oddly, and a
    // change of balance would show)
    if (w.perms.length)
      html +=
        `<div class="h-perms"><span class="h-label">${t('waves.upgrades')}</span><div>` +
        w.perms
          .map((p) => `<span class="${p.full ? 'full' : ''}" title="${t(`power.${p.kind}` as Key)} · ${t('waves.permLevel', { n: p.level })}${p.full ? ` · ${t('waves.permFull')}` : ''}"><img src="${powerIconUrl(p.kind)}" alt="" /><b>${p.level}</b></span>`)
          .join('') +
        `</div></div>`;
    if (w.record) html += `<div class="h-wrec">${t('waves.record', { n: w.record })}</div>`;
    if (w.cores) html += `<div class="h-wcores">${CORE_SVG}${t('waves.coresRun', { n: bigNum(w.cores) })}</div>`;
    if (w.horde?.essence) html += `<div class="h-wcores essence">${ESSENCE_SVG}${t('horde.essenceRun', { n: bigNum(w.horde.essence) })}</div>`;
    // The cards taken, with their levels
    if (w.cards.length)
      html += `<div class="h-wcards">${w.cards.map((c) => `<span class="${cardDef(c.id).rarity}" title="${t(`card.${c.id}`)}">${cardIcon(c.id, 'h-cardmini')}<b>${c.level}</b></span>`).join('')}</div>`;
    setHTML(this.r.board, html);
  }

  /**
   * The Vesuvius's header: the phase, what is going on, the lives, the kills, the time; and the volcano's bar, with its
   * points and the marks where the next phases begin.
   */
  private updateVesuviusHeader(v: VesuviusHud): void {
    const hearts = '♥'.repeat(Math.min(6, Math.max(0, v.lives))) + (v.lives > 6 ? `+${v.lives - 6}` : '');
    const doing = v.won ? t('vesuvius.won') : v.erupting ? t('vesuvius.erupting') : t(v.phase === 1 ? 'vesuvius.hint1' : v.phase === 2 ? 'vesuvius.hint2' : 'vesuvius.hint3');
    const marks = VES.phaseAt.map((at) => `<em style="left:${(at * 100).toFixed(2)}%"></em>`).join('');
    // The crates' 15 s power-ups on, as in the Waves
    const powers = v.powers.length
      ? `<span class="h-powers">` +
        v.powers.map((p) => `<span title="${t(`power.${p.kind}` as Key)}"><img src="${powerIconUrl(p.kind)}" alt="" /><i style="width:${Math.round((p.left / 15) * 100)}%"></i></span>`).join('') +
        `</span>`
      : '';
    const html =
      `<div class="h-wave"><span>${t('vesuvius.phaseLabel')}</span><b>${v.phase}</b><span>/ 3</span></div>` +
      `<div class="h-mode">${doing}</div>` +
      `<div class="h-camp"><span class="hearts" title="${t('waves.lives')}">${hearts || '—'}</span><span>${t(v.kills === 1 ? 'end.oneKill' : 'end.kills', { n: v.kills })}</span><span>${clock(v.time)}</span>${powers}</div>` +
      `<div class="h-boss vs${v.erupting ? ' immune' : ''}"><b>${esc(v.bossName)}</b><span><i style="width:${(Math.max(0, v.bossLife) * 100).toFixed(2)}%"></i>${marks}</span>` +
      `<small>${v.erupting ? t('vesuvius.immune') : `${bigNum(v.bossPoints)} / ${bigNum(v.bossMax)}`}</small></div>`;
    setHTML(this.r.match, html);
    // The announcements under the volcano's bar and its points
    this.r.feat.classList.toggle('lower', true);
  }

  /** The Vesuvius's corner panel: the three phases (done, now, to come), the best time, the Obsidian of the run. */
  private updateVesuviusBoard(v: VesuviusHud): void {
    let html = `<div class="h-bhead"><span class="h-label">${t('vesuvius.name')}</span><span class="sp"></span><span class="h-vlevel">${t('vesuvius.levelN', { n: bigNum(v.level) })}</span></div><div class="h-vphases">`;
    for (const n of [1, 2, 3]) {
      const cls = v.won || n < v.phase ? 'done' : n === v.phase ? 'on' : '';
      html += `<span class="${cls}"><b>${n}</b>${t(n === 1 ? 'vesuvius.short1' : n === 2 ? 'vesuvius.short2' : 'vesuvius.short3')}</span>`;
    }
    html += `</div>`;
    if (v.best !== null) html += `<div class="h-wrec">${t('vesuvius.best', { time: clock(v.best) })}</div>`;
    html += `<div class="h-wcores obsidian">${OBSIDIAN_SVG}${t('vesuvius.obsidianRun', { n: bigNum(v.obsidian) })}</div>`;
    setHTML(this.r.board, html);
  }

  /** Our record before this match (online), or null (offline: no record). */
  setRecord(kills: number | null): void {
    this.recordBefore = kills;
  }

  /**
   * End of a match, "Your match": our kills (a new personal record?), longest streak and deaths. With bots
   * in the room only the kills on people count (as for the account's stats): those, and a note saying so.
   */
  private updateMine(f: HudFrame): void {
    const me = f.me;
    const before = this.recordBefore;
    const n = f.vsPeople ? f.vsPeople.kills : me.kills;
    // Like the account's stats: a match counts after 30 s played
    const isRecord = before !== null && n > before && n > 0 && me.timePlayedCurGame >= 30;
    const kills = t(n === 1 ? 'end.oneKill' : 'end.kills', { n });
    const head = isRecord
      ? `<div class="rec"><span>${t('end.newRecord')}</span><b>${kills}</b></div>`
      : `<div class="kills"><b>${kills}</b>${before ? `<small>${t('end.record', { n: before })}</small>` : ''}</div>`;
    const html =
      `<span class="h-label">${t('end.title')}</span>${head}` +
      (f.vsPeople ? `<p class="note">${t('end.botsNote')}</p>` : '') +
      `<div class="row"><span>${t('end.bestStreak')}</span><b>${me.feats.bestStreak}</b></div>` +
      `<div class="row"><span>${t('table.deaths')}</span><b>${me.deaths}</b></div>`;
    if (html !== this.mineHtml) {
      this.mineHtml = html;
      setHTML(this.r.mine, html);
    }
  }

  /** The map vote opened, its counts changed, or it closed (null). */
  setVote(vote: { maps: string[]; counts: number[]; mine: number } | null): void {
    this.vote = vote;
  }

  // ---------------------------------------------------------------- every frame

  update(dt: number, f: HudFrame): void {
    this.lastFrame = f;
    this.time += dt;
    this.hit = Math.max(0, this.hit - dt);
    const me = f.me;
    const alive = me.isAlive;
    if (alive && !this.wasAlive) {
      this.death = null;
      this.life = { kills: 0, dmgAtSpawn: me.dmg, start: this.time, length: 0 };
      this.picker.joined = true;
    } else if (!alive && this.wasAlive) {
      this.life.length = this.time - this.life.start;
    }
    this.wasAlive = alive;

    const playing = f.roundState === GAME_PLAYING;
    if (playing) this.roundOverAt = null;
    else this.roundOverAt ??= this.time;
    const spectator = me.teamID === PLAYER_TEAM_SPECTATOR;
    if (spectator) this.death = null; // back from watching: no old death card
    if (this.picker.spectating !== spectator) {
      this.picker.spectating = spectator;
      if (this.picker.visible) this.picker.render();
    }
    const menu = this.picker.visible;
    const table = !menu && (f.showScores || !playing);
    // The campaign has no respawn: its end panel instead of the death screen
    const deadScreen = !menu && !table && playing && !alive && !spectator && !f.campaign && !f.waves?.over && !f.vesuvius?.over;
    const liveHud = !menu && !table && alive && !spectator;
    this.deadScreen = deadScreen;

    const r = this.r;
    // (not in the Waves: the names of the Orbs brought down said nothing there, Erick 06/12/2026)
    show(r.feed, !menu && !table && !f.waves);
    show(r.match, !menu && !table);
    // (the shooting range has no scores to show: its objective instead)
    show(r.board, !menu && !table && !(f.tutorial && !f.waves));
    r.board.classList.toggle('waves', !!f.waves);
    show(r.chat, !menu && !table);
    show(r.minimap, !menu && !table && !deadScreen);
    show(r.health, liveHud);
    show(r.weapons, liveHud);
    show(r.spec, !menu && !table && spectator);
    show(r.tags, !menu && !table && !deadScreen);
    show(r.deadCard, deadScreen && !!this.death);
    show(r.respawn, deadScreen);
    // The waves: the same weapons at every spawn, no choice
    show(r.next, deadScreen && enabledPrimaries().length > 0 && !f.waves && !f.vesuvius);
    // The waves' Tab: the player's stats, not the bots' table (Erick, 01/11/2026)
    const stats = table && !!f.waves && !f.waves.over && playing;
    show(r.scores, table && !stats);
    show(r.wstats, stats);
    show(r.banner, !menu && !playing);
    this.updateFeat(playing, !menu && !table && !f.campaign?.over && !f.waves?.over && !f.vesuvius?.over);
    // A tutorial's objective, and under the range's targets their damage and DPS
    show(r.tut, !menu && !table && !!f.tutorial);
    r.tut.classList.toggle('alone', !f.waves);
    if (f.tutorial && !menu && !table) this.updateTutorial(f.tutorial);
    this.updateMeters(f, !menu && !table && !deadScreen);
    // End of a match: our summary, then the map vote, beside the score table
    const endSide = !menu && !playing;
    this.voting = endSide && !!this.vote;
    show(r.endside, endSide);
    show(r.vote, this.voting);
    r.scores.classList.toggle('voting', endSide);
    if (endSide) this.updateMine(f);
    if (this.voting) this.updateVote(f);
    const carrying = liveHud && f.game.gameType === GAME_TYPE_CTF && f.game.carriedFlag(me) >= 0;
    show(r.carry, carrying);
    if (carrying) this.updateCarry(f);

    if (!menu && !table) {
      this.updateFeed();
      this.updateMatch(f);
      this.updateBoard(f);
      this.updateChat(f, deadScreen);
    }
    if (!menu && !table && !deadScreen) this.updateTags(f);
    if (!table) this.updateDamage(f);
    if (!menu && !table && !deadScreen) this.drawMinimap(f);
    if (liveHud) {
      this.updateHealth(me);
      this.updateWeapons(me);
    }
    this.updateAbilities(f.waves ?? f.vesuvius, liveHud);
    this.updatePickHint(f, liveHud);
    if (deadScreen) this.updateDeath(f);
    this.updateKiller(f, deadScreen);
    if (stats) this.updateWavesStats(f);
    else if (table) this.updateTable(f, playing);
    if (menu) this.picker.updateStats();
    if (!menu && !playing) this.updateBanner(f);
    this.updateCursors(f, !menu && alive && !spectator, !menu && deadScreen);
    // A banner on the right, every mode but the campaign: on the death screen and in the Esc menu
    this.updateSideAd(!f.campaign && !f.waves?.over && !f.vesuvius?.over && (menu || deadScreen), menu);
  }

  /**
   * The side banner (300x250, src/client/ads.ts: only where ads are allowed). One frame for the
   * death screen and the Esc menu, loaded again when it shows after SIDE_AD_REFRESH seconds, not at
   * every death. In the menu the weapon cards move left to make room.
   */
  private updateSideAd(want: boolean, menu: boolean): void {
    const host = this.r.sidead.lastElementChild as HTMLElement;
    // An ad blocker on: the spot asks for support instead (nothing to load)
    const plea = want && !adsAllowed() && adBlockFound();
    if (plea && !host.querySelector('.h-plea')) this.adOrPlea(host, 'rect');
    let on = plea || (want && adsAllowed());
    if (on && !plea && !this.sideAdOn) {
      // Loaded at the start of the match (preloadSideAd); a new ad after a while, swapped in once loaded
      if (!host.firstChild) {
        if (mountAd(host, 'rect')) this.sideAdAt = this.time;
        else on = false;
      } else if (this.time - this.sideAdAt > SIDE_AD_REFRESH) {
        refreshAd(host, 'rect');
        this.sideAdAt = this.time;
      }
    }
    if (on !== this.sideAdOn) {
      this.sideAdOn = on;
      // Off: kept laid out but unseen while it has an ad, so it is ready for the next time
      this.r.sidead.classList.toggle('preload', !on);
      show(this.r.sidead, on || (!!host.firstChild && adsAllowed()));
    }
    this.picker.el.classList.toggle('with-ad', on && menu);
    if (on) this.placeSideAd(menu);
  }

  /**
   * On the death screen the banner keeps clear of the corner panel (Erick, 26/10/2026: a waves run's upgrades made it
   * tall and the banner covered it): in the middle of the right side, or under the panel, or on the left side when
   * there is no room under it.
   */
  private placeSideAd(menu: boolean): void {
    const ad = this.r.sidead;
    const board = this.r.board;
    const h = ad.offsetHeight;
    const middle = (STAGE_H - h) / 2;
    const under = !menu && !board.hidden && board.offsetHeight > 0 ? board.offsetTop + board.offsetHeight + 14 : 0;
    const top = Math.max(middle, under);
    const left = top + h > STAGE_H - 20;
    ad.classList.toggle('left', left);
    ad.style.top = left || top === middle ? '' : `${top}px`;
    ad.style.transform = left || top === middle ? '' : 'none';
  }

  /**
   * A banner in `host`, or with an ad blocker on, a kind word in its place (Erick, 20/10/2026: "want to support this
   * free project? Turn off the ad blocker"); false: neither, the spot stays hidden (no ads here, or refused).
   */
  private adOrPlea(host: HTMLElement, slot: 'rect' | 'wide'): boolean {
    const plea = !mountAd(host, slot) && adBlockFound();
    host.parentElement?.classList.toggle('plea', plea);
    if (!plea) return !!host.firstChild;
    host.innerHTML =
      `<div class="h-plea${slot === 'wide' ? ' wide' : ''}">${PLEA_HEART}` +
      `<div><b>${esc(t('ads.pleaTitle'))}</b><span>${esc(t('ads.pleaText'))}</span></div></div>`;
    return true;
  }

  /** A match starts: the side banner loads now, unseen, so the first death or Esc shows it ready. */
  preloadSideAd(): void {
    const host = this.r.sidead.lastElementChild as HTMLElement;
    if (!mountAd(host, 'rect')) return;
    this.sideAdAt = this.time;
    this.r.sidead.classList.add('preload');
    show(this.r.sidead, true);
  }

  /** "F · Take the shotgun": over a weapon on the floor (the game takes it within half a cell). */
  private pickHintFor = -1;
  private updatePickHint(f: HudFrame, live: boolean): void {
    let id = -1;
    if (live) {
      const pos = f.me.currentCF.position;
      for (const p of f.game.projectiles) {
        if (p.projectileType !== PROJECTILE_DROPED_WEAPON || p.needToBeDeleted) continue;
        if (Math.hypot(p.currentCF.position.x - pos.x, p.currentCF.position.y - pos.y) <= 0.5) {
          id = p.weaponID;
          break;
        }
      }
    }
    if (id === this.pickHintFor) return;
    this.pickHintFor = id;
    if (id >= 0) setHTML(this.r.pickHint, `<span class="h-key">${keyLabel(bindings.pickUp)}</span>${t('hud.pickup', { weapon: weaponInfo(id).name })}`);
    show(this.r.pickHint, id >= 0);
  }

  private toStage(x: number, y: number): [number, number] {
    return [(x - this.view.x) / this.k, (y - this.view.y) / this.k];
  }

  private avatar(skin: SkinInfo | null): string {
    const url = skin ? this.art.orb(skin) : undefined;
    if (url) return `<img src="${url}" alt="">`;
    return `<span class="h-av" style="--av:${skin ? rgb(skin.greenDecal) : '#6b7bd6'}"></span>`;
  }

  // ---------------------------------------------------------------- top

  private flagImg(flagID: number): string {
    const url = this.art.icon(flagID === 0 ? 'blueFlag' : 'redFlag');
    return url ? `<img class="flag" src="${url}" alt="">` : `<i class="h-fdot t${flagID}"></i>`;
  }

  private updateFeed(): void {
    this.feed = this.feed.filter((e) => this.time - e.t < FEED_LIFE);
    const html = this.feed
      .map((e) => {
        const age = this.time - e.t;
        const aged = [age > FEED_LIFE - 3 ? 'old' : '', age > FEED_LIFE - 0.6 ? 'fade' : ''].join(' ');
        const name = (text: string, team: number, me: boolean): string => `<span class="${[me ? 'me' : '', team >= 0 ? `t${team}` : ''].join(' ')}">${esc(text)}</span>`;
        if (e.kind === 'flag') {
          // Good news for our team in gold, bad news in red
          const tone = e.good ? 'mine' : 'died';
          const line = t(`feed.${e.reason}${e.me ? '.me' : ''}` as Key, { who: name(e.who, e.team, e.me), flag: flagName(e.flagID) });
          return `<div class="h-frow flagev ${tone} ${aged}">${this.flagImg(e.flagID)}${line}</div>`;
        }
        const cls = [e.killerMe ? 'mine' : e.victimMe ? 'died' : '', aged].join(' ');
        const killer = e.killer !== null ? name(e.killer, e.killerTeam, e.killerMe) : '';
        return `<div class="h-frow ${cls}">${killer}${weaponIcon(this.art, e.weaponID, 'white')}${name(e.victim, e.victimTeam, e.victimMe)}</div>`;
      })
      .join('');
    setHTML(this.r.feed, html);
  }

  /** The clock and the mode, with the team scores (and the flags in CTF) around it in team games. */
  private updateMatch(f: HudFrame): void {
    if (f.campaign) {
      this.updateCampaignHeader(f.campaign);
      return;
    }
    if (f.waves) {
      this.updateWavesHeader(f.waves);
      return;
    }
    if (f.vesuvius) {
      this.updateVesuviusHeader(f.vesuvius);
      return;
    }
    if (f.tutorial?.title) {
      setHTML(this.r.match, `<div class="h-mode"><b>${t('tut.label')}</b> · ${esc(f.tutorial.title)}</div>`);
      return;
    }
    const g = f.game;
    const time = sv.sv_gameTimeLimit > 0 ? `<div class="h-clock">${clock(f.timeLeft + 1)}</div>` : '';
    const mode = modeName(modeOfGameType(g.gameType));
    // A private room's warm-up: until its host starts the match
    const warm = f.warmup
      ? `<div class="h-warm"><b>${t('room.warmup')}</b><span>${f.warmup.host ? t('room.warmupHost', { esc: '<span class="h-key">Esc</span>' }) : t('room.warmupWait')}</span></div>`
      : '';
    if (!g.isTeamGame) {
      const goal = sv.sv_scoreLimit > 0 ? ` · <b>${t('hud.firstTo', { n: sv.sv_scoreLimit })}</b>` : '';
      setHTML(this.r.match, `${time}<div class="h-mode">${mode} · ${esc(this.mapName)}${goal}</div>${warm}`);
      return;
    }
    const ctf = g.gameType === GAME_TYPE_CTF;
    const [blue, red, limit] = teamScores(g);
    const goal = limit > 0 ? ` · <b>${t('hud.goal', { n: limit, what: t(ctf ? 'words.captures' : 'words.kills') })}</b>` : '';
    let html =
      `<div class="h-tscore"><span class="h-tpill t0">${this.flagImg(0)}<b>${blue}</b></span>${time || '<span class="h-vs">x</span>'}` +
      `<span class="h-tpill t1"><b>${red}</b>${this.flagImg(1)}</span></div><div class="h-mode">${mode} · ${esc(this.mapName)}${goal}</div>`;
    if (ctf) {
      // Where each flag is (the pods on the minimap blink when theirs is away)
      html += '<div class="h-fstats">';
      for (let i = 0; i < 2; ++i) {
        const s = g.flagState[i];
        const carrier = s >= 0 ? g.players[s] : null;
        const where =
          s === FLAG_ON_POD
            ? t('flagState.base')
            : s === FLAG_DROPPED
              ? t('flagState.ground')
              : carrier
                ? carrier === f.me
                  ? t('flagState.withYou')
                  : t('flagState.with', { name: esc(carrier.name) })
                : t('flagState.gone');
        html += `<span class="h-fstat t${i}${s === FLAG_ON_POD ? '' : ' away'}">${this.flagImg(i)}${where}</span>`;
      }
      html += '</div>';
    }
    setHTML(this.r.match, html + warm);
  }

  /** CTF: carrying the enemy flag. */
  private updateCarry(f: HudFrame): void {
    const own = f.me.teamID;
    const home = f.game.flagState[own] === FLAG_ON_POD;
    setHTML(
      this.r.carry,
      `${this.flagImg(1 - own)}<div><strong>${t('carry.title')}</strong><span>${t(home ? 'carry.home' : 'carry.away')}</span></div>`,
    );
  }

  private updateBoard(f: HudFrame): void {
    if (f.campaign) {
      this.updateEnemies(f.campaign);
      return;
    }
    if (f.waves) {
      this.updateWavesBoard(f.waves);
      return;
    }
    if (f.vesuvius) {
      this.updateVesuviusBoard(f.vesuvius);
      return;
    }
    const g = f.game;
    const rows = ranked(f.players);
    const top = rows.slice(0, 4);
    const mine = rows.indexOf(f.me);
    if (mine >= 4) top[3] = f.me;
    let html = `<div class="h-bhead"><span class="h-label">${t('board.title')}</span><span class="h-key">${keyLabel(bindings.showScore)}</span><span class="sp"></span>`;
    if (f.online && f.pingMs !== null) {
      const ms = Math.round(f.pingMs);
      html += `<span class="h-ping" style="color:${pingColor(ms)}">${signalIcon(ms)} ${ms} ms</span>`;
    }
    html += '</div>';
    if (g.isTeamGame) {
      // Blue against red, as a bar
      const [blue, red] = teamScores(g);
      const share = blue + red > 0 ? Math.round((blue / (blue + red)) * 100) : 50;
      html += `<div class="h-bteams"><b class="t0">${blue}</b><span class="bar"><i style="width:${share}%"></i></span><b class="t1">${red}</b></div>`;
    }
    for (const p of top) {
      const rank = rows.indexOf(p) + 1;
      const cls = [p === f.me ? 'me' : '', rank === 1 ? 'first' : '', p.isAlive ? '' : 'dead', teamClass(g, p.teamID)].join(' ');
      html += `<div class="h-brow ${cls}"><span class="rk">${rank}</span>${this.avatar(p.displaySkin)}<span class="nm">${esc(p.name)}</span><span class="kl">${p.score}</span></div>`;
    }
    const more = rows.length - top.length;
    const foot = [
      more > 0 ? t('board.more', { n: more, players: t(more === 1 ? 'words.player' : 'words.players') }) : '',
      g.isTeamGame && f.me.teamID >= 0 ? `<span class="t${f.me.teamID}">${t('board.you', { team: teamName(f.me.teamID) })}</span>` : '',
    ].filter(Boolean);
    if (foot.length) html += `<div class="h-bfoot">${foot.join(' · ')}</div>`;
    setHTML(this.r.board, html);
  }

  /** The campaign's corner panel: how many enemies are still standing, and each one. */
  private updateEnemies(c: CampaignHud): void {
    const alive = c.enemies.filter((e) => e.alive).length;
    let html =
      `<div class="h-bhead"><span class="h-label">${t('campaign.enemies')}</span><span class="sp"></span></div>` +
      `<div class="h-ecount"><b>${alive}</b><span>/ ${c.enemies.length}</span><small>${t(alive === 1 ? 'campaign.aliveOne' : 'campaign.alive')}</small></div>`;
    for (const e of c.enemies) {
      html +=
        `<div class="h-erow${e.alive ? '' : ' down'}${e.boss ? ' boss' : ''}">${this.avatar(e.skin)}<span class="nm">${esc(e.name)}</span>` +
        (e.alive ? (e.boss ? `<span class="lf"><i style="width:${Math.round(e.life * 100)}%"></i></span>` : '') : `<span class="sk">${SKULL}</span>`) +
        `</div>`;
    }
    setHTML(this.r.board, html);
  }

  // ---------------------------------------------------------------- bottom

  private updateChat(f: HudFrame, deadScreen: boolean): void {
    this.chat = this.chat.filter((c) => this.time - c.t < CHAT_LIFE);
    let html = this.chat
      .map((c) => {
        const fade = this.time - c.t > CHAT_LIFE - 0.6 ? ' fade' : '';
        if (c.name === null) return `<p class="sys${fade}">${esc(c.text)}</p>`;
        return `<p class="${c.kind ?? ''}${fade}"><b>${esc(c.name)}:</b> ${esc(c.text)}</p>`;
      })
      .join('');
    if (f.chatInput !== null) html += `<p class="input"><b>${t('chat.say')}</b> ${esc(f.chatInput)}<span class="caret"></span></p>`;
    else if (f.online && !deadScreen) html += `<p class="hint"><span class="h-key">T</span> ${t('chat.hint')}</p>`;
    setHTML(this.r.chat, html);
    // While dead the death screen takes the left side and the respawn button the bottom centre:
    // the chat goes to the bottom right (the minimap and the weapons are hidden then)
    setStyle(this.r.chat, 'left', deadScreen ? 'auto' : '14px');
    setStyle(this.r.chat, 'right', deadScreen ? '14px' : 'auto');
  }

  private drawMinimap(f: HudFrame): void {
    // (what it shows moves 30 times a second, the simulation's pace: no more than that, whatever the screen's)
    if (this.time < this.miniAt) return;
    this.miniAt = this.time + 0.03;
    const cv = this.r.mini as HTMLCanvasElement;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const px = cv.width;
    ctx.clearRect(0, 0, px, px);
    if (this.walls) ctx.drawImage(this.walls, 0, 0);
    const [w, h] = this.mapSize;
    const cell = px / Math.max(w, h);
    const ox = (px - w * cell) / 2;
    const oy = (px - h * cell) / 2;
    const X = (x: number): number => ox + x * cell;
    const Y = (y: number): number => oy + (h - y) * cell;
    const me = f.me;
    const g = f.game;
    const s = px / MINIMAP_SIZE;
    const TEAM_RGB = ['77,141,255', '255,90,90'];
    const blink = this.time % 0.5 < 0.25;

    // CTF (Game::renderMiniMap): a pod whose flag is away, and each flag where it is now
    if (g.gameType === GAME_TYPE_CTF) {
      for (let i = 0; i < 2; ++i) {
        const pod = g.map.flagPodPos[i];
        ctx.fillStyle = `rgba(${TEAM_RGB[i]},${g.flagState[i] === FLAG_ON_POD ? 0.45 : 0.9})`;
        ctx.fillRect(X(pod.x) - 3 * s, Y(pod.y) - 3 * s, 6 * s, 6 * s);
        if (g.flagState[i] !== FLAG_ON_POD && !blink) continue;
        const at = g.flagPosition(i);
        ctx.save();
        ctx.translate(X(at.x), Y(at.y));
        ctx.scale(s, s);
        ctx.fillStyle = `rgb(${TEAM_RGB[i]})`;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-2, 5);
        ctx.lineTo(-2, -7);
        ctx.lineTo(7, -3.5);
        ctx.lineTo(-2, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // The crates (the Waves, the Vesuvius): a brown dot each (Erick, 31/10/2026), under the Orbs
    for (const c of g.crates) {
      ctx.fillStyle = '#a8713a';
      ctx.strokeStyle = 'rgba(30, 16, 6, 0.9)';
      ctx.lineWidth = 1 * s;
      ctx.beginPath();
      ctx.arc(X(c.position.x), Y(c.position.y), 2.8 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (me.teamID !== PLAYER_TEAM_SPECTATOR) {
      for (const p of f.players) {
        if (!p || p === me || !p.isAlive) continue;
        const pos = p.currentCF.position;
        // Team games: the allies always show, in the team's colour
        if (g.isTeamGame && p.teamID === me.teamID) {
          ctx.fillStyle = `rgb(${TEAM_RGB[p.teamID]})`;
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1 * s;
          ctx.beginPath();
          ctx.arc(X(pos.x), Y(pos.y), 3 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }
        // The Waves' Nest (wavesFoes.ts): always, a purple dot a little bigger (Erick, 20/12/2026)
        if (p.foe === 'nest') {
          ctx.fillStyle = '#b44dff';
          ctx.strokeStyle = 'rgba(30, 6, 40, 0.95)';
          ctx.lineWidth = 1.2 * s;
          ctx.beginPath();
          ctx.arc(X(pos.x), Y(pos.y), 4.2 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }
        // The Waves' Thief: always too, blinking in its crate's blue (the player goes after it round the corners)
        if (p.foe === 'thief') {
          const on = Math.sin(performance.now() / 90) > 0;
          ctx.fillStyle = on ? '#5fb4ff' : '#ffffff';
          ctx.strokeStyle = 'rgba(6, 20, 44, 0.95)';
          ctx.lineWidth = 1.4 * s;
          ctx.beginPath();
          ctx.arc(X(pos.x), Y(pos.y), 4.6 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }
        // Who attacks the Waves' tech crate: always too, in the yellow of their helmets
        if (p.raider) {
          ctx.fillStyle = '#ffbe17';
          ctx.strokeStyle = 'rgba(30, 14, 4, 0.95)';
          ctx.lineWidth = 1.2 * s;
          ctx.beginPath();
          ctx.arc(X(pos.x), Y(pos.y), 3.4 * s, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          continue;
        }
        // Enemies only show while they shoot (Player::firedShowDelay), fading out
        if (p.firedShowDelay <= 0) continue;
        const a = Math.min(1, p.firedShowDelay * 0.5);
        const rgbText = g.isTeamGame ? TEAM_RGB[p.teamID] ?? '255,107,107' : '255,107,107';
        ctx.fillStyle = `rgba(${rgbText},${a})`;
        ctx.beginPath();
        ctx.arc(X(pos.x), Y(pos.y), 3.4 * s, 0, Math.PI * 2);
        ctx.fill();
        if (p.firedShowDelay > 1.5) {
          ctx.strokeStyle = `rgba(${rgbText},${a * 0.6})`;
          ctx.lineWidth = 1.2 * s;
          ctx.beginPath();
          ctx.arc(X(pos.x), Y(pos.y), 7 * s, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    // The Waves' tech crate to defend (POD): always, a beating cyan square, red while it is hit
    for (const c of g.crates) {
      if (c.side < 0) continue;
      const r = (Math.sin(performance.now() / 140) > 0 ? 5 : 4) * s;
      ctx.fillStyle = f.waves?.events?.goal?.pod?.hit ? '#ff4a36' : '#2ee6ff';
      ctx.strokeStyle = 'rgba(4, 16, 28, 0.95)';
      ctx.lineWidth = 1.4 * s;
      ctx.beginPath();
      ctx.rect(X(c.position.x) - r, Y(c.position.y) - r, r * 2, r * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (me.isAlive) {
      const pos = me.currentCF.position;
      ctx.save();
      ctx.translate(X(pos.x), Y(pos.y));
      ctx.rotate((-me.currentCF.angle * Math.PI) / 180);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(5, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      // The original's own arrow: cyan, or yellow in the red team
      ctx.fillStyle = g.isTeamGame && me.teamID === PLAYER_TEAM_RED ? '#ffff55' : '#66ffff';
      ctx.strokeStyle = '#001';
      ctx.lineWidth = 1;
      ctx.lineJoin = 'round';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private updateHealth(me: Player): void {
    const life = Math.max(0, Math.min(1, me.life));
    // The points: a full bar holds 100 (the waves' Workshop Life: up to 150)
    const n = life > 0 ? Math.max(1, Math.round(life * 100 * me.lifeMax)) : 0;
    setText(this.r.hp, String(n));
    // The original colours: (1 - life, life, 0), blinking below a quarter
    const color = rgb([1 - life, life, 0]);
    setStyle(this.r.hpbar, 'width', `${(life * 100).toFixed(1)}%`);
    setStyle(this.r.hpbar, 'background-color', color);
    this.r.hpbar.classList.toggle('low', life <= 0.25);
    this.r.plus.setAttribute('fill', color);
  }

  /** The waves' Workshop abilities (Shift, Q) and its recharging shield, over the life bar. */
  private updateAbilities(w: (Pick<WavesHud, 'abilities' | 'reflector' | 'barrier'> & Partial<Pick<WavesHud, 'mythics'>>) | null, live: boolean): void {
    const r = this.r;
    // The mythic cards that come by themselves (Supernova, Chronos, Avatar): lit while on, the charge filling, the number
    const myths = live ? (w?.mythics ?? []) : [];
    setHTML(
      r.myths,
      myths
        .map((m) => {
          const ready = m.on || m.ready >= 1;
          const cool = ready ? '' : `<i class="h-cool" style="--p:${Math.round(m.ready * 100)}%"></i>`;
          return `<div class="h-panel h-slot h-abil h-myth ${m.id}${m.on ? ' on' : ''}${ready ? ' ready' : ''}" title="${esc(t(`card.${m.id}` as const))}">${cardIcon(m.id, 'h-abico')}<span class="h-key">${esc(m.label)}</span>${cool}</div>`;
        })
        .join(''),
    );
    for (const kind of ['dash', 'shock', 'overload', 'turret'] as const) {
      const a = live ? w?.abilities.find((x) => x.kind === kind) : undefined;
      show(r[kind], !!a);
      if (!a) continue;
      const ready = a.ready >= 1;
      r[kind].classList.toggle('ready', ready);
      r[kind].classList.toggle('on', !!a.on);
      const cool = r[`${kind}Cool`];
      // (while on, its time left in a bar instead of the cooldown: the Overload, Erick 20/12/2026)
      const on = !!a.on && a.left !== undefined;
      show(cool, !ready && !on);
      if (!ready && !on) setStyle(cool, '--p', `${Math.round(a.ready * 100)}%`);
      if (kind === 'overload') {
        show(r.overloadAct, on);
        if (on) setStyle(r.overloadActFill, 'width', `${((a.left ?? 0) * 100).toFixed(1)}%`);
      }
    }
    // The Reflector card: the seconds before its shield comes up, or (lit) before it goes down
    const rf = live ? w?.reflector : null;
    show(r.refl, !!rf);
    if (rf) {
      r.refl.classList.toggle('on', rf.on);
      show(r.reflCool, !rf.on);
      if (!rf.on) setStyle(r.reflCool, '--p', `${Math.round(rf.ready * 100)}%`);
      setText(r.reflLeft, `${Math.ceil(rf.left)} s`);
    }
    const b = live ? w?.barrier : null;
    show(r.shbar, !!b);
    if (b) setStyle(r.shfill, 'width', `${((b.now / b.max) * 100).toFixed(1)}%`);
  }

  /** When fitWeapons last measured the row, by the HUD's clock. */
  private fitAt = -1;

  /**
   * On a narrower view the weapons' row reached under the life panel (Erick, 13/12/2026, with the abilities and the cards'
   * buttons): then the weapon's box shows its icon only (`.compact`, WBOX_NARROW less wide). Measured twice a second, not
   * every frame: each reading makes the browser lay the page out again (half of the HUD's time in the late waves).
   */
  private fitWeapons(): void {
    const row = this.r.weapons;
    if (row.hidden || (this.time >= this.fitAt && this.time - this.fitAt < 0.5) || !row.offsetWidth) return;
    this.fitAt = this.time;
    const box = row.firstElementChild as HTMLElement;
    const compact = box.classList.contains('compact');
    const full = row.offsetWidth + (compact ? WBOX_NARROW : 0);
    const stageW = this.stage.offsetWidth;
    const fits = stageW - 14 - full >= stageW / 2 + 165 + 10;
    if (fits === compact) box.classList.toggle('compact', !fits);
  }

  private updateWeapons(me: Player): void {
    const r = this.r;
    const w = me.weapon;
    const id = w ? w.weaponID : -1;
    if (id >= 0) {
      setHTML(r.wicon, weaponIcon(this.art, id, 'white'));
      setText(r.wname, weaponInfo(id).name);
    }
    this.fitWeapons();
    let extra = '';
    if (w && id === WEAPON_SHOTGUN && sv.sv_enableShotgunReload) {
      const left = Math.max(0, 6 - w.shotInc);
      for (let i = 0; i < 6; i++) extra += `<span class="h-pip${i >= left ? ' off' : ''}"></span>`;
    } else if (w && id === WEAPON_CHAIN_GUN && !me.coolGun) {
      // (the new simulation's chain gun never overheats: Erick, 17/12/2026)
      extra = `<span class="h-label" style="font-size:10px">${t('hud.heat')}</span><span class="h-heat${w.overHeated ? ' hot' : ''}"><i style="width:${Math.round((1 - w.chainOverHeat) * 100)}%"></i></span>`;
    }
    setHTML(r.wextra, extra);

    const melee = me.meleeWeapon;
    show(r.sec, !!melee && sv.sv_enableSecondary);
    if (melee) {
      setHTML(r.secIcon, weaponIcon(this.art, melee.weaponID, 'white'));
      const ready = me.meleeDelay <= 0;
      const progress = ready ? 1 : 1 - me.meleeDelay / Math.max(0.01, melee.fireDelay);
      setStyle(r.secRing, 'stroke-dashoffset', (RING_C * (1 - progress)).toFixed(1));
      setStyle(r.secRing, 'stroke', ready ? '#7aa2ff' : 'rgba(152,163,199,.7)');
    }

    setText(r.grenN, `×${me.nbGrenadeLeft}`);
    r.gren.classList.toggle('empty', me.nbGrenadeLeft <= 0);
    show(r.molo, sv.sv_enableMolotov);
    setText(r.moloN, `×${me.nbMolotovLeft}`);
    r.molo.classList.toggle('empty', me.nbMolotovLeft <= 0);
    // Player::grenadeDelay: the last thrown kind cools down
    const cool = (el: HTMLElement, on: boolean, total: number): void => {
      show(el, on);
      if (on) setStyle(el, '--p', `${Math.round((1 - me.grenadeDelay / total) * 100)}%`);
    };
    cool(r.grenCool, me.grenadeDelay > 0 && me.lastShootWasNade, weaponDefs[WEAPON_GRENADE].fireDelay);
    cool(r.moloCool, me.grenadeDelay > 0 && !me.lastShootWasNade, weaponDefs[WEAPON_COCKTAIL_MOLOTOV].fireDelay);
  }

  // ---------------------------------------------------------------- world labels and cursors

  /**
   * The names over the other orbs, with a life bar under the name once they are hurt (all modes; ours
   * is the HUD's big bar). The life lost stays white a moment, then shrinks: how much a hit took.
   */
  private updateTags(f: HudFrame): void {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(0, now - this.hpTime));
    this.hpTime = now;
    let n = 0;
    // The Darkness modifier (WAVE_MODS.dark): light only around the player; no tags out in the dark
    const dark = !!f.waves?.events?.dark && !this.finaleEl;
    if (!dark) this.labels.light = null;
    let light: [number, number] | null = null;
    if (dark) {
      const me = f.project(f.me);
      if (me) {
        light = this.toStage(me.x, me.y);
        this.labels.light = { x: light[0], y: light[1], ...WAVE_MODS.dark };
      }
    }
    for (const p of f.players) {
      if (!p || p === f.me || !p.isAlive) continue;
      // The volcano: its name and bar are the header's (its tag sat on the header when it was at the top of the view)
      if (f.vesuvius && p.pointScale > 1) continue;
      const pt = f.project(p);
      if (!pt) continue;
      // The Waves and the Horde: no names over the Orbs (Erick, 06/12/2026; the Horde's swarm since 16/11), only the mark
      // of an elite, a mini-boss or a boss, the nuke's fuse and the bar of one hurt
      const swarm = !!f.waves;
      if (light) {
        const [sx, sy] = this.toStage(pt.x, pt.y);
        if (Math.hypot(sx - light[0], sy - light[1]) > WAVE_MODS.dark.dark) continue;
      }
      if (swarm && !p.badges.length && p.countdown <= 0 && p.life >= 0.995 && !this.hpTrail.has(p.playerID)) continue;
      const life = Math.max(0, Math.min(1, p.life));
      const trail = followLife(this.hpTrail.get(p.playerID), life, now, dt);
      this.hpTrail.set(p.playerID, trail);
      const hurt = life < 0.995 || trail.life > life + 0.005;
      const big = p.radius > 0.3;
      // (nothing over it but the bar: no pill around an empty name)
      const bare = swarm && !p.badges.length && (p.countdown <= 0 || p.foe === 'thief');
      const [x, y] = this.toStage(pt.x, pt.top);
      // The Waves' (no name, no seconds left): drawn with the view, all in one go
      if (swarm && p.countdown <= 0) {
        if (this.finaleEl) continue;
        const team = teamClass(f.game, p.teamID);
        // (the marks step up for the bar under them, as in hud.css: .h-tag.hurt, .h-tbar)
        const feet = y - (hurt ? (big ? 13 : 11) : 0);
        if (!bare) this.labels.pill(x, feet, p.badges, team);
        if (hurt) this.labels.bar(x, bare ? y - 6 : feet + 3, big, life, trail.life, lifeTone(life), team);
        continue;
      }
      let el = this.tagEls[n];
      if (!el) {
        el = document.createElement('span');
        el.className = 'h-tag';
        el.innerHTML = '<span class="nm"></span><span class="h-tbar"><i class="g"></i><i class="f"></i></span>';
        this.r.tags.appendChild(el);
        this.tagEls.push(el);
      }
      n++;
      show(el, true);
      const cls = `h-tag ${teamClass(f.game, p.teamID)}${hurt ? ' hurt' : ''}${big ? ' big' : ''}${bare ? ' bare' : ''}`.replace(/\s+/g, ' ').trim();
      if (el.className !== cls) el.className = cls;
      // ping > 12 network frames: the original's *LAGGER* tag; online, the bots filling the room say so
      const mark = f.online && p.isBot ? `<span class="bot">${t('table.bot')}</span>` : p.pingFrames > 12 ? '<span class="lag">LAG</span>' : '';
      // The waves' nuke bot armed: the seconds left over its head (the Thief's, before it is gone: blue, no bomb)
      const fuse = p.countdown > 0 ? `<b class="h-fuse${p.foe === 'thief' ? ' loot' : ''}">${Math.ceil(p.countdown)}</b>` : '';
      setHTML(el.firstElementChild as HTMLElement, fuse + p.badges.map((b) => BADGE_ICON[b] ?? '').join('') + (swarm ? '' : esc(p.name) + mark));
      if (hurt) {
        const bar = el.lastElementChild as HTMLElement;
        const fill = bar.lastElementChild as HTMLElement;
        (bar.firstElementChild as HTMLElement).style.width = `${(trail.life * 100).toFixed(1)}%`;
        fill.style.width = `${(life * 100).toFixed(1)}%`;
        const tone = lifeTone(life);
        if (fill.className !== `f ${tone}`) fill.className = `f ${tone}`;
      }
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (let i = n; i < this.tagEls.length; i++) show(this.tagEls[i], false);
    this.updateCrateBar(f, now, dt);
    this.updateOwnBar(f, dt);
    if (this.rebirthEl) this.updateRebirth(f.me, f.project(f.me));
    // Trails of players gone (left, dead) are forgotten
    if (this.hpTrail.size > 64) this.hpTrail.clear();
    for (const [id] of this.hpTrail) if (!f.players[id]?.isAlive) this.hpTrail.delete(id);
  }

  /**
   * The life of the Waves' tech crate (POD) over it: the Orbs' bar, bigger and always there, its edge red while it is hit
   * (Erick, 01/01/2027: a friend of his never saw it taking damage; it was a thin line under its load's bar, in the smoke).
   * The crate off the screen, a mark at the screen's edge instead, with the way to it and its life.
   */
  private updateCrateBar(f: HudFrame, now: number, dt: number): void {
    const pod = f.waves?.events?.goal?.pod;
    if (!pod || !f.crate) {
      for (const el of [this.crateBar, this.crateMark]) if (el) show(el, false);
      if (!pod) this.crateTrail = undefined;
      return;
    }
    const [x, y] = this.toStage(f.crate.x, f.crate.y);
    const wide = this.view.w / this.k;
    const off = x < 0 || x > wide || y < 0 || y > STAGE_H + 40;
    const tone = `f ${lifeTone(pod.life)}`;
    const width = `${(pod.life * 100).toFixed(1)}%`;
    if (this.crateMark) show(this.crateMark, off);
    if (off) {
      if (!this.crateMark) {
        this.crateMark = document.createElement('span');
        this.crateMark.innerHTML = `<i class="w"></i>${CRATE_ICON}<span><i></i></span>`;
        this.r.tags.appendChild(this.crateMark);
      }
      const mark = this.crateMark;
      const cls = `h-cratemark${pod.hit ? ' hit' : ''}`;
      if (mark.className !== cls) mark.className = cls;
      // On the way to it from the middle, inside the panels
      const [dx, dy] = [x - wide / 2, y - STAGE_H / 2];
      const k = Math.min((wide / 2 - MARK_IN.side) / Math.abs(dx || 1), (dy > 0 ? STAGE_H / 2 - MARK_IN.bottom : STAGE_H / 2 - MARK_IN.top) / Math.abs(dy || 1));
      mark.style.transform = `translate(${(wide / 2 + dx * k).toFixed(1)}px, ${(STAGE_H / 2 + dy * k).toFixed(1)}px)`;
      (mark.firstElementChild as HTMLElement).style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
      const fill = mark.lastElementChild!.firstElementChild as HTMLElement;
      if (fill.className !== tone) fill.className = tone;
      fill.style.width = width;
      if (this.crateBar) show(this.crateBar, false);
      return;
    }
    if (!this.crateBar) {
      this.crateBar = document.createElement('span');
      this.crateBar.innerHTML = '<i class="g"></i><i class="f"></i>';
      this.r.tags.appendChild(this.crateBar);
    }
    const bar = this.crateBar;
    show(bar, true);
    this.crateTrail = followLife(this.crateTrail, pod.life, now, dt);
    const cls = `h-cratebar${pod.hit ? ' hit' : ''}`;
    if (bar.className !== cls) bar.className = cls;
    const [trail, fill] = bar.children as unknown as HTMLElement[];
    trail.style.width = `${(this.crateTrail.life * 100).toFixed(1)}%`;
    fill.style.width = width;
    if (fill.className !== tone) fill.className = tone;
    bar.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }

  /**
   * Our own Orb's bar, over it (Erick, 02/12/2026: players had to look down at the HUD's bar to know if they were dying):
   * one bar, the life in green and, right after it, the Workshop's energy shield in grey, each as long as its points (the
   * bar holds `lifeMax` of life and `barrierMax` of shield at most). A blow takes the grey first and then the green, so the
   * bar shrinks from the right; the shield coming back fills the grey again after the green, and the bar grows. The green
   * turns red when the whole bar (green and grey) is at the low life's danger (DANGER_BELOW). It shows once hurt and fades away when everything is back.
   */
  private updateOwnBar(f: HudFrame, dt: number): void {
    const me = f.me;
    const life = Math.max(0, Math.min(1, me.life));
    const shieldMax = Math.max(0, me.barrierMax);
    const shield = shieldMax > 0 ? Math.max(0, Math.min(1, me.barrier / shieldMax)) : 0;
    const pt = me.isAlive ? f.project(me) : null;
    const hurt = life < 0.995 || (shieldMax > 0 && shield < 0.995);
    const bar = this.own;
    bar.seen = Math.max(0, Math.min(1, bar.seen + (pt && hurt ? dt : -dt) / OWN_BAR.fade));
    if (!pt) return;
    // (in points of the bar: the life's `lifeMax`, the shield's `barrierMax`)
    const total = me.lifeMax + shieldMax;
    const green = (life * me.lifeMax) / total;
    const grey = (shield * shieldMax) / total;
    const near = 1 - Math.exp(-dt / OWN_BAR.step);
    bar.green += (green - bar.green) * near;
    bar.grey += (grey - bar.grey) * near;
    const [x, y] = this.toStage(pt.x, pt.top);
    if (bar.seen > 0 && !this.finaleEl) this.labels.own(x, y - 7, bar.green, bar.grey, green + grey <= DANGER_BELOW, bar.seen);
  }

  /**
   * Damage we did to `target` (Erick, 23/10/2026), a share of its life bar shown in points (100 a full bar): the hits of
   * a moment on one orb add up in one number, each kind its own colour (crit, poison, fire).
   */
  damage(target: Player, amount: number, kind: Exclude<DamageKind, 'dodge' | 'immune'>): void {
    const now = performance.now() / 1000;
    const d = this.damages.find((x) => x.target === target && x.kind === kind && now - x.last < DAMAGE_MERGE);
    if (d) {
      d.value += amount;
      d.last = now;
    } else this.addDamage(target, kind, amount, now);
  }

  /** A hit on `target` that missed (the waves' Dodge card). */
  dodge(target: Player): void {
    this.addDamage(target, 'dodge', 0, performance.now() / 1000);
  }

  /** A hit on a tutorial's target that our weapon can't hurt: "Immune" (the hits of a moment in one word). */
  immune(target: Player): void {
    const now = performance.now() / 1000;
    const d = this.damages.find((x) => x.target === target && x.kind === 'immune' && now - x.last < DAMAGE_MERGE);
    if (d) d.last = now;
    else this.addDamage(target, 'immune', 0, now);
  }

  private addDamage(target: Player, kind: DamageKind, value: number, now: number): void {
    // A little to one side at random; the poison and fire a step left and right of the hits, never on top of each other
    const side = kind === 'poison' ? -30 : kind === 'burn' ? 30 : 0;
    this.damages.push({ target, kind, value, last: now, x: NaN, y: NaN, dx: side + (Math.random() - 0.5) * 24, text: '', said: -1 });
    if (this.damages.length > DAMAGE_MAX) this.damages.shift();
  }

  /** The numbers follow their orb (where it fell, once dead), stay while it keeps being hit, then rise and fade. */
  private updateDamage(f: HudFrame): void {
    const now = performance.now() / 1000;
    this.damages = this.damages.filter((d) => now - d.last <= DAMAGE_LIFE);
    for (const d of this.damages) {
      if (d.target.isAlive) {
        const pt = f.project(d.target);
        if (pt) [d.x, d.y] = this.toStage(pt.x, pt.top);
      }
      if (!Number.isFinite(d.x) || this.finaleEl) continue;
      if (d.said !== d.value) {
        d.said = d.value;
        const points = d.value * 100 * d.target.pointScale;
        const word = d.kind === 'dodge' ? t('hud.dodge') : d.kind === 'immune' ? t('tut.immune') : '';
        // (too little to read, "0": nothing, until the next hits add up to a tenth; the fire's first ticks in the late waves)
        d.text = word.toLocaleUpperCase(t('meta.htmlLang')) || (points < 0.05 ? '' : (points >= 10 ? bigNum(Math.round(points)) : num(points, 1)) + (d.kind === 'crit' ? '!' : ''));
      }
      if (!d.text) continue;
      // From above the name tag (and its life bar) upwards
      const age = now - d.last;
      const rise = 30 + 32 * (age / DAMAGE_LIFE);
      const pop = age < 0.12 ? 1.25 - age * 2 : 1;
      this.labels.text(d.x + d.dx, d.y - rise, d.text, d.kind, age < 0.55 ? 1 : 1 - (age - 0.55) / (DAMAGE_LIFE - 0.55), pop);
    }
  }

  /** The ring on the orb that killed us, and its name. */
  private updateKiller(f: HudFrame, deadScreen: boolean): void {
    const d = this.death;
    const killer = deadScreen && d && !d.suicide ? f.players[d.killerID] : null;
    const pt = killer && killer.isAlive ? f.project(killer) : null;
    show(this.r.kring, !!pt);
    show(this.r.ktag, !!pt);
    if (!pt || !killer) return;
    const [x, y] = this.toStage(pt.x, pt.y);
    const [, top] = this.toStage(pt.x, pt.top);
    this.r.kring.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    setText(this.r.ktag, killer.name);
    this.r.ktag.style.transform = `translate(${x.toFixed(1)}px, ${(top - 30).toFixed(1)}px) translate(-50%, -100%)`;
  }

  private updateCursors(f: HudFrame, crosshair: boolean, arrow: boolean): void {
    if (this.cursorFree) crosshair = arrow = false;
    const r = this.r;
    const [mx, my] = this.toStage(f.mouseX, f.mouseY);
    show(r.xhair, crosshair);
    show(r.arrow, arrow);
    this.aiming = crosshair;
    if (crosshair) {
      const look = crosshairLook();
      if (look !== this.xhairDrawn) {
        this.xhairDrawn = look;
        this.xhairScale = CROSSHAIR_SIZES[look.size];
        r.xshape.innerHTML = crosshairShapes(look);
      }
      r.xhair.style.transform = `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px) scale(${this.xhairScale})`;
      setStyle(r.xhair, 'opacity', (1 - f.scope).toFixed(2));
      // (the stroke's, painted again on its own: a part's `opacity` changing makes the browser sort all the page's layers again)
      setStyle(r.hitmark, 'stroke-opacity', this.hit.toFixed(2));
      // Reloads (fireDelay >= 1, the shotgun's 6-shell reload): a ring instead of "Reloading"
      const w = f.me.weapon;
      const cfd = w ? w.currentFireDelay : 0;
      if (!w || cfd <= 0) this.reload = null;
      else if (cfd > this.reloadPrev + 1e-4) this.reload = w.fireDelay >= 1 || cfd > w.fireDelay + 0.01 ? { total: cfd } : null;
      this.reloadPrev = cfd;
      show(r.reload, !!this.reload);
      if (this.reload) {
        const c = 2 * Math.PI * 21;
        setStyle(r.reload, 'stroke-dashoffset', (c * (cfd / this.reload.total)).toFixed(1));
      }
    }
    if (arrow) {
      r.arrow.style.transform = `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px)`;
      // The game's cursor hovers the cards too
      const el = this.cardAt(f.mouseX, f.mouseY);
      if (el !== this.hovered) {
        this.hovered?.classList.remove('vhover');
        el?.classList.add('vhover');
        this.hovered = el;
      }
    }
  }

  // ---------------------------------------------------------------- death screen

  /** The Waves' death screen's tip, one a death (tips.ts). */
  private deathTip = '';
  private tipDeath: unknown = null;

  private updateDeath(f: HudFrame): void {
    const r = this.r;
    const me = f.me;
    const d = this.death;
    if (f.waves && (this.tipDeath !== d || !this.deathTip)) {
      this.tipDeath = d;
      this.deathTip = pickTip();
    }
    if (d) {
      const w = weaponInfo(d.weaponID);
      const how = `${w.article} ${weaponIcon(this.art, d.weaponID, 'white')} <b>${esc(w.name)}</b>`;
      const lifeDmg = Math.max(0, Math.round((me.dmg - this.life.dmgAtSpawn) * 100));
      setHTML(
        r.deadCard,
        `<div class="h-eyebrow">${t('death.eliminated')}</div>` +
          (d.suicide
            ? `<div class="h-krow"><div class="h-kav">${this.avatar(me.displaySkin)}</div><div><div class="h-kname">${t('death.you')}</div><div class="h-kwith">${t('death.self', { how })}</div></div></div>`
            : `<div class="h-krow"><div class="h-kav">${this.avatar(d.killerSkin)}</div><div><div class="h-kname">${esc(d.killerName)}</div><div class="h-kwith">${t('death.by', { how })}</div></div></div>` +
              (d.count >= 2 ? `<span class="h-nemesis">${t('death.nemesis', { n: d.count, name: esc(d.killerName) })}</span>` : '')) +
          `<div class="h-divider"></div><span class="h-label">${t('death.thisLife')}</span><div class="h-life">` +
          `<div><b>${this.life.kills}</b><span>${t(this.life.kills === 1 ? 'words.kill' : 'words.kills')}</span></div>` +
          `<div><b>${lifeDmg}</b><span>${t('death.damage')}</span></div>` +
          `<div><b>${clock(this.life.length)}</b><span>${t('death.alive')}</span></div></div>`,
      );
    }

    // Player::update: the respawn countdown, then the shoot key (or sv_forceRespawn)
    const toSpawn = me.timeToSpawn;
    const mode = toSpawn > 0 ? 'count' : me.spawnRequested ? 'wait' : sv.sv_forceRespawn ? 'force' : 'click';
    const first = !d;
    let html: string;
    if (mode === 'count') {
      html =
        `<div class="h-ringwrap"><svg viewBox="0 0 72 72" aria-hidden="true"><circle cx="36" cy="36" r="30" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="6"/>` +
        `<circle data-ring cx="36" cy="36" r="30" fill="none" stroke="#5fe27d" stroke-width="6" stroke-linecap="round" stroke-dasharray="${RESPAWN_C}"/></svg><b data-num></b></div>` +
        `<div class="h-rtext"><strong data-title></strong><span>${t(f.waves ? 'waves.deathHint' : f.vesuvius ? 'vesuvius.deathHint' : 'death.pickBelow')}</span>` +
        // (the Waves: a tip under it; Erick, 29/11/2026)
        `${f.waves && !f.vesuvius ? tipLine(this.deathTip, 'h-tip') : ''}</div>`;
    } else if (mode === 'click') {
      html = `<span class="h-play pulse">${t(first ? 'death.clickJoin' : 'death.clickRespawn')}</span><div class="h-rtext"><span>${t('death.anywhere')}</span></div>`;
    } else {
      html = `<div class="h-rtext"><strong>${t(mode === 'wait' ? 'death.entering' : 'death.respawning')}</strong></div>`;
    }
    setHTML(r.respawn, html);
    r.respawn.classList.toggle('alone', !d);
    // "Click to join / respawn": a big button at the bottom centre, above the next life's weapons
    r.respawn.classList.toggle('click', mode === 'click');
    if (mode === 'count') {
      const secs = Math.ceil(toSpawn);
      setText(r.respawn.querySelector<HTMLElement>('[data-num]')!, String(secs));
      setText(r.respawn.querySelector<HTMLElement>('[data-title]')!, t('death.respawnIn', { n: secs }));
      const ring = r.respawn.querySelector<SVGElement>('[data-ring]')!;
      setStyle(ring, 'stroke-dashoffset', (RESPAWN_C * (1 - toSpawn / Math.max(0.01, sv.sv_timeToSpawn))).toFixed(1));
    }

    const p = this.picker;
    const chip = (id: number, slot: 'primary' | 'secondary', sel: boolean): string =>
      `<button type="button" class="h-chip${sel ? ' sel' : ''}" data-slot="${slot}" data-id="${id}" title="${esc(weaponInfo(id).name)}">${weaponIcon(this.art, id, 'white')}<span>${esc(weaponInfo(id).short)}</span></button>`;
    const secondaries = enabledSecondaries();
    setHTML(
      r.chips,
      enabledPrimaries().map((id) => chip(id, 'primary', id === p.primary)).join('') +
        (secondaries.length ? '<span class="sep"></span>' + secondaries.map((id) => chip(id, 'secondary', id === p.secondary)).join('') : ''),
    );
  }

  // ---------------------------------------------------------------- score table

  /** Game::renderStats: everybody by score, or each team under its own header (the leader first). */
  private updateTable(f: HudFrame, playing: boolean): void {
    const r = this.r;
    const g = f.game;
    const ctf = g.gameType === GAME_TYPE_CTF;
    const limit = g.isTeamGame ? teamScores(g)[2] : sv.sv_scoreLimit;
    const goal = limit <= 0 ? '' : g.isTeamGame ? t('table.teamGoal', { n: limit, what: t(ctf ? 'words.captures' : 'words.kills') }) : t('table.goal', { n: limit });
    setText(r.tsub, `${modeName(modeOfGameType(g.gameType))} · ${this.mapName}${goal}`);
    setHTML(r.tclock, sv.sv_gameTimeLimit > 0 ? `<b>${clock(f.timeLeft + 1)}</b><span>${t('table.left')}</span>` : '');
    const cols = [
      '#',
      t('table.player'),
      t('table.kills'),
      t('table.deaths'),
      ...(ctf ? [t('table.captures'), t('table.returns')] : []),
      t('table.damage'),
      t('table.feats'),
      ...(f.online ? [t('table.ping')] : []),
    ];
    setHTML(r.thead, `<tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr>`);
    const row = (p: Player, i: number): string => {
      const cls = [p === f.me ? 'me' : '', i === 0 ? 'first' : '', p.isAlive ? '' : 'dead'].join(' ');
      const ms = p.pingFrames * 33;
      // A person's player ID; online, a bot filling the room says it is one
      const bot = f.online && p.isBot;
      const id = bot ? `<em class="tag bot">${t('table.bot')}</em>` : p.tag ? `<em class="tag${p.tag.startsWith('ANON-') ? ' anon' : ''}">#${esc(p.tag)}</em>` : '';
      // CTF scores are captures: the frags are the kills there (GameShowStats "Kills" / "Caps")
      return (
        `<tr class="${cls}"><td>${i + 1}</td><td class="pl"><div>${this.avatar(p.displaySkin)}<span>${esc(p.name)}</span>${id}${p.isAlive ? '' : `<small>${t('table.dead')}</small>`}</div></td>` +
        `<td class="k">${ctf ? p.kills : p.score}</td><td>${p.deaths}</td>` +
        (ctf ? `<td class="k">${p.score}</td><td>${p.returns}</td>` : '') +
        `<td>${bigNum(Math.round(p.dmg * 100))}</td>` +
        `<td class="fx">${featChips(p)}</td>` +
        (f.online ? (bot ? '<td>—</td>' : `<td style="color:${pingColor(ms)}"><span class="h-pdot"></span>${ms} ms</td>`) : '') +
        '</tr>'
      );
    };
    let html = '';
    if (!g.isTeamGame) html = ranked(f.players).map(row).join('');
    else {
      const [blue, red] = teamScores(g);
      for (const team of blue >= red ? [PLAYER_TEAM_BLUE, PLAYER_TEAM_RED] : [PLAYER_TEAM_RED, PLAYER_TEAM_BLUE]) {
        const members = ranked(f.players).filter((p) => p.teamID === team);
        html +=
          `<tr class="h-tteam t${team}"><td colspan="${cols.length}"><div>${this.flagImg(team)}<span>${capitalize(teamName(team))}</span>` +
          `<b>${team === PLAYER_TEAM_BLUE ? blue : red}</b><small>${members.length} ${t(members.length === 1 ? 'words.player' : 'words.players')}</small></div></td></tr>`;
        html += members.map(row).join('');
      }
    }
    setHTML(r.table, html);
    const specs = f.players.filter((p): p is Player => !!p && p.teamID === PLAYER_TEAM_SPECTATOR).map((p) => p.name);
    setHTML(
      r.tfoot,
      `<span>${t('table.spectators', { list: specs.length ? esc(specs.join(', ')) : t('table.nobody') })}</span>` +
        (playing ? `<span>${t('table.releaseTab', { tab: `<span class="h-key">${keyLabel(bindings.showScore)}</span>` })}</span>` : ''),
    );
    r.scores.classList.toggle('over', !playing);
  }

  /** The map vote: one card per map offered, with its top view, its votes and the key to press. */
  private updateVote(f: HudFrame): void {
    const v = this.vote!;
    const ctf = f.game.gameType === GAME_TYPE_CTF;
    const total = v.counts.reduce((a, b) => a + b, 0);
    const best = Math.max(...v.counts);
    const cards = v.maps
      .map((name, i) => {
        const preview = this.preview(name, ctf);
        const n = v.counts[i];
        const cls = ['h-vcard', i === v.mine ? 'mine' : '', n > 0 && n === best ? 'lead' : ''].join(' ');
        const votes = n === 0 ? t('vote.zero') : n === 1 ? t('vote.one') : t('vote.many', { n });
        return (
          `<button type="button" class="${cls}" data-i="${i}"><span class="h-key">${i + 1}</span>` +
          (preview ? `<img src="${preview}" alt="">` : '<span class="ph"></span>') +
          `<span class="info"><b>${esc(name)}</b><small>${i === v.mine ? `${t('vote.yours')} · ` : ''}${votes}</small>` +
          `<span class="bar"><i style="width:${total ? Math.round((n / total) * 100) : 0}%"></i></span></span></button>`
        );
      })
      .join('');
    const keys = v.maps.map((_, i) => `<span class="h-key">${i + 1}</span>`).join('');
    const html = `<div class="h-vhead"><span class="h-label">${t('vote.title')}</span><span class="hint">${t('vote.hint', { keys })}</span></div>${cards}`;
    if (html !== this.voteHtml) {
      this.voteHtml = html;
      setHTML(this.r.vote, html);
      this.hovered = null;
    }
  }

  /** A map's top view for the vote (loaded once; null until it is drawn). */
  private preview(name: string, ctf: boolean): string | null {
    const key = `${name}|${ctf}`;
    if (!this.previews.has(key)) {
      this.previews.set(key, null);
      loadMap(name)
        .then((map) => {
          const c = document.createElement('canvas');
          c.width = c.height = 168;
          drawMapPreview(c, map, ctf);
          this.previews.set(key, c.toDataURL());
        })
        .catch(() => {});
    }
    return this.previews.get(key) ?? null;
  }

  /** Game over: who won (a player, or a team), and the next map after sv.changeMapDelay. */
  private updateBanner(f: HudFrame): void {
    const g = f.game;
    const left = Math.max(0, Math.ceil(sv.changeMapDelay - (this.time - (this.roundOverAt ?? this.time))));
    let result: string;
    if (g.isTeamGame) {
      // GAME_BLUE_WIN / GAME_RED_WIN / GAME_DRAW, or the time ran out (GAME_DONT_SHOW): the scores decide
      const [blue, red] = teamScores(g);
      const rs = g.roundState;
      const winner = rs === GAME_BLUE_WIN ? PLAYER_TEAM_BLUE : rs === GAME_RED_WIN ? PLAYER_TEAM_RED : rs === GAME_DRAW || blue === red ? -1 : blue > red ? PLAYER_TEAM_BLUE : PLAYER_TEAM_RED;
      const ours = winner >= 0 && winner === f.me.teamID ? t('banner.yourTeam') : '';
      const score = t('banner.score', { a: Math.max(blue, red), b: Math.min(blue, red) });
      result =
        winner < 0
          ? `${t('banner.draw')} <span>${score}</span>`
          : `${t('banner.teamWon', { team: `<b class="t${winner}">${capitalize(teamName(winner))}</b>`, ours })} <span>${score}</span>`;
    } else {
      const winner = ranked(f.players)[0];
      const who = !winner ? '' : winner === f.me ? t('banner.youWon') : t('banner.playerWon', { name: esc(winner.name) });
      result = who + (winner ? ` <span>${t('banner.with', { n: winner.score, kills: t(winner.score === 1 ? 'words.kill' : 'words.kills') })}</span>` : '');
    }
    const next = left > 0 ? t('banner.nextMap', { n: left }) : t('banner.loadingNext');
    const highlights = matchHighlights(f.players, this.teamGame);
    setHTML(
      this.r.banner,
      `<div class="t">${t('banner.over')}</div><div class="s">${result}</div>` +
        (highlights ? `<div class="hl">${highlights}</div>` : '') +
        `<div class="s"><span>${next}</span></div>`,
    );
  }

  // ---------------------------------------------------------------- tutorials

  /** The tutorial's objective box: the lesson, what to do (with its keys) and its count, ticked once done. */
  private updateTutorial(tut: TutorialHud): void {
    const count = tut.count ? `<b class="cnt">${tut.count.n}/${tut.count.of}</b>` : '';
    setHTML(
      this.r.tut,
      `<span class="h-label">${tut.step ? t('tut.stepOf', { n: tut.step, t: tut.steps }) : t('tut.label')}</span>` +
        `<div class="goal${tut.done ? ' done' : ''}">${tut.step ? `<i class="tick">${TICK_SVG}</i>` : ''}<span>${tut.goal}</span>${count}</div>`,
    );
  }

  /** Under the shooting range's targets: the damage of the last burst and its DPS. */
  private updateMeters(f: HudFrame, visible: boolean): void {
    const meters = f.tutorial?.meters;
    let n = 0;
    if (visible && meters?.size) {
      for (const p of f.players) {
        const text = p?.isAlive ? meters.get(p.playerID) : undefined;
        if (!p || !text) continue;
        const pt = f.project(p);
        if (!pt) continue;
        let el = this.meterEls[n];
        if (!el) {
          el = document.createElement('span');
          el.className = 'h-meter';
          this.r.meters.appendChild(el);
          this.meterEls.push(el);
        }
        n++;
        show(el, true);
        setText(el, text);
        const [x, y] = this.toStage(pt.x, pt.bottom);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, 0)`;
      }
    }
    for (let i = n; i < this.meterEls.length; i++) show(this.meterEls[i], false);
  }

  /**
   * A tutorial's card in the middle of the screen (the game waits): the lesson, what to do, its keys, its buttons
   * (Enter: the first one), and a way out. The system's cursor; a moment before it answers (the shot that ended the
   * step must not skip it).
   */
  showTutorialCard(card: TutorialCard, onAction: (action: TutorialAction) => void): void {
    const label = card.step === null ? t('tut.label') : t('tut.stepOf', { n: card.step, t: card.steps });
    const keys = card.keys.length ? `<div class="keys">${card.keys.map((k) => `<span class="kk">${k.key}<em>${esc(k.does)}</em></span>`).join('')}</div>` : '';
    const buttons = card.buttons
      .map((b, i) => `<button type="button"${i === 0 ? ' class="primary"' : ''} data-tut="${b.action}">${esc(b.label)}${i === 0 ? ' <span class="h-key">Enter</span>' : ''}</button>`)
      .join('');
    const leave = card.step === null ? '' : `<button type="button" class="leave" data-tut="leave">${t('tut.leave')}</button>`;
    setHTML(this.r.tutcard, `<div class="h-tutbox"><span class="h-label">${label}</span><h3>${esc(card.title)}</h3><p>${esc(card.text)}</p>${keys}<div class="btns">${leave}${buttons}</div></div>`);
    show(this.r.tutcard, true);
    this.cursorFree = true;
    this.root.classList.add('free-cursor');
    const readyAt = performance.now() + 700;
    const act = (a: TutorialAction) => {
      if (performance.now() >= readyAt) onAction(a);
    };
    this.r.tutcard.onclick = (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-tut]');
      if (b) act(b.dataset.tut as TutorialAction);
    };
    this.tutKeys = (ev: KeyboardEvent) => {
      if (ev.code !== 'Enter' && ev.code !== 'NumpadEnter') return;
      ev.preventDefault();
      ev.stopPropagation();
      act(card.buttons[0].action);
    };
    window.addEventListener('keydown', this.tutKeys, true);
  }

  hideTutorialCard(): void {
    if (this.tutKeys) window.removeEventListener('keydown', this.tutKeys, true);
    this.tutKeys = null;
    this.r.tutcard.onclick = null;
    show(this.r.tutcard, false);
    this.cursorFree = false;
    this.root.classList.remove('free-cursor');
  }

  dispose(): void {
    if (this.cardKeys) window.removeEventListener('keydown', this.cardKeys, true);
    if (this.campEndKeys) window.removeEventListener('keydown', this.campEndKeys, true);
    if (this.tutKeys) window.removeEventListener('keydown', this.tutKeys, true);
    this.labels.dispose();
    this.root.remove();
  }
}

/** The tick of a tutorial's objective done. */
const TICK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** Seconds before "Next level" / "Try again" work at the end of a campaign level. */
/** The waves' cards (wavesCards.ts): each one's picture. */
const CARD_PATHS: Record<CardID, string> = {
  double: '<path d="M3 8h11M3 16h11"/><path d="m12 4 4 4-4 4M12 12l4 4-4 4"/><path d="M19 6v12"/>',
  parallel: '<path d="M3 7h15M3 12h15M3 17h15"/><path d="m16 4 3 3-3 3M16 9l3 3-3 3M16 14l3 3-3 3"/>',
  fan: '<path d="M3 12h17M3 12l15-7M3 12l15 7"/><circle cx="3" cy="12" r="1.5" fill="currentColor"/>',
  pierce: '<circle cx="12" cy="12" r="4.5"/><path d="M2 12h20M17 7l5 5-5 5"/>',
  crit: '<path d="m12 2 2.4 6.9H22l-6 4.4 2.3 7L12 16l-6.3 4.3 2.3-7-6-4.4h7.6z"/>',
  vampire: '<path d="M12 2.7s7 7.3 7 12a7 7 0 0 1-14 0c0-4.7 7-12 7-12z"/><path d="M9.5 15.5a2.5 2.5 0 0 0 2.5 2.5"/>',
  rage: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  dodge: '<path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/>',
  grenadier: '<circle cx="11" cy="13" r="8"/><path d="M14.35 4.65 16.3 2.7a2.41 2.41 0 0 1 3.4 0l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.95 1.95"/><path d="m22 2-1.5 1.5"/>',
  blast: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>',
  ricochet: '<circle cx="4" cy="18" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="20" cy="16" r="2"/><path d="M5.5 16.5 10.5 7.5M13.5 7.5l5 7"/>',
  missiles: '<path d="M14 3 8 9l1.5 1.5L16 4.5z"/><path d="M8 9 4 13l2 1 1 2 4-4"/><path d="M6 18l-3 3M9 19l-2 2M5 15l-2 2"/><path d="m16 4.5 3-1.5-1.5 3"/>',
  shadow: '<circle cx="9" cy="9" r="5"/><circle cx="16" cy="15" r="5" stroke-dasharray="3 2"/>',
  reflect: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M14.5 15a2.5 2.5 0 0 0 0-5H9"/><path d="m11 8-2 2 2 2"/>',
  silver: '<path d="M3 9h10a5 3 0 0 1 0 6H3z"/><path d="M7 9v6"/><path d="M20 3v4M18 5h4"/>',
  necro: '<path d="m12.5 17-.5-1-.5 1h1z"/><path d="M15 22a1 1 0 0 0 1-1v-1a2 2 0 0 0 1.56-3.25 8 8 0 1 0-11.12 0A2 2 0 0 0 8 20v1a1 1 0 0 0 1 1z"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="12" r="1"/>',
  reaper: '<path d="M5 22 16.5 3.5"/><path d="M16.5 3.5C12.5.8 6.5 1.6 3 6c3.6-1.6 8-1.4 11.9 1"/><path d="m9 13 3 2"/>',
  phoenix: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  orbital: '<circle cx="12" cy="12" r="3"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8"/>',
  // (a star bursting; an hourglass; a big orb over a small one; a chevron rising over the bars)
  supernova: '<circle cx="12" cy="12" r="4" fill="currentColor"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4M4.2 4.2l2.9 2.9M16.9 16.9l2.9 2.9M4.2 19.8l2.9-2.9M16.9 7.1l2.9-2.9"/>',
  chronos: '<path d="M6 2h12M6 22h12"/><path d="M7 2c0 5 10 5 10 10S7 17 7 22M17 2c0 5-10 5-10 10s10 5 10 10"/><path d="M10 19h4" />',
  avatar: '<circle cx="12" cy="10" r="7"/><circle cx="12" cy="10" r="3" fill="currentColor"/><path d="M5 22h14"/>',
  ascend: '<path d="m6 11 6-6 6 6M6 17l6-6 6 6"/><path d="M4 21h16"/>',
  blades: '<circle cx="12" cy="12" r="2"/><path d="M12 3a9 9 0 0 1 9 9l-3-1M12 21a9 9 0 0 1-9-9l3 1"/>',
  nova: '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="3.5" r="1.2"/><circle cx="12" cy="20.5" r="1.2"/><circle cx="3.5" cy="12" r="1.2"/><circle cx="20.5" cy="12" r="1.2"/><circle cx="6" cy="6" r="1.2"/><circle cx="18" cy="18" r="1.2"/><circle cx="6" cy="18" r="1.2"/><circle cx="18" cy="6" r="1.2"/>',
  aura: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" stroke-dasharray="2 2.5"/><circle cx="12" cy="12" r="10.5" opacity=".5"/>',
  drone: '<rect x="9" y="9" width="6" height="6" rx="1.5"/><path d="M9 9 6 6M15 9l3-3M9 15l-3 3M15 15l3 3"/><circle cx="4.5" cy="4.5" r="2"/><circle cx="19.5" cy="4.5" r="2"/><circle cx="4.5" cy="19.5" r="2"/><circle cx="19.5" cy="19.5" r="2"/>',
  homing: '<path d="M4 20c2-4 5-6 9-6"/><path d="M13.5 4.5H20V11l-5.5 5.5-6-6z"/><circle cx="16.5" cy="8" r="1"/>',
  // (the test cards: a mine, a turret, a bolt)
  mine: '<circle cx="12" cy="14" r="6"/><circle cx="12" cy="14" r="2"/><path d="M12 8V4M8 9.5 6 7M16 9.5 18 7"/>',
  turret: '<path d="M6 20h12M9 20l1-6h4l1 6"/><rect x="7" y="9" width="8" height="5" rx="1"/><path d="M15 10.5h6M15 12.5h6"/>',
  storm: '<path d="M7 16a4 4 0 1 1 1-7.9A5 5 0 0 1 17.6 9 3.5 3.5 0 0 1 17 16"/><path d="m13 12-3 5h4l-3 5"/>',
  burn: '<path d="M3 10h7a2.5 2.5 0 0 1 0 5H3z"/><path d="M17 21c-2.4 0-4-1.6-4-3.6 0-1.9 1.4-2.9 2.3-4.6.6 1.7 1.8 2.4 2.7 3.5.9 1 1.3 1.9 1.3 2.8 0 1.1-1 1.9-2.3 1.9z"/><path d="M15 3v2M19 5l-1 1.5"/>',
  moving: '<path d="M2 12h6M4 7h5M4 17h5"/><path d="m13 5 7 7-7 7"/><path d="m11 9 3 3-3 3"/>',
  still: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  slayer: '<path d="M3 19h18"/><path d="M4 19 3 8l5 4 4-7 4 7 5-4-1 11"/><circle cx="12" cy="14" r="1.5" fill="currentColor"/>',
  fuse: '<circle cx="10" cy="14" r="7"/><path d="m15 9 2-2"/><path d="M17 7c1-2 3-2.5 4-1.5"/><path d="M20 1.5v2M22.5 4h-2"/>',
  bounce: '<path d="M20 3v18"/><path d="M3 5l14 7-14 7"/><circle cx="3" cy="19" r="1.5" fill="currentColor"/>',
  trail: '<path d="M2 19h7M4 15h5M6 11h3"/><path d="M16 21c-2.5 0-4-1.6-4-3.6 0-1.9 1.4-2.9 2.3-4.6.6 1.7 1.8 2.4 2.7 3.5.9 1 1.3 1.9 1.3 2.8 0 1.1-1 1.9-2.3 1.9z"/>',
  hole: '<circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M21 12a9 9 0 0 0-9-9"/><path d="M3 12a9 9 0 0 0 9 9"/><path d="M17 12a5 5 0 0 0-5-5"/><path d="M7 12a5 5 0 0 0 5 5"/>',
  // (snowflake; three grenades; a bullet bursting)
  frost: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2"/>',
  cluster: '<circle cx="12" cy="8" r="4"/><circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M12 4V2"/>',
  boom: '<path d="M4 20 11 13"/><path d="m14 4 1.5 4 4-1.5-2 3.8 3.5 2-4 .8.5 4-3-2.6-3 2.6.5-4-4-.8 3.5-2-2-3.8 4 1.5z"/>',
  xdamage: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/>',
  xfire: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  xarmor: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 9v6M9 12h6"/>',
};
export const cardIcon = (id: CardID, cls = 'h-cardico') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CARD_PATHS[id]}</svg>`;

/** The ad spots' plea while an ad blocker is on (HudLayer.adOrPlea). */
const PLEA_HEART =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';

/** A damage number (HudLayer.damage): ours on an orb; a crit, poison and fire each their colour; a dodge says so. */
interface DamageNumber {
  target: Player;
  kind: DamageKind;
  value: number;
  /** When it last grew (a new hit on the same orb within DAMAGE_MERGE adds up), where (the stage), a sideways nudge. */
  last: number;
  x: number;
  y: number;
  dx: number;
  /** What it says, written from this `value`. */
  text: string;
  said: number;
}
/** Our own bar: the seconds it takes to come and to go away, and to get most of the way to a new life. */
const OWN_BAR = { fade: 0.35, step: 0.045 };
/** Seconds a number stays after its last hit; the hits within this much of the last one add up; at most so many at once. */
const DAMAGE_LIFE = 0.9;
const DAMAGE_MERGE = 0.45;
const DAMAGE_MAX = 40;

/** The waves' Workshop abilities on the HUD: the dash (Shift), the shock wave (Q). */
const ABILITY_ICON = {
  dash: '<svg class="h-abico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12.8 19.6A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/><path d="M9.8 4.4A2 2 0 1 1 11 8H2"/></svg>',
  shock: '<svg class="h-abico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/></svg>',
  overload: '<svg class="h-abico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 7-3 5h4l-3 5"/><path d="M14.856 6H16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.935"/><path d="M22 14v-4"/><path d="M5.14 18H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h2.936"/></svg>',
  turret: '<svg class="h-abico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 20h12M9 20l1-6h4l1 6"/><rect x="7" y="9" width="8" height="5" rx="1"/><path d="M15 10.5h6M15 12.5h6"/></svg>',
};

/** The waves' elites' traits before their name (waves.ts): fast, brute, sharpshooter, tank; the nuke bot's bomb; a mini-boss's skull, a kamikaze's flame. */
const BADGE_ICON: Record<string, string> = {
  boss: '<svg class="h-trait boss" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M2.5 7.5a1 1 0 0 1 1.6-.8l3.9 3 3.1-5.2a1 1 0 0 1 1.8 0l3.1 5.2 3.9-3a1 1 0 0 1 1.6.9l-1.6 9.6a1 1 0 0 1-1 .8H5.1a1 1 0 0 1-1-.8zM5 20h14a1 1 0 0 1 0 2H5a1 1 0 0 1 0-2"/></svg>',
  mini: '<svg class="h-trait mini" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2C7 2 3.5 5.6 3.5 10.2c0 2.6 1.1 4.6 3 5.9V19a1 1 0 0 0 1 1h1.5v-2h2v2h2v-2h2v2H16.5a1 1 0 0 0 1-1v-2.9c1.9-1.3 3-3.3 3-5.9C20.5 5.6 17 2 12 2m-3.5 7.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4m7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4"/></svg>',
  kami: '<svg class="h-trait kami" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2s5.5 4.6 5.5 10.2A5.6 5.6 0 0 1 12 18a5.6 5.6 0 0 1-5.5-5.8c0-2.4 1.2-4.4 2.3-5.6.2 1.7 1 3 2.2 3.4C11 7.6 12 2 12 2m0 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4"/></svg>',
  nuke: '<svg class="h-trait nuke" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="13" r="8" fill="currentColor"/><path d="M15.5 6.5 18 4M20 2l-1 1M21 5h-1M19 7l1 1"/></svg>',
  fast: '<svg class="h-trait fast" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>',
  brute: '<svg class="h-trait brute" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="m13 19 6-6M14.5 17.5 3.6 6.6A2 2 0 0 1 3 5.2V3h2.2a2 2 0 0 1 1.4.6l10.9 10.9M16 16l4 4M19 21l2-2M14.8 6.2l2.6-2.6A2 2 0 0 1 18.8 3H21v2.2a2 2 0 0 1-.6 1.4l-2.6 2.6M5 14l4 4M7.5 16.5 4 20M5 21l-2-2"/></svg>',
  sniper: '<svg class="h-trait sniper" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M22 12h-4M6 12H2M12 6V2M12 22v-4"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  tank: '<svg class="h-trait tank" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/></svg>',
};

/** A thrown weapon's slot: the mouse button's picture while it is on one (as the original), else its key. */
function slotKey(code: string): string {
  if (code === 'Mouse2') return mouseIcon('right');
  if (code === 'Mouse1') return mouseIcon('middle');
  if (code === 'Mouse0') return mouseIcon('left');
  return `<span class="h-key">${keyLabel(code)}</span>`;
}

/** The waves' modifiers in the header (WAVE_MODS), and a challenge's flag. */
const MOD_ICON: Record<WaveMod, string> = {
  fast: '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>',
  elite: '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 2 2.9 6.3 6.9.7-5.2 4.6 1.5 6.8L12 16.9l-6.1 3.5 1.5-6.8L2.2 9l6.9-.7z"/></svg>',
  snipers: '<svg class="h-wevico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M22 12h-4M6 12H2M12 6V2M12 22v-4"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  kamikaze: '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2s5.5 4.6 5.5 10.2A5.6 5.6 0 0 1 12 18a5.6 5.6 0 0 1-5.5-5.8c0-2.4 1.2-4.4 2.3-5.6.2 1.7 1 3 2.2 3.4C11 7.6 12 2 12 2m0 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4"/></svg>',
  bombard: '<svg class="h-wevico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 3l4 8M12 2l3 8M18 4l2 7"/><circle cx="12" cy="17" r="4.5" fill="currentColor"/></svg>',
  dark: '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.3 14.6A8.5 8.5 0 0 1 9.4 3.7a8.5 8.5 0 1 0 10.9 10.9"/></svg>',
  swarm: '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="6" cy="7" r="3"/><circle cx="15" cy="5" r="2.4"/><circle cx="18.5" cy="12.5" r="3"/><circle cx="9.5" cy="14" r="2.6"/><circle cx="5" cy="19.5" r="2.2"/><circle cx="14.5" cy="20" r="2.4"/></g></svg>',
  giant: '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><circle cx="9.5" cy="10" r="7.5"/><circle cx="19.5" cy="15" r="3"/><circle cx="17" cy="21" r="2"/></g></svg>',
};
/** The radiation sign: the NUCLEAR ALERT (the end of the Waves). */
const NUKE_ICON = '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM10.3 9.1 6.6 2.7A10 10 0 0 0 2 11h7.4a2.6 2.6 0 0 1 .9-1.9zm3.4 0a2.6 2.6 0 0 1 .9 1.9H22a10 10 0 0 0-4.6-8.3zm-.4 5.7a2.6 2.6 0 0 1-2.6 0l-3.7 6.4a10 10 0 0 0 10 0z"/></svg>';
/** The tech crate, in its mark at the screen's edge (Lucide's box). */
const CRATE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>';
/** How far inside the screen that mark stays (stage pixels): clear of the clock and of the panels at the bottom. */
const MARK_IN = { side: 76, top: 240, bottom: 205 };
const GOAL_ICON = '<svg class="h-wevico" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 21V3h1.6l.4 1h11.3l-2.6 4.5 2.6 4.5H7.4v8z"/></svg>';

/** A Core, the waves' currency (as src/menu/icons.ts draws it). */
const CORE_SVG =
  '<svg class="h-core" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="1.6" opacity=".45"/><circle cx="12" cy="12" r="7" fill="currentColor"/><circle cx="9.8" cy="9.6" r="2.4" fill="#fff" opacity=".75"/></svg>';
/** Obsidian, the Vesuvius's currency (as src/menu/icons.ts draws it). */
const OBSIDIAN_SVG =
  '<svg class="h-core h-obsidian" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 4.5 8.5 12 22l7.5-13.5z"/><path fill="#fff" opacity=".55" d="M12 2 9 8.5h6z"/><path fill="none" stroke="#000" stroke-opacity=".35" stroke-width="1" d="M4.5 8.5h15M9 8.5 12 22l3-13.5"/></svg>';
/** Essence, the Horde's currency (as src/menu/icons.ts draws it): a violet crystal. */
const ESSENCE_SVG =
  '<svg class="h-core h-essence" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2 5 12l7 10 7-10z"/><path fill="#fff" opacity=".5" d="M12 2 9 12h6z"/><path fill="none" stroke="#000" stroke-opacity=".3" stroke-width="1" d="M5 12h14"/></svg>';
const CAMPAIGN_NEXT_WAIT = 3;

/** Seconds before the side banner loads a new ad when it shows again. */
const SIDE_AD_REFRESH = 60;

/** Each feat's look on screen: colours of its name, glow, how long it stays (the voice fits), how much it matters. */
const FEAT_STYLE: Record<FeatKind, { c1: string; c2: string; glow: string; dur: number; prio: number; streak?: boolean }> = {
  double: { c1: '#bfe3ff', c2: '#5aa9ff', glow: '#5aa9ff66', dur: 2.0, prio: 1, streak: true },
  triple: { c1: '#c8ffd4', c2: '#2fd35c', glow: '#2fd35c66', dur: 2.1, prio: 2, streak: true },
  dominating: { c1: '#ffe2b8', c2: '#ff8a1c', glow: '#ff8a1c77', dur: 2.2, prio: 4, streak: true },
  unstoppable: { c1: '#ffe066', c2: '#ff3b5c', glow: '#ff3b5c88', dur: 2.6, prio: 6, streak: true },
  firstBlood: { c1: '#ffc2c8', c2: '#ff2f4a', glow: '#ff2f4a77', dur: 2.3, prio: 3 },
  revenge: { c1: '#ffc9d5', c2: '#ff3d6e', glow: '#ff3d6e77', dur: 2.3, prio: 2 },
  missionFailed: { c1: '#e2e4ee', c2: '#b3122e', glow: '#b3122e88', dur: 2.6, prio: 5 },
};

/** The score table's Highlights: the rarest feats first, four at most. */
function featChips(p: Player): string {
  const f = p.feats;
  const chips: string[] = [];
  const times = (n: number) => (n > 1 ? ` ×${n}` : '');
  if (f.unstoppable) chips.push(`<span class="fc unstoppable">UNSTOPPABLE${times(f.unstoppable)}</span>`);
  if (f.dominating) chips.push(`<span class="fc dominating">DOMINATING${times(f.dominating)}</span>`);
  if (f.triple) chips.push(`<span class="fc triple">TRIPLE${times(f.triple)}</span>`);
  if (f.double) chips.push(`<span class="fc double">DOUBLE${times(f.double)}</span>`);
  if (f.bestStreak >= 3) chips.push(`<span class="fc streak">${t('feat.chipStreak', { n: f.bestStreak })}</span>`);
  if (f.revenges) chips.push(`<span class="fc rev">${t('feat.chipRevenge', { n: f.revenges })}</span>`);
  if (f.firstBlood) chips.push(`<span class="fc fb">${t('feat.chipFirstBlood')}</span>`);
  return chips.slice(0, 4).join('');
}

/** End of the match: the biggest streak feat, the longest streak, the most revenges, and First Blood. */
function matchHighlights(players: readonly (Player | null)[], teamGame: boolean): string {
  const list = players.filter((p): p is Player => !!p);
  const items: string[] = [];
  const best = (key: 'unstoppable' | 'dominating' | 'triple' | 'bestStreak' | 'revenges' | 'firstBlood') =>
    list.reduce<Player | null>((b, p) => (p.feats[key] > (b?.feats[key] ?? 0) ? p : b), null);
  const name = (p: Player) => `<b class="${teamGame ? `t${p.teamID}` : ''}">${esc(p.name)}</b>`;
  // The match's best player: the score (captures in CTF), then the kills
  const mvp = list.reduce<Player | null>((b, p) => (!b || p.score > b.score || (p.score === b.score && p.kills > b.kills) ? p : b), null);
  if (mvp && (mvp.score > 0 || mvp.kills > 0)) items.push(`<span class="hi mvp">${t('banner.mvp', { name: name(mvp) })}</span>`);
  for (const kind of ['unstoppable', 'dominating', 'triple'] as const) {
    const p = best(kind);
    if (p) {
      items.push(`<span class="hi ${kind}">${t('banner.featBy', { feat: t(`feat.${kind}`), name: name(p) })}</span>`);
      break;
    }
  }
  const streak = best('bestStreak');
  if (streak && streak.feats.bestStreak >= 3) items.push(`<span class="hi">${t('banner.bestStreak', { name: name(streak), n: streak.feats.bestStreak })}</span>`);
  const rev = best('revenges');
  if (rev) items.push(`<span class="hi">${t('banner.revenges', { name: name(rev), n: rev.feats.revenges })}</span>`);
  const fb = best('firstBlood');
  if (fb) items.push(`<span class="hi">${t('banner.featBy', { feat: t('feat.firstBlood'), name: name(fb) })}</span>`);
  return items.join('');
}

/** A small skull: an enemy down in the campaign's panel. */
const SKULL =
  '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="currentColor" d="M12 2a8.5 8.5 0 0 0-5.3 15.14v2.36A2.5 2.5 0 0 0 9.2 22h5.6a2.5 2.5 0 0 0 2.5-2.5v-2.36A8.5 8.5 0 0 0 12 2z"/><circle cx="8.7" cy="11.2" r="2.3" fill="#171236"/><circle cx="15.3" cy="11.2" r="2.3" fill="#171236"/></svg>';
