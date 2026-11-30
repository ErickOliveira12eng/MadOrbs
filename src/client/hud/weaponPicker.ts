// The Esc menu: the weapons the player spawns with, as cards. Replaces the original clientRoot menu
// (Client.cpp); like there, the choice applies at the next spawn (nextSpawnWeapon /
// nextMeleeWeapon) and the menu shows when joining a game. In a private room it has a second tab,
// the room: the invitation link, the players and, for its host, the controls (start the match after
// the warm-up, map, teams, kick, lock). Its "Crosshair" button (also on the waves' pause screen) opens the
// crosshair's look: shape, colour and size (src/client/crosshair.ts, Erick, 02/11/2026).
import { pickTip, tipLine } from '../tips';
import { PLAYER_TEAM_AUTO_ASSIGN, PLAYER_TEAM_BLUE, PLAYER_TEAM_RED, PLAYER_TEAM_SPECTATOR, WEAPON_KNIVES, WEAPON_SMG } from '../../sim/constants';
import { sv } from '../../sim/gameVar';
import type { HostAction } from '../../net/protocol';
import { teamName } from '../modes';
import type { HudArt } from './hudArt';
import { CHECK, esc, mouseIcon, plain, weaponIcon } from './icons';
import { SENSITIVITY, mouseSensitivity, setMouseSensitivity } from '../mouse';
import { bindings, keyLabel } from '../input';
import { enabledPrimaries, enabledSecondaries, weaponInfo } from './weaponInfo';
import { num, t } from '../../i18n';
import { DEMO } from '../demo';
import { crosshairPicker, pickCrosshair } from '../crosshair';

/** A private room as its tab shows it (src/client/clientGame.ts roomView). */
export interface RoomView {
  code: string;
  /** The invitation link. */
  link: string;
  /** The host's name ('' while nobody). */
  host: string;
  isHost: boolean;
  warmup: boolean;
  locked: boolean;
  /** A team mode (the host moves players between the teams). */
  teams: boolean;
  mode: string;
  map: string;
  /** Every map the host can switch to. */
  maps: string[];
  /** What wins a match ("20 kills") and its length ("10 min"), or "no limit". */
  goal: string;
  time: string;
  maxPlayers: number;
  players: { id: number; name: string; tag: string; team: number; host: boolean; me: boolean }[];
}

/** The footer's "Crosshair" button's picture. */
const XHAIR_ICON =
  '<svg width="18" height="18" viewBox="-12 -12 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle r="5.5"/><path d="M0 -11V-8M0 8V11M-11 0H-8M8 0H11"/></svg>';

const CROWN =
  '<svg class="h-crown" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="#ffd34d" stroke="#8a5a00" stroke-width="1.4" stroke-linejoin="round"/></svg>';

/** A line of the testers' tools: something with a level, set with − and + (`tone`: a card's rarity). */
export interface ToolRow {
  id: string;
  name: string;
  level: number;
  max: number;
  tone?: string;
}

/**
 * The testers' tools beside the waves' pause screen (the DEBUG_USER_IDS accounts, WavesRun): a wave to jump
 * to; every card at any level; the crates' power-ups (the permanent ones at a level, the others taken at
 * once); the Workshop's upgrades for this run. A run they changed counts for nothing.
 */
export interface PauseTools {
  wave(): number;
  goToWave(n: number, clear: boolean): void;
  cards(): ToolRow[];
  setCard(id: string, level: number): void;
  perms(): ToolRow[];
  setPerm(id: string, level: number): void;
  powers(): { id: string; name: string; color: string }[];
  takePower(id: string): void;
  levels(): ToolRow[];
  setLevel(id: string, level: number): void;
}

type ToolTab = 'cards' | 'crates' | 'workshop';

export interface WeaponChoice {
  primary: number;
  secondary: number;
}

export type WeaponSlot = 'primary' | 'secondary';

