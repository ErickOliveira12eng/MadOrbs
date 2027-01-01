// The player's account (optional: guests play as before). Sign in with Google gives an ID token
// that Supabase Auth turns into a session; the profile keeps the player ID (tag, made by the
// database, never changes), the name and the Orb; player_stats the online stats of each game mode,
// written by the game server. supabase-js and Google's script load only when they are needed:
// a saved session at startup, or the account window opened.
import { track } from '../client/analytics';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { lang } from '../i18n';
import type { RoomMode } from '../net/protocol';
import { loadAscension, mergeAscension } from '../client/ascension';
import { loadProgress as loadCampaign, mergeProgress } from '../client/campaign';
import { cleanSplits, mergeWavesRecord, type WavesRecord } from '../client/waves';
import { visitor } from '../client/wavesReport';
import { cleanBuilds, cleanLevels, loadProgress as loadWavesProgress, mergeBuilds, mergeProgress as mergeWavesProgress, type CheckpointBuild } from '../client/wavesProgress';
import { cleanBest, cleanForge, loadVesuvius, mergeVesuvius } from '../client/vesuviusProgress';
import { loadHorde, mergeHorde } from '../client/hordeProgress';
import { chestForAccount, loadChest, mergeChest } from '../client/chest/rules';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../net/supabase';
import { isFinish, type Finish } from '../sim/finishes';
import type { VesuviusAccess } from '../sim/vesuvius';
import { orbSaved, type SentLook } from './orbSync';

/** A waves_records row as a record (null: none). */
function wavesRow(data: unknown): WavesRecord | null {
  const row = data as { best_wave: number; best_kills: number; best_time?: number | null; best_splits?: unknown } | null;
  return row ? { wave: row.best_wave, kills: row.best_kills, time: row.best_time ?? null, splits: cleanSplits(row.best_splits) } : null;
}

/** The database's answer for a function it doesn't have (yet). */
const NO_FUNCTION = /404|could not find/i;
/** The rankings' lists don't wait longer than this for the Orbs' materials (ms). */
const FINISHES_WAIT = 1500;

/** The Google OAuth client (Web) of madorbs.com: public, it goes in the page. */
const GOOGLE_CLIENT_ID = '224448068826-3dfhsa8j80ab13s639g70kh0c1dafpmk.apps.googleusercontent.com';
/** Where supabase-js keeps the session in localStorage. */
const STORAGE_KEY = 'madorbs.auth';

/**
 * Whose this browser's progress is: the account it was last brought together with ('' or none: a guest's). Erick,
 * 02/11/2026: signed out of one account and into another, the second got the first one's waves (its record, Cores,
 * Workshop, builds), this browser's copy merged into it. A guest's progress still goes into the first account it meets.
 */
const OWNER_KEY = 'madorbs.progressOwner';
/** This browser's progress kept for the account (the waves, their Workshop, the skins' chest, the Vesuvius, the campaign, the records). */
const PROGRESS_KEYS = ['madorbs.waves', 'madorbs.wavesProgress', 'madorbs.chest', 'madorbs.vesuvius', 'madorbs.campaign', 'madorbs.records', 'madorbs.wavesKills', 'madorbs.ascension'];
/**
 * The Horde's progress (madorbs.horde) goes with them once the account can keep it (horde_progress read: the SQL
 * 20261115120000_horde_progress.sql ran); until then it stays in this browser, or signing out would lose it.
 */
const HORDE_KEY = 'madorbs.horde';
let hordeInAccount = false;

function progressOwner(): string {
  try {
    return localStorage.getItem(OWNER_KEY) ?? '';
  } catch {
    return '';
  }
}

