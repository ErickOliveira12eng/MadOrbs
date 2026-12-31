// The Orb between this browser and the account. profiles keeps the one worn (its skin and three colours) and, in `look`, what
// only the browser had: the skins this player painted, the last colours made by hand and the finish (Erick, 31/12/2026: the
// colours kept in the database, changed or the skin's own: a skin that isn't in `paint` is in its own colours).
// (the column is made by supabase/migrations/20270101120000_profile_look.sql: until it runs, only the Orb worn goes up)
import type { SkinColors } from '../client/skins';
import { isFinish, type Finish } from '../sim/finishes';
import { SKINS, adoptOrb, isColors, type Settings } from './settings';

/** profiles.look */
export interface OrbLook {
  paint: Record<string, SkinColors>;
  mine: SkinColors | null;
  finish: 'none' | Finish;
}

/** The account's side: what it has of the Orb, and how to save it. `look`: null, nothing saved yet; undefined, the account can't keep it. */
export interface OrbAccount {
  id: string;
  orb: { name: string | null; skin: string; red: string; green: string; blue: string };
  look: unknown;
  save(now: boolean): void;
}

export const lookOf = (s: Settings): OrbLook => ({ paint: s.paint, mine: s.mine, finish: s.finish });

/** A look as it came from the database: what is right in it. */
export function cleanLook(raw: unknown): OrbLook {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const paint: OrbLook['paint'] = {};
  for (const [skin, colors] of Object.entries((from.paint ?? {}) as object)) if (SKINS.includes(skin) && isColors(colors)) paint[skin] = colors;
  return { paint, mine: isColors(from.mine) ? from.mine : null, finish: isFinish(from.finish) ? from.finish : 'none' };
}

/** The account this browser's Orb was last in step with; a "+" after it: changed here since, not saved there yet. */
const OWNER_KEY = 'madorbs.orbOwner';

function owner(): { id: string; ahead: boolean } {
  try {
    const kept = localStorage.getItem(OWNER_KEY) ?? '';
    return { id: kept.replace('+', ''), ahead: kept.endsWith('+') };
  } catch {
    return { id: '', ahead: false };
  }
}

function setOwner(kept: string): void {
  try {
    localStorage.setItem(OWNER_KEY, kept);
  } catch {
    /* storage unavailable */
  }
}

/** The Orb changed in this browser (signed in or not): newer than its account's until it is saved there. */
export function orbChanged(): void {
  const { id } = owner();
  if (id) setOwner(`${id}+`);
}

/** The account has this browser's Orb. */
export const orbSaved = (id: string): void => setOwner(id);

/**
 * Signed in, once: the account's Orb comes here, or this browser's goes up when it is the newer one (changed with no
 * connection, or the page closed before it was saved) or the account is new.
 */
export function syncOrb(s: Settings, account: OrbAccount): void {
  const here = owner();
  const known = account.look !== undefined;
  if (known && here.id === account.id && here.ahead) return account.save(true);
  let toSave = !account.orb.name;
  if (known) {
    if (here.id && here.id !== account.id) Object.assign(s, cleanLook(null)); // (another account's paints: they stay with it)
    const theirs = account.look === null ? null : cleanLook(account.look);
    if (theirs && here.id === account.id) Object.assign(s, theirs);
    else if (theirs) {
      // A guest's browser: the account's, and what it painted here that the account hasn't
      toSave ||= Object.keys(s.paint).some((skin) => !(skin in theirs.paint));
      s.paint = { ...s.paint, ...theirs.paint };
      s.mine = theirs.mine ?? s.mine;
      s.finish = theirs.finish;
    } else toSave = true;
    setOwner(account.id);
  }
  if (account.orb.name) adoptOrb(s, account.orb);
  if (toSave) account.save(true);
}
