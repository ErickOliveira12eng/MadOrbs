// The Steam start screen to try (Erick, 18/11/2026: mockup R1 of the canvas "Mad Orbs · telas da Steam", the Waves
// only; 22/11/2026: its layout 2A, the run chosen on the screen itself, then made cleaner the same day): a menu down the
// left (the Workshop, the shop half of its window; the Collection of Orbs, the Stats, the Tutorial), in the middle of the
// screen the logo, small, over your Orb floating on its pedestal, the name with Customize under it, and the run (the wave
// as "< Wave 30 >" among the checkpoints, the starting weapon, Play: until then a Continue and a New run window that Erick
// found confusing beside the Workshop), the ranking on the right as wide as the menu, with Friends and Global (only Global
// works on the web: the friends are Steam's; a weekly challenge's tab waits for after the launch, Erick, 18/11/2026), the
// top share and the player to pass next in the same card (src/menu/lobbyRanking.ts). The arrows and a controller move
// between the buttons (src/menu/padNav.ts), Enter plays. Opened with ?ui=steam on the start screen's address; the
// official screen stays as it is. The lobby's own pieces (index.html #steamMenu, #smLogo and #smRun, the lobby's
// pedestal and ranking; the CSS under #start.steam in menu.css), its buttons calling the lobby's own actions
// (src/menu/menu.ts).
import { CardsModal, cardsCount } from './cardsModal';
import { chestBand, clickAt, preloadChest, type At } from '../client/chest/band';
import { chestState, loadChest } from '../client/chest/rules';
import { pickTip, tipLine } from '../client/tips';
import { DEMO, DEMO_LAST_WAVE } from '../client/demo';
import { FINAL, bossKind, coreBossWave, loadWavesRecord, WAVES } from '../client/waves';
import { weaponLook } from '../client/wavesPrize';
import { CHECKPOINT, MILESTONES, affordable, balance, checkpoints, lastCheckpoint, loadProgress, saveProgress, startWeapons } from '../client/wavesProgress';
import { bigNum, num, t } from '../i18n';
import { icon } from './icons';
import { openModal, startPadNav } from './padNav';
import { touchOnly } from './pcOnly';
import { SKIN_ORDER, availableSkins, loadSettings, wornType } from './settings';
import { wavesPower } from '../client/wavesPower';
import { WavesModal, coreIcon } from './wavesModal';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * The Steam start screen: the site's own since 22/11/2026 (Erick: "de forma definitiva"; the Waves only for now, the
 * online rooms off on the server, ONLINE in src/server/index.ts). ?ui=classic still opens the lobby with every mode, to
 * compare and test; nothing links to it. (Until then ?ui=steam opened this one, and still does.)
 */
export const steamUi = (): boolean => new URLSearchParams(location.search).get('ui') !== 'classic';

export interface SteamMenuActions {
  /** A waves run from `startWave` with the weapon chosen (the first time, the tutorial question first). */
  play(startWave: number): void;
  /** The Workshop (its window, the shop half). */
  workshop(): void;
  orbs(): void;
  stats(): void;
  tutorial(): void;
  /** The skins' chest (src/menu/chest.ts), from a click `at` there. */
  chest(at?: At): void;
}

