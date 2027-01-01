// Entry point: the start screen, then the online game on this server or the offline training.
import '@fontsource/lilita-one/400.css';
// (the titles' Cyrillic letters, Russian and Ukrainian: Lilita One has none; only those letters' files, loaded when used)
import '@fontsource/rubik/cyrillic-800.css';
import '@fontsource/rubik/cyrillic-ext-800.css';
import '@fontsource-variable/nunito';
import './menu/menu.css';
import { audio } from './client/audio/audio';
import { installArrow } from './client/arrowCursor';
import { preloadChest } from './client/chest/band';
import { ClientGame } from './client/clientGame';
import { DM_MAPS, MAP_LIST } from './client/mapList';
import { MENU_MUSIC, gameSounds } from './client/sounds';
import type { CampaignLevel } from './client/campaign';
import { bestKills } from './client/records';
import { Account } from './menu/account';
import { AudioPanel } from './menu/audioPanel';
import { SettingsModal } from './menu/settingsModal';
import { desktop, desktopApi } from './client/desktop';
import { steamPresence, steamSession, steamStatus } from './client/steam';
import { watchOutbox } from './client/wavesReport';
import { DEMO } from './client/demo';
import { ITCH } from './client/itch';
import { wishlistClick, demoOpened } from './client/demoEvents';
import { openFeedback } from './client/feedback';
import { setUserProperty, track } from './client/analytics';
import { WAVES_MAP } from './client/waves';
import { HORDE_MAP } from './client/horde';
import { loadHorde } from './client/hordeProgress';
import { NO_LEVELS, loadProgress as loadWavesProgress } from './client/wavesProgress';
import { RANGE_MAP, type TutorialKind } from './client/tutorial';
import { markTutorial } from './menu/tutorialModal';
import { WEAPON_SMG } from './sim/constants';
import { VESUVIUS_MAP } from './sim/vesuvius';
import { loadVesuvius } from './client/vesuviusProgress';
import { WavesModal } from './menu/wavesModal';
import { StartScreen, type PlayMode } from './menu/menu';
import { touchOnly } from './menu/pcOnly';
import { matchesPlayed } from './menu/adblockModal';
import { setTestCards } from './client/wavesCards';
import { runAscension } from './client/ascension';
import { debugClassicMoveOn, debugNewCardsOn, debugNewSoundsOn, debugNextSimOn, debugUnlockOn, debugZoomOn } from './menu/accountModal';
import type { NextSim } from './sim/hooks';
import nextSimCode from './next/index';
import type { PrivateRoomJoin } from './menu/roomModal';
import { ROOM_LINK_RE } from './net/protocol';
import { OrbStudio } from './menu/orbStudio';
import { trainingMaps } from './menu/training';
import { applyAudioSettings, loadSettings, saveSettings, wornCrown, wornLook, wornType } from './menu/settings';
import type { SkinInfo } from './sim/player';
import { lang, t, translateDom } from './i18n';
import { steamUi } from './menu/steamMenu';
import { lightLook } from './menu/nextUi';
import { initUiSounds } from './client/uiSounds';

installArrow();

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// The page's texts in its language (each language's index.html already has them; dev and "/" may not)
translateDom();
// The menu's sounds (clicks, purchases): src/client/uiSounds.ts
initUiSounds();

