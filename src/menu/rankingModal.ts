// The ranking window (the start screen's "See all"): the best players with an account, one tab per game mode (the
// online modes and the waves; the campaign's tab left on 26/10/2026). The first three on a podium with their real Orbs (Erick, 24/10/2026: the
// window was too plain), the rest in rows with the name, the player ID (tag) and the numbers; the visitor's own row
// stands out (and shows below the list when further down). From Supabase's leaderboard function
// (supabase/migrations/..._waves_and_leaderboard.sql).
import { DEMO, DEMO_LAST_WAVE } from '../client/demo';
import { crownFor, isCrownTier } from '../sim/crowns';
import { CAMPAIGN, LEVELS_PER_CHAPTER } from '../client/campaign';
import { modeShort } from '../client/modes';
import { bigNum, num, t, type Key } from '../i18n';
import type { Account, RankingMode, RankingRow } from './account';
import { icon, type IconName } from './icons';
import type { OrbStudio } from './orbStudio';
import { skinInfo } from './settings';
import { steamUi } from './steamMenu';
import { desktop } from '../client/desktop';import { steamSession, steamToken } from '../client/steam';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const MODES: RankingMode[] = ['dm', 'tdm', 'ctf', 'waves', 'vesuvius'];
const MODE_ICON: Record<RankingMode, IconName> = { dm: 'crosshair', tdm: 'team', ctf: 'flag_fill', campaign: 'swords', waves: 'waves', vesuvius: 'flame' };

/** The Vesuvius's ranking isn't in the database yet (supabase/migrations/20261031150000_vesuvius_ranking.sql): "soon". */
export const notYet = (e: unknown) => /unknown mode/i.test(String(e));
/** The podium's Orbs, drawn this big (px; the first bigger). */
const PODIUM_ORB = [0, 104, 84, 84];

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
const kd = (r: RankingRow) => num(r.stats.kills / Math.max(1, r.stats.deaths), 2);

/** Each mode's columns: header text and the cell; the first one is what the ranking goes by. */
export const COLUMNS: Record<RankingMode, { head: Key; cell: (r: RankingRow) => string }[]> = {
  dm: [
    { head: 'account.kills', cell: (r) => bigNum(r.stats.kills) },
    { head: 'account.wins', cell: (r) => bigNum(r.stats.wins) },
    { head: 'account.kd', cell: kd },
    { head: 'account.matches', cell: (r) => bigNum(r.stats.matches) },
    { head: 'account.record', cell: (r) => bigNum(r.stats.best_kills) },
  ],
  tdm: [
    { head: 'account.wins', cell: (r) => bigNum(r.stats.wins) },
    { head: 'account.kills', cell: (r) => bigNum(r.stats.kills) },
    { head: 'account.kd', cell: kd },
    { head: 'account.matches', cell: (r) => bigNum(r.stats.matches) },
    { head: 'account.record', cell: (r) => bigNum(r.stats.best_kills) },
  ],
  ctf: [
    { head: 'account.captures', cell: (r) => bigNum(r.stats.captures) },
    { head: 'account.wins', cell: (r) => bigNum(r.stats.wins) },
    { head: 'account.kills', cell: (r) => bigNum(r.stats.kills) },
    { head: 'account.matches', cell: (r) => bigNum(r.stats.matches) },
  ],
  campaign: [
    { head: 'ranking.levels', cell: (r) => `${r.stats.levels}/${CAMPAIGN.length * LEVELS_PER_CHAPTER}` },
    { head: 'ranking.time', cell: (r) => clock(r.stats.seconds) },
  ],
  waves: [
    { head: 'ranking.wave', cell: (r) => bigNum(r.stats.wave) },
    // Who reached it sooner (deaths add WAVES.deathPenalty each); none: from a checkpoint, or an older record
    { head: 'ranking.reachTime', cell: (r) => (typeof r.stats.time === 'number' ? clock(r.stats.time) : '—') },
    // The Power the record's run began with (the third order, after the time: the same wave with less of the Workshop)
    { head: 'ranking.power', cell: (r) => (typeof r.stats.power === 'number' ? bigNum(r.stats.power) : '—') },
    { head: 'ranking.runs', cell: (r) => bigNum(r.stats.runs) },
  ],
  // The highest level won (01/11/2026), then the best time on it (the deaths counted), then the wins (Erick, 31/10/2026);
  // before the levels' migration, a win counts as level 1
  vesuvius: [
    { head: 'vesuvius.levelLabel', cell: (r) => (typeof r.stats.level === 'number' ? bigNum(r.stats.level) : typeof r.stats.time === 'number' ? '1' : '—') },
    { head: 'vesuvius.bestLabel', cell: (r) => (typeof r.stats.time === 'number' ? clock(r.stats.time) : '—') },
    { head: 'vesuvius.winsLabel', cell: (r) => bigNum(r.stats.wins) },
    { head: 'ranking.runs', cell: (r) => bigNum(r.stats.runs) },
  ],
};

