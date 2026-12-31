// The stats window (the start screen's "Stats" button): the account's online stats per game mode
// (win rate, K/D, kills per match, the record...), or, signed out, an invitation to sign in.
import { modeShort } from '../client/modes';
import { loadWavesRecord, runPower, type WavesRecord } from '../client/waves';
import { bestWavesPower } from '../client/wavesPower';
import { CHECKPOINT, loadProgress } from '../client/wavesProgress';
import { wavesKills } from '../client/achievements';
import { track } from '../client/analytics';
import { desktop } from '../client/desktop';
import { bigNum, num, t, type Key } from '../i18n';
import { ROOM_MODES, type RoomMode } from '../net/protocol';
import { NO_STATS, type Account, type ModeStats } from './account';
import { icon } from './icons';
import { frontFor, type OrbStudio } from './orbStudio';
import { SKIN_ORDER, availableCrowns, availableSkins, wornCrown, wornLook, type Settings } from './settings';
import { steamUi } from './steamMenu';
import { coreIcon } from './wavesModal';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;

export class StatsModal {
  private readonly root = $('statsModal');
  /** The stats shown: one game mode, or all of them added up. */
  private statsMode: RoomMode | 'all' = 'all';

  constructor(
    private readonly account: Account,
    /** "Sign in": opens the account window. */
    private readonly onSignIn: () => void,
    /** Your Orb's picture (the hero and the share card). */
    private readonly studio: OrbStudio,
    private readonly settings: Settings,
  ) {
    for (const el of this.root.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
    $('statsSignIn').addEventListener('click', () => {
      this.close();
      this.onSignIn();
    });
    this.buildStatsTabs();
    // A mode's row in the "All" tab opens that mode
    $('statsBody').addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-go]');
      if (!row) return;
      this.statsMode = row.dataset.go as RoomMode;
      this.renderStats();
    });
    account.onChange(() => {
      if (this.isOpen) this.render();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.root.hidden = false;
    this.render();
    // The stats change while playing: read them again
    if (this.account.signedIn) void this.account.refreshProfile();
  }

  close(): void {
    this.root.hidden = true;
  }

  private render(): void {
    if (steamUi()) {
      this.renderSteam();
      return;
    }
    const signedIn = this.account.signedIn;
    $('statsOut').hidden = signedIn;
    $('statsIn').hidden = !signedIn;
    if (signedIn) this.renderStats();
  }

  /**
   * The Steam screen's stats (?ui=steam, Erick, 20/11/2026: the Waves only): the best run, its time and the checkpoints'
   * best times, then the Workshop's numbers; signed out too, from this browser (the account's record when signed in).
   */
  private renderSteam(): void {
    $('statsOut').hidden = true;
    $('statsIn').hidden = false;
    $('statsModes').hidden = true;
    this.root.querySelector('.modal-card')!.classList.add('stats-steam');
    const note = this.root.querySelector<HTMLElement>('.account-note')!;
    note.removeAttribute('data-i18n');
    note.textContent = t('steam.statsLocal');
    note.hidden = this.account.signedIn;
    const w = this.account.waves ?? loadWavesRecord();
    const p = loadProgress();
    const power = bestWavesPower(p.levels, w?.wave ?? 0).power;
    // (the best run's own Power beside its wave, time and kills, the Workshop's of now in the tiles: Erick, 27/12/2026, a
    // friend's record shared after spending its Cores said twice the Power he played with, the best
    // starting weapon's counted too; an older record: the one of now)
    const ranWith = (w && runPower(w)) ?? power;
    const crowns = availableCrowns();
    // (Erick, 05/12/2026: "muito fraca"; a hero with your Orb and the best run, the checkpoints as a trail, larger tiles,
    // and Share: a picture of the record to paste on Discord or save)
    const hero = w
      ? `<div class="st-hero"><img class="st-orb" alt="" /><div class="st-best"><span class="st-label">${t('stats.bestRun')}</span>` +
        `<b class="st-wave">${t('ranking.bestWave', { n: num(w.wave) })}</b>` +
        `<span class="st-sub">${w.time !== null ? t('stats.wavesReached', { n: num(w.wave), time: clock(w.time) }) : t('stats.wavesNoTime')}</span>` +
        `<span class="st-chips"><i class="pow">${icon('zap', 16)}${bigNum(ranWith)}</i>${crowns.map((c) => `<img src="/menu/crown-${c}.png" alt="" title="${t(`orb.crown${c[0].toUpperCase()}${c.slice(1)}` as Key)}" />`).join('')}</span></div>` +
        `<button type="button" class="st-share">${icon('share', 18)}<span>${t('stats.share')}</span></button></div>`
      : `<p class="stats-empty">${t('steam.statsNone')}</p>`;
    // The checkpoints as a trail: the ones reached with their best time, the next one locked
    const splits = new Map(Object.entries(w?.splits ?? {}).map(([n, sec]) => [Number(n), sec]));
    const reached = Math.floor((w?.wave ?? 0) / CHECKPOINT) * CHECKPOINT;
    const marks: number[] = [];
    for (let n = CHECKPOINT; n <= reached + CHECKPOINT; n += CHECKPOINT) marks.push(n);
    const trail = w
      ? `<div class="st-trail"><em>${t('stats.wavesSplits')}</em><ol>${marks
          .map((n) => {
            const sec = splits.get(n);
            const done = n <= reached;
            return `<li class="${done ? 'done' : 'next'}"><i>${done ? icon('check', 14) : icon('lock', 13)}</i><b>${t('stats.nextAt', { n: num(n) })}</b><small>${done && sec !== undefined ? clock(sec) : done ? '—' : ''}</small></li>`;
          })
          .join('')}</ol></div>`
      : '';
    const tile = (ico: string, value: string, label: string, cls = '') => `<div class="st-tile ${cls}"><i>${ico}</i><b>${value}</b><span>${label}</span></div>`;
    const levels = Object.values(p.levels).reduce((a, b) => a + b, 0);
    const tiles =
      `<div class="st-tiles">${tile(icon('swords', 20), bigNum(w?.kills ?? 0), t('steam.statsRunKills'))}` +
      `${tile(icon('skull', 20), bigNum(wavesKills()), t('stats.totalKills'))}` +
      `${tile(coreIcon(20), bigNum(p.earned), t('steam.statsCores'), 'cores')}` +
      `${tile(icon('wrench', 20), bigNum(levels), t('steam.statsLevels'))}` +
      `${tile(icon('zap', 20), bigNum(power), t('steam.statsPower'), 'gold')}` +
      `${tile(icon('orbs', 20), `${availableSkins().length}/${SKIN_ORDER.length}`, t('steam.statsOrbs'))}</div>`;
    $('statsBody').innerHTML = hero + trail + tiles + `<div class="st-sharebox" hidden></div>`;
    if (!w) return;
    // (every checkpoint, the trail scrolled to the latest: Erick asked how 200 waves would look)
    const ol = $('statsBody').querySelector<HTMLElement>('.st-trail ol');
    if (ol) {
      requestAnimationFrame(() => (ol.scrollLeft = ol.scrollWidth));
      // (the mouse wheel scrolls it sideways; the left edge fades while there's more that way)
      const fade = () => ol.parentElement!.classList.toggle('more-left', ol.scrollLeft > 4);
      ol.addEventListener('scroll', fade);
      ol.addEventListener('wheel', (e) => {
        if (ol.scrollWidth <= ol.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        e.preventDefault();
        ol.scrollLeft += e.deltaY;
      }, { passive: false });
      requestAnimationFrame(() => requestAnimationFrame(fade));
    }
    const orb = $('statsBody').querySelector<HTMLImageElement>('.st-orb')!;
    void this.orbPicture(256).then((src) => (orb.src = src));
    $('statsBody').querySelector('.st-share')!.addEventListener('click', () => void this.openShare(w, ranWith));
  }

  /** Your Orb as a picture, with the crown worn. */
  private orbPicture(size: number, hd: boolean | number = true): Promise<string> {
    const info = wornLook(this.settings);
    return this.studio.picture(info, size, frontFor(info.skin), hd, wornCrown(this.settings));
  }

  /** The share box: the record's picture, and copy, save or (where the system has it) share it. */
  private async openShare(w: WavesRecord, power: number): Promise<void> {
    const box = $('statsBody').querySelector<HTMLElement>('.st-sharebox')!;
    if (!box.hidden) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    box.innerHTML = `<b class="st-sharetitle">${t('stats.shareTitle')}</b><div class="st-card"></div><div class="st-actions"></div><small class="st-done" hidden>${t('stats.copied')}</small>`;
    const blob = await this.shareCard(w, power);
    const url = URL.createObjectURL(blob);
    box.querySelector('.st-card')!.innerHTML = `<img src="${url}" alt="" />`;
    const file = new File([blob], `mad-orbs-wave-${w.wave}.png`, { type: 'image/png' });
    const text = t('stats.shareText', { n: num(w.wave) });
    const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
    const canCopy = typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
    const actions = box.querySelector<HTMLElement>('.st-actions')!;
    actions.innerHTML =
      (canCopy ? `<button type="button" data-act="copy">${icon('copy', 17)}<span>${t('stats.copyImage')}</span></button>` : '') +
      `<button type="button" data-act="save">${icon('download', 17)}<span>${t('stats.saveImage')}</span></button>` +
      (canShare ? `<button type="button" data-act="share">${icon('share', 17)}<span>${t('stats.shareMore')}</span></button>` : '');
    actions.onclick = (e) => {
      const act = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset.act;
      track('stats_share', { action: act ?? '' });
      if (act === 'copy')
        void navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => (box.querySelector<HTMLElement>('.st-done')!.hidden = false));
      else if (act === 'save') {
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
      } else if (act === 'share') void navigator.share({ files: [file], text }).catch(() => undefined);
    };
  }

  /** The record as a 1200 x 630 picture (a link preview's size): the logo, your Orb, the wave, the time and the numbers. */
  private async shareCard(w: WavesRecord, power: number): Promise<Blob> {
    const W = 1200;
    const H = 630;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    const sky = g.createLinearGradient(0, 0, W, H);
    sky.addColorStop(0, '#1c1550');
    sky.addColorStop(1, '#0b0e24');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(330, 360, 20, 330, 360, 320);
    glow.addColorStop(0, 'rgba(62, 140, 255, 0.45)');
    glow.addColorStop(1, 'rgba(62, 140, 255, 0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
    const load = (src: string) =>
      new Promise<HTMLImageElement>((ok, no) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = no;
        img.src = src;
      });
    // (the Orb drawn at twice its size and scaled down smoothly, and its skin upscaled twice as much as the menu's, Erick:
    // its edge and its pattern came out jagged)
    const [orb, logo] = await Promise.all([this.orbPicture(880, 16).then(load), load('/brand/logo-wide-hd.webp?v=3').catch(() => null)]);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(orb, 110, 140, 440, 440);
    if (logo) g.drawImage(logo, 640, 40, 480, (480 * logo.height) / logo.width);
    const display = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
    const ui = getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim() || 'sans-serif';
    g.textAlign = 'center';
    g.fillStyle = '#a9b0d8';
    g.font = `800 26px ${ui}`;
    g.fillText(t('stats.bestRun').toUpperCase(), 880, 268);
    g.fillStyle = '#ffd23f';
    g.font = `400 96px ${display}`;
    g.fillText(t('ranking.bestWave', { n: num(w.wave) }), 880, 360);
    const facts: [string, string][] = [
      [t('stats.cardTime'), w.time !== null ? clock(w.time) : '—'],
      [t('stats.cardKills'), bigNum(w.kills)],
      [t('workshop.power'), bigNum(power)],
    ];
    facts.forEach(([label, value], i) => {
      const x = 700 + i * 180;
      g.fillStyle = 'rgba(255, 255, 255, 0.07)';
      g.beginPath();
      g.roundRect(x - 80, 400, 160, 110, 18);
      g.fill();
      g.fillStyle = '#eef0ff';
      g.font = `400 40px ${display}`;
      g.fillText(value, x, 458);
      g.fillStyle = '#8a91c0';
      // (a long word in some language a little smaller, inside its box)
      const text = label.toUpperCase();
      g.font = `800 18px ${ui}`;
      g.font = `800 ${Math.min(18, Math.floor((18 * 144) / g.measureText(text).width))}px ${ui}`;
      g.fillText(text, x, 490);
    });
    if (this.settings.name) {
      g.fillStyle = '#eef0ff';
      g.font = `400 34px ${display}`;
      g.fillText(this.settings.name, 330, 610);
    }
    // (the site's address only on the site: never in the Steam program, Erick)
    if (!desktop) {
      g.fillStyle = '#6b73a6';
      g.font = `800 20px ${ui}`;
      g.fillText('madorbs.com', 880, 590);
    }
    return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/png'));
  }

  /** "All" and one button per game mode above the stats. */
  private buildStatsTabs(): void {
    const box = $('statsModes');
    for (const mode of ['all', ...ROOM_MODES] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.mode = mode;
      b.setAttribute('role', 'radio');
      b.textContent = mode === 'all' ? t('account.allModes') : modeShort(mode);
      b.addEventListener('click', () => {
        this.statsMode = mode;
        this.renderStats();
      });
      box.appendChild(b);
    }
  }

  private renderStats(): void {
    for (const b of $('statsModes').querySelectorAll<HTMLElement>('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === this.statsMode));
    const all = this.account.stats;
    const mode = this.statsMode;
    const s = mode === 'all' ? sumStats(ROOM_MODES.map((m) => all[m] ?? NO_STATS)) : (all[mode] ?? NO_STATS);
    // The waves (offline), under "All": the best run, how long it took to reach its wave (what the ranking compares on
    // a tie: Erick, 24/10/2026), and the best time to each checkpoint
    const w = this.account.waves;
    const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec) % 60).padStart(2, '0')}`;
    const splits = w ? Object.entries(w.splits).map(([n, sec]) => [Number(n), sec] as const).sort((a, b) => a[0] - b[0]) : [];
    const waves =
      mode === 'all' && w
        ? `<div class="stats-waves"><div class="sw-top"><span>${t('menu.waves')}</span><b>${t('ranking.bestWave', { n: w.wave })}</b>` +
          `<small>${w.time !== null ? t('stats.wavesReached', { n: w.wave, time: clock(w.time) }) : t('stats.wavesNoTime')}</small></div>` +
          (splits.length
            ? `<div class="sw-splits"><em>${t('stats.wavesSplits')}</em>${splits.map(([n, sec]) => `<i>${t('stats.wavesSplit', { n, time: clock(sec) })}</i>`).join('')}</div>`
            : '') +
          `</div>`
        : '';
    if (s.matches === 0 && s.kills === 0 && s.deaths === 0) {
      $('statsBody').innerHTML = `<p class="stats-empty">${t(mode === 'all' ? 'account.noStats' : 'account.noStatsMode')}</p>${waves}`;
      return;
    }
    const rate = s.matches ? s.wins / s.matches : 0;
    // The ring: an SVG circle drawn up to the win rate
    const C = 2 * Math.PI * 42;
    const ring =
      `<div class="stats-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" class="track"/>` +
      `<circle cx="50" cy="50" r="42" class="fill" stroke-dasharray="${(C * rate).toFixed(1)} ${C.toFixed(1)}"/></svg>` +
      `<div><b>${s.matches ? `${Math.round(rate * 100)}%` : '–'}</b><small>${t('account.winRate')}</small></div></div>`;
    const hero =
      `<div class="stats-hero">${ring}<div class="stats-side">` +
      `<p class="stats-line">${t('account.winsLine', { wins: `<b>${bigNum(s.wins)}</b>`, matches: `<b>${bigNum(s.matches)}</b>` })}</p>` +
      `<div class="stats-pair"><span>${t('account.kd')}</span><b>${num(s.kills / Math.max(1, s.deaths), 2)}</b></div>` +
      `<div class="stats-pair"><span>${t('account.killsPerMatch')}</span><b>${s.matches ? num(s.kills / s.matches, 1) : '–'}</b></div>` +
      `</div></div>`;
    const tile = (value: number, key: Parameters<typeof t>[0], cls = '') => `<div class="${cls}"${cls ? ` title="${t('account.recordHint')}"` : ''}><b>${bigNum(value)}</b><span>${t(key)}</span></div>`;
    const tiles =
      `<div class="stats-tiles">${tile(s.kills, 'account.kills')}${tile(s.deaths, 'account.deaths')}${tile(s.matches, 'account.matches')}` +
      `${tile(s.wins, 'account.wins')}${mode === 'ctf' ? tile(s.captures, 'account.captures') : ''}${tile(s.bestKills, 'account.record', 'record')}</div>`;
    // All modes: how each one goes, side by side
    let modes = '';
    if (mode === 'all') {
      modes =
        `<div class="stats-modes"><div class="row head"><span>${t('account.mode')}</span><span>${t('account.matches')}</span><span>${t('account.winRate')}</span><span>${t('account.kd')}</span></div>` +
        ROOM_MODES.map((m) => {
          const x = all[m] ?? NO_STATS;
          const r = x.matches ? x.wins / x.matches : 0;
          return (
            `<button type="button" class="row" data-go="${m}"><span>${modeShort(m)}</span><span>${bigNum(x.matches)}</span>` +
            `<span class="rate"><i><em style="width:${Math.round(r * 100)}%"></em></i>${x.matches ? `${Math.round(r * 100)}%` : '–'}</span>` +
            `<span>${x.kills || x.deaths ? num(x.kills / Math.max(1, x.deaths), 2) : '–'}</span></button>`
          );
        }).join('') +
        `</div>`;
    }
    $('statsBody').innerHTML = hero + tiles + modes + waves;
  }
}

function sumStats(list: ModeStats[]): ModeStats {
  return list.reduce(
    (sum, x) => ({
      kills: sum.kills + x.kills,
      deaths: sum.deaths + x.deaths,
      wins: sum.wins + x.wins,
      matches: sum.matches + x.matches,
      captures: sum.captures + x.captures,
      // The record: the highest of the modes
      bestKills: Math.max(sum.bestKills, x.bestKills),
    }),
    NO_STATS,
  );
}
