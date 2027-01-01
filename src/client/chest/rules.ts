// The skins' chest (Erick, 31/12/2026: "Gostei da ideia do bau... Nao pode enxer com partida jogada. Tem que ser alguma XP.
// Ou quantidade de inimigos. Ou energia coletada no chao"; 01/01/2027: "pode implementar"): the energy picked up from the
// floor in the Waves fills it. Each one costs more than the one before; open, it draws a material (gold, chrome or neon),
// shows three of the player's Orbs in it and gives the one chosen, for good. The waves give the designs, the chest the
// material, never the same Orb twice in one. Nothing is sold and nothing here changes a fight.
//
// Kept in this browser (madorbs.chest) and, signed in, in the account (profiles.look: src/menu/account.ts saveChest); in the
// desktop program with its save and the Steam Cloud, as every madorbs.* key (desktop/preload.cjs). Its opening is scene.ts,
// loaded only when it opens; its band on the start screen and at a run's end, band.ts.
import { FINISHES, FINISH_WAVES, type Finish } from '../../sim/finishes';

const KEY = 'madorbs.chest';
/** More than anyone ever picks up (the save's numbers are only sane ones). */
const MOST = 100_000_000;

/** The energy each of the first chests costs; from there on, CHEST_STEP more each time. */
export const CHEST_COSTS = [150, 300, 500, 750, 1000];
export const CHEST_STEP = 250;
/** How often each material comes out (of 100); the neon at the latest in every NEON_BY th chest. */
export const CHEST_ODDS: Record<Finish, number> = { gold: 60, chrome: 30, neon: 10 };
export const NEON_BY = 10;
/** How many Orbs it shows, to choose one. */
export const CHEST_SHOWS = 3;
/** What it gives once there is no Orb left to win. */
export const CHEST_CORES = 300;

/** What a chest shows: the material, and the Orbs to choose from. */
export interface ChestDraw {
  finish: Finish;
  skins: string[];
}

export interface ChestSave {
  /** Every energy ever picked up; the chests opened took theirs out of it. */
  energy: number;
  opened: number;
  /** The Orbs won in each material. */
  won: Record<Finish, string[]>;
  /** The next chest's prizes, once drawn (the page closed before the choice shows the same ones); this browser's only. */
  draw: ChestDraw | null;
}

/** The energy of chest `n` (the first is 1). */
export const chestCost = (n: number): number => CHEST_COSTS[n - 1] ?? CHEST_COSTS[CHEST_COSTS.length - 1] + CHEST_STEP * (n - CHEST_COSTS.length);

/** The energy of the first `n` chests together. */
export function chestsCost(n: number): number {
  let sum = 0;
  for (let i = 1; i <= Math.min(n, CHEST_COSTS.length); i++) sum += chestCost(i);
  const more = Math.max(0, n - CHEST_COSTS.length);
  return sum + more * CHEST_COSTS[CHEST_COSTS.length - 1] + (CHEST_STEP * more * (more + 1)) / 2;
}

/** The chest being filled: its number, the energy in it and how much it takes, and how many are ready to open. */
export interface ChestState {
  number: number;
  have: number;
  cost: number;
  ready: number;
}
export function chestState(save: Pick<ChestSave, 'energy' | 'opened'>): ChestState {
  const number = save.opened + 1;
  const have = Math.max(0, save.energy - chestsCost(save.opened));
  let ready = 0;
  for (let left = have - chestCost(number); left >= 0; left -= chestCost(number + ready)) ready++;
  return { number, have, cost: chestCost(number), ready };
}

// ------------------------------------------------------------------ the save

const count = (v: unknown, most: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(most, Math.floor(v))) : 0);
const skinList = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && /^skin\d\d$/.test(s)))] : []);
const none = (): Record<Finish, string[]> => ({ gold: [], chrome: [], neon: [] });

/** A chest's save as it came (this browser's, or the account's): what is right in it. */
export function cleanChest(raw: unknown): ChestSave {
  const from = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const save: ChestSave = { energy: count(from.energy, MOST), opened: count(from.opened, 100_000), won: none(), draw: null };
  const won = (from.won && typeof from.won === 'object' ? from.won : {}) as Record<string, unknown>;
  for (const f of FINISHES) save.won[f] = skinList(won[f]);
  const draw = from.draw as Partial<ChestDraw> | null | undefined;
  if (draw && typeof draw === 'object' && FINISHES.includes(draw.finish!)) {
    const skins = skinList(draw.skins).slice(0, CHEST_SHOWS);
    if (skins.length && !skins.some((s) => save.won[draw.finish!].includes(s))) save.draw = { finish: draw.finish!, skins };
  }
  return save;
}

/** The last save read, and its text (the menu asks at every drawing of the Orb). */
let read: { text: string | null; save: ChestSave } | null = null;