const settings = loadSettings();
applyAudioSettings(settings);
const audioPanel = new AudioPanel(settings, () => saveSettings(settings));
// The light menu to compare, on its own address (?ui=leve): its look loads only there, and the page waits for it
if (lightLook()) void import('./menu/light/look').catch(() => {}).then(() => document.documentElement.classList.remove('look-pending'));
// itch.io's build (src/client/itch.ts): its page marked (no sign-in, ranking, footer: menu.css)
if (ITCH) document.documentElement.classList.add('itch');
// The desktop program (Steam): its page marked, its Settings and Quit in the menu (src/client/desktop.ts)
if (desktop) {
  document.documentElement.classList.add('desktop');
  // Steam's rich presence: in the menu (src/client/steam.ts; the runs set the wave)
  steamPresence({ steam_display: '#Menu' });
  // Signed in on our server by Steam (the Waves' runs to Steam's leaderboard, the ranking's reads)
  void steamSession();
  const settingsWindow = new SettingsModal(audioPanel);
  $('smSettings').addEventListener('click', () => settingsWindow.open());
  $('smQuit').addEventListener('click', () => desktopApi?.quit());
}
// (the Waves' runs whose end the server never got: a lost connection, the program closed on one)
watchOutbox();
const studio = new OrbStudio();
const account = new Account();
// Analytics: events say whether the visitor is signed in
setUserProperty('signed_in', 'no');
account.onChange(() => setUserProperty('signed_in', account.signedIn ? 'yes' : 'no'));
// For the screenshot tools (tools/debug/menushots.mjs fills a signed-in account)
(window as unknown as { madorbsAccount: Account }).madorbsAccount = account;
const screen = new StartScreen(
  settings,
  studio,
  account,
  (mode) => void startGame(mode),
  () => void startGame('offline', undefined, true),
  (room) => void startGame('online', undefined, false, room),
  (tutorial) => void startGame('offline', undefined, false, undefined, tutorial),
  () => void startGame('offline', undefined, false, undefined, undefined, true),
  () => void startGame('offline', undefined, false, undefined, undefined, false, true),
);
// The demo (src/client/demo.ts): its card in place of the ranking, the feedback box from the menu, the wishlist
if (DEMO) {
  document.documentElement.classList.add('demo');
  $('smFeedback').addEventListener('click', () => openFeedback('menu'));
  $('demoFeedback').addEventListener('click', () => openFeedback('menu'));
  $('demoWish').addEventListener('click', () => wishlistClick('menu'));
  $('smWish').addEventListener('click', () => wishlistClick('menu'));
  // (the admin page's Demo screen: who opened it, also who never played)
  demoOpened();
}
// The window left (Erick, 28/11/2026: minimized, Alt+Tab; on the site, another tab): every sound fades out, the music
// of the menu too, and comes back with the window (a run also pauses: ClientGame.onAway)
{
  const away = () => audio.setAway(document.hidden || (desktop && !document.hasFocus()));
  window.addEventListener('blur', away);
  window.addEventListener('focus', away);
  document.addEventListener('visibilitychange', away);
}
// The desktop program's player, by Steam: his Steam name, locked
if (desktop) void steamStatus().then((st) => st.ready && st.name && screen.useSteamName(st.name));
/** What to do when the game closes, instead of the start screen (a campaign level's buttons). */
let afterQuit: (() => void) | null = null;
screen.show();
void account.restore();
// A private room's invitation (/r/K7Q2MX): its window, ready to join
// (the online is off since 22/11/2026: the link only opens the start screen)
const invite = ROOM_LINK_RE.exec(location.pathname);
if (invite && !steamUi()) screen.openRoom(invite[2].toUpperCase());
else if (invite) history.replaceState(null, '', `${lang() === 'en' ? '' : `/${lang()}`}/`);

/** The start page's address in this page's language ('' for English, at the root). */
const langRoot = () => (lang() === 'en' ? '' : `/${lang()}`);

/**
 * `level`: a campaign level (offline, src/client/campaign.ts; out of the game since 26/10/2026, Erick: nothing starts
 * one now, the code stays for now); `room`: a private room (online); `tutorial`: one of the
 * tutorials (offline, src/client/tutorial.ts); `vesuvius`: the Vesuvius (src/sim/vesuvius.ts); `horde`: the Horde
 * (src/client/horde.ts), the waves on a bigger map with smaller enemies and levels, with its own Workshop.
 */
