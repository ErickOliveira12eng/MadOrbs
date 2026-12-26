// The waves runs told to the game server (src/server/wavesRuns.ts: the admin page's "Ondas" screen; ClientGame calls it): when one starts
// (with the session, so the server knows the account) and when it ends. With the statistics allowed (the cookie
// banner, public/consent.js), a random identifier of this browser goes with it (madorbs.visitor) to count the guests
// who come back; without, the run is counted but tied to nobody. Since 26/10/2026 also when
// each wave starts: the server checks the end against those times before the record counts (src/server/wavesCheck.ts),
// and it alone writes the account's record.
// Since 26/12/2026 (Erick: friends' honest runs were refused) a lost connection no longer loses the run: the start is
// sent until the server has it, and the end is kept here (OUTBOX) until the server answers it wrote it, sent again as the
// game opens or the connection comes back. While a run goes on, its end so far is kept too, for a crash or the
// program closed on it.
import { lang } from '../i18n';
import { DEMO } from './demo';
import { desktop } from './desktop';
import { API, ITCH, SOURCE } from './itch';
import { steamSession, steamToken } from './steam';

export type WavesRunReport =
  | {
      phase: 'start';
      id: string;
      startWave: number;
      weapon: number;
      power: number;
      levels: Record<string, number>;
      /** The Orb type worn (src/sim/orbTypes.ts; 'default' with none) */
      type?: string;
      /** The Ascension's level (src/client/ascension.ts; 0 without) */
      heat?: number;
    }
  | { phase: 'wave'; id: string; wave: number }
  /** A card taken (the admin page's card table): WavesRun's CardPick. */
  | { phase: 'card'; id: string; wave: number; kind: string; offered: string[]; picked: string; level: number; up: number }
  | {
      phase: 'end';
      id: string;
      wave: number;
      /** The record's wave, by this version's bosses (recordWave): the server never recounts it with its own */
      record: number;
      kills: number;
      seconds: number;
      cores: number;
      bosses: number;
      cards: { id: string; level: number }[];
      /** 'finished': the demo's last boss down (the admin page's Demo screen, 10/12/2026) */
      result: 'died' | 'quit' | 'closed' | 'finished';
      /** The wave of each of the player's deaths, in order (the Demo screen's difficulty curve) */
      deaths?: number[];
      best: boolean;
      test: boolean;
      fps: number;
      /** The ranking's time to the wave and the checkpoints' times (WavesEnd), null and {} when unknown */
      time: number | null;
      splits: Record<number, number>;
    };

const VISITOR_KEY = 'madorbs.visitor';

/** This browser's random identifier, made the first time (null when the statistics are refused) */
export function visitor(): string | null {
  const consent = (window as unknown as { madorbsConsent?: { allows: (k: string) => boolean } }).madorbsConsent;
  // (itch.io's build: an id for this visit only, its storage being a memory one)
  if (!ITCH && !consent?.allows('analytics')) return null;
  try {
    let v = localStorage.getItem(VISITOR_KEY);
    if (!v || !/^[a-z0-9]{8,32}$/.test(v)) {
      v = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('');
      localStorage.setItem(VISITOR_KEY, v);
    }
    return v;
  } catch {
    return null;
  }
}

/** A run's id (crypto.randomUUID only exists on https and localhost: elsewhere, made by hand) */
export function newRunId(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const h = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type EndReport = Extract<WavesRunReport, { phase: 'end' }>;
/** The answer: 'done' (written, or not worth sending again), 'again' (no connection, the server or the database away). */
async function post(report: WavesRunReport, token?: string, keep = false): Promise<'done' | 'again'> {
  try {
    const r = await fetch(`${API}/api/waves/run`, {
      method: 'POST',
      keepalive: true,
      // (the desktop program's player, by Steam: src/client/steam.ts)
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(steamToken() ? { 'x-steam': steamToken()! } : {}) },
      body: JSON.stringify({ ...report, visitor: visitor(), lang: lang(), source: SOURCE, ...(DEMO ? { demo: true } : {}), ...(keep ? { keep: true } : {}) }),
    });
    return r.ok || (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) ? 'done' : 'again';
  } catch {
    return 'again';
  }
}

