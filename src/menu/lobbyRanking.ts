// The start screen's ranking column (Erick, 23/10/2026): tabs for the online play (the mode chosen on the
// Multiplayer card), the waves ("Survival" on this screen; the campaign's tab left with it on 26/10/2026) and the Vesuvius
// (31/10/2026, its best times); the top 3, then the rows around the
// player's own place, the player's row lit; "See all" opens the ranking window on that mode. Under it, "Your
// performance": the place, the number it goes by and the top share ("Top 12%"); guests are asked to sign in.
// From Supabase's leaderboard_near (Account.rankingNear).
import { desktop } from '../client/desktop';
import { steamSession, steamToken } from '../client/steam';
import { modeName } from '../client/modes';
import { bigNum, t, type Key } from '../i18n';
import type { RoomMode } from '../net/protocol';
import type { Account, RankingMode, RankingRow } from './account';
import { icon } from './icons';
import type { OrbStudio } from './orbStudio';
import { COLUMNS, drawOrbPics, esc, notYet, orbImg } from './rankingModal';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
/**
 * The waves' time to reach the best wave, beside it (Erick, 24/10/2026: the time breaks the ties, it should be seen
 * and raced); none for a run from a checkpoint never reached with a time.
 */
const wavesTime = (mode: RankingMode, r: RankingRow) => ((mode === 'waves' || mode === 'vesuvius') && typeof r.stats.time === 'number' ? `<small>${clock(r.stats.time)}</small>` : '');

// (friends: the Steam ranking among the player's Steam friends, in the desktop program)
type Tab = 'online' | 'waves' | 'vesuvius' | 'friends';

/** What each list goes by, said under the tabs. */
const BY: Record<RankingMode, Key> = {
  dm: 'lobby.rankBy.dm',
  tdm: 'lobby.rankBy.tdm',
  ctf: 'lobby.rankBy.ctf',
  waves: 'lobby.rankBy.waves',
  campaign: 'lobby.rankBy.campaign',
  vesuvius: 'lobby.rankBy.vesuvius',
};
/**
 * The top rows and the player's own under them, past a "⋯" when it isn't among them (Erick, 02/11/2026: the top 10 at
 * most, as many as fit the column, then the player's place whatever it is; until then the top 3 and two rows each side
 * of the player's). The top's last ones give way when the column is short (fit), never below MIN_TOP.
 */
const TOP = 10;
const MIN_TOP = 3;
/** A list read again after this long. */
const CACHE_MS = 60_000;

export class LobbyRanking {
  // Survival first (Erick, 07/11/2026): the Multiplayer list has very few rows yet, and a first visit read it as an
  // empty game; picking a mode on the Multiplayer card brings its list (StartScreen)
  private tab: Tab = 'waves';
  private readonly cache = new Map<string, { at: number; rows: RankingRow[]; total: number }>();
  /** Asked once the start screen has settled (not with the page's first bytes). */
  private started = false;
  /** Who the lists were read for (a token refreshed on coming back to the tab is the same player: kept). */
  private reader = '';
  /**
   * The Steam start screen to try (src/menu/steamMenu.ts): the Survival list only (its tab reads "Global", beside the
   * Friends one that only shows there), and under it, in the same card, the top share and the player to pass next.
   */
  steam = false;
  /** What the list and the box show now: written again only when it changes (no flicker). */
  private shown = { list: '', perf: '' };