/** This browser's chest. Not to be changed: the functions below do. */
export function loadChest(): Readonly<ChestSave> {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
    if (read?.text !== text) read = { text, save: cleanChest(JSON.parse(text ?? 'null')) };
  } catch {
    /* storage unavailable or corrupt: an empty chest */
    if (read?.text !== text) read = { text, save: cleanChest(null) };
  }
  return read!.save;
}

function store(save: ChestSave): ChestSave {
  const text = JSON.stringify(save);
  read = { text, save };
  try {
    localStorage.setItem(KEY, text);
  } catch {
    /* storage unavailable: nothing kept */
  }
  return save;
}

/** The energy a run picked up (a whole number) goes into the chest. */
export function fillChest(energy: number): void {
  const save = loadChest();
  if (energy > 0) store({ ...save, energy: Math.min(MOST, save.energy + energy) });
}

/** Whether this Orb was won in this material. */
export const chestWon = (finish: Finish, skin: string): boolean => loadChest().won[finish].includes(skin);

// ------------------------------------------------------------------ the draw

/** What is left to win in each material: the player's Orbs (`skins`) not won in it; none in one the waves already give to all of them (`record`). */
export function leftToWin(won: ChestSave['won'], skins: string[], record: number): Record<Finish, string[]> {
  const left = none();
  for (const f of FINISHES) if (record < FINISH_WAVES[f]) left[f] = skins.filter((s) => !won[f].includes(s));
  return left;
}

/** What comes out of the next chest (null: nothing left to win, its Cores). */
export function drawChest(save: Pick<ChestSave, 'opened' | 'won'>, skins: string[], record: number, random: () => number = Math.random): ChestDraw | null {
  const left = leftToWin(save.won, skins, record);
  const open = FINISHES.filter((f) => left[f].length);
  if (!open.length) return null;
  let finish = open[open.length - 1];
  const due = open.includes('neon') && save.won.neon.length < Math.floor((save.opened + 1) / NEON_BY);
  if (due) finish = 'neon';
  else {
    let at = random() * open.reduce((sum, f) => sum + CHEST_ODDS[f], 0);
    for (const f of open) {
      if ((at -= CHEST_ODDS[f]) < 0) {
        finish = f;
        break;
      }
    }
  }
  const from = [...left[finish]];
  const shown: string[] = [];
  while (shown.length < CHEST_SHOWS && from.length) shown.push(...from.splice(Math.floor(random() * from.length), 1));
  return { finish, skins: shown };
}

/** The next chest's prizes: the ones drawn before, or drawn now and kept. Null: nothing left to win. */
export function nextDraw(skins: string[], record: number): ChestDraw | null {
  const save = loadChest();
  // (won in the waves since, or no longer one of the player's: drawn again)
  if (save.draw && save.draw.skins.every((s) => skins.includes(s)) && record < FINISH_WAVES[save.draw.finish]) return save.draw;
  const draw = drawChest(save, skins, record);
  store({ ...save, draw });
  return draw;
}

/** The chest opened and this Orb chosen: won for good. Null: it isn't one of the prizes, or the chest isn't full. */
export function takePrize(skin: string): ChestSave | null {
  const save = loadChest();
  const { draw } = save;
  if (!draw?.skins.includes(skin) || !chestState(save).ready) return null;
  return store({ ...save, opened: save.opened + 1, won: { ...save.won, [draw.finish]: [...save.won[draw.finish], skin] }, draw: null });
}

/** The chest opened with nothing left to win: false when it isn't full (its Cores are the caller's to give). */
export function takeCores(): boolean {
  const save = loadChest();
  if (!chestState(save).ready) return false;
  store({ ...save, opened: save.opened + 1, draw: null });
  return true;
}

// ------------------------------------------------------------------ the account

/** What the account keeps of it. */
export const chestForAccount = ({ energy, opened, won }: ChestSave): Omit<ChestSave, 'draw'> => ({ energy, opened, won });

/**
 * The account's chest and this browser's joined, the most of each (as the Cores: wavesProgress.ts mergeProgress), and kept
 * here. `upload`: the account lacks some of it.
 */
export function mergeChest(raw: unknown): { save: ChestSave; upload: boolean } {
  const here = loadChest();
  const there = cleanChest(raw);
  const won = none();
  let upload = here.energy > there.energy || here.opened > there.opened;
  for (const f of FINISHES) {
    won[f] = [...new Set([...there.won[f], ...here.won[f]])];
    upload ||= won[f].length > there.won[f].length;
  }
  const opened = Math.max(here.opened, there.opened);
  // (a draw is of the chest that was next here)
  const save = store({ energy: Math.max(here.energy, there.energy), opened, won, draw: opened === here.opened ? cleanChest({ won, draw: here.draw }).draw : null });
  return { save, upload };
}