export class WeaponPicker {
  readonly el: HTMLElement;
  visible = false;
  primary: number = WEAPON_SMG;
  secondary: number = WEAPON_KNIVES;
  /** Header texts. */
  modeName = 'Deathmatch';
  serverName = '';
  mapName = '';
  /** The spectator button (offline only: online, the server assigns the teams). */
  canSpectate = false;
  /** A pause screen instead of the weapons (the waves mode: always the same weapons; the game stops meanwhile). */
  pauseOnly = false;
  /** The demo's feedback box, from the pause (ClientGame sets it in the Waves). */
  onFeedback: (() => void) | null = null;
  /** The testers' tools beside the pause screen, or null. */
  tools: PauseTools | null = null;
  /** The player's stats under the pause screen's buttons (the waves: the Tab's panel), or null for the plain card. */
  pauseStats: (() => string | null) | null = null;
  private statsHtml: string | null = null;
  /** The tools' wave to jump to (0: the next one), and the one asked for (it begins when the game goes on). */
  private toolWave = 0;
  private toolQueued = 0;
  private toolClear = true;
  private toolTab: ToolTab = 'cards';
  spectating = false;
  /** The player already entered the game once (label of the main button). */
  joined = false;
  /** A private room (its tab), or null. */
  room: (() => RoomView | null) | null = null;
  /** Which tab shows (the room's only in a private room). */
  tab: 'weapons' | 'room' = 'weapons';
  /** The crosshair's look in place of the menu (its footer's button), until "Back" or the menu closes. */
  private crosshairView = false;
  /** The host's controls: an action, with its player, team or map. */
  onRoomAction: ((action: HostAction, extra?: { id?: number; team?: number; map?: string }) => void) | null = null;
  private copiedAt = 0;

  /** Every pick, with the complete choice. */
  onWeaponSelect: ((choice: WeaponChoice) => void) | null = null;
  /** PLAYER_TEAM_SPECTATOR to watch, PLAYER_TEAM_AUTO_ASSIGN to play again. */
  onTeamSelect: ((team: number) => void) | null = null;
  onQuit: (() => void) | null = null;
  onVisibilityChange: ((visible: boolean) => void) | null = null;

