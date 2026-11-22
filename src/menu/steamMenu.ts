// The Steam start screen to try (Erick, 18/11/2026: mockup R1 of the canvas "Mad Orbs · telas da Steam", the Waves
// only; 22/11/2026: its layout 2A, the run chosen on the screen itself): a big logo over a menu down the left (the
// Workshop, the shop half of its window; the Collection of Orbs, the Stats, the Tutorial), your Orb bigger and floating
// on its pedestal in the middle with the run under it (the wave among the checkpoints, the starting weapon, Play: until
// then a Continue and a New run window that Erick found confusing beside the Workshop), the ranking on the right, a
// little narrower, with Friends and Global (only Global works on the web: the friends are Steam's; a weekly challenge's
// tab waits for after the launch, Erick, 18/11/2026) and the player to pass next under it (src/menu/lobbyRanking.ts).
// Opened with ?ui=steam on the start screen's address; the official screen stays as it is. The lobby's own pieces
// (index.html #steamMenu and #smRun, the lobby's pedestal and ranking; the CSS under #start.steam in menu.css), its
// buttons calling the lobby's own actions (src/menu/menu.ts).
import { bossKind, loadWavesRecord, WAVES } from '../client/waves';
import { weaponLook } from '../client/wavesPrize';
import { CHECKPOINT, MILESTONES, affordable, checkpoints, loadProgress, saveProgress, startWeapons } from '../client/wavesProgress';
import { num, t } from '../i18n';
import { icon } from './icons';
import { SKIN_ORDER, availableSkins } from './settings';
import { WavesModal } from './wavesModal';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** This page asked for the Steam start screen (?ui=steam). */
export const steamUi = (): boolean => new URLSearchParams(location.search).get('ui') === 'steam';

/** The checkpoints shown on the trail: a window this long around the chosen one (the locked next one after them). */
const TRAIL = 11;

export interface SteamMenuActions {
  /** A waves run from `startWave` with the weapon chosen (the first time, the tutorial question first). */
  play(startWave: number): void;
  /** The Workshop (its window, the shop half). */
  workshop(): void;
  orbs(): void;
  stats(): void;
  tutorial(): void;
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
    // The run starts on the highest checkpoint open, whatever was chosen last time (Erick, 04/11/2026); changed under
    // the Orb, it stays until the page opens again
    const open = checkpoints(this.record());
    const p = loadProgress();
    if (p.startWave !== open[open.length - 1]) saveProgress({ ...p, startWave: open[open.length - 1] });
    $('steamMenu').hidden = false;
    $('smRun').hidden = false;
    $('smPlay').addEventListener('click', () => actions.play(WavesModal.startChoice().startWave));
    $('smCps').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-start]');
      if (b) this.choose({ startWave: Number(b.dataset.start) });
    });
    $('smWeapons').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-weapon]');
      if (b) this.choose({ startWeapon: Number(b.dataset.weapon) });
    });
    $('smShop').addEventListener('click', () => actions.workshop());
    $('smOrbs').addEventListener('click', () => actions.orbs());
    $('smStats').addEventListener('click', () => actions.stats());
    $('smTutorial').addEventListener('click', () => actions.tutorial());
    this.render();
    // (again with the fonts in: the weapons' names are measured)
    void document.fonts.ready.then(() => this.render());
  }

  private record(): number {
    return loadWavesRecord()?.wave ?? 0;
  }

  private choose(change: { startWave?: number; startWeapon?: number }): void {
    saveProgress({ ...loadProgress(), ...change });
    this.render();
  }

  /** The run and the buttons' lines, from this browser's record and Workshop (again whenever the lobby's numbers change). */
  render(): void {
    const record = this.record();
    const p = loadProgress();
    const { startWave, startWeapon } = WavesModal.startChoice();
    this.renderTrail(record, startWave);
    this.renderWeapons(record, startWeapon);
    // The boss of the stretch the run begins: the checkpoint's own, played again, or the first one's
    const bossWave = Math.max(WAVES.bossEvery, Math.ceil(startWave / WAVES.bossEvery) * WAVES.bossEvery);
    $('smBoss').textContent = t('lobby.nextBoss', { name: t(`boss.${bossKind(bossWave)}`), n: num(bossWave) });
    $('smPlaySub').textContent = t('steam.continueWeapon', { n: num(startWave), weapon: weaponLook(startWeapon).name });
    // The Workshop: how many upgrades the Cores pay for (no daily reward on Steam: Erick, 20/11/2026)
    const canBuy = affordable(p);
    $('smShopHint').textContent = canBuy > 0 ? t(canBuy === 1 ? 'menu.wavesCanBuyOne' : 'menu.wavesCanBuy', { n: canBuy }) : '';
    $('smOrbsHint').textContent = t('steam.collectionHint', { n: availableSkins().length, m: SKIN_ORDER.length });
  }

  /** The checkpoints on a trail (up to TRAIL around the chosen one), gold up to the next one, still locked. */
  private renderTrail(record: number, startWave: number): void {
    const options = checkpoints(record);
    const at = Math.max(0, options.indexOf(startWave));
    const from = Math.max(0, Math.min(at - Math.floor(TRAIL / 2), options.length - TRAIL));
    const shown = options.slice(from, from + TRAIL);
    const next = options.length * CHECKPOINT;
    const cps = $('smCps');
    // (the gold line runs to the last open checkpoint: the locked one is the last stop of the trail)
    cps.style.setProperty('--open', `${((shown.length - 1) / shown.length) * 100}%`);
    cps.innerHTML =
      shown
        .map(
          (w) =>
            `<button type="button" class="sm-cp${w === startWave ? ' on' : ''}" data-start="${w}" aria-pressed="${w === startWave}" aria-label="${t('workshop.waveN', { n: w })}"><i></i><span>${num(w)}</span></button>`,
        )
        .join('') +
      `<span class="sm-cp locked" title="${t('workshop.nextGoal', { n: next })}"><i>${icon('lock', 11)}</i><span>${num(next)}</span></span>`;
  }

  /** The five starting weapons in a row: the ones the record opened, the others locked with the wave that opens them. */
  private renderWeapons(record: number, startWeapon: number): void {
    const all = [
      { id: startWeapons(0)[0], at: 0 },
      ...MILESTONES.flatMap((m) => ('weapon' in m ? [{ id: m.weapon, at: m.wave }] : [])),
    ];
    $('smWeapons').innerHTML = all
      .map((w) => {
        const look = weaponLook(w.id);
        const locked = record < w.at;
        const on = !locked && w.id === startWeapon;
        return locked
          ? `<span class="sm-gun locked" title="${look.name} · ${t('workshop.reach', { n: w.at })}"><img src="${look.picture}" alt="" /><b>${icon('lock', 12)}${t('workshop.atWave', { n: w.at })}</b></span>`
          : `<button type="button" class="sm-gun${on ? ' on' : ''}" data-weapon="${w.id}" aria-pressed="${on}"><img src="${look.picture}" alt="" /><b>${look.name}</b></button>`;
      })
      .join('');
    // (a long name in one word, "Submetralhadora", smaller until it fits its card: never cut in the middle)
    for (const b of $('smWeapons').querySelectorAll<HTMLElement>('b')) {
      if (!b.clientWidth || b.scrollWidth <= b.clientWidth) continue;
      b.style.fontSize = `${Math.max(8, (11 * b.clientWidth) / b.scrollWidth)}px`;
    }
  }
}