/** A row's Orb in its colours (a small ball). */
export const orbStyle = (r: RankingRow) => `background: radial-gradient(circle at 35% 30%, ${r.red}, ${r.green} 55%, ${r.blue})`;

/** The rows' Orbs drawn for the rankings (this window's and the start screen's column), by skin, colours and size. */
const orbPics = new Map<string, string>();

/**
 * A row's Orb as its player chose it (Erick, 02/11/2026: the colours' gradient alone wasn't their Orb): its picture
 * once drawn (drawOrbPics), the gradient of its colours until then.
 */
export function orbImg(r: RankingRow, size: number): string {
  if (r.avatar) return `<img class="orb ready avatar" alt="" width="${size}" height="${size}" src="${esc(r.avatar)}" referrerpolicy="no-referrer" />`;
  const key = [r.skin, r.red, r.green, r.blue, size].join('|');
  const src = orbPics.get(key);
  return src
    ? `<img class="orb ready" alt="" width="${size}" height="${size}" src="${src}" />`
    : `<img class="orb" alt="" width="${size}" height="${size}" style="${orbStyle(r)}" data-orbpic="${esc(key)}" />`;
}

/** Draws the Orbs orbImg left waiting in `root`, one at a time by the OrbStudio, each kept for the next list. */
export async function drawOrbPics(root: HTMLElement, studio: OrbStudio): Promise<void> {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-orbpic]')) {
    const key = img.dataset.orbpic!;
    let src = orbPics.get(key);
    if (!src) {
      const [skin, red, green, blue, size] = key.split('|');
      try {
        src = await studio.picture(skinInfo({ skin, red, green, blue }), Number(size) * 2);
      } catch {
        continue;
      }
      orbPics.set(key, src);
    }
    img.src = src;
    img.removeAttribute('style');
    img.removeAttribute('data-orbpic');
    img.classList.add('ready');
  }
}

/**
 * Steam's leaderboard of the Waves (the desktop program signed in by Steam: src/server/steam.ts) as ranking rows: the
 * Steam names and avatars, the wave and the time; `top` 10 (the start screen's column) or 50 (this window).
 */
/**
 * The ranking by wave (Erick, 29/11/2026: "Overall, wave 10, wave 20, 30..." in a dropdown, a race between the players):
 * the waves to choose, 0 the overall list. The demo's end at DEMO_LAST_WAVE.
 */
export function rankWaves(): number[] {
  if (DEMO) return Array.from({ length: DEMO_LAST_WAVE / 10 }, (_, i) => (i + 1) * 10);
  return [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 150, 200, ASC_RANK];
}
/**
 * The Ascension's list in the same dropdown (Erick, 20/12/2026: a ranking by its level; src/client/ascension.ts): the
 * highest level with which wave 100's Core fell (checked by the server), then the time. Not in the demo.
 */
export const ASC_RANK = -1;
/**
 * The site's demo has no overall list (Erick, 10/12/2026: up to wave 20 only): the account's record there holds the full
 * game's runs too, waves 100 and 200. Its lists are the time to waves 10 and 20, the 20 first. (The desktop demo keeps it:
 * its Steam leaderboards hold the demo's runs only.)
 */