const wait = (s: number) => new Promise<void>((done) => setTimeout(done, s * 1000));

/** The runs whose start the server has not got yet: without it nothing else of the run counts. */
const starting = new Map<string, Promise<void>>();
/** The run going on (its id): its start is tried again only while it lasts. */
let current = '';

/** Sends a report; `token`: the session (the start of a run signed in). keepalive: it still goes as the tab closes. */
export function reportWavesRun(report: Exclude<WavesRunReport, EndReport>, token?: string): void {
  if (report.phase !== 'start') return void post(report);
  current = report.id;
  const go = async () => {
    // (Steam's sign-in still on its way: a moment, else the run goes under this browser's identifier)
    if (desktop && !steamToken()) await Promise.race([steamSession().catch(() => null), wait(5)]);
    for (let k = 0; current === report.id; k++) {
      if ((await post(report, token)) === 'done') return;
      await wait(Math.min(60, 5 * 2 ** k));
    }
  };
  const going = go().finally(() => starting.delete(report.id));
  starting.set(report.id, going);
}

// ---------------------------------------------------------------- the ends the server has not got yet

const OUTBOX = 'madorbs.wavesOutbox';
/** At most so many kept, and for so long (ms). */
const MOST = 20;
const OLDEST = 14 * 86400_000;
/** `live`: the run still going on (its end so far). */
type Kept = Record<string, { at: number; live: boolean; end: EndReport }>;

function outbox(): Kept {
  try {
    const v = JSON.parse(localStorage.getItem(OUTBOX) ?? '{}') as Kept;
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}
function save(kept: Kept): void {
  try {
    const rows = Object.entries(kept)
      .filter(([, k]) => !!k?.end && Date.now() - k.at < OLDEST)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MOST);
    if (rows.length) localStorage.setItem(OUTBOX, JSON.stringify(Object.fromEntries(rows)));
    else localStorage.removeItem(OUTBOX);
  } catch {
    // (no storage: sent once, as before)
  }
}

/** The name of the lock a page holds while it plays run `id`: another tab leaves that one alone. */
const lockName = (id: string) => `madorbs.run.${id}`;
let unlock: (() => void) | null = null;
function lock(id: string): void {
  unlock?.();
  unlock = null;
  void navigator.locks?.request(lockName(id), () => new Promise<void>((done) => (unlock = done))).catch(() => {});
}

/** The run's end so far, kept in case the program closes on it (each wave). */
export function keepWavesRun(end: EndReport): void {
  if (!unlock) lock(end.id);
  save({ ...outbox(), [end.id]: { at: Date.now(), live: true, end } });
}

/** The run's end: kept, and sent until the server has it. */
export function endWavesRun(end: EndReport): void {
  save({ ...outbox(), [end.id]: { at: Date.now(), live: false, end } });
  unlock?.();
  unlock = null;
  const start = starting.get(end.id);
  if (current === end.id) current = '';
  // (the start still on its way: the end after it)
  if (start) void start.then(() => sendKept());
  else void sendKept();
}

let sending: Promise<void> | null = null;
/** Sends the ends kept, one by one; what still fails stays for the next time. */
export function sendKept(): Promise<void> {
  sending ??= (async () => {
    for (const pause of [0, 5, 30, 120]) {
      if (pause) await wait(pause);
      const locks = navigator.locks ? new Set((await navigator.locks.query().catch(() => null))?.held?.map((l) => l.name) ?? []) : null;
      let left = false;
      for (const [id, k] of Object.entries(outbox())) {
        // (a run being played, here or in another tab)
        if (k.live && (id === current || !locks || locks.has(lockName(id)))) continue;
        if ((await post(k.end, undefined, true)) === 'again') {
          left = true;
          continue;
        }
        const now = outbox();
        delete now[id];
        save(now);
      }
      if (!left) return;
    }
  })().finally(() => (sending = null));
  return sending;
}

/** As the game opens: the ends of last time, and again whenever the connection comes back. */
export function watchOutbox(): void {
  window.addEventListener('online', () => void sendKept());
  if (!Object.keys(outbox()).length) return;
  void (desktop ? Promise.race([steamSession().catch(() => null), wait(10)]) : Promise.resolve()).then(() => sendKept());
}