export class SteamMenu {
  constructor(actions: SteamMenuActions) {
    $('start').classList.add('steam');
    // (the windows and the page around the lobby: the online modes' and the web's parts hidden, .not-steam)
    document.documentElement.classList.add('steam-ui');
    // The Controls in the Waves' words: Tab shows your stats, Esc pauses, the dash and the shock are the Workshop's
    for (const [key, steam] of [
      ['controls.scores', 'steam.ctlStats'],
      ['controls.menu', 'steam.ctlPause'],
      ['controls.dash', 'steam.ctlDash'],
      ['controls.shock', 'steam.ctlShock'],
    ] as const)
      for (const el of document.querySelectorAll<HTMLElement>(`#controlsModal [data-i18n="${key}"]`)) {
        el.dataset.i18n = steam;
        el.textContent = t(steam);
      }
    this.toHighest();
    $('steamMenu').hidden = false;
    $('smRun').hidden = false;
    $('smLogo').hidden = false;
    // "Your performance" joins the ranking's card (Erick, 22/11/2026: the place, the wave and the time were the ranking's
    // own row again): the top share and the one to pass, under the list
    const rankCard = document.querySelector<HTMLElement>('.ranking-card')!;
    rankCard.append($('lrPerf'), $('lrRival'));
    document.querySelector<HTMLElement>('.perf-card')!.hidden = true;
    const play = () => actions.play(WavesModal.startChoice().startWave);
    $('smPlay').addEventListener('click', play);
    // A tip under Play, another every 14 s while the screen is in sight (Erick, 29/11/2026)
    const tip = () => ($('smTip').innerHTML = tipLine(pickTip(), 'sm-tip-line'));
    tip();
    setInterval(() => !document.hidden && !$('start').hidden && tip(), 14_000);
    $('smPrev').addEventListener('click', () => this.step(-1));
    $('smNext').addEventListener('click', () => this.step(1));
    // Enter plays (a button with the focus clicks itself; the name being typed only finishes)
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.repeat || $('start').hidden || openModal()) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && el !== document.body && el.matches('button, a, input, select, textarea, [tabindex]')) return;
      e.preventDefault();
      play();
    });
    // The arrows and a controller move between the buttons (src/menu/padNav.ts); its Start plays
    startPadNav(play);
    $('smWeapons').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-weapon]');
      if (b) this.choose({ startWeapon: Number(b.dataset.weapon) });
    });
    $('smShop').addEventListener('click', () => actions.workshop());
    $('smOrbs').addEventListener('click', () => actions.orbs());
    // The cards' collection (src/menu/cardsModal.ts)
    const cards = new CardsModal();
    $('smCards').addEventListener('click', () => cards.open());
    $('smStats').addEventListener('click', () => actions.stats());
    $('smTutorial').addEventListener('click', () => actions.tutorial());
    $('smChest').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.bm-open')) actions.chest(clickAt(e));
    });
    // The prepare screen's choices (the weapon, the type, the wave) as they're made
    window.addEventListener('madorbs:runchoice', () => this.render());
    this.render();
    // (again with the fonts in: the weapons' names are measured)
    void document.fonts.ready.then(() => this.render());
  }

  /**
   * The run on the highest checkpoint open, whatever was chosen last time (Erick, 04/11/2026): when the page opens and
   * back from every run (22/11/2026, Erick: died on wave 17, the 10 just opened, and the screen still said wave 1).
   * Changed under the Orb, it stays until then.
   */
  toHighest(): void {
    const open = checkpoints(this.record());
    const p = loadProgress();
    if (p.startWave !== open[open.length - 1]) saveProgress({ ...p, startWave: open[open.length - 1] });
  }

  private record(): number {
    return loadWavesRecord()?.wave ?? 0;
  }

  private choose(change: { startWave?: number; startWeapon?: number }): void {
    saveProgress({ ...loadProgress(), ...change });
    this.render();
  }

  /**
   * A menu label too long for its button gets a smaller font, a pixel at a time (Erick, 06/12/2026: the Spanish "¿Qué te
   * está pareciendo?" was cut in every screen size; tools/debug/menufit.mjs checks the 16 languages). The lobby is zoomed
   * as a whole, so the room each label has is the same on every screen.
   */
  private fitLabels(): void {
    for (const b of document.querySelectorAll<HTMLElement>('#steamMenu .sm-item b')) {
      b.style.fontSize = '';
      if (!b.offsetParent) continue;
      let size = parseFloat(getComputedStyle(b).fontSize);
      while (b.scrollWidth > b.clientWidth + 1 && size > 12) {
        size -= 1;
        b.style.fontSize = `${size}px`;
      }
    }
  }

  /** The run and the buttons' lines, from this browser's record and Workshop (again whenever the lobby's numbers change). */
  render(): void {
    this.fitLabels();
    const record = this.record();
    const p = loadProgress();
    const { startWave, startWeapon } = WavesModal.startChoice();
    this.renderWave(record, startWave);
    this.renderWeapons(record, startWeapon);
    // The boss of the stretch the run begins: the checkpoint's own, played again, or the first one's
    const bossWave = Math.max(WAVES.bossEvery, Math.ceil(startWave / WAVES.bossEvery) * WAVES.bossEvery);
    $('smBoss').textContent = t('lobby.nextBoss', { name: !DEMO && (bossWave >= FINAL.wave || coreBossWave(bossWave)) ? t('final.coreName') : t(`boss.${bossKind(bossWave)}`), n: num(Math.min(bossWave, DEMO ? bossWave : FINAL.wave)) });
    $('smPlaySub').textContent = t('steam.continueWeapon', { n: num(startWave), weapon: weaponLook(startWeapon).name });
    // The Workshop: the Cores to spend (Erick, 29/11/2026: "how many upgrades they pay for" sat at all 17 once the Cores
    // paid for everything; no daily reward on Steam: Erick, 20/11/2026)
    const canBuy = affordable(p);
    const cash = balance(p);
    $('smShopHint').innerHTML = cash > 0 ? `${coreIcon(13)}${bigNum(cash)}` : '';
    // The next screen (board 4A): the Power (the run's weapon and the type worn) and the Cores in the top line
    // (written always, shown only there: html.next-ui)
    const power = wavesPower(p.levels, startWeapon, wornType(loadSettings())).power;
    const chip = (ico: string, label: string, n: number) => `<i>${ico}</i><span><small>${label}</small><b>${bigNum(n)}</b></span>`;
    // (and the best wave reached, Erick 06/12/2026)
    $('smWaveChip').innerHTML = chip(icon('trophy', 20), t('account.record'), record);
    $('smWaveChip').hidden = record <= 0;
    $('smPowerChip').innerHTML = chip(icon('zap', 20), t('workshop.power'), power);
    $('smCoresChip').innerHTML = chip(coreIcon(20), t('workshop.cores'), cash);
    // Nothing bought yet and the Cores pay for some (Erick, 25/11/2026: five runs on Power 100, the Workshop never
    // opened): it glows
    $('smShop').classList.toggle('nudge', canBuy > 0 && Object.values(p.levels).every((v) => !v));
    $('smOrbsHint').textContent = t('steam.collectionHint', { n: availableSkins().length, m: SKIN_ORDER.length });
    const deck = cardsCount();
    $('smCardsHint').textContent = deck.n < deck.m ? t('cards.countHint', { n: deck.n, m: deck.m }) : String(deck.m);
    this.renderChest();
  }

  /** The skins' chest over PLAY (src/client/chest/band.ts). A phone plays no run: only the chest its account brought. */
  private renderChest(): void {
    const box = $('smChest');
    const chest = loadChest();
    box.hidden = touchOnly() && !chest.energy && !chest.opened;
    const html = chestBand();
    if (box.dataset.html === html) return;
    const had = box.contains(document.activeElement);
    box.innerHTML = box.dataset.html = html;
    if (had) (box.querySelector<HTMLElement>('.bm-open') ?? $('smPlay')).focus();
    if (chestState(chest).ready) preloadChest().catch(() => undefined);
  }

  /** The checkpoint `d` steps from the chosen one (the arrows: none past the first or the last open). */
  private step(d: number): void {
    const options = checkpoints(this.record());
    const at = options.indexOf(WavesModal.startChoice().startWave);
    const to = options[Math.max(0, at) + d];
    if (to !== undefined) this.choose({ startWave: to });
  }

  /**
   * The wave as "< Wave 30 >" (Erick, 22/11/2026: the trail of dots grew with the checkpoints), any number of them; past
   * the highest open one, the next arrow is the lock and the wave that opens next.
   */
  private renderWave(record: number, startWave: number): void {
    const options = checkpoints(record);
    const at = Math.max(0, options.indexOf(startWave));
    const next = options.length * CHECKPOINT;
    $('smWave').textContent = num(startWave);
    const prev = $('smPrev');
    prev.setAttribute('aria-disabled', String(at === 0));
    const btn = $('smNext');
    const maxed = lastCheckpoint(options);
    const locked = at === options.length - 1 && !maxed;
    btn.classList.toggle('locked', locked);
    btn.setAttribute('aria-disabled', String(at === options.length - 1));
    // (the demo: its last wave's checkpoint and past it are the full game's)
    const goal = DEMO && next >= DEMO_LAST_WAVE ? t('demo.fullGame') : t('workshop.nextGoal', { n: next });
    btn.title = locked ? goal : '';
    btn.setAttribute('aria-label', locked ? goal : t('workshop.nextWave'));
    // (the button stays the same element: the focus stays on it)
    const html = locked ? `${icon('lock', 15)}<span>${num(next)}</span>` : icon('chevron_right', 22);
    if (btn.dataset.html !== html) btn.innerHTML = btn.dataset.html = html;
  }

  /** The five starting weapons in a row: the ones the record opened, the others locked with the wave that opens them. */
  private renderWeapons(record: number, startWeapon: number): void {
    const all = [
      { id: startWeapons(0)[0], at: 0 },
      ...MILESTONES.flatMap((m) => ('weapon' in m ? [{ id: m.weapon, at: m.wave }] : [])),
    ];
    const box = $('smWeapons');
    // (written again: the focus goes back to the same weapon)
    const had = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#smWeapons [data-weapon]')?.dataset.weapon;
    box.innerHTML = all
      .map((w) => {
        const look = weaponLook(w.id);
        // (the demo: the weapons of its last wave and past it are the full game's)
        const full = DEMO && w.at >= DEMO_LAST_WAVE;
        const locked = full || record < w.at;
        const on = !locked && w.id === startWeapon;
        return locked
          ? `<span class="sm-gun locked${full ? ' full' : ''}" title="${look.name} · ${full ? t('demo.fullGame') : t('workshop.reach', { n: w.at })}"><img src="${look.picture}" alt="" /><b>${icon('lock', 12)}${full ? t('demo.fullGame') : t('workshop.atWave', { n: w.at })}</b></span>`
          : `<button type="button" class="sm-gun${on ? ' on' : ''}" data-weapon="${w.id}" aria-pressed="${on}"><img src="${look.picture}" alt="" /><b>${look.name}</b></button>`;
      })
      .join('');
    if (had) box.querySelector<HTMLElement>(`[data-weapon="${had}"]`)?.focus();
    // (a long name in one word, "Submetralhadora", smaller until it fits its card: never cut in the middle)
    for (const b of $('smWeapons').querySelectorAll<HTMLElement>('b')) {
      if (!b.clientWidth || b.scrollWidth <= b.clientWidth) continue;
      b.style.fontSize = `${Math.max(8, (11 * b.clientWidth) / b.scrollWidth)}px`;
    }
  }
}
