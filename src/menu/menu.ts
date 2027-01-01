// The start screen, a lobby (mockup F, chosen by Erick on 23/10/2026): the logo and the page's buttons on top
// (how many play now, sound, language, full screen, the account); the player's orb on its pedestal (arrows switch
// the style, "Customize Orb" opens the full picker), the name and the online record; two mode cards, each with
// its tag (online, solo): Multiplayer (the mode and PLAY NOW) and Survival (the waves: the record, the Cores, the
// Workshop; the Campaign card left on 26/10/2026, Erick); the ranking on the right (src/menu/lobbyRanking.ts);
// the stats, a room with friends and the tutorial below; a banner in a gutter on the left. The background is a
// picture of a fight rendered by the game itself (tools/make-menu-bg.mjs), with drifting orbs and sparks on top.
import { desktop } from '../client/desktop';
import { steamOrb } from '../client/steam';
import { ITCH } from '../client/itch';
import * as THREE from 'three';
import { modeName, modeShort, modeTagline } from '../client/modes';
import { bestKills } from '../client/records';
import { WAVES, bossKind, loadWavesRecord } from '../client/waves';
import { affordable, balance, dailyState, loadProgress as loadWavesProgress, saveProgress as saveWavesProgress } from '../client/wavesProgress';
import { LANG_KEY, bigNum, langHref, lang, num, t, type Lang } from '../i18n';
import { MAX_NAME_LENGTH, ROOM_MODES, cleanName, isReservedName, limitNameInput, type RoomMode, type RoomStatus } from '../net/protocol';
import { skinKey } from '../client/render/baboRenderer';
import { ownLook } from '../client/skins';
import { chestIsOpen, type At } from '../client/chest/band';
import type { Account } from './account';
import { AccountModal, debugUnlockOn } from './accountModal';
import { openOwnChest } from './chest';
import { StatsModal } from './statsModal';
import { AdblockModal } from './adblockModal';
import { RankingModal } from './rankingModal';
import { LobbyRanking } from './lobbyRanking';
import { SteamMenu, steamUi } from './steamMenu';
import { nextUi } from './nextUi';
import { PrepareModal } from './prepareModal';
import { ShopNext } from './shopNext';
import { PcOnlyModal, sendLink, touchOnly } from './pcOnly';
import { RoomModal, type PrivateRoomJoin } from './roomModal';
import { isOldGeneratedName, randomGuestName } from './guestNames';
import { Embers } from './embers';
import { icon, type IconName } from './icons';
import { OrbPicker } from './orbPicker';
import { GEAR_ROOM, crownSway, turning, type OrbStudio } from './orbStudio';
import { FREE_SKINS, availableSkins, chooseSkin, keepVeteran, saveSettings, setTestUnlock, wornCrown, wornFinish, wornLook, wornType, setTester, type Settings } from './settings';
import { lookOf, orbChanged, syncOrb } from './orbSync';
import { TrainingModal } from './training';
import { TutorialModal, tutorialSeen, type TutorialAnswer } from './tutorialModal';
import { showNoteOnce, showPremiseOnce } from './introScreen';
import type { TutorialKind } from '../client/tutorial';
import { WavesModal, coreIcon } from './wavesModal';
import { versioned } from '../sim/assetVersion';
import { vesuviusOpen } from '../sim/vesuvius';
import { adBlocked, adsAllowed, mountAd, onAdBlockFound, onAdsAllowed, refreshAd, type AdSlot } from '../client/ads';
import { track } from '../client/analytics';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export type PlayMode = 'online' | 'offline';

/** The lobby is laid out at this size (design px) and zoomed into the window. */
const LOBBY_W = 1290;
const LOBBY_H = 680;
/** The Steam screen's is taller: the tip under PLAY (sm-tip) sat on the footer's links (Erick, 03/12/2026). */
const STEAM_LOBBY_H = 724;
/** Room the top bar takes above the lobby, and the footer below it (real px). */
const TOP_ROOM = 74;
const BOTTOM_ROOM = 30;
/** Below this width the lobby stacks in one column (and shows no banner). */
const NARROW_WIDTH = 980;
/** The lobby is never squeezed narrower than this to make room for a banner (real px). */
const MIN_LOBBY_W = 1000;
/** A banner is centred on the window's height (.ad-slot): this much of it stays clear, above (the top bar) and below. */
const AD_CLEAR = 132;
/** The orb on the pedestal is drawn this big (design px: the stage's 190 px, zoomed 0.78 in menu.css). */
const ORB_PX = 190 * 0.78;

/** The banners of the left gutter: their element, ad unit and size (with the label above). */
interface SideAd {
  id: string;
  slot: AdSlot;
  width: number;
  height: number;
}
const SKY: SideAd = { id: 'adSky', slot: 'sky', width: 160, height: 600 };
const RECT: SideAd = { id: 'adRect', slot: 'rect', width: 300, height: 250 };
const SIDE_ADS = [SKY, RECT];
/** Room kept around a banner (the gap to the lobby and to the window's edge), and the label's height. */
const AD_MARGIN = 28;
const AD_LABEL = 18;
/** Back on the start screen after this long, the banners load again. */
const AD_REFRESH_MS = 60_000;