const NO_OVERALL = DEMO && !desktop;
const RANK_WAVE_KEY = 'madorbs.rankWave';
/** The wave chosen last (0: overall), kept in the browser. */
export function savedRankWave(): number {
  const first = NO_OVERALL ? DEMO_LAST_WAVE : 0;
  try {
    const n = Number(localStorage.getItem(RANK_WAVE_KEY));
    return rankWaves().includes(n) ? n : first;
  } catch {
    return first;
  }
}
export function saveRankWave(n: number): void {
  try {
    localStorage.setItem(RANK_WAVE_KEY, String(n));
  } catch {
    /* private window */
  }
}
/** The dropdown's options: overall, then each wave. */
export function rankWaveOptions(chosen: number): string {
  return [...(NO_OVERALL ? [] : [0]), ...rankWaves()].map((n) => `<option value="${n}"${n === chosen ? ' selected' : ''}>${n === ASC_RANK ? t('asc.title') : n ? t('ranking.atWave', { n }) : t('ranking.overall')}</option>`).join('');
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
/** A wave's list: the time to reach it, the one column. */
export const WAVE_TIME_COLUMN = { head: 'ranking.reachTime' as Key, cell: (r: RankingRow) => (typeof r.stats.time === 'number' ? mmss(r.stats.time) : '—') };
/** The Ascension's list: the level, and the time beside it. */
export const ASC_COLUMN = {
  head: 'asc.title' as Key,
  cell: (r: RankingRow) => `${bigNum(r.stats.heat ?? 0)}${typeof r.stats.time === 'number' ? ` <small class="asc-t">${clock(r.stats.time)}</small>` : ''}`,
};
/** The one column of a list chosen in the dropdown (a wave's or the Ascension's). */
export const rankColumn = (wave: number) => (wave === ASC_RANK ? ASC_COLUMN : WAVE_TIME_COLUMN);
/** The line under the tabs for a list chosen in the dropdown. */
export const rankByText = (wave: number) => (wave === ASC_RANK ? t('lobby.rankBy.asc') : t('lobby.rankBy.wavesAt', { n: wave }));

export async function steamRankingRows(scope: 'global' | 'friends', top: 10 | 50 = 10, wave = 0): Promise<{ rows: RankingRow[]; total: number }> {
  const asc = wave === ASC_RANK;
  const r = await fetch(`/api/steam/ranking?scope=${scope}&top=${top}${asc ? '&asc=1' : wave ? `&wave=${wave}` : ''}${DEMO ? '&demo=1' : ''}`, { headers: { 'x-steam': steamToken() ?? '' }, cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const got = (await r.json()) as { total: number; rows: { rank: number; name: string; avatar: string; wave: number; time: number | null; is_me: boolean }[] };
  const rows: RankingRow[] = got.rows.map((x) => ({
    rank: x.rank,
    tag: '',
    name: x.name,
    skin: '',
    red: '',
    green: '',
    blue: '',
    // (the Ascension's board: its "wave" is the level)
    stats: (asc ? (x.time === null ? { heat: x.wave } : { heat: x.wave, time: x.time }) : x.time === null ? { wave: x.wave } : { wave: x.wave, time: x.time }) as Record<string, number>,
    is_me: x.is_me,
    avatar: x.avatar || undefined,
  }));
  return { rows, total: got.total };
}

export class RankingModal {
  private readonly root = $('rankingModal');
  private mode: RankingMode = 'dm';
  /** The Waves' list: 0 the overall one, else the time to that wave (rankWaves). */
  private wave = savedRankWave();
  private readonly waveSelect = document.createElement('select');
  /** Rankings already read, and when (read again after a minute). */
  private readonly cache = new Map<string, { at: number; rows: RankingRow[] }>();
  /** Who they were read for (a token refreshed on coming back to the tab is the same player: kept). */
  private reader = '';
  /** What the body shows now: written again only when it changes (no flicker). */
  private shown = '';
  /** The podium's Orb pictures already drawn (skin and colours, size). */
  private readonly orbs = new Map<string, string>();

  constructor(
    private readonly account: Account,
    /** "Sign in": opens the account window. */
    private readonly onSignIn: () => void,
    private readonly studio?: OrbStudio,
  ) {
    for (const el of this.root.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });
    const tabs = $('rankingModes');
    // (the Steam screen, ?ui=steam: only the modes that build has, the Waves; one tab is no tabs)
    const modes = steamUi() ? (['waves'] as RankingMode[]) : MODES;
    if (steamUi()) {
      this.mode = 'waves';
      tabs.hidden = true;
      const sub = this.root.querySelector<HTMLElement>('.modal-sub')!;
      sub.removeAttribute('data-i18n');
      sub.textContent = t(desktop ? 'ranking.subDesktop' : 'ranking.subSteam');
    }
    for (const mode of modes) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.mode = mode;
      b.setAttribute('role', 'radio');
      b.innerHTML = `${icon(MODE_ICON[mode], 16)}<span>${mode === 'campaign' ? t('menu.campaign') : mode === 'waves' ? t('menu.waves') : mode === 'vesuvius' ? t('vesuvius.name') : modeShort(mode)}</span>`;
      b.addEventListener('click', () => {
        this.mode = mode;
        void this.render();
      });
      tabs.appendChild(b);
    }
    // The ranking by wave: its dropdown over the list, the Waves' tab only
    this.waveSelect.className = 'rk-wave';
    this.waveSelect.setAttribute('aria-label', t('ranking.byWave'));
    this.waveSelect.innerHTML = rankWaveOptions(this.wave);
    this.waveSelect.addEventListener('change', () => {
      this.wave = Number(this.waveSelect.value) || 0;
      saveRankWave(this.wave);
      void this.render();
    });
    $('rankingBody').before(this.waveSelect);
    $('rankingSave').addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('button')) return;
      this.close();
      this.onSignIn();
    });
    // Signing in (or out) changes the "you" row
    account.onChange(() => {
      const reader = account.session?.user.id ?? '';
      if (reader === this.reader) return;
      this.reader = reader;
      this.cache.clear();
      if (this.isOpen) void this.render();
    });
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** `mode`: on that tab (the start screen's ranking column); `wave`: its wave (0 overall). */
  open(mode?: RankingMode, wave?: number): void {
    if (mode && !steamUi()) this.mode = mode;
    if (wave !== undefined) {
      this.wave = wave;
      this.waveSelect.value = String(wave);
    }
    this.root.hidden = false;
    void this.render();
  }

  close(): void {
    this.root.hidden = true;
  }

  private setBody(html: string): void {
    if (html === this.shown) return;
    $('rankingBody').innerHTML = this.shown = html;
    void this.drawOrbs();
    if (this.studio) void drawOrbPics($('rankingBody'), this.studio);
  }

  /** The podium's Orbs: drawn by the OrbStudio (kept), the row's colours until then. */
  private async drawOrbs(): Promise<void> {
    if (!this.studio) return;
    for (const img of $('rankingBody').querySelectorAll<HTMLImageElement>('img[data-orb]')) {
      const [skin, red, green, blue, size, crown] = img.dataset.orb!.split('|');
      const key = img.dataset.orb!;
      let src = this.orbs.get(key);
      if (!src) {
        try {
          src = await this.studio.picture(skinInfo({ skin, red, green, blue }), Number(size) * 2, undefined, false, isCrownTier(crown) ? crown : null);
        } catch {
          continue; // (a skin this version doesn't have: the row's colours stay)
        }
        this.orbs.set(key, src);
      }
      img.src = src;
      img.classList.add('ready');
    }
  }

  private async render(): Promise<void> {
    // (the desktop program: Steam's answer first, as the start screen's column)
    if (desktop) await steamSession().catch(() => null);
    const mode = this.mode;
    // The desktop program signed in by Steam: Steam's leaderboard (the top 50), the Steam names and avatars
    const steam = desktop && !!steamToken() && mode === 'waves';
    const wave = mode === 'waves' ? this.wave : 0;
    this.waveSelect.hidden = mode !== 'waves';
    for (const b of $('rankingModes').querySelectorAll<HTMLElement>('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === mode));
    $('rankingSave').innerHTML = this.account.signedIn || desktop
      ? ''
      : `<span>${t('ranking.signInText')}</span><button type="button" class="pill-btn">${icon('user', 16)}${t('account.signIn')}</button>`;
    $('rankingSave').hidden = this.account.signedIn || desktop;
    const body = $('rankingBody');
    const cacheKey = `${steam ? 'steam' : mode}:${wave}`;
    let cached = this.cache.get(cacheKey);
    if (!cached || performance.now() - cached.at > 60_000) {
      // The list on screen stays (dimmed) until the new one comes; "loading" only on an empty window
      if (!cached) {
        if (!this.shown) this.setBody(`<p class="ranking-note">${t('ranking.loading')}</p>`);
        else body.classList.add('stale');
      }
      try {
        cached = {
          at: performance.now(),
          rows: steam ? (await steamRankingRows('global', 50, wave)).rows : wave === ASC_RANK ? (await this.account.rankingAscension(50)).rows : wave ? (await this.account.rankingWave(wave, 50)).rows : await this.account.ranking(mode),
        };
        this.cache.set(cacheKey, cached);
      } catch (e) {
        console.warn('[ranking]', e);
        if (this.mode === mode) {
          body.classList.remove('stale');
          this.setBody(`<p class="ranking-note">${t(notYet(e) ? 'ranking.soon' : 'ranking.error')}</p>`);
        }
        return;
      }
    }
    if (this.mode !== mode || (mode === 'waves' && this.wave !== wave)) return;
    body.classList.remove('stale');
    const rows = cached.rows;
    if (!rows.length) {
      this.setBody(`<p class="ranking-note">${t('ranking.empty')}</p>`);
      return;
    }
    // (Steam's list: the wave and the time, no Power nor runs)
    // (a wave's list: the time to it, nothing else)
    const cols = wave ? [rankColumn(wave)] : steam ? COLUMNS.waves.slice(0, 2) : COLUMNS[mode];
    const by = cols[0];
    const name = (r: RankingRow) => esc(r.name || 'Orb');
    const you = (r: RankingRow) => (r.is_me ? `<em>${t('ranking.you')}</em>` : '');

    // The podium: the second, the first (taller), the third
    const top = rows.filter((r) => r.rank <= 3);
    const step = (r: RankingRow) =>
      `<div class="rk-step p${r.rank}${r.is_me ? ' me' : ''}">` +
      `<span class="rk-medal">${r.rank}</span>` +
      (r.avatar
        ? `<img class="rk-orb avatar ready" alt="" width="${PODIUM_ORB[r.rank]}" height="${PODIUM_ORB[r.rank]}" src="${esc(r.avatar)}" referrerpolicy="no-referrer" />`
        : `<img class="rk-orb" alt="" width="${PODIUM_ORB[r.rank]}" height="${PODIUM_ORB[r.rank]}" style="${orbStyle(r)}" data-orb="${[r.skin, r.red, r.green, r.blue, PODIUM_ORB[r.rank], ((mode === 'waves' || mode === 'vesuvius') && crownFor(r.stats.wave ?? 0)) || ''].join('|')}" />`) +
      `<b class="rk-name">${name(r)}</b><small class="rk-tag">${r.tag ? `#${esc(r.tag)}` : ''}${you(r)}</small>` +
      `<span class="rk-big">${by.cell(r)}</span><span class="rk-label">${t(by.head)}</span>` +
      (cols[1] ? `<span class="rk-more">${t(cols[1].head)}: <b>${cols[1].cell(r)}</b>${mode === 'waves' && cols[2] ? ` · ${t(cols[2].head)}: <b>${cols[2].cell(r)}</b>` : ''}</span>` : '') +
      `</div>`;
    const order = [2, 1, 3].map((n) => top.find((r) => r.rank === n)).filter((r): r is RankingRow => !!r);
    const podium = `<div class="rk-podium n${order.length}">${order.map(step).join('')}</div>`;

    // The rest: rows (the visitor's own further down after a gap)
    const rest = rows.filter((r) => r.rank > 3);
    // A phone: the mode's first two numbers (what it ranks by and the next), the name keeps its room
    const narrow = matchMedia('(max-width: 520px)').matches;
    const shownCols = narrow ? cols.slice(0, 2) : cols;
    const grid = `grid-template-columns: ${narrow ? 34 : 44}px minmax(0, 1fr) repeat(${shownCols.length}, minmax(${narrow ? 46 : 60}px, ${narrow ? 66 : 84}px))`;
    let list = '';
    if (rest.length) {
      list = `<div class="rk-row head" style="${grid}"><span>#</span><span>${t('ranking.player')}</span>${shownCols.map((c, i) => `<span${i === 0 ? ' class="by"' : ''}>${t(c.head)}</span>`).join('')}</div>`;
      let last = 3;
      for (const r of rest) {
        if (r.rank > last + 1) list += `<div class="rk-gap">⋯</div>`;
        last = r.rank;
        list +=
          `<div class="rk-row${r.is_me ? ' me' : ''}" style="${grid}">` +
          `<span class="pos">${r.rank}</span>` +
          `<span class="who">${orbImg(r, 22)}<b>${name(r)}</b>${r.tag ? `<small>#${esc(r.tag)}</small>` : ''}${you(r)}</span>` +
          shownCols.map((c, i) => `<span${i === 0 ? ' class="by"' : ''}>${c.cell(r)}</span>`).join('') +
          `</div>`;
      }
      list = `<div class="rk-table">${list}</div>`;
    }
    // The waves' time: a record from before 23/10/2026 has none (until that wave is reached again)
    const noTime = mode === 'waves' && !wave && rows.some((r) => typeof r.stats.time !== 'number') ? `<p class="ranking-note small">${t('ranking.noTime')}</p>` : '';
    const note = wave ? rankByText(wave) : t(steam ? 'ranking.note.steam' : (`ranking.note.${mode}` as Key));
    this.setBody(`${podium}${list}<p class="ranking-note small">${note}</p>${steam ? '' : noTime}`);
  }
}
