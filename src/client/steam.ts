// Steam, for the desktop program (28/11/2026): what the game asks of Mad Orbs' Steam helper (steam-helper/, its own
// program under the MIT license: the only one that loads Steam's SDK), through the program's bridge (desktop/main.cjs
// starts the helper and passes the messages on). Without the program, without Steam open or without the helper, every
// call here does nothing: the game plays the same.
import { DEMO } from './demo';
import { desktopApi } from './desktop';

export interface SteamStatus {
  ready: boolean;
  /** The player's SteamID64. */
  steamId?: string;
  /** The player's Steam name. */
  name?: string;
  /** The language the player chose for the game on Steam ("brazilian", "english"...). */
  lang?: string;
  deck?: boolean;
  /** Why Steam isn't there (closed, the game not owned...). */
  reason?: string;
}

let status: Promise<SteamStatus> | null = null;

function call<T>(op: string, args?: Record<string, unknown>): Promise<T> {
  const steam = desktopApi?.steam;
  if (!steam) return Promise.reject(new Error('no desktop'));
  return steam(op, args) as Promise<T>;
}

/** Whether Steam is there, and who plays (asked once a visit). */
export function steamStatus(): Promise<SteamStatus> {
  status ??= call<SteamStatus>('status').catch((e: Error) => ({ ready: false, reason: e.message }));
  return status;
}

const unlocked = new Set<string>();

/** Unlocks a Steam achievement (its API name in Steamworks); once a visit, nothing without Steam. */
export function steamAchieve(name: string): void {
  // (the demo has no achievements: they are the full game's)
  if (DEMO || unlocked.has(name) || !desktopApi?.steam) return;
  unlocked.add(name);
  void steamStatus().then((s) => {
    if (s.ready) call('achieve', { name }).catch((e: Error) => console.warn('[steam] achievement', name, e.message));
  });
}

/** The rich presence that Steam shows to the player's friends (the tokens in steam/rich-presence.vdf). */
export function steamPresence(values: Record<string, string | number | null>): void {
  if (DEMO || !desktopApi?.steam) return;
  void steamStatus().then((s) => {
    if (!s.ready) return;
    for (const [key, value] of Object.entries(values)) call('presence', { key, value: value == null ? null : String(value) }).catch(() => {});
  });
}

/** A ticket for our server to learn who plays (Steam's Web API checks it), or null without Steam. */
export async function steamTicket(): Promise<string | null> {
  const s = await steamStatus();
  if (!s.ready) return null;
  return call<string>('ticket').catch(() => null);
}

// ---------------------------------------------------------------- the session with our server

let session: Promise<string | null> | null = null;
let token: string | null = null;

/**
 * The player signed in on our server by Steam (src/server/steam.ts): the helper's ticket checked there; the token goes
 * with the Waves' reports (their checked runs go to Steam's leaderboard; the demo's only name the player on the admin
 * page) and the ranking's reads. Null without Steam.
 */
export function steamSession(): Promise<string | null> {
  session ??= (async () => {
    const ticket = await steamTicket();
    if (!ticket) return null;
    try {
      const r = await fetch('/api/steam/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket, demo: DEMO }) });
      if (!r.ok) {
        console.warn('[steam] session:', r.status);
        return null;
      }
      token = ((await r.json()) as { token?: string }).token ?? null;
      return token;
    } catch (e) {
      console.warn('[steam] session:', (e as Error).message);
      return null;
    }
  })();
  // (a refusal is asked again next time: the server may have been away)
  void session.then((t) => {
    if (!t) session = null;
  });
  return session;
}

/** The session's token now (null before steamSession() answered, or without Steam). */
export const steamToken = (): string | null => token;

// ---------------------------------------------------------------- the Orb worn, for the ranking

/** The Orb is told once its player has stopped changing it for this long (ms). */
const ORB_MS = 2500;
let orbTimer = 0;
/** The Orb as our server has it, by this visit's telling. */
let orbTold = '';

/**
 * The Orb the player wears (its skin, colours and what it is made of), told to our server for the ranking's rows
 * (src/server/steamOrbs.ts): as the game opens and at each change. Nothing without Steam.
 */
export function steamOrb(orb: { skin: string; red: string; green: string; blue: string; finish: string }): void {
  if (!desktopApi?.steam) return;
  const body = JSON.stringify(orb);
  window.clearTimeout(orbTimer);
  orbTimer = window.setTimeout(async () => {
    if (body === orbTold || !(await steamSession())) return;
    const r = await fetch('/api/steam/orb', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-steam': token! }, body }).catch(() => null);
    if (r?.ok) orbTold = body;
  }, ORB_MS);
}