export class StartScreen {
  private readonly root = $('start');
  private readonly preview = $<HTMLCanvasElement>('orbPreview');
  /** The Orb's canvas pixels for the screen's zoom (fit), GEAR_ROOM times more when it shows the gear's wider view. */
  private previewPx = 360;
  private readonly nameInput = $<HTMLInputElement>('name');
  private readonly controls = $('controlsModal');
  private readonly picker: OrbPicker;
  private readonly training: TrainingModal;
  private readonly accountModal: AccountModal;
  private readonly statsModal: StatsModal;
  private readonly waves: WavesModal;
  private readonly adblock = new AdblockModal();
  /** Phones and tablets: the window that says where to play (src/menu/pcOnly.ts) */
  private readonly pcModal = new PcOnlyModal(() => this.ranking.open());
  /** The first time in the waves or online: the tutorial, or play now */
  private readonly tutorialAsk = new TutorialModal();
  private readonly ranking: RankingModal;
  private readonly lobbyRanking: LobbyRanking;
  /** The ranking tab of the mode being played, for the way back (null: leave it as it is). */
  private playedTab: 'online' | 'waves' | 'vesuvius' | null = null;
  /** The Steam start screen to try (?ui=steam, src/menu/steamMenu.ts); null on the official one. */
  private steamMenu: SteamMenu | null = null;
  /** The new Workshop (src/menu/shopNext.ts), on the new screens */
  private shopNext: ShopNext | null = null;
  private readonly room: RoomModal;
  /** The account whose Orb was already brought into this page's settings. */
  private orbSyncedFor = '';
  private readonly embers: Embers | null;
  private statusTimer = 0;
  /** The server's rooms (/health), null while unknown or unreachable. */
  private rooms: Partial<Record<RoomMode, RoomStatus>> | null = null;
  /** Players in private rooms (they count in "who plays now"). */
  private privatePlayers = 0;
  private serverUp: boolean | null = null;
  private rafId = 0;
  /** When the side banners were loaded (0: not yet). */
  private adsAt = 0;
  /** The banner the left gutter holds now (null: none, and no gutter). */
  private adSlot: SideAd | null = null;
  /** The Orb drawn in the account button (its skin and colours), not to draw it again. */
  private avatarKey = '';
  private spin = 0;
  private lastTime = 0;