function setProgressOwner(id: string): void {
  try {
    if (id) localStorage.setItem(OWNER_KEY, id);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** This browser's progress back to nothing (it was another account's: the account keeps its own). */
function clearLocalProgress(): void {
  try {
    for (const key of PROGRESS_KEYS) localStorage.removeItem(key);
    if (hordeInAccount) localStorage.removeItem(HORDE_KEY);
  } catch {
    /* storage unavailable */
  }
}
/** How long signing out waits for the last saves (ms): past it they count as not saved, and this browser keeps the progress. */
const SIGN_OUT_WAIT = 8000;
const PROFILE_COLUMNS = 'tag, name, skin, red, green, blue';
const STATS_COLUMNS = 'mode, kills, deaths, wins, matches, captures, best_kills';

export interface Profile {
  /** Player ID ("K7Q2MX", shown as #K7Q2MX): unique, made with the account, never changes. */
  tag: string;
  name: string | null;
  skin: string;
  red: string;
  green: string;
  blue: string;
}

/** Online stats of one game mode (player_stats). */
/** A ranking (leaderboard): its modes, and one row (src/menu/rankingModal.ts). */
export type RankingMode = 'dm' | 'tdm' | 'ctf' | 'campaign' | 'waves' | 'vesuvius';
export interface RankingRow {
  rank: number;
  tag: string;
  name: string | null;
  skin: string;
  red: string;
  green: string;
  blue: string;
  /** The mode's numbers (supabase/migrations/..._waves_and_leaderboard.sql). */
  stats: Record<string, number>;
  is_me: boolean;
  /** What the Orb is made of (none: not said, or an ordinary one). */
  finish?: Finish;
  /** The Steam ranking's rows (the desktop program): the player's Steam photo, by the name, or in place of an Orb not known (no skin). */
  avatar?: string;
}

export interface ModeStats {
  kills: number;
  deaths: number;
  wins: number;
  matches: number;
  /** Capture the Flag only. */
  captures: number;
  /** The most kills in one match (the personal record). */
  bestKills: number;
}

export const NO_STATS: ModeStats = { kills: 0, deaths: 0, wins: 0, matches: 0, captures: 0, bestKills: 0 };

export type OrbChoice = Pick<Profile, 'skin' | 'red' | 'green' | 'blue'>;

/** Why a profile change failed: the name is taken (only while names were unique), breaks the rules, or anything else. */
export type SaveError = 'taken' | 'invalid' | 'error';

interface GoogleId {
  initialize(config: Record<string, unknown>): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
  disableAutoSelect(): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

export class Account {
  session: Session | null = null;
  profile: Profile | null = null;
  /** The Orb's paints and finishes, and the chest, as the account has them (profiles.look, src/menu/orbSync.ts); null: none yet, undefined: it can't keep them. */
  look: unknown;
  /** The writes of it, one at a time (saveLook). */
  private lookWrites: Promise<unknown> = Promise.resolve();
  /** The account's stats per game mode (a mode never played has no row). */
  stats: Partial<Record<RoomMode, ModeStats>> = {};
  /** Debug tools the server gives this account (DEBUG_USER_IDS): the free zoom of the offline modes. */
  debugTools = { zoom: false };
  /** The account's best waves run (waves_records), or null. */
  waves: WavesRecord | null = null;
  private client: SupabaseClient | null = null;
  private loading: Promise<SupabaseClient> | null = null;
  /** leaderboard_near isn't in the database (yet): the start screen asks leaderboard. */
  private noNearRanking = false;
  /** Nor ranking_looks: the rankings don't say what the others' Orbs are made of. */
  private noFinishes = false;
  private readonly listeners = new Set<() => void>();
  private orbTimer = 0;
  private orbChange = 0;

  get signedIn(): boolean {
    return !!this.session;
  }

  get email(): string {
    return this.session?.user.email ?? '';
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  /** Restores the session saved in this browser, if any (otherwise nothing is downloaded). */
  async restore(): Promise<void> {
    let saved = false;
    try {
      saved = localStorage.getItem(STORAGE_KEY) !== null;
    } catch {
      /* storage unavailable: no saved session */
    }
    if (!saved) return;
    try {
      await this.load();
    } catch (e) {
      console.warn('[account] cannot restore the session', e);
    }
  }

  private load(): Promise<SupabaseClient> {
    this.loading ??= (async () => {
      const { createClient } = await import('@supabase/supabase-js');
      const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: { storageKey: STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      });
      this.client = client;
      const { data } = await client.auth.getSession();
      this.session = data.session;
      client.auth.onAuthStateChange((event, session) => {
        const userChanged = session?.user.id !== this.session?.user.id;
        this.session = session;
        if (!session) {
          this.profile = null;
          this.stats = {};
          this.waves = null;
          this.debugTools = { zoom: false };
        }
        // No Supabase call inside this callback (it would wait on the auth lock)
        if (session && (userChanged || event === 'USER_UPDATED')) setTimeout(() => void this.refreshProfile(), 0);
        else this.emit();
      });
      if (this.session) await this.refreshProfile();
      else this.emit();
      return client;
    })();
    return this.loading;
  }

  async refreshProfile(): Promise<void> {
    const client = this.client;
    const id = this.session?.user.id;
    if (!client || !id) return;
    // This browser's progress is another account's (signed in over it, or a sign-out that didn't clear it): it doesn't go
    // into this one, the account's own comes instead
    const owner = progressOwner();
    if (owner && owner !== id) clearLocalProgress();
    const [profile, stats, campaign, waves, wavesProgress, vesuvius, horde, ascension, look] = await Promise.all([
      client.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle(),
      client.from('player_stats').select(STATS_COLUMNS).eq('user_id', id),
      client.from('campaign_progress').select('level, best_seconds').eq('user_id', id),
      // (every column: best_time only exists once 20261023120000_waves_time.sql ran)
      client.from('waves_records').select('*').eq('user_id', id).maybeSingle(),
      // (every column: builds only exists once 20261027120000_waves_builds.sql ran)
      client.from('waves_progress').select('*').eq('user_id', id).maybeSingle(),
      // (only once 20261031140000_vesuvius_progress.sql ran: until then a warning, and the browser keeps it)
      client.from('vesuvius_progress').select('*').eq('user_id', id).maybeSingle(),
      // (only once 20261115120000_horde_progress.sql ran: until then a warning, and the browser keeps it)
      client.from('horde_progress').select('*').eq('user_id', id).maybeSingle(),
      // (the Ascension: 20261220120000_waves_ascension.sql)
      client.from('waves_ascension').select('pacts, best, checked_heat').eq('user_id', id).maybeSingle(),
      // (only once 20270101120000_profile_look.sql ran: until then a warning, and the browser keeps it)
      client.from('profiles').select('look').eq('id', id).maybeSingle(),
    ]);
    if (look.error) console.warn('[account] cannot read the paints', look.error.message);
    this.look = look.error ? undefined : ((look.data as { look: unknown } | null)?.look ?? null);
    // The skins' chest, kept beside them: the account's and this browser's, the most of each in both
    if (this.look !== undefined && mergeChest((this.look as { chest?: unknown } | null)?.chest).upload) void this.saveChest();
    // The Ascension's pacts and best: this browser's pacts when it has any, the most of the bests
    if (ascension.error) console.warn('[account] cannot read the Ascension', ascension.error.message);
    else if (mergeAscension(ascension.data as { pacts: unknown; best: number; checked_heat?: number } | null).upload) void this.saveAscension();
    // The Horde's Essence, Workshop, best and runs: the account's and this browser's, the most of each in both
    if (horde.error) console.warn('[account] cannot read the Horde progress', horde.error.message);
    else {
      hordeInAccount = true;
      const row = horde.data as { earned: number; levels: unknown; best_wave: number; best_level: number; runs: number } | null;
      const { upload } = mergeHorde(row ? { earned: row.earned, levels: cleanLevels(row.levels), bestWave: row.best_wave, bestLevel: row.best_level, runs: row.runs } : null);
      if (upload) void this.saveHordeProgress();
    }
    // The Vesuvius's Obsidian, Forge, best time and wins: the account's and this browser's, the most of each in both
    if (vesuvius.error) console.warn('[account] cannot read the Vesuvius progress', vesuvius.error.message);
    else {
      const row = vesuvius.data as { earned: number; levels: unknown; best_time: number | null; wins: number; runs: number; checked_level?: number; checked_time?: number | null } | null;
      // (the highest level the server checked won, and its time: since 20261101170000_vesuvius_levels.sql)
      const checked = row ? Number(row.checked_level ?? (row.checked_time ? 1 : 0)) || 0 : 0;
      const { upload } = mergeVesuvius(
        row ? { earned: row.earned, levels: cleanForge(row.levels), best: cleanBest(row.best_time), wins: row.wins, runs: row.runs, level: checked, levelTime: cleanBest(row.checked_time) } : null,
      );
      if (upload) void this.saveVesuviusProgress();
    }
    void this.loadDebugTools();
    // The waves' Cores and Workshop levels: the account's and this browser's, the most of each in both
    if (wavesProgress.error) console.warn('[account] cannot read the waves progress', wavesProgress.error.message);
    else {
      const row = wavesProgress.data as { earned: number; levels: unknown; builds?: unknown; types?: unknown } | null;
      const { upload } = mergeWavesProgress(row ? { earned: row.earned, levels: cleanLevels(row.levels), types: row.types } : null);
      if (upload) void this.saveWavesProgress();
      // The checkpoints' builds: the newer of each, here and in the account
      const builds = mergeBuilds(cleanBuilds(row?.builds));
      for (const w of builds.upload) void this.saveWavesBuild(w, builds.builds[w]);
    }
    // The waves: the account's record (only runs the server checked: src/server/wavesCheck.ts) comes into this
    // browser's; this browser's better one doesn't go up (a page can write anything): the checked guest runs of this
    // browser do, through the server
    if (waves.error) console.warn('[account] cannot read the waves', waves.error.message);
    else {
      const remote = wavesRow(waves.data);
      const { upload } = mergeWavesRecord(remote);
      this.waves = remote;
      if (upload) void this.claimWaves();
    }
    // The campaign: the account's progress and this browser's, the better time of each level
    if (campaign.error) console.warn('[account] cannot read the campaign', campaign.error.message);
    else {
      const remote = Object.fromEntries((campaign.data as { level: string; best_seconds: number }[]).map((r) => [r.level, r.best_seconds]));
      for (const [level, seconds] of Object.entries(mergeProgress(remote))) void this.saveCampaign(level, seconds);
    }
    // (this browser's progress is this account's from now on, once still signed in to it)
    if (this.session?.user.id === id) setProgressOwner(id);
    if (profile.error) console.warn('[account] cannot read the profile', profile.error.message);
    else this.profile = profile.data as Profile | null;
    if (stats.error) console.warn('[account] cannot read the stats', stats.error.message);
    else
      this.stats = Object.fromEntries(
        (stats.data as (Omit<ModeStats, 'bestKills'> & { mode: RoomMode; best_kills: number })[]).map(({ mode, best_kills, ...s }) => [mode, { ...s, bestKills: best_kills }]),
      );
    this.emit();
  }

  /**
   * Google's "Sign in with Google" button inside `parent`. After the player picks an account,
   * the ID token becomes a Supabase session; `onError` gets the reason when that fails.
   */
  async renderGoogleButton(parent: HTMLElement, onError: (e: unknown) => void, onSignedIn: () => void): Promise<void> {
    const [google] = await Promise.all([loadGoogle(), this.load()]);
    // A new nonce for each button: Google signs its hash into the token, Supabase checks it
    const nonce = randomNonce();
    const hashed = await sha256Hex(nonce);
    google.initialize({
      client_id: GOOGLE_CLIENT_ID,
      nonce: hashed,
      ux_mode: 'popup',
      context: 'signin',
      itp_support: true,
      use_fedcm_for_button: true,
      callback: (response: { credential?: string }) => {
        if (!response.credential) return;
        void this.signInWithIdToken(response.credential, nonce).then(onSignedIn, onError);
      },
    });
    parent.replaceChildren();
    google.renderButton(parent, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', logo_alignment: 'left', locale: lang(), width: 280 });
  }

  private async signInWithIdToken(token: string, nonce: string): Promise<void> {
    const client = await this.load();
    const { data, error } = await client.auth.signInWithIdToken({ provider: 'google', token, nonce });
    if (error) throw error;
    this.session = data.session;
    track('login', { method: 'Google' });
    await this.refreshProfile();
  }

  /**
   * Signs out. What this browser has the account may not have yet goes up first; then this browser keeps nothing of it (the
   * next one to play here starts as a guest, and another account signing in doesn't get it). When something didn't get
   * there (no connection, the database away) the progress stays here, still this account's: it goes up the next time it
   * signs in (31/12/2026: it was cleared all the same, and the Cores, Workshop and builds of an evening offline were
   * lost). Whether all of it was saved.
   */
  async signOut(): Promise<boolean> {
    window.google?.accounts.id.disableAutoSelect();
    const id = this.session?.user.id;
    const saved = !id || (await this.saveAll());
    await this.leave(saved ? '' : id);
    return saved;
  }

  /** The session over; `owner`: the account this browser's progress stays for ('': nothing of it stays). */
  private async leave(owner: string): Promise<void> {
    await this.client?.auth.signOut({ scope: 'local' });
    this.session = null;
    this.profile = null;
    this.look = undefined;
    this.stats = {};
    this.waves = null;
    if (!owner) clearLocalProgress();
    setProgressOwner(owner);
    this.emit();
  }

  /** All this browser has for the account, sent again (the account keeps the most of each): whether it all got there. */
  private async saveAll(): Promise<boolean> {
    const vesuvius = loadVesuvius();
    const horde = loadHorde();
    const ascension = loadAscension();
    const sends = [this.saveWavesProgress()];
    if (vesuvius.earned || vesuvius.runs) sends.push(this.saveVesuviusProgress());
    if (hordeInAccount && (horde.earned || horde.runs)) sends.push(this.saveHordeProgress());
    if (ascension.best || Object.keys(ascension.pacts).length) sends.push(this.saveAscension());
    if (loadChest().energy || loadChest().opened) sends.push(this.saveChest());
    for (const [wave, build] of Object.entries(loadWavesProgress().builds)) sends.push(this.saveWavesBuild(Number(wave), build));
    for (const [level, seconds] of Object.entries(loadCampaign())) sends.push(this.saveCampaign(level, seconds));
    const all = Promise.all(sends.map((s) => s.catch(() => false))).then((got) => got.every(Boolean));
    return Promise.race([all, new Promise<boolean>((done) => setTimeout(() => done(false), SIGN_OUT_WAIT))]);
  }

  /** Deletes the account and its profile for good (the player's own rights, see /privacy). */
  async deleteAccount(): Promise<void> {
    const client = await this.load();
    const { error } = await client.rpc('delete_my_account');
    if (error) throw error;
    await this.leave('');
  }

  /** The account's name (any name: the player ID tells players apart). */
  async saveName(name: string): Promise<SaveError | null> {
    return this.save({ name });
  }

  /** The Orb, its paints and its finishes follow the account to other computers; saved a moment after the last change. */
  saveOrb(orb: OrbChoice, look: SentLook, now = false): void {
    if (!this.profile) return;
    Object.assign(this.profile, orb);
    clearTimeout(this.orbTimer);
    const id = this.session?.user.id;
    const change = ++this.orbChange;
    const known = this.look !== undefined;
    const send = async (): Promise<void> => {
      const error = await (known ? this.saveLook((there) => ({ ...there, ...look }), orb) : this.save({ ...orb }));
      if (known && id && !error && change === this.orbChange) orbSaved(id);
    };
    if (now) void send();
    else this.orbTimer = window.setTimeout(() => void send(), 1500);
  }

  /**
   * Writes profiles.look, which the Orb and the chest share: read again first, so that each keeps the other's (and what
   * another computer wrote since). `change`: the look there is, as it must be (null: it needs nothing); `orb`: the Orb worn,
   * in the same write.
   */
  private saveLook(change: (look: Record<string, unknown>) => Record<string, unknown> | null, orb?: OrbChoice): Promise<SaveError | null> {
    const write = async (): Promise<SaveError | null> => {
      const id = this.session?.user.id;
      if (!this.client || !id) return 'error';
      const { data, error } = await this.client.from('profiles').select('look').eq('id', id).maybeSingle();
      if (error || this.session?.user.id !== id) return 'error';
      const look = change(((data as { look: unknown } | null)?.look ?? {}) as Record<string, unknown>);
      if (!look) return null;
      const failed = await this.save({ ...orb, look });
      if (!failed && this.session?.user.id === id) this.look = look;
      return failed;
    };
    const done = this.lookWrites.then(write).catch((): SaveError => 'error');
    this.lookWrites = done;
    return done;
  }

  private async save(changes: Partial<Profile & { look: Record<string, unknown> }>): Promise<SaveError | null> {
    const client = this.client;
    const id = this.session?.user.id;
    if (!client || !id) return 'error';
    const { data, error } = await client.from('profiles').update(changes).eq('id', id).select(PROFILE_COLUMNS).maybeSingle();
    if (error) {
      console.warn('[account] cannot save the profile', error.message);
      // unique_violation: another account has the name; check_violation: the name's rules
      return error.code === '23505' ? 'taken' : error.code === '23514' ? 'invalid' : 'error';
    }
    if (data) this.profile = data as Profile;
    this.emit();
    return null;
  }

  /**
   * A waves run ended: the server checks it and writes the account's record itself (src/server/wavesRuns.ts); read
   * again a moment later.
   */
  async refreshWaves(): Promise<void> {
    if (!this.client || !this.session) return;
    const { data, error } = await this.client.from('waves_records').select('*').eq('user_id', this.session.user.id).maybeSingle();
    if (error) return;
    this.waves = wavesRow(data);
    this.emit();
  }

  /** This browser's guest runs the server checked go to the account (POST /api/waves/claim), then the record is read. */
  private async claimWaves(): Promise<void> {
    const token = await this.accessToken();
    const v = visitor();
    if (!token || !v) return;
    try {
      const r = await fetch('/api/waves/claim', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ visitor: v }) });
      const body = (await r.json().catch(() => ({}))) as { claimed?: number };
      if (body.claimed) await this.refreshWaves();
    } catch {
      /* no server (the static page): nothing to claim */
    }
  }

  /** Testers: deletes this account's waves or campaign progress in the database (the server checks who asks). */
  async resetProgress(what: 'waves' | 'campaign'): Promise<string | null> {
    const token = await this.accessToken();
    if (!token) return 'signin';
    try {
      const r = await fetch('/api/debug-tools/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ what }),
      });
      if (r.ok) return null;
      const body = (await r.json().catch(() => ({}))) as { error?: string };
      return body.error ?? `HTTP ${r.status}`;
    } catch (e) {
      return (e as Error).message;
    }
  }

  /** Which debug tools the server gives this account (GET /api/debug-tools). */
  private async loadDebugTools(): Promise<void> {
    const token = await this.accessToken();
    if (!token) return;
    try {
      const r = await fetch('/api/debug-tools', { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return;
      const body = (await r.json()) as { zoom?: unknown };
      const tools = { zoom: body.zoom === true };
      if (tools.zoom !== this.debugTools.zoom) {
        this.debugTools = tools;
        this.emit();
      }
    } catch {
      /* no server (the static page): no tools */
    }
  }

  /**
   * Whether the server lets this account play the Vesuvius (GET /api/vesuvius, src/sim/vesuvius.ts); `test`: the
   * tester's "everything unlocked" ticked. Null when the server can't be asked (no server, the network).
   */
  async vesuviusAccess(test: boolean): Promise<VesuviusAccess | null> {
    const token = await this.accessToken();
    if (!token) return { open: false, wave: null, test: false, reason: 'signin' };
    try {
      const r = await fetch(`/api/vesuvius${test ? '?test=1' : ''}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return null;
      const body = (await r.json()) as Partial<VesuviusAccess>;
      return {
        open: body.open === true,
        wave: typeof body.wave === 'number' ? body.wave : null,
        test: body.test === true,
        ...(typeof body.level === 'number' ? { level: body.level } : {}),
        ...(typeof body.maxLevel === 'number' ? { maxLevel: body.maxLevel } : {}),
        ...(body.reason === 'signin' || body.reason === 'unknown' ? { reason: body.reason } : {}),
      };
    } catch {
      return null;
    }
  }

  /**
   * One of the database's functions that keep the progress. Whether there is nothing left to send: saved, or refused for
   * what it is (class 22 or 23, it would be refused again).
   */
  private async keep(what: string, fn: string, args: Record<string, unknown>): Promise<boolean> {
    if (!this.client || !this.session) return false;
    const { error } = await this.client.rpc(fn, args);
    if (error) console.warn(`[account] cannot save ${what}`, error.message);
    return !error || /^2[23]/.test(error.code ?? '');
  }

  /** A checkpoint's build (what a run had as it beat that wave): the account keeps the newer one (waves_progress.builds). */
  async saveWavesBuild(wave: number, build: CheckpointBuild): Promise<boolean> {
    return this.keep('the checkpoint build', 'record_waves_build', { p_wave: wave, p_build: build });
  }

  /**
   * The Workshop reset (resetWorkshop): the account's levels back to zero and its Cores down to `earned`, else the next
   * sign-in would join the old levels back (supabase/migrations/20261129160000_waves_workshop_reset.sql).
   */
  async resetWavesWorkshop(earned: number): Promise<void> {
    if (!this.client || !this.session) return;
    const { error } = await this.client.rpc('reset_waves_workshop', { p_earned: earned });
    if (error) console.warn('[account] cannot reset the Workshop in the account', error.message);
  }

  /** The waves' Cores or Workshop levels changed: the account keeps the most of each (waves_progress). */
  async saveWavesProgress(): Promise<boolean> {
    const p = loadWavesProgress();
    const saved = await this.keep('the waves progress', 'record_waves_progress', { p_earned: p.earned, p_levels: p.levels });
    // The Orb types bought (supabase/migrations/20261206120000_waves_orb_types.sql)
    const types = !p.types.length || (await this.keep('the Orb types', 'record_waves_types', { p_types: p.types }));
    return saved && types;
  }

  /** The Vesuvius's Obsidian, Forge, best time or wins changed: the account keeps the most of each (vesuvius_progress). */
  async saveVesuviusProgress(): Promise<boolean> {
    const p = loadVesuvius();
    return this.keep('the Vesuvius progress', 'record_vesuvius_progress', { p_earned: p.earned, p_levels: p.levels, p_best_time: p.best, p_wins: p.wins, p_runs: p.runs });
  }

  /** The Horde's Essence, Workshop, best or runs changed: the account keeps the most of each (horde_progress). */
  async saveHordeProgress(): Promise<boolean> {
    const p = loadHorde();
    return this.keep('the Horde progress', 'record_horde_progress', { p_earned: p.earned, p_levels: p.levels, p_best_wave: p.bestWave, p_best_level: p.bestLevel, p_runs: p.runs });
  }

  /** A game mode's ranking, its top 50 (for guests too). */
  async ranking(mode: RankingMode): Promise<RankingRow[]> {
    await this.loading?.catch(() => null); // (a saved session on its way: its own row)
    return (await this.rankingRows('leaderboard', { p_mode: mode, p_limit: 50 })).rows;
  }

  /**
   * A ranking's rows from one of the database's functions, and how many are ranked (`total`, 0: unknown). A guest's come
   * over plain HTTP (Supabase's client isn't loaded for them).
   */
  private async rankingRows(fn: string, args: Record<string, unknown>): Promise<{ rows: RankingRow[]; total: number }> {
    const rows = await this.readRpc<RankingRow & { total?: number }>(fn, args);
    return { rows: await this.withFinishes(rows), total: rows[0]?.total ?? 0 };
  }

  private async readRpc<T>(fn: string, args: Record<string, unknown>): Promise<T[]> {
    if (this.client) {
      const { data, error } = await this.client.rpc(fn, args);
      if (error) throw new Error(error.message);
      return data ?? [];
    }
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    // (with the database's reason: "unknown mode", a ranking whose SQL isn't in yet)
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`);
    return (await res.json()) as T[];
  }

  /**
   * The rows with what each Orb is made of (gold, chrome or neon), which the leaderboards don't say: ranking_looks
   * (supabase/migrations/20270101150000_ranking_orbs.sql). Until it is in the database, or when it takes long, the rows as
   * they came. (The player's own Orb comes from this browser: rankingModal.ts.)
   */
  private async withFinishes(rows: RankingRow[]): Promise<RankingRow[]> {
    const tags = rows.filter((r) => r.tag && !r.is_me).map((r) => r.tag);
    if (this.noFinishes || !tags.length) return rows;
    try {
      const late = new Promise<never>((_, no) => setTimeout(() => no(new Error('late')), FINISHES_WAIT));
      const got = await Promise.race([this.readRpc<{ tag: string; finish: string }>('ranking_looks', { p_tags: tags }), late]);
      const of = new Map(got.map((x) => [x.tag, x.finish]));
      return rows.map((r) => (isFinish(of.get(r.tag)) ? { ...r, finish: of.get(r.tag) as Finish } : r));
    } catch (e) {
      if (NO_FUNCTION.test(String(e))) this.noFinishes = true;
      return rows;
    }
  }

  /**
   * The start screen's ranking column: a mode's top `top`, the rows around the player's own and how many are ranked. Until
   * leaderboard_near is in the database (supabase/migrations/20261024140000_leaderboard_near.sql), leaderboard's top
   * and the player's own row.
   */
  async rankingNear(mode: RankingMode, top: number, span = 2): Promise<{ rows: RankingRow[]; total: number }> {
    if (!this.noNearRanking) {
      try {
        return await this.rankingRows('leaderboard_near', { p_mode: mode, p_top: top, p_span: span });
      } catch (e) {
        // Not there: leaderboard from now on; anything else fails as it is
        if (!NO_FUNCTION.test(String(e))) throw e;
        this.noNearRanking = true;
      }
    }
    return this.rankingRows('leaderboard', { p_mode: mode, p_limit: top });
  }

  /**
   * The Waves' ranking by wave (supabase/migrations/20261129150000_leaderboard_wave.sql): who reached wave `wave` the
   * soonest, the top `top` and the player's own row, and how many are ranked.
   */
  rankingWave(wave: number, top: number): Promise<{ rows: RankingRow[]; total: number }> {
    return this.rankingRows('leaderboard_wave', { p_wave: wave, p_top: top, p_span: 0 });
  }

  /**
   * The Ascension's ranking (supabase/migrations/20261220120000_waves_ascension.sql): the highest level checked won at
   * wave 100, then the time; the top `top` and the player's own row, and how many are ranked.
   */
  rankingAscension(top: number): Promise<{ rows: RankingRow[]; total: number }> {
    return this.rankingRows('leaderboard_ascension', { p_top: top, p_span: 0 });
  }

  /** The skins' chest (src/client/chest/rules.ts) to the account, which keeps the most of each, as here. */
  async saveChest(): Promise<boolean> {
    if (this.look === undefined) return false;
    const error = await this.saveLook((look) => {
      const { save, upload } = mergeChest(look.chest);
      return upload ? { ...look, chest: chestForAccount(save) } : null;
    });
    return !error;
  }

  /** The Ascension's pacts and best (src/client/ascension.ts) to the account (waves_ascension). */
  async saveAscension(): Promise<boolean> {
    const a = loadAscension();
    return this.keep('the Ascension', 'record_ascension', { p_pacts: a.pacts, p_best: a.best });
  }

  /** A campaign level won: its time goes to the account (which keeps the better one). */
  async saveCampaign(level: string, seconds: number): Promise<boolean> {
    return this.keep('the campaign', 'record_campaign', { p_level: level, p_seconds: seconds });
  }

  /** A fresh access token for the game server (refreshed first when it is about to expire). */
  async accessToken(): Promise<string | undefined> {
    if (!this.client || !this.session) return undefined;
    try {
      const { data } = await this.client.auth.getSession();
      return data.session?.access_token;
    } catch {
      return undefined;
    }
  }
}

let googleScript: Promise<GoogleId> | null = null;

function loadGoogle(): Promise<GoogleId> {
  googleScript ??= new Promise<GoogleId>((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve(window.google.accounts.id);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('Google script without accounts.id')));
    s.onerror = () => {
      googleScript = null;
      reject(new Error('Google script failed to load'));
    };
    document.head.appendChild(s);
  });
  return googleScript;
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes));
}

async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