  constructor(
    parent: HTMLElement,
    private readonly art: HudArt,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'h-abs h-pick';
    this.el.hidden = true;
    parent.appendChild(this.el);
    // The mouse's sensitivity on the crosshair view: kept as it moves
    this.el.addEventListener('input', (e) => {
      const s = (e.target as HTMLElement).closest<HTMLInputElement>('[data-sens]');
      if (!s) return;
      setMouseSensitivity(+s.value);
      const v = this.el.querySelector('[data-sens-v]');
      if (v) v.textContent = `${num(mouseSensitivity(), 2)}×`;
    });
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!b) return;
      const id = Number(b.dataset.id);
      switch (b.dataset.act) {
        case 'primary':
          this.select('primary', id);
          break;
        case 'secondary':
          this.select('secondary', id);
          break;
        case 'back':
          this.hide();
          break;
        case 'feedback':
          this.onFeedback?.();
          break;
        case 'spectate':
          this.hide();
          this.onTeamSelect?.(this.spectating ? PLAYER_TEAM_AUTO_ASSIGN : PLAYER_TEAM_SPECTATOR);
          break;
        case 'quit':
          this.hide();
          this.onQuit?.();
          break;
        case 'tab':
          this.tab = b.dataset.tab === 'room' ? 'room' : 'weapons';
          this.render();
          break;
        case 'copy':
          void this.copyLink();
          break;
        case 'xhair':
          this.crosshairView = true;
          this.render();
          break;
        case 'xdone':
          this.crosshairView = false;
          this.render();
          break;
        case 'xshape':
        case 'xcolor':
        case 'xsize':
          if (pickCrosshair(b)) this.render();
          break;
        case 'trow': {
          const tools = this.tools;
          if (!tools) break;
          const [list, set] =
            b.dataset.kind === 'perm'
              ? [tools.perms(), tools.setPerm]
              : b.dataset.kind === 'level'
                ? [tools.levels(), tools.setLevel]
                : [tools.cards(), tools.setCard];
          const row = list.find((r) => r.id === b.dataset.id);
          if (row) set.call(tools, row.id, row.level + Number(b.dataset.d));
          this.render();
          break;
        }
        case 'tpower':
          this.tools?.takePower(b.dataset.id ?? '');
          this.render();
          break;
        case 'ttab':
          this.toolTab = (b.dataset.tab as ToolTab) ?? 'cards';
          this.render();
          break;
        case 'twstep':
          this.toolWave = Math.max(1, Math.min(999, this.targetWave() + Number(b.dataset.d)));
          this.render();
          break;
        case 'twset':
          this.toolWave = Number(b.dataset.n);
          this.render();
          break;
        case 'tclear':
          this.toolClear = !this.toolClear;
          this.render();
          break;
        case 'twave':
          this.tools?.goToWave(this.targetWave(), this.toolClear);
          this.toolQueued = this.targetWave();
          this.render();
          break;
        case 'host': {
          const action = b.dataset.a as HostAction;
          if (action === 'map') {
            const select = this.el.querySelector<HTMLSelectElement>('.h-rmap select');
            if (select?.value) this.onRoomAction?.('map', { map: select.value });
          } else this.onRoomAction?.(action, { id: b.dataset.id ? id : undefined, team: b.dataset.team ? Number(b.dataset.team) : undefined });
          break;
        }
      }
    });
  }

  /** The room changed (players, host, warm-up): the room's tab shows it at once. */
  refreshRoom(): void {
    // Not while the host's map list is open (a new list would close it)
    if (this.visible && this.tab === 'room' && !this.el.querySelector('.h-rmap select:focus')) this.render();
  }

  /** The invitation link goes to the clipboard (else it gets selected for Ctrl+C). */
  private async copyLink(): Promise<void> {
    const room = this.room?.();
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.link);
    } catch {
      const input = this.el.querySelector<HTMLInputElement>('.h-invite input');
      input?.select();
      return;
    }
    this.copiedAt = performance.now();
    this.render();
    setTimeout(() => this.visible && this.tab === 'room' && this.render(), 1700);
  }

  get choice(): WeaponChoice {
    return { primary: this.primary, secondary: this.secondary };
  }

  show(): void {
    this.setVisible(true);
  }

  hide(): void {
    this.setVisible(false);
  }

  /** The menu key (k_menuAccess = Escape). */
  toggle(): void {
    this.setVisible(!this.visible);
  }

  /** The Waves' pause's tip (tips.ts), a new one each time it opens; none elsewhere (pauseStats: the Waves'). */
  private pauseTip = '';

  private setVisible(v: boolean): void {
    if (this.visible === v) return;
    this.visible = v;
    if (v) this.pauseTip = this.pauseOnly && this.pauseStats?.() != null ? pickTip() : '';
    // The tools start again from the wave being fought (a jump asked for begins as the game goes on)
    if (!v) {
      this.toolWave = this.toolQueued = 0;
      this.crosshairView = false;
    }
    if (v) this.render();
    else if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); // Space must not press a button
    this.el.hidden = !v;
    this.onVisibilityChange?.(v);
  }

  /** Picks a weapon for the next spawn (also used by the death screen's cards). */
  select(slot: WeaponSlot, id: number): void {
    if (slot === 'primary') this.primary = id;
    else this.secondary = id;
    if (this.visible) this.render();
    this.onWeaponSelect?.(this.choice);
  }

  render(): void {
    if (this.crosshairView) {
      this.renderCrosshair();
      return;
    }
    const room = this.room?.() ?? null;
    if (!room) this.tab = 'weapons';
    if (room && this.tab === 'room') {
      this.renderRoom(room);
      return;
    }
    if (this.pauseOnly) {
      // The tools' list stays where it was scrolled to (every click draws it again)
      const scrolled = this.el.querySelector('.h-tools')?.scrollTop ?? 0;
      this.statsHtml = this.pauseStats?.() ?? null;
      const stats = this.statsHtml !== null;
      this.el.innerHTML =
        `<div class="h-pickin pause${this.tools ? ' tools' : ''}${stats ? ' stats' : ''}">${this.toolsPanel()}<div class="h-pausecard">` +
        // (no mode and map over it, 26/11/2026, Erick: the Waves' pause said "Team Deathmatch · CTF-Invaders")
        `<div class="h-ptitle"><h2>${t('pause.title')}</h2><p class="sub">${t('pause.sub')}</p></div><div class="h-pfoot">` +
        `<button type="button" class="h-ghost danger" data-act="quit">${t('pick.quit')}</button>` +
        this.crosshairButton() +
        // (the demo: "O que está achando?", the feedback box over the pause)
        (DEMO && this.onFeedback ? `<button type="button" class="h-ghost fb-ask" data-act="feedback">${t('feedback.button')}</button>` : '') +
        `<button type="button" class="h-play" data-act="back">${t('pick.back')} <span class="h-key">${keyLabel(bindings.pause)}</span></button>` +
        `</div>${this.pauseTip ? tipLine(this.pauseTip, 'h-tip') : ''}${stats ? `<div class="h-pstats">${this.statsHtml}</div>` : ''}</div></div>`;
      const panel = this.el.querySelector('.h-tools');
      if (panel) panel.scrollTop = scrolled;
      return;
    }
    const art = this.art;
    const primaries = enabledPrimaries();
    const secondaries = enabledSecondaries();
    const badge = `<span class="h-badge">${CHECK}${t('pick.selected')}</span>`;
    const cards = primaries
      .map((id) => {
        const w = weaponInfo(id);
        const sel = id === this.primary;
        const stats = w.stats
          .map((s) => `<span>${s.label}</span><span class="bar"><i style="width:${Math.max(6, Math.round(s.value * 100))}%"></i></span><b>${esc(s.text)}</b>`)
          .join('');
        return (
          `<button type="button" class="h-wcard${sel ? ' sel' : ''}" data-act="primary" data-id="${id}" aria-pressed="${sel}">${sel ? badge : ''}` +
          `<div class="h-wart">${w.original !== w.name ? `<small>${esc(w.original)}</small>` : ''}${weaponIcon(art, id, 'color')}</div>` +
          `<strong>${esc(w.name)}</strong><div class="h-stats">${stats}</div><p class="h-tip">${esc(w.tip)}</p></button>`
        );
      })
      .join('');
    const scards = secondaries
      .map((id) => {
        const w = weaponInfo(id);
        const sel = id === this.secondary;
        return (
          `<button type="button" class="h-scard${sel ? ' sel' : ''}" data-act="secondary" data-id="${id}" aria-pressed="${sel}">${sel ? badge : ''}` +
          `<div class="h-wart">${weaponIcon(art, id, 'color')}</div>` +
          `<div class="h-stxt"><strong>${esc(w.name)}</strong><p class="h-tip">${esc(w.tip)}</p><span class="meta">${esc(w.cooldown ?? '')} · ${esc(w.original)}</span></div></button>`
        );
      })
      .join('');

    const p = weaponInfo(this.primary);
    const hasSecondary = secondaries.includes(this.secondary);
    const s = weaponInfo(this.secondary);
    const loadout =
      `<span class="h-label">${t('pick.loadout')}</span>` +
      `<div class="h-lorow">${weaponIcon(art, p.id, 'white')}${esc(p.name)}` +
      (hasSecondary ? `<span class="plus">+</span>${weaponIcon(art, s.id, 'white')}${esc(s.name)}` : '') +
      `</div><div class="h-lorow"><small>${t(sv.sv_enableMolotov ? 'pick.alwaysMolotov' : 'pick.always')}</small></div>`;

    const where = [this.modeName, this.mapName, this.serverName].filter(Boolean).map(esc).join(' · ');
    this.el.innerHTML =
      `<div class="h-pickin${room ? ' tabbed' : ''}">` +
      (room ? this.tabs(room) : '') +
      `<div class="h-phead"><div><span class="h-label">${where}</span><h2>${t('pick.title')}</h2>` +
      `<span class="sub">${t('pick.sub')}</span></div><div class="h-panel h-loadout">${loadout}</div></div>` +
      `<div class="h-shead"><span class="h-label">${t('pick.primary')}</span><span class="hint">${mouseIcon('left')} ${t('pick.shoot')}</span></div>` +
      `<div class="h-grid">${cards}</div>` +
      (scards ? `<div class="h-shead"><span class="h-label">${t('pick.secondary')}</span><span class="hint"><span class="h-key">${keyLabel(bindings.melee)}</span> ${t('pick.use')}</span></div><div class="h-srow">${scards}</div>` : '') +
      `<div class="h-pfoot">` +
      `<button type="button" class="h-ghost danger" data-act="quit">${t('pick.quit')}</button>` +
      (this.canSpectate ? `<button type="button" class="h-ghost" data-act="spectate">${t(this.spectating ? 'pick.playAgain' : 'pick.spectate')}</button>` : '') +
      this.crosshairButton() +
      `<button type="button" class="h-play" data-act="back">${t(this.joined ? 'pick.back' : 'pick.join')} <span class="h-key">${keyLabel(bindings.pause)}</span></button>` +
      `</div></div>`;
  }

  private crosshairButton(): string {
    return `<button type="button" class="h-ghost" data-act="xhair">${XHAIR_ICON}${t('xhair.title')}</button>`;
  }

  /** The crosshair's look (crosshairPicker): every click saves it, and the HUD draws it from then on. */
  private renderCrosshair(): void {
    // (the pause's: no mode and map, the Waves' read "Team Deathmatch · CTF-Invaders"; the online menu's keeps them)
    const where = this.pauseOnly ? '' : [this.modeName, this.mapName].filter(Boolean).map(esc).join(' · ');
    this.el.innerHTML =
      `<div class="h-pickin xhair"><div class="h-xcard">` +
      `${where ? `<span class="h-label">${where}</span>` : ''}<h2>${t('xhair.title')}</h2><p class="sub">${t('xhair.sub')}</p>${crosshairPicker()}` +
      // The mouse's sensitivity, there too (Erick, 26/11/2026: in the game itself, not only in the desktop's Settings)
      `<div class="h-sens"><span class="xh-label">${t('settings.sensitivity')}</span>` +
      `<input type="range" data-sens min="${SENSITIVITY.min}" max="${SENSITIVITY.max}" step="${SENSITIVITY.step}" value="${mouseSensitivity()}" aria-label="${t('settings.sensitivity')}" />` +
      `<b data-sens-v>${num(mouseSensitivity(), 2)}×</b></div>` +
      `<div class="h-pfoot"><button type="button" class="h-ghost" data-act="xdone">${t('xhair.done')}</button>` +
      `<button type="button" class="h-play" data-act="back">${t(this.pauseOnly || this.joined ? 'pick.back' : 'pick.join')} <span class="h-key">${keyLabel(bindings.pause)}</span></button></div>` +
      `</div></div>`;
  }

  /** Every frame while the pause screen shows: its stats as they are now (a tester's tool changes them). */
  updateStats(): void {
    if (!this.visible || !this.pauseOnly || this.tab === 'room') return;
    const html = this.pauseStats?.() ?? null;
    if (html === this.statsHtml) return;
    const slot = this.el.querySelector('.h-pstats');
    if (html === null || !slot) this.render();
    else {
      this.statsHtml = html;
      slot.innerHTML = html;
    }
  }

  /** The tools' wave to jump to: the one picked, else the next. */
  private targetWave(): number {
    return this.toolWave || (this.tools ? this.tools.wave() + 1 : 1);
  }

  /**
   * The testers' tools (PauseTools): the wave to jump to, then a tab for the cards, one for the crates'
   * power-ups (the permanent ones with − and +, the others taken at once) and one for the Workshop's upgrades.
   */
  private toolsPanel(): string {
    const tools = this.tools;
    if (!tools) return '';
    const target = this.targetWave();
    const step = (d: number) => `<button type="button" class="h-tstep" data-act="twstep" data-d="${d}">${d > 0 ? '+' : '−'}${Math.abs(d)}</button>`;
    const quick = [10, 20, 30, 40, 50, 60]
      .map((n) => `<button type="button" class="h-tchip${n === target ? ' on' : ''}" data-act="twset" data-n="${n}">${n}</button>`)
      .join('');
    const rows = (kind: string, list: ToolRow[]) =>
      list
        .map(
          (r) =>
            `<div class="h-trow ${r.tone ?? ''}${r.level ? ' on' : ''}"><span>${esc(r.name)}</span>` +
            `<button type="button" data-act="trow" data-kind="${kind}" data-id="${r.id}" data-d="-1"${r.level ? '' : ' disabled'} aria-label="−">−</button>` +
            `<b>${r.level}/${r.max === Infinity ? '∞' : r.max}</b>` +
            `<button type="button" data-act="trow" data-kind="${kind}" data-id="${r.id}" data-d="1"${r.level < r.max ? '' : ' disabled'} aria-label="+">+</button></div>`,
        )
        .join('');
    let body: string;
    if (this.toolTab === 'crates') {
      const powers = tools
        .powers()
        .map((p) => `<button type="button" class="h-tpower" data-act="tpower" data-id="${p.id}" style="--pc:${p.color}"><i></i>${esc(p.name)}</button>`)
        .join('');
      body =
        `<span class="h-label">${t('test.perms')}</span><div class="h-tcards">${rows('perm', tools.perms())}</div>` +
        `<span class="h-label">${t('test.take')}</span><div class="h-tpowers">${powers}</div>`;
    } else if (this.toolTab === 'workshop') {
      body = `<p class="note">${t('test.workshopNote')}</p><div class="h-tcards">${rows('level', tools.levels())}</div>`;
    } else body = `<div class="h-tcards">${rows('card', tools.cards())}</div>`;
    const tab = (id: ToolTab, label: string) => `<button type="button" class="${this.toolTab === id ? 'on' : ''}" data-act="ttab" data-tab="${id}" aria-pressed="${this.toolTab === id}">${label}</button>`;
    return (
      `<div class="h-tools"><span class="h-label">${t('test.title')}</span><p class="note">${t('test.note')}</p>` +
      `<div class="h-twave"><div class="now">${t('test.now', { n: tools.wave() })}${this.toolQueued ? ` · <b>${t('test.queued', { n: this.toolQueued })}</b>` : ''}</div>` +
      `<div class="row">${step(-10)}${step(-1)}<output>${target}</output>${step(1)}${step(10)}</div>` +
      `<div class="row chips">${quick}</div>` +
      `<button type="button" class="h-tcheck${this.toolClear ? ' on' : ''}" data-act="tclear" aria-pressed="${this.toolClear}"><i></i>${t('test.clear')}</button>` +
      `<button type="button" class="h-tgo" data-act="twave">${t('test.wave', { n: target })}</button></div>` +
      `<div class="h-ttabs">${tab('cards', t('test.cards'))}${tab('crates', t('test.crates'))}${tab('workshop', t('test.workshop'))}</div>` +
      body +
      `</div>`
    );
  }

  /** The two tabs of a private room's menu: the weapons and the room. */
  private tabs(room: RoomView): string {
    const tab = (id: 'weapons' | 'room', label: string) => `<button type="button" class="${this.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}" aria-pressed="${this.tab === id}">${label}</button>`;
    const dot = room.warmup ? '<i class="warm"></i>' : '';
    return `<div class="h-ptabs">${tab('weapons', t('pick.title'))}${tab('room', `${dot}${t('room.tab')} <b>${room.code}</b>`)}</div>`;
  }

  /** The room's tab: the invitation, the players and the match, with the host's controls. */
  private renderRoom(room: RoomView): void {
    const host = room.isHost;
    const otherTeam = (team: number) => (team === PLAYER_TEAM_BLUE ? PLAYER_TEAM_RED : PLAYER_TEAM_BLUE);
    const rows = room.players
      .map((p) => {
        const inTeam = room.teams && (p.team === PLAYER_TEAM_BLUE || p.team === PLAYER_TEAM_RED);
        const team = inTeam ? `<span class="h-rteam t${p.team}">${esc(teamName(p.team))}</span>` : '';
        let tools = '';
        if (host && inTeam) tools += `<button type="button" class="h-mini" data-act="host" data-a="team" data-id="${p.id}" data-team="${otherTeam(p.team)}">${t('room.toTeam', { team: esc(teamName(otherTeam(p.team))) })}</button>`;
        if (host && !p.me) tools += `<button type="button" class="h-mini danger" data-act="host" data-a="kick" data-id="${p.id}">${t('room.kick')}</button>`;
        return (
          `<div class="h-rrow${p.me ? ' me' : ''}">${team}<b>${esc(plain(p.name))}</b>${p.tag ? `<small>#${esc(p.tag)}</small>` : ''}` +
          `${p.host ? `${CROWN}<span class="h-rhost">${t('room.hostTag')}</span>` : ''}<span class="sp"></span>${tools}</div>`
        );
      })
      .join('');
    const facts: [string, string][] = [
      [t('room.mode'), room.mode],
      [t('room.map'), room.map],
      [t('room.goal'), room.goal],
      [t('room.time'), room.time],
      [t('room.access'), t(room.locked ? 'room.locked' : 'room.open')],
    ];
    let controls = '';
    if (host) {
      const options = room.maps.map((m) => `<option value="${esc(m)}"${m === room.map ? ' selected' : ''}>${esc(m)}</option>`).join('');
      controls =
        (room.warmup
          ? `<button type="button" class="h-play h-rstart" data-act="host" data-a="start">${t('room.start')}</button><p class="h-rnote">${t('room.startHint')}</p>`
          : `<button type="button" class="h-ghost" data-act="host" data-a="restart">${t('room.restart')}</button>`) +
        `<div class="h-rmap"><select aria-label="${t('room.map')}">${options}</select><button type="button" class="h-ghost" data-act="host" data-a="map">${t('room.changeMap')}</button></div>` +
        `<div class="h-rbtns"><button type="button" class="h-ghost" data-act="host" data-a="${room.locked ? 'unlock' : 'lock'}">${t(room.locked ? 'room.unlock' : 'room.lock')}</button>` +
        (room.teams ? `<button type="button" class="h-ghost" data-act="host" data-a="shuffle">${t('room.shuffle')}</button>` : '') +
        `</div>`;
    } else {
      controls = `<p class="h-rnote">${room.host ? t(room.warmup ? 'room.waitHost' : 'room.onlyHost', { name: esc(plain(room.host)) }) : t('room.noHost')}</p>`;
    }
    const copied = performance.now() - this.copiedAt < 1600;
    const where = [this.modeName, this.mapName].filter(Boolean).map(esc).join(' · ');
    this.el.innerHTML =
      `<div class="h-pickin tabbed">` +
      this.tabs(room) +
      `<div class="h-phead"><div><span class="h-label">${where}</span><h2>${t('room.title')}</h2>` +
      `<span class="sub">${t(room.warmup ? 'room.warmupSub' : 'room.playingSub')}</span></div>` +
      `<div class="h-panel h-invite"><span class="h-label">${t('room.invite')}</span>` +
      `<div class="h-irow"><input type="text" readonly value="${esc(room.link)}" aria-label="${t('room.invite')}" />` +
      `<button type="button" class="h-ghost${copied ? ' ok' : ''}" data-act="copy">${copied ? CHECK + t('room.copied') : t('room.copy')}</button></div>` +
      `<small>${t('room.codeIs', { code: `<b>${room.code}</b>` })}</small></div></div>` +
      `<div class="h-room">` +
      `<div class="h-panel h-rplayers"><span class="h-label">${t('room.players', { n: room.players.length, max: room.maxPlayers })}</span><div class="h-rlist">${rows}</div></div>` +
      `<div class="h-panel h-rmatch"><span class="h-label">${t('room.match')}</span>` +
      `<dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${controls}</div>` +
      `</div>` +
      `<div class="h-pfoot">` +
      `<button type="button" class="h-ghost danger" data-act="quit">${t('pick.quit')}</button>` +
      `<button type="button" class="h-play" data-act="back">${t(this.joined ? 'pick.back' : 'pick.join')} <span class="h-key">${keyLabel(bindings.pause)}</span></button>` +
      `</div></div>`;
  }
}