  constructor(
    private readonly settings: Settings,
    private readonly studio: OrbStudio,
    private readonly account: Account,
    private readonly onPlay: (mode: PlayMode) => void,
    onWaves: () => void,
    /** A private room to join (made here, or an invitation). */
    onPrivate: (room: PrivateRoomJoin) => void,
    /** A tutorial (src/client/tutorial.ts): asked the first time, or chosen in Training. */
    onTutorial: (kind: TutorialKind) => void,
    /** The Vesuvius (src/sim/vesuvius.ts), from the Survival window's tab once the server opened it. */
    onVesuvius: () => void,
    /** The Horde (src/client/horde.ts), from the Survival window's Horde tab. */
    onHorde: () => void,
  ) {
    for (const el of document.querySelectorAll<HTMLElement>('[data-icon]')) el.innerHTML = icon(el.dataset.icon as IconName, 20);

    this.nameInput.value = settings.name;
    this.nameInput.maxLength = MAX_NAME_LENGTH * 2;
    // The name's rules (cleanName): what is kept as it is typed; a name that would pass for the game's
    // staff isn't (the hint says why)
    this.nameInput.addEventListener('input', () => {
      const typed = limitNameInput(this.nameInput.value);
      if (typed !== this.nameInput.value) this.nameInput.value = typed;
      const name = cleanName(typed);
      const reserved = isReservedName(name);
      settings.name = reserved ? '' : name;
      saveSettings(settings);
      this.showNameHint(reserved ? t('name.reserved') : '');
    });
    // Left: the field shows the name as it will be used; signed in, it is saved to the account
    this.nameInput.addEventListener('change', () => {
      if (!isReservedName(cleanName(this.nameInput.value))) this.nameInput.value = this.settings.name;
      void this.claimName();
    });

    this.accountModal = new AccountModal(account, settings, studio, (name) => this.setName(name), () => this.applyTestUnlock());
    // The testers' switch follows the account (its debug tools come a moment after signing in)
    account.onChange(() => this.applyTestUnlock());
    $('btnAccount').addEventListener('click', () => this.accountModal.open());
    // Which windows of the start screen are opened (analytics)
    const opens: [string, string][] = [['btnAccount', 'account'], ['btnStats', 'stats'], ['lrFull', 'ranking'], ['training', 'training'], ['btnControls', 'controls'], ['orbButton', 'orb'], ['orbCustomize', 'orb'], ['btnPrivate', 'private']];
    for (const [id, name] of opens) $(id).addEventListener('click', () => track('menu_open', { window: name }));
    this.statsModal = new StatsModal(account, () => this.accountModal.open(), studio, settings);
    $('btnStats').addEventListener('click', () => this.statsModal.open());
    this.ranking = new RankingModal(account, () => this.accountModal.open(), studio, settings);
    this.lobbyRanking = new LobbyRanking(
      account,
      () => this.settings.mode,
      (mode, wave) => this.ranking.open(mode, wave),
      () => this.accountModal.open(),
      studio,
      settings,
    );
    this.room = new RoomModal(
      () => this.settings.mode,
      account,
      () => this.accountModal.open(),
      (room) => {
        this.play('online', false);
        onPrivate(room);
      },
    );
    $('btnPrivate').addEventListener('click', () => this.room.open());
    // The Survival card is a button, all of it
    $('cardWaves').addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('button')) $('btnWaves').click();
    });
    this.waves = new WavesModal(
      account,
      studio,
      () => wornLook(this.settings),
      () => {
        this.play('offline', false);
        this.playedTab = 'waves';
        onWaves();
      },
      () => this.accountModal.open(),
      () => this.renderProgress(),
      () => {
        this.play('offline', false);
        this.playedTab = 'vesuvius';
        onVesuvius();
      },
      () => {
        this.play('offline', false);
        this.playedTab = 'waves';
        onHorde();
      },
    );
    // The first time: the tutorial, or a run at once (no Workshop yet: nothing to buy)
    const tutorial = (kind: TutorialKind) => {
      this.play('offline', false);
      onTutorial(kind);
    };
    $('btnWaves').addEventListener('click', () => {
      track('menu_open', { window: 'waves' });
      void this.firstTime('waves').then((a) => {
        if (a === 'tutorial') tutorial('waves');
        else if (a === 'play') {
          this.play('offline', false);
          this.playedTab = 'waves';
          onWaves();
        } else if (a === 'none') this.openWaves();
      });
    });
    account.onChange(() => this.renderAccount());
    this.renderAccount();

    this.picker = new OrbPicker(studio, settings, () => this.saveOrb());
    this.training = new TrainingModal(
      settings,
      () => {
        saveSettings(settings);
        this.play('offline');
      },
      () => this.markMode(),
      tutorial,
    );
    this.buildModes();
    // The Steam start screen to try (?ui=steam, Erick, 18/11/2026): the Waves only, its menu calling these same actions
    if (steamUi()) {
      const runWaves = (startWave: number) => {
        const wp = loadWavesProgress();
        if (wp.startWave !== startWave) saveWavesProgress({ ...wp, startWave });
        // (the first run: the premise just before it starts, src/menu/introScreen.ts; Erick: when the match is about to
        // begin, not on opening the game nor on the PLAY that opens the prepare screen)
        void showPremiseOnce().then(() => {
          this.play('offline', false);
          this.playedTab = 'waves';
          onWaves();
        });
      };
      // The next screens to try (?ui=next, the testers: src/menu/nextUi.ts): PLAY opens the prepare screen, the Workshop is the cleaner one
      const prepare = new PrepareModal(studio, settings, runWaves, (back) => this.picker.open(back));
      // (a type bought goes to the account too: supabase/migrations/20261206120000_waves_orb_types.sql)
      window.addEventListener('madorbs:typebought', () => void this.account.saveWavesProgress());
      // (the Ascension's pacts and best to the account too: src/client/ascension.ts)
      window.addEventListener('madorbs:ascension', () => void this.account.saveAscension());
      const shop = new ShopNext(account, settings, () => this.renderProgress());
      this.shopNext = shop;
      this.steamMenu = new SteamMenu({
        // The very first PLAY (Erick, 06/12/2026): the tutorial question; the tutorial ends back on the start screen,
        // "play now" opens the prepare screen (whose PLAY shows the premise and starts the run)
        play: (startWave) =>
          void this.firstTime('waves').then((a) => {
            if (a === 'tutorial') tutorial('waves');
            else if ((a === 'play' || a === 'none') && nextUi()) prepare.open();
            else if (a === 'play' || a === 'none') runWaves(startWave);
          }),
        workshop: () => (nextUi() ? shop.open() : this.waves.openSteam()),
        orbs: () => this.picker.open(),
        stats: () => $('btnStats').click(),
        // (the Waves only: its tutorial, no training window with the online modes)
        tutorial: () => tutorial('waves'),
        chest: (at) => void this.openChest(at),
      });
      this.lobbyRanking.steam = true;
      // The demo's note from Erick, once, when the game opens (src/menu/introScreen.ts)
      void showNoteOnce();
    } else {
      // (the page comes as the Waves' screen, index.html: ?ui=classic takes its pieces off)
      for (const id of ['steamMenu', 'smLogo', 'smRun']) $(id).hidden = true;
    }
    for (const id of ['orbButton', 'orbCustomize']) $(id).addEventListener('click', () => this.picker.open());
    $('orbPrev').addEventListener('click', () => this.cycleSkin(-1));
    $('orbNext').addEventListener('click', () => this.cycleSkin(1));
    $('training').addEventListener('click', () => this.training.open());
    $<HTMLFormElement>('startForm').addEventListener('submit', (e) => {
      e.preventDefault();
      // The Steam screen has no online match: Enter in the name only finishes typing it (Erick, 20/11/2026: it put him in
      // a deathmatch room with bots)
      if (steamUi()) {
        (document.activeElement as HTMLElement | null)?.blur();
        return;
      }
      // The first time: the shooting range's tutorial, or the match
      void this.firstTime('pvp').then((a) => {
        if (a === 'tutorial') tutorial('pvp');
        else if (a === 'play' || a === 'none') this.play('online');
      });
    });

    // Controls window (a link in the footer, beside How to play)
    $('btnControls').addEventListener('click', (e) => {
      e.preventDefault();
      this.controls.hidden = false;
    });
    for (const el of this.controls.querySelectorAll('[data-close]')) el.addEventListener('click', () => (this.controls.hidden = true));
    this.controls.addEventListener('pointerdown', (e) => {
      if (e.target === this.controls) this.controls.hidden = true;
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.controls.hidden = true;
    });

    const fullscreen = $('btnFullscreen');
    const updateFullscreen = () => {
      const on = !!document.fullscreenElement;
      fullscreen.innerHTML = icon(on ? 'minimize' : 'maximize', 20);
      fullscreen.title = t(on ? 'menu.exitFullscreen' : 'menu.fullscreen');
    };
    fullscreen.addEventListener('click', () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen?.().catch(() => {});
    });
    document.addEventListener('fullscreenchange', updateFullscreen);
    updateFullscreen();
    if (!document.documentElement.requestFullscreen) fullscreen.hidden = true;

    this.setupLanguage();

    // Phones and tablets: the game needs a keyboard and a mouse; the rest of the page works (src/menu/pcOnly.ts)
    $('touchNotice').hidden = !touchOnly();
    $('touchShare').addEventListener('click', () => void sendLink('card', $('touchCopied')));

    this.fit();
    window.addEventListener('resize', () => this.fit());
    onAdsAllowed(() => {
      this.fit(true);
      this.checkAdBlock();
    });
    // Found later by the banners themselves: their spots go (the request waits for a match, beforePlay)
    onAdBlockFound(() => this.fit());
    this.embers = matchMedia('(prefers-reduced-motion: reduce)').matches ? null : new Embers($<HTMLCanvasElement>('bgSparks'));
    void this.makeBackground();
  }

  /**
   * The language button and its menu: real links to each language's page (crawlers follow them
   * too); a click also saves the choice, which the script at the top of index.html reads at "/".
   */
  private setupLanguage(): void {
    const button = $('btnLang');
    const menu = $('langMenu');
    $('langCode').textContent = lang().toUpperCase();
    for (const a of menu.querySelectorAll<HTMLAnchorElement>('a[data-lang]')) {
      const l = a.dataset.lang as Lang;
      if (l === lang()) a.setAttribute('aria-current', 'true');
      // The address's query goes along (the Steam screen, ?ui=steam: Erick, 20/11/2026, the language dropped it)
      a.href = langHref(l);
      a.addEventListener('click', () => {
        if (l !== lang()) track('language_change', { from: lang(), to: l });
        try {
          localStorage.setItem(LANG_KEY, l);
        } catch {
          /* storage unavailable: the address keeps the language */
        }
      });
    }
    button.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });
    document.addEventListener('pointerdown', (e) => {
      const target = e.target as Node;
      if (!menu.hidden && !menu.contains(target) && !button.contains(target)) menu.hidden = true;
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') menu.hidden = true;
    });
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(message = ''): void {
    this.root.hidden = false;
    // Always the lobby first (not the text below it, where the page may have been scrolled)
    this.root.scrollTop = 0;
    const box = $('message');
    box.textContent = message;
    box.hidden = !message;
    this.lastTime = performance.now();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame((t) => this.frame(t));
    void this.refreshStatus();
    // (back from a run: the highest checkpoint open, maybe one the run just opened)
    this.steamMenu?.toHighest();
    this.renderProgress();
    // Back from a run: the ranking of the mode just played
    this.tellSteam();
    this.lobbyRanking.refresh(this.playedTab ?? undefined);
    this.playedTab = null;
    this.fit(this.adsAt > 0 && performance.now() - this.adsAt > AD_REFRESH_MS);
    this.checkAdBlock();
  }

  /**
   * Every time the start screen opens: whether an ad blocker is on (its banners' spots go). It no longer asks
   * here (20/10/2026: the window covered the page for visitors the ad network sent nothing to): beforePlay.
   */
  private checkAdBlock(): void {
    void adBlocked().then(() => this.fit());
  }

  /** A match is about to start (src/main.ts startGame): counted, and from the second one an ad blocker asks first. */
  beforePlay(): Promise<void> {
    return this.adblock.beforePlay();
  }

  /**
   * The first time in a mode (the waves, online), the tutorial or play now (src/menu/tutorialModal.ts); 'none': not
   * asked (the tutorial played to its end, the mode played before, or a touch-only device, which plays nothing). Since
   * 29/11/2026 a player with nothing yet is asked again even if asked before (Erick: a reset progress, and the first run
   * didn't suggest it: the question had been asked once, long before); a run played or the tutorial done, never again.
   */
  private firstTime(kind: TutorialKind): Promise<TutorialAnswer | 'none'> {
    if (touchOnly() || tutorialSeen(kind, 'done') || this.playedBefore(kind)) return Promise.resolve('none');
    return this.tutorialAsk.ask(kind);
  }

  /** That mode played before: this browser's records and Cores, the account's. */
  private playedBefore(kind: TutorialKind): boolean {
    if (kind === 'waves') return !!loadWavesRecord() || loadWavesProgress().earned > 0 || !!this.account.waves;
    return ROOM_MODES.some((m) => bestKills(m) > 0 || (this.account.stats[m]?.matches ?? 0) > 0);
  }

  hide(): void {
    this.root.hidden = true;
    this.picker.close();
    this.training.close();
    this.accountModal.close();
    this.statsModal.close();
    this.ranking.close();
    this.adblock.close();
    this.pcModal.close();
    this.tutorialAsk.close();
    this.controls.hidden = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.statusTimer);
    this.embers?.clear();
  }

  /** A phone or a tablet tried to play (src/main.ts startGame): `from`, what (for the analytics). */
  pcOnly(from: string): void {
    this.pcModal.open(from);
  }

  /** `start`: false only gives the player a name (the waves start on their own). */
  private play(mode: PlayMode, start = true): void {
    if (!this.settings.name || isOldGeneratedName(this.settings.name)) {
      // Like the .io games: a name for those who don't pick one (a war word and three digits)
      this.settings.name = randomGuestName();
      this.nameInput.value = this.settings.name;
      saveSettings(this.settings);
    }
    if (start) {
      if (mode === 'online') this.playedTab = 'online';
      this.onPlay(mode);
    }
  }

  /** The private room window: making one, or joining this one (an invitation link). */
  openRoom(code?: string): void {
    this.room.open(code);
  }

  /** The arrows beside the orb: the previous or next style, each as this player has it. */
  private cycleSkin(step: number): void {
    const skins = availableSkins();
    const i = Math.max(0, skins.indexOf(this.settings.skin));
    chooseSkin(this.settings, skins[(i + step + skins.length) % skins.length]);
    this.saveOrb();
  }

  /** The skins' chest, from its band here or at a run's end. */
  async openChest(at?: At): Promise<void> {
    await openOwnChest(this.settings, this.account, () => this.saveOrb(), at);
    this.renderProgress();
  }

  /** The Orb is kept in this browser and, signed in, in the account. */
  private saveOrb(): void {
    saveSettings(this.settings);
    orbChanged();
    if (this.account.signedIn) this.sendOrb();
    this.tellSteam();
    this.lobbyRanking.orbChanged();
    this.renderAvatar();
  }

  /** On Steam the Orb worn goes to our server: the others see it in the ranking (src/server/steamOrbs.ts). */
  private tellSteam(): void {
    const { skin, red, green, blue } = this.settings;
    steamOrb({ skin, red, green, blue, finish: wornFinish(this.settings) ?? 'none' });
  }

  private sendOrb(now = false): void {
    const { skin, red, green, blue } = this.settings;
    this.account.saveOrb({ skin, red, green, blue }, lookOf(this.settings), now);
  }

  /** Signed in, the account button shows the player's Orb. */
  private renderAvatar(): void {
    const img = $<HTMLImageElement>('accountAvatar');
    const signed = this.account.signedIn;
    img.hidden = !signed;
    $('accountIcon').hidden = signed;
    if (!signed) return;
    const look = wornLook(this.settings);
    const key = skinKey(look);
    if (key === this.avatarKey) return;
    this.avatarKey = key;
    void this.studio.picture(look, 72).then((src) => {
      if (this.avatarKey === key) img.src = src;
    });
  }

  /**
   * The lobby's numbers, from this browser and the account: the online record of the chosen mode, the waves'
   * record and Cores.
   */
  private renderProgress(): void {
    const mode = this.settings.mode;
    const record = Math.max(bestKills(mode), this.account.stats[mode]?.bestKills ?? 0);
    const waves = loadWavesRecord();
    // Beside the name, the player's records: the waves' (the bigger brag, 07/11/2026) and the chosen mode's online one
    const chips: string[] = [];
    if (waves) chips.push(t('menu.wavesRecordChip', { n: `<b>${num(waves.wave)}</b>` }));
    // (the Steam screen to try is the Waves only: no online record)
    if (record > 0 && !steamUi()) chips.push(t('menu.recordChip', { mode: modeShort(mode), n: `<b>${num(record)}</b>` }));
    $('heroChips').innerHTML = chips.map((c) => `<span class="hero-chip">${c}</span>`).join('');

    // The Survival card: the next boss the player meets (its picture, tools/make-menu-cards.mjs) and the Vesuvius once
    // the record is past wave 100 (the server still decides, in the Workshop: this is the browser's record)
    const next = (Math.floor((waves?.wave ?? 0) / WAVES.bossEvery) + 1) * WAVES.bossEvery;
    const kind = bossKind(next);
    $('wavesPic').style.backgroundImage = `url('${versioned(`/menu/card-waves-${kind}.webp`)}')`;
    $('wavesLine').textContent = t('lobby.nextBoss', { name: t(`boss.${kind}`), n: num(next) });
    $('wavesLine').title = $('wavesLine').textContent;
    $('vesuviusTag').hidden = !vesuviusOpen(waves?.wave ?? 0);
    // The Cores of the waves, and how many upgrades they pay for now
    const wp = loadWavesProgress();
    const cores = $('wavesCores');
    cores.hidden = wp.earned === 0;
    cores.innerHTML = `${coreIcon(16)}${t('menu.wavesCores', { n: bigNum(balance(wp)) })}`;
    // The badge: today's reward waiting first, else how many upgrades the Cores pay for
    const canBuy = affordable(wp);
    const daily = dailyState(wp).ready;
    const badge = $('wavesBadge');
    badge.hidden = !daily && canBuy === 0;
    badge.classList.toggle('daily', daily);
    badge.textContent = daily ? t('menu.dailyReady') : t(canBuy === 1 ? 'menu.wavesCanBuyOne' : 'menu.wavesCanBuy', { n: canBuy });
    this.steamMenu?.render();
  }

  /** The testers' "every style and crown open" (the account window), on an account the server allows. */
  private applyTestUnlock(): void {
    setTestUnlock(debugUnlockOn(this.account.debugTools.zoom));
    setTester(this.account.debugTools.zoom);
    // (the next screens: the start screen without the run's choices, they moved to the prepare screen)
    document.documentElement.classList.toggle('next-ui', nextUi());
    this.steamMenu?.render();
  }

  /** The account window (a guest's invitation at the end of a waves run). */
  openAccount(): void {
    this.accountModal.open();
  }

  /** The waves' Workshop (its card, or back from a run that asked for it): the ranking beside it on the Survival tab. */
  openWaves(mode: 'waves' | 'vesuvius' | 'horde' = 'waves'): void {
    this.lobbyRanking.showTab(mode === 'horde' ? 'waves' : mode);
    // (the Steam screen to try: its Workshop, the shop half)
    // (the new Workshop when the new screens are on: the end of a run's Workshop button opened the old one, Erick 06/12/2026)
    if (this.steamMenu && mode === 'waves' && nextUi() && this.shopNext) this.shopNext.open();
    else if (this.steamMenu && mode === 'waves') this.waves.openSteam();
    else this.waves.open(mode);
  }

  /**
   * The desktop program's player, by Steam: his Steam name, and the field locked (Erick, 28/11/2026: as in most Steam
   * games; the Steam leaderboard shows it too). A Steam name the game's rules refuse (cleanName, isReservedName): the
   * one he had, locked all the same.
   */
  useSteamName(steamName: string): void {
    const name = cleanName(steamName);
    if (name && !isReservedName(name) && this.settings.name !== name) this.setName(name);
    this.nameInput.readOnly = true;
    this.nameInput.tabIndex = -1;
    this.nameInput.classList.add('steam-name');
    this.nameInput.title = t('steam.nameLocked');
  }

  private setName(name: string): void {
    this.settings.name = name;
    this.nameInput.value = name;
    saveSettings(this.settings);
  }

  /**
   * The top bar's account button (the name once signed in). The first time an account's profile
   * arrives, an existing account brings its Orb and name; a new one takes this browser's Orb.
   */
  private renderAccount(): void {
    const button = $('btnAccount');
    const label = $('accountLabel');
    const account = this.account;
    const p = account.profile;
    button.classList.toggle('signed-in', account.signedIn);
    label.textContent = account.signedIn ? (p?.name ?? t('account.mine')) : t('account.signIn');
    button.title = account.signedIn ? t('account.mine') : t('account.signIn');
    // The account's player ID: in the button and beside the name under the Orb
    const tag = account.signedIn && p?.tag ? `#${p.tag}` : '';
    for (const id of ['accountChipTag', 'playerTag']) {
      const el = $(id);
      el.textContent = tag;
      el.hidden = !tag;
    }
    const id = account.session?.user.id ?? '';
    if (p && id && this.orbSyncedFor !== id) {
      this.orbSyncedFor = id;
      keepVeteran(account.session?.user.created_at);
      syncOrb(this.settings, { id, orb: p, look: account.look, save: (now) => this.sendOrb(now) });
      saveSettings(this.settings);
      this.lobbyRanking.orbChanged();
      if (p.name) this.setName(p.name);
    }
    if (!account.signedIn) this.orbSyncedFor = '';
    this.renderAvatar();
    this.renderProgress();
    // The account button's width changed: a narrow window's top bar may wrap differently
    requestAnimationFrame(() => this.fit());
  }

  /** Signed in: the name typed is saved to the account (back to the old one if it can't be). */
  private async claimName(): Promise<void> {
    const p = this.account.profile;
    if (!this.account.signedIn || !p) return;
    const name = this.settings.name;
    if (!name || name === p.name) {
      if (p.name) this.setName(p.name);
      return;
    }
    const err = await this.accountModal.saveName(name, true);
    if (err) {
      this.showNameHint(t(err === 'taken' ? 'account.taken' : err === 'invalid' ? 'account.invalid' : 'account.error'));
      if (p.name) this.setName(p.name);
    }
  }

  private showNameHint(text: string): void {
    const hint = $('nameHint');
    hint.textContent = text;
    hint.hidden = !text;
  }

  /**
   * The lobby (LOBBY_W x LOBBY_H design px) zoomed into the window under the top bar, beside the
   * banner's gutter on the left; below NARROW_WIDTH it stacks in one column, zoomed by the width. Then
   * the banner: loaded the first time it shows, and again when `reloadAds`.
   */
  private fit(reloadAds = false): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // (a tablet too, however wide: one column, the card on top)
    const narrow = w < NARROW_WIDTH || touchOnly();
    this.root.classList.toggle('narrow', narrow);
    // A narrow window's top bar may take two rows: the lobby starts under it
    if (narrow) document.documentElement.style.setProperty('--top-room', `${Math.ceil(document.querySelector<HTMLElement>('.topbar')!.getBoundingClientRect().bottom) + 18}px`);
    // The skyscraper where the window is tall enough, else the rectangle, never squeezing the lobby too much
    const room = h - TOP_ROOM - BOTTOM_ROOM;
    const fits = (ad: SideAd) => w - (ad.width + AD_MARGIN * 2) >= MIN_LOBBY_W && h >= ad.height + AD_LABEL + AD_CLEAR;
    this.adSlot = narrow || !adsAllowed() ? null : fits(SKY) ? SKY : fits(RECT) ? RECT : null;
    const gutter = this.adSlot ? this.adSlot.width + AD_MARGIN * 2 : 0;
    document.documentElement.style.setProperty('--ad-gutter', `${gutter}px`);
    const k = narrow ? Math.max(0.5, Math.min(1, (w - 24) / 560)) : Math.max(0.55, Math.min(1.5, room / (this.root.classList.contains('steam') ? STEAM_LOBBY_H : LOBBY_H), (w - gutter - 32) / LOBBY_W));
    document.documentElement.style.setProperty('--menu-k', k.toFixed(3));
    // The orb's canvas as sharp as the screen shows it (zoomed, times the pixel ratio)
    this.previewPx = Math.min(768, Math.max(190, Math.ceil(ORB_PX * k * (window.devicePixelRatio || 1))));
    this.sizePreview();
    this.placeAds(reloadAds);
  }

  /** The Orb's canvas as sharp as the screen shows it (bigger with the gear's wider view). */
  private sizePreview(): void {
    const px = Math.min(1152, Math.round(this.previewPx * (this.preview.classList.contains('geared') ? GEAR_ROOM : 1)));
    if (this.preview.width !== px) this.preview.width = this.preview.height = px;
  }

  /** The banner in the left gutter (fit chose it): shown and loaded, the other one hidden. */
  private placeAds(reload = false): void {
    if (!this.visible && !reload) return;
    let any = false;
    for (const ad of SIDE_ADS) {
      const el = $(ad.id);
      const on = this.adSlot === ad;
      el.hidden = !on;
      if (!on) continue;
      const frame = el.querySelector<HTMLElement>('.ad-frame')!;
      // A new ad replaces the old one only once it is loaded (refreshAd): no blank moment
      if (!frame.firstChild) {
        mountAd(frame, ad.slot);
        any = true;
      } else if (reload) {
        refreshAd(frame, ad.slot);
        any = true;
      }
    }
    if (any) this.adsAt = performance.now();
  }

  /** The Multiplayer card's modes: one button each (its short name, how many play it now). */
  private buildModes(): void {
    const box = $('modes');
    for (const mode of ROOM_MODES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `mode mode-${mode}`;
      b.dataset.mode = mode;
      b.setAttribute('role', 'radio');
      b.title = `${modeName(mode)} · ${modeTagline(mode)}`;
      b.innerHTML = `<span>${modeShort(mode)}</span><span class="mode-count" hidden></span>`;
      b.addEventListener('click', () => {
        if (this.settings.mode !== mode) track('select_mode', { mode });
        this.settings.mode = mode;
        saveSettings(this.settings);
        // (the ranking follows the mode chosen: it opens on Survival)
        this.lobbyRanking?.showTab('online');
        this.markMode();
      });
      box.appendChild(b);
    }
    this.markMode();
  }

  private markMode(): void {
    const mode = this.settings.mode;
    for (const b of $('modes').querySelectorAll<HTMLElement>('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === mode));
    // The card's picture: a moment of a match in that mode (tools/make-menu-cards.mjs)
    $('onlinePic').style.backgroundImage = `url('${versioned(`/menu/card-${mode}.webp`)}')`;
    this.renderStatus();
    this.renderProgress();
    if (this.visible) this.lobbyRanking?.refresh();
  }

  /** The game server of this page: is it up, and who plays in each mode. */
  private async refreshStatus(): Promise<void> {
    clearTimeout(this.statusTimer);
    // (the desktop program and itch.io's build have no game server to ask: the Waves are played in them)
    if (this.root.hidden || desktop || ITCH) return;
    try {
      const res = await fetch('/health', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(String(res.status));
      const st = (await res.json()) as RoomStatus & { rooms?: Partial<Record<RoomMode, RoomStatus>>; privatePlayers?: number };
      this.privatePlayers = st.privatePlayers ?? 0;
      // An older server has one Deathmatch room only
      this.rooms = st.rooms ?? { dm: { map: st.map, players: st.players, maxPlayers: st.maxPlayers } };
      this.serverUp = true;
    } catch {
      this.rooms = null;
      this.serverUp = false;
    }
    this.renderStatus();
    this.statusTimer = window.setTimeout(() => void this.refreshStatus(), 5000);
  }

  /** The "online" pill, the count on each mode card, and the line under JOGAR AGORA (online, multiplayer). */
  private renderStatus(): void {
    const pill = $('serverStatus');
    const text = pill.querySelector('.status-text')!;
    const sub = $('playSub');
    for (const b of $('modes').querySelectorAll<HTMLElement>('[data-mode]')) {
      const room = this.rooms?.[b.dataset.mode as RoomMode];
      const count = b.querySelector<HTMLElement>('.mode-count')!;
      count.hidden = !room || room.players === 0;
      count.textContent = room ? String(room.players) : '';
      count.title = room ? t('menu.playing', { n: room.players }) : '';
      b.classList.toggle('closed', this.serverUp === true && !room);
    }
    sub.textContent = t('menu.playMode', { mode: modeName(this.settings.mode) });
    if (this.serverUp === null) return;
    // The chosen mode: how many play it, or its room ready with bots (they fill the public rooms, BOT_FILL)
    const here = this.rooms?.[this.settings.mode];
    if (here) sub.textContent = here.players > 0 ? `${t('menu.playMode', { mode: modeName(this.settings.mode) })} · ${t('menu.playing', { n: here.players })}` : t('menu.playModeBots', { mode: modeName(this.settings.mode) });
    if (!this.serverUp) {
      text.textContent = t('menu.serverDown');
      pill.className = 'online-pill down';
      return;
    }
    const total = Object.values(this.rooms ?? {}).reduce((n, r) => n + (r?.players ?? 0), this.privatePlayers);
    text.textContent = total === 0 ? t('menu.nobody') : total === 1 ? t('menu.onePlayer') : t('menu.players', { n: total });
    pill.className = 'online-pill ok';
    const room = this.rooms?.[this.settings.mode];
    if (!room) sub.textContent = t('menu.modeClosed', { mode: modeName(this.settings.mode) });
    // maxPlayers counts every free seat of the server (all the rooms of the mode, and the ones it can still open)
    else if (room.maxPlayers && room.players >= room.maxPlayers) sub.textContent = t('menu.full');
  }

  private drawing = false;

  /** The player's orb rolls slowly on its pedestal, the sparks drift. */
  private frame(now: number): void {
    if (this.root.hidden) return;
    this.rafId = requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (chestIsOpen()) return;
    this.embers?.step(dt);
    if (this.picker.isOpen || this.drawing) return; // the picker has its own preview
    this.spin += dt;
    this.drawing = true;
    void this.studio
      .texture(wornLook(this.settings), true)
      .then((tex) => {
        // (with a type's gear on, a wider view in a canvas shown bigger: the gear sticking out isn't cut, menu.css .geared)
        const type = wornType(this.settings);
        const room = !!type && type !== 'default';
        this.preview.classList.toggle('geared', room);
        this.sizePreview();
        this.studio.draw(this.preview, tex, turning(this.settings.skin, this.spin, 1.1), wornCrown(this.settings), crownSway(this.spin), type, null, room);
      })
      .finally(() => (this.drawing = false));
  }

  /** The rendered fight fades in; orbs of every style drift far behind the menu. */
  private async makeBackground(): Promise<void> {
    const scene = $('bgScene');
    const img = new Image();
    img.src = versioned('/menu-bg.webp');
    img
      .decode()
      .then(() => {
        scene.style.backgroundImage = `url("${img.src}")`;
        scene.classList.add('ready');
      })
      .catch(() => {});

    const layer = $('bgOrbs');
    // [left %, top %, size px, far]
    const spots = [
      [3, 8, 84, false], [15, 22, 46, true], [26, 5, 38, true], [72, 6, 44, true],
      [83, 17, 70, false], [93, 8, 40, true], [58, 20, 30, true],
    ] as const;
    for (const [x, y, size, far] of spots) {
      const info = ownLook(FREE_SKINS[Math.floor(Math.random() * FREE_SKINS.length)]);
      const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28));
      const img = document.createElement('img');
      img.src = await this.studio.picture(info, 160, rot);
      img.className = far ? 'bg-orb far' : 'bg-orb';
      img.alt = '';
      img.style.left = `${x}%`;
      img.style.top = `${y}%`;
      img.style.width = img.style.height = `${size}px`;
      img.style.setProperty('--dur', `${16 + Math.random() * 12}s`);
      img.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 80)}px`);
      img.style.setProperty('--dy', `${Math.round((Math.random() - 0.5) * 60)}px`);
      img.style.setProperty('--rot', `${Math.round((Math.random() - 0.5) * 400)}deg`);
      img.style.animationDelay = `${-Math.random() * 20}s`;
      layer.appendChild(img);
    }
  }
}