  constructor(
    private readonly account: Account,
    /** The mode chosen on the Multiplayer card. */
    private readonly onlineMode: () => RoomMode,
    /** "See all": the ranking window on this mode. */
    onFull: (mode: RankingMode) => void,
    onSignIn: () => void,
    /** Draws each row's Orb as its player chose it. */
    private readonly studio: OrbStudio,
  ) {
    for (const b of $('lrTabs').querySelectorAll<HTMLElement>('[data-tab]')) {
      b.addEventListener('click', () => {
        this.tab = b.dataset.tab as Tab;
        void this.render();
      });
    }
    $('lrFull').addEventListener('click', () => onFull(this.mode));
    // The column's room changes with the window (one column or two): as many top rows as fit again
    window.addEventListener('resize', () => requestAnimationFrame(() => this.fit()));
    $('lrPerf').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-signin]')) onSignIn();
    });
    // The desktop program: once Steam signed the player in, the Friends tab opens and the lists are Steam's
    if (desktop) {
      void steamSession().then((t) => {
        if (!t) return;
        const friends = $('lrTabs').querySelector<HTMLElement>('button.steam-only');
        if (friends) {
          friends.dataset.tab = 'friends';
          friends.removeAttribute('aria-disabled');
          friends.removeAttribute('title');
          friends.addEventListener('click', () => {
            this.tab = 'friends';
            void this.render();
          });
        }
        this.cache.clear();
        if (this.started) void this.render();
      });
    }
    account.onChange(() => {
      const reader = account.session?.user.id ?? '';
      if (reader === this.reader) return;
      this.reader = reader;
      this.cache.clear();
      if (this.started) void this.render();
    });
  }

  private get mode(): RankingMode {
    return this.tab === 'online' ? this.onlineMode() : this.tab === 'friends' ? 'waves' : this.tab;
  }

  /** The desktop program signed in by Steam: the Waves' lists are Steam's leaderboard (Global and Friends). */
  private get onSteam(): boolean {
    return desktop && this.steam && !!steamToken() && (this.tab === 'waves' || this.tab === 'friends');
  }

  /** The Survival tab (the Workshop opened) or the Multiplayer one; read now if the column already showed. */
  showTab(tab: Tab): void {
    if (this.tab === tab) return;
    this.tab = tab;
    if (this.started) void this.render();
  }

  /**
   * The start screen showed (and the Multiplayer card's mode may have changed); `tab`: the one of the mode just played
   * (Erick, 28/10/2026: back from a waves run, the Survival ranking).
   */
  refresh(tab?: Tab): void {
    if (tab) this.tab = tab;
    if (this.started) {
      void this.render();
      return;
    }
    this.started = true;
    window.setTimeout(() => void this.render().then(() => this.prefetch()), 600);
  }

  /** The other tabs read ahead, one after the other: a click shows them at once. */
  private async prefetch(): Promise<void> {
    for (const mode of [this.onlineMode(), 'waves', 'vesuvius'] as RankingMode[]) await this.read(mode).catch(() => null);
  }

  /** A mode's list, from the cache while it is fresh. */
  private async read(mode: RankingMode): Promise<{ rows: RankingRow[]; total: number }> {
    const signed = this.account.signedIn;
    const steam = this.onSteam ? (this.tab === 'friends' ? 'friends' : 'global') : '';
    const key = `${mode}:${signed}:${steam}`;
    const got = this.cache.get(key);
    if (got && performance.now() - got.at < CACHE_MS) return got;
    const { rows, total } = steam ? await this.readSteam(steam) : await this.account.rankingNear(mode, TOP, 0);
    const fresh = { at: performance.now(), rows, total };
    this.cache.set(key, fresh);
    return fresh;
  }

  /** Steam's leaderboard of the Waves (src/server/steam.ts), as the column's rows. */
  private async readSteam(scope: 'global' | 'friends'): Promise<{ rows: RankingRow[]; total: number }> {
    const r = await fetch(`/api/steam/ranking?scope=${scope}`, { headers: { 'x-steam': steamToken() ?? '' }, cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const got = (await r.json()) as { total: number; rows: { rank: number; steamId: string; name: string; avatar: string; wave: number; time: number | null; is_me: boolean }[] };
    const rows: RankingRow[] = got.rows.map((x) => ({
      rank: x.rank,
      tag: '',
      name: x.name,
      skin: '',
      red: '',
      green: '',
      blue: '',
      stats: (x.time === null ? { wave: x.wave } : { wave: x.wave, time: x.time }) as Record<string, number>,
      is_me: x.is_me,
      avatar: x.avatar || undefined,
    }));
    return { rows, total: got.total };
  }

  private setList(html: string): void {
    if (html !== this.shown.list) {
      $('lrList').innerHTML = this.shown.list = html;
      void drawOrbPics($('lrList'), this.studio);
    }
    this.fit();
  }

  /**
   * As many of the top rows as fit the column: the last ones (past MIN_TOP) hide until the list fits, the player's own
   * row always stays, a "⋯" before it when rows above it are hidden. Nothing hides where the column isn't limited (one
   * column) or not laid out yet.
   */
  private fit(): void {
    const list = $('lrList');
    list.querySelector('.lr-gap.fit')?.remove();
    const rows = [...list.querySelectorAll<HTMLElement>('.lr-row[data-rank]')];
    for (const r of rows) r.hidden = false;
    if (list.clientHeight === 0) return;
    const me = rows.find((r) => r.classList.contains('me'));
    const hideable = rows.filter((r) => r !== me && Number(r.dataset.rank) > MIN_TOP);
    const over = () => list.scrollHeight > list.clientHeight + 1;
    while (hideable.length && over()) hideable.pop()!.hidden = true;
    // The player's row among the top, rows hidden above it: the gap before it (and one more row hidden if it no longer fits)
    if (!me) return;
    const before = rows.slice(0, rows.indexOf(me)).filter((r) => !r.hidden).pop();
    const prev = me.previousElementSibling;
    if (before && Number(me.dataset.rank) > Number(before.dataset.rank) + 1 && !prev?.classList.contains('lr-gap')) {
      const gap = document.createElement('li');
      gap.className = 'lr-gap fit';
      gap.setAttribute('aria-hidden', 'true');
      gap.textContent = '⋯';
      me.before(gap);
      while (hideable.length && over()) hideable.pop()!.hidden = true;
    }
  }

  private setPerf(html: string): void {
    if (html !== this.shown.perf) $('lrPerf').innerHTML = this.shown.perf = html;
  }

  private async render(): Promise<void> {
    if (this.steam) this.tab = 'waves';
    const mode = this.mode;
    for (const b of $('lrTabs').querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === this.tab));
    // (Steam's lists have no Power: that column leaves them)
    const power = !this.onSteam;
    $('lrSub').textContent = this.tab === 'online' ? `${modeName(mode as RoomMode)} · ${t(BY[mode])}` : t(BY[mode]);
    const list = $('lrList');
    const key = `${mode}:${this.account.signedIn}:${this.onSteam ? (this.tab === 'friends' ? 'friends' : 'global') : ''}`;
    // Not read yet: the list on screen stays (dimmed) until this one comes; "loading" only on an empty column
    if (!this.cache.has(key)) {
      if (!this.shown.list) this.setList(`<li class="lr-note">${t('ranking.loading')}</li>`);
      else list.classList.add('stale');
    }
    let got: { rows: RankingRow[]; total: number };
    try {
      got = await this.read(mode);
    } catch (e) {
      console.warn('[ranking]', e);
      if (this.mode === mode) {
        list.classList.remove('stale');
        this.setList(`<li class="lr-note">${t(notYet(e) ? 'ranking.soon' : 'ranking.error')}</li>`);
        this.renderPerf(mode, null, 0);
      }
      return;
    }
    if (this.mode !== mode) return;
    list.classList.remove('stale');
    const { rows, total } = got;
    const by = COLUMNS[mode][0];
    // The waves: the time in a column of its own (Erick, 24/10/2026: titles over the numbers)
    // (the Vesuvius: the level, and the time on it in a column of its own, 01/11/2026)
    const timed = mode === 'waves' || mode === 'vesuvius';
    const one = mode === 'vesuvius' || !power ? ' one' : '';
    const time = (r: RankingRow) => `<span class="time">${typeof r.stats.time === 'number' ? clock(r.stats.time) : '—'}</span>`;
    // and the Power the record's run began with (Erick, 28/10/2026)
    const powerCell = (r: RankingRow) => (power ? `<span class="time">${typeof r.stats.power === 'number' ? bigNum(r.stats.power) : '—'}</span>` : '');
    let html = rows.length
      ? `<li class="lr-row head${timed ? ` timed${one}` : ''}" aria-hidden="true"><span>#</span><span></span><span>${t('ranking.player')}</span>` +
        `<span class="val">${t(mode === 'waves' ? 'lobby.colWave' : by.head)}</span>` +
        (mode === 'waves' ? `<span class="time">${t('ranking.reachTime')}</span>${power ? `<span class="time">${t('ranking.power')}</span>` : ''}` : one ? `<span class="time">${t('vesuvius.timeLabel')}</span>` : '') +
        `</li>`
      : '';
    let last = 0;
    for (const r of rows) {
      // The player's place further down: a gap before it
      if (last > 0 && r.rank > last + 1) html += `<li class="lr-gap" aria-hidden="true">⋯</li>`;
      last = r.rank;
      html +=
        `<li class="lr-row${timed ? ` timed${one}` : ''}${r.is_me ? ' me' : ''}${r.rank <= 3 ? ` m${r.rank}` : ''}" data-rank="${r.rank}">` +
        `<span class="pos">${bigNum(r.rank)}</span>` +
        orbImg(r, 24) +
        `<b class="who">${r.is_me ? t('ranking.you') : esc(r.name || 'Orb')}</b>` +
        `<span class="val">${by.cell(r)}</span>${mode === 'waves' ? time(r) + powerCell(r) : one ? time(r) : ''}</li>`;
    }
    this.setList(html || `<li class="lr-note">${t('ranking.empty')}</li>`);
    this.renderPerf(mode, rows.find((r) => r.is_me) ?? null, total);
    this.renderRival(mode, rows);
    // (again once "Your performance" under it changed: the column's room with it)
    this.fit();
  }

  /**
   * The Steam screen: the one to pass next, the row just above the player's (the waves to go: to pass a record on the
   * same wave, get there sooner); past the top rows, the waves to the last of them; first, hold on to it.
   */
  private renderRival(mode: RankingMode, rows: RankingRow[]): void {
    const box = $('lrRival');
    const me = this.steam && mode === 'waves' ? rows.find((r) => r.is_me) : undefined;
    box.hidden = !me;
    if (!me) return;
    const above = rows.find((r) => r.rank === me.rank - 1);
    const gap = (r: RankingRow) => Math.max(0, (r.stats.wave ?? 0) - (me.stats.wave ?? 0));
    let text: string;
    if (me.rank === 1) text = t('steam.first');
    else if (above) {
      const name = `<b>${esc(above.name || 'Orb')}</b>`;
      const n = gap(above);
      text = n === 0 ? t('steam.passTime', { name }) : t(n === 1 ? 'steam.passOne' : 'steam.pass', { name, n });
    } else {
      const last = rows.filter((r) => !r.is_me).pop();
      text = last ? t('steam.top10', { n: Math.max(1, gap(last)) }) : t('steam.first');
    }
    box.innerHTML = text;
  }

  /** "Your performance": the place, the number, the top share; a guest is asked to sign in. */
  private renderPerf(mode: RankingMode, me: RankingRow | null, total: number): void {
    if (!this.account.signedIn && !this.onSteam) {
      // (the desktop program has no sign-in: Steam's, or nothing)
      if (desktop) return this.setPerf('');
      this.setPerf(
        `<p class="perf-text">${t('lobby.perfGuest')}</p>` +
          `<button type="button" class="pill-btn perf-signin" data-signin>${icon('user', 16)}${t('account.signIn')}</button>`,
      );
      return;
    }
    if (!me) {
      this.setPerf(`<p class="perf-text">${t(mode === 'waves' ? 'lobby.perfNone.waves' : mode === 'vesuvius' ? 'lobby.perfNone.vesuvius' : 'lobby.perfNone.online')}</p>`);
      return;
    }
    const by = COLUMNS[mode][0];
    // The share of the ranked players ahead of this one (Erick, 24/10/2026: the first of 3 read "Top 34%"): the first
    // is in the top 1%, the 128th of 1,045 in the top 13%
    const share = total > 0 ? Math.min(100, Math.max(1, Math.ceil(((me.rank - 1) / total) * 100))) : 0;
    // (the Steam screen: inside the ranking's card, where the player's row already says the place, the wave and the
    // time: only the top share, Erick, 22/11/2026)
    if (this.steam) {
      this.setPerf(share ? `<p class="perf-line"><b>${t('lobby.perfTop', { n: share })}</b><small>${t('lobby.perfOf', { n: bigNum(total) })}</small></p>` : '');
      return;
    }
    this.setPerf(
      `<div class="perf-grid">` +
      `<span class="perf-cell"><small>${t('lobby.perfPlace')}</small><b>#${bigNum(me.rank)}</b></span>` +
      `<span class="perf-cell"><small>${t(by.head)}</small><b>${by.cell(me)}</b>${wavesTime(mode, me)}</span>` +
      (share ? `<span class="perf-cell top"><small>${t('lobby.perfOf', { n: bigNum(total) })}</small><b>${t('lobby.perfTop', { n: share })}</b></span>` : '') +
      `</div>`,
    );
  }
}