async function startGame(mode: PlayMode, level?: CampaignLevel, waves = false, room?: PrivateRoomJoin, tutorial?: TutorialKind, vesuvius = false, horde = false): Promise<void> {
  // Phones and tablets play nothing (a keyboard and a mouse): a window says where to (src/menu/pcOnly.ts)
  if (touchOnly()) {
    screen.pcOnly(room ? 'room' : tutorial ? 'tutorial' : waves || vesuvius || horde ? 'waves' : level ? 'campaign' : mode);
    return;
  }
  // The Vesuvius: only when the server says this account may (its checked record past wave 100, or a tester's
  // account with "everything unlocked" ticked); the Workshop's tab asked already, asked again at the door
  // (and its level: at most one past the highest the server checked won)
  let vesuviusLevel = 1;
  if (vesuvius) {
    const access = await account.vesuviusAccess(debugUnlockOn(account.debugTools.zoom));
    if (!access?.open) {
      screen.show(t(access ? 'vesuvius.denied' : 'vesuvius.offline'));
      return;
    }
    vesuviusLevel = Math.max(1, Math.min(loadVesuvius().start, access.maxLevel ?? 1));
  }
  // From the second match this browser plays, an ad blocker on asks (once a visit) to be turned off
  await screen.beforePlay();
  audio.unlock();
  // The game music streams while the models and the map load
  audio.prepareMusic(gameSounds().gameMusic);
  screen.hide();
  const loading = $('loading');
  loading.hidden = false;
  const onProgress = (text: string) => ($('loadingText').textContent = text);
  const token = account.session?.access_token;
  // The testers' new sound effects (28/11/2026): read from the server behind their session; everyone else, the originals
  const soundToken = account.debugTools.zoom && debugNewSoundsOn() && token ? token : '';
  // The cards being tried (src/client/wavesCards.ts, TestCardID): in the offers only with the test box
  setTestCards(account.debugTools.zoom && debugNewCardsOn());
  audio.setSource(
    soundToken
      ? (url) => {
          const m = /^\/assets\/sounds\/([^/]+\.wav)$/i.exec(url);
          return m ? { url: `/api/next-sounds/${m[1]}`, headers: { authorization: `Bearer ${soundToken}` } } : null;
        }
      : null,
    soundToken ? 'new' : '',
  );
  // The rewritten movement, walls, guns and explosives (src/next, 28/11/2026: everyone's, in the offline modes; the online
  // keeps the code of before, every page with the same physics); the testers' box brings back the one of before, to compare
  const nextSim = mode !== 'online' && !(account.debugTools.zoom && debugNextSimOn()) ? (nextSimCode as unknown as NextSim) : null;
  const common = {
    nextSim,
    // The debug zoom (mouse wheel, offline only): the accounts the server allows, with the box ticked
    debugZoom: account.debugTools.zoom && debugZoomOn(),
    // The original movement and recoil, to compare (offline only, the same accounts)
    classicHandling: account.debugTools.zoom && debugClassicMoveOn(),
    playerName: settings.name,
    skin: wornLook(settings),
    // The Survival crown worn (online the server checks the account's record before the others see it)
    crown: wornCrown(settings),
    orbType: wornType(settings),
    mode: settings.mode,
    onQuit: (reason?: string) => {
      audioPanel.setInGame(false);
      // Out of a private room: the address is the start page's again
      if (ROOM_LINK_RE.test(location.pathname)) history.replaceState(null, '', `${langRoot()}/`);
      // A campaign level's buttons: the next level, the same again, or the levels window
      if (afterQuit) {
        const then = afterQuit;
        afterQuit = null;
        then();
        return;
      }
      screen.show(reason);
      void audio.playMusic(MENU_MUSIC, 255);
      // The server saves the account's stats when the player leaves: read them once they are in
      if (account.signedIn) setTimeout(() => void account.refreshProfile(), 2000);
    },
    onMenuVisibility: (visible: boolean) => audioPanel.setInGame(visible),
    onToggleMusic: () => audioPanel.toggleMusic(),
    // The HUD's avatars: the same orbs as the start screen
    orbPicture: (skin: SkinInfo, size: number) => studio.picture(skin, size),
  };
  try {
    let game: ClientGame;
    if (mode === 'online' && room) {
      game = await ClientGame.createOnline($('game'), { ...common, mode: room.mode, privateRoom: { code: room.code, key: room.key }, authToken: await account.accessToken() }, onProgress);
      // The address bar holds the invitation while in the room
      history.replaceState(null, '', `${langRoot()}/r/${room.code}`);
    } else if (mode === 'online') {
      // The record to beat: this browser's or the account's, the higher
      const record = Math.max(bestKills(settings.mode), account.stats[settings.mode]?.bestKills ?? 0);
      game = await ClientGame.createOnline($('game'), { ...common, authToken: await account.accessToken(), bestKills: record }, onProgress);
    } else if (tutorial) {
      // A tutorial: the waves' on their map (nothing bought, the SMG), or the shooting range
      markTutorial(tutorial, 'asked');
      game = await ClientGame.create(
        $('game'),
        {
          ...common,
          mode: tutorial === 'waves' ? 'tdm' : 'dm',
          mapName: tutorial === 'waves' ? WAVES_MAP : RANGE_MAP,
          tutorial,
          ...(tutorial === 'waves' ? { waves: { startWave: 1, startWeapon: WEAPON_SMG, levels: { ...NO_LEVELS } } } : {}),
          onTutorialDone: () => markTutorial(tutorial, 'done'),
          onTutorialAction: (action) => {
            afterQuit =
              action === 'play'
                ? () => void (tutorial === 'waves' ? startGame('offline', undefined, true) : startGame('online'))
                : () => {
                    screen.show();
                    void audio.playMusic(MENU_MUSIC, 255);
                  };
            game.quit();
          },
        },
        onProgress,
      );
    } else if (horde) {
      // The Horde (src/client/horde.ts): the waves on its bigger map, from wave 1 with the SMG and its own Workshop's levels
      game = await ClientGame.create(
        $('game'),
        {
          ...common,
          mode: 'tdm',
          mapName: HORDE_MAP,
          waves: { startWave: 1, startWeapon: WEAPON_SMG, levels: loadHorde().levels, horde: true },
          testTools: account.debugTools.zoom,
          signedIn: account.signedIn,
          // Its Essence and best (src/client/hordeProgress.ts): kept in the account too
          onWavesEnd: () => void account.saveHordeProgress(),
          onWavesAction: (action) => {
            afterQuit =
              action === 'retry'
                ? () => void startGame('offline', undefined, false, undefined, undefined, false, true)
                : () => {
                    screen.show();
                    void audio.playMusic(MENU_MUSIC, 255);
                    if (action === 'shop') screen.openWaves('horde');
                    else if (action === 'signin') screen.openAccount();
                  };
            game.quit();
          },
        },
        onProgress,
      );
    } else if (waves) {
      // The waves mode (src/client/waves.ts) on its map
      game = await ClientGame.create(
        $('game'),
        {
          ...common,
          mode: 'tdm',
          mapName: WAVES_MAP,
          // The Workshop's choices (a checkpoint, a weapon) and levels (src/client/wavesProgress.ts)
          waves: { ...WavesModal.startChoice(account.debugTools.zoom), levels: loadWavesProgress().levels, ascension: runAscension(debugUnlockOn(account.debugTools.zoom)) },
          // The testers' tools on the Esc screen (the accounts the server allows)
          testTools: account.debugTools.zoom,
          // The run's report says whose it is (src/client/wavesReport.ts)
          authToken: await account.accessToken(),
          signedIn: account.signedIn,
          onWavesBuild: (wave, build) => void account.saveWavesBuild(wave, build),
          onChest: (at) => screen.openChest(at),
          onWavesEnd: () => {
            // The record: the server checks the run and writes it (src/server/wavesRuns.ts); read it once it is in
            setTimeout(() => void account.refreshWaves(), 3000);
            void account.saveWavesProgress();
            void account.saveChest();
          },
          onWavesAction: (action) => {
            afterQuit =
              action === 'retry'
                ? () => void startGame('offline', undefined, true)
                : () => {
                    screen.show();
                    void audio.playMusic(MENU_MUSIC, 255);
                    if (action === 'shop') screen.openWaves();
                    else if (action === 'signin') screen.openAccount();
                  };
            game.quit();
          },
        },
        onProgress,
      );
      // (the chest's opening, for the run's end: an update of the site meanwhile would take its file away)
      preloadChest().catch(() => undefined);
    } else if (vesuvius) {
      // The Vesuvius (src/client/vesuviusRun.ts) on its map, with the Forge's levels and its weapon
      const forge = loadVesuvius();
      game = await ClientGame.create(
        $('game'),
        {
          ...common,
          mode: 'tdm',
          mapName: VESUVIUS_MAP,
          vesuvius: { levels: forge.levels, weapon: forge.weapon, level: vesuviusLevel },
          // The run's reports say whose it is (src/client/vesuviusReport.ts): the server checks a win for the ranking
          authToken: await account.accessToken(),
          onVesuviusEnd: () => void account.saveVesuviusProgress(),
          onVesuviusAction: (action) => {
            afterQuit =
              action === 'retry'
                ? () => void startGame('offline', undefined, false, undefined, undefined, true)
                : () => {
                    screen.show();
                    void audio.playMusic(MENU_MUSIC, 255);
                    if (action === 'forge') screen.openWaves('vesuvius');
                  };
            game.quit();
          },
        },
        onProgress,
      );
    } else if (level) {
      game = await ClientGame.create(
        $('game'),
        {
          ...common,
          mode: 'tdm',
          mapName: level.map,
          campaign: level,
          signedIn: account.signedIn,
          onCampaignWin: (l, seconds) => void account.saveCampaign(l.id, seconds),
          onCampaignAction: (action, target) => {
            afterQuit =
              action === 'menu'
                ? () => {
                    screen.show();
                    void audio.playMusic(MENU_MUSIC, 255);
                  }
                : () => void startGame('offline', target);
            game.quit();
          },
        },
        onProgress,
      );
    } else {
      // Maps played in rotation, starting with the chosen one (the flag maps in Capture the Flag)
      const chosen = settings.mode === 'ctf' ? settings.ctfMap : settings.map;
      const list = settings.mode === 'ctf' ? trainingMaps('ctf') : DM_MAPS.includes(chosen) ? DM_MAPS : MAP_LIST;
      const first = Math.max(0, list.indexOf(chosen));
      const mapRotation = [...list.slice(first), ...list.slice(0, first)];
      game = await ClientGame.create($('game'), { ...common, mapName: mapRotation[0], botCount: settings.bots, botSkill: settings.skill, mapRotation }, onProgress);
    }
    (window as unknown as { madorbs: ClientGame }).madorbs = game;
  } catch (e) {
    console.error(e);
    track('join_failed', { mode: tutorial ? 'tutorial' : vesuvius ? 'vesuvius' : waves ? 'waves' : level ? 'campaign' : (room?.mode ?? settings.mode), online: mode === 'online', reason: String((e as Error).message).slice(0, 100), ...(room ? { private_room: true } : {}) });
    if (ROOM_LINK_RE.test(location.pathname)) history.replaceState(null, '', `${langRoot()}/`);
    screen.show(t('menu.joinFailed', { reason: (e as Error).message }));
  } finally {
    loading.hidden = true;
  }
}

// Menu music: browsers only let a page make sound after the visitor clicks or presses a key
// (autoplay policy), except on sites they already trust. It loads (1.4 MB) and plays at the first click or key
// press anywhere; right away for someone who played here before (the browser may trust the site by then).
// Until 20/10/2026 it downloaded at once for every visitor, the crawlers too.
const startMenuMusic = () => {
  audio.unlock();
  if (screen.visible) void audio.playMusic(MENU_MUSIC, 255);
};
const firstGesture = (e: Event) => {
  // Escape and modifier keys don't count as a gesture for the browser
  if (e instanceof KeyboardEvent && (e.key === 'Escape' || e.ctrlKey || e.metaKey || e.altKey)) return;
  window.removeEventListener('pointerdown', firstGesture);
  window.removeEventListener('keydown', firstGesture);
  startMenuMusic();
};
window.addEventListener('pointerdown', firstGesture);
window.addEventListener('keydown', firstGesture);
if (matchesPlayed() > 0) startMenuMusic();
