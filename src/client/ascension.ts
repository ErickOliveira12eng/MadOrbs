// The Ascension (Erick, 20/12/2026: a screen that opens past wave 100, not the Vesuvius; he chose it among three, "como o
// Calor do Hades ou as apostas do Balatro"): before a run of the Waves the player takes on pacts, each making it harder,
// some with ranks; their sum is the Ascension level, more Cores for the run and, won (wave 100's Core down), the level
// kept as the best one beaten. "Uma dificuldade pode ser não ter vida. Morreu, morreu."
//
// Only the full game's Waves (never the demo, the Horde, the tutorial), open once the record reached wave 100 (FINAL.wave:
// its Core down). The effects are read by WavesRun (ctx.ascension) and ClientGame.startWaves (the one life).
import { DEMO } from './demo';
import { FINAL, loadWavesRecord } from './waves';
import { ASCEND_CORES } from './wavesProgress';

export type PactId = 'oneLife' | 'tough' | 'fierce' | 'swift' | 'crowd' | 'foes' | 'noHeal' | 'tyrant' | 'scarce';

export interface PactDef {
  id: PactId;
  /** The Ascension levels each rank adds up to (the first rank's, the second's...). */
  heat: readonly number[];
  /** Its picture (src/menu/icons.ts). */
  icon: string;
}

/** In the order they show. */
export const PACTS: readonly PactDef[] = [
  { id: 'oneLife', heat: [5], icon: 'skull' },
  { id: 'tough', heat: [1, 2, 3], icon: 'shield' },
  { id: 'fierce', heat: [1, 2, 3], icon: 'swords' },
  { id: 'swift', heat: [1, 2], icon: 'zap' },
  { id: 'crowd', heat: [2, 4], icon: 'users' },
  { id: 'foes', heat: [2, 4], icon: 'bot' },
  { id: 'tyrant', heat: [1, 2], icon: 'trophy' },
  { id: 'noHeal', heat: [3], icon: 'medkit' },
  { id: 'scarce', heat: [2], icon: 'sparkles' },
];

/** What each rank does (the texts use the same numbers: `asc.<id>.desc` with {n}). */
export const ASCEND = {
  /** The enemies' life times 1 + this a rank; their damage; their speed; how many come. */
  tough: 0.25,
  fierce: 0.15,
  swift: 0.1,
  crowd: 0.2,
  /** The special enemies (src/client/wavesFoes.ts) as if this many waves later, a rank: sooner, more and stronger. */
  foes: 20,
  /** The bosses' life times 1 + this a rank (on top of `tough`). */
  tyrant: 0.5,
  /** The energy on the floor times this (fewer levels, fewer cards). */
  scarce: 0.6,
  /** The run's Cores times 1 + this an Ascension level (wavesProgress.ts ASCEND_CORES). */
  cores: ASCEND_CORES,
} as const;

/** The pacts taken: each one's rank (0: not taken). */
export type Pacts = Partial<Record<PactId, number>>;

export interface AscensionSave {
  pacts: Pacts;
  /** The highest Ascension level with which wave 100's Core fell (0: none yet). */
  best: number;
}

const KEY = 'madorbs.ascension';

export function loadAscension(): AscensionSave {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AscensionSave> | null;
    const pacts: Pacts = {};
    for (const p of PACTS) {
      const r = Math.floor(Number(raw?.pacts?.[p.id] ?? 0));
      if (r > 0) pacts[p.id] = Math.min(p.heat.length, r);
    }
    return { pacts, best: Math.max(0, Math.floor(Number(raw?.best ?? 0)) || 0) };
  } catch {
    return { pacts: {}, best: 0 };
  }
}

export function saveAscension(save: AscensionSave): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* (a private window: for this visit only) */
  }
  // (the account keeps them too: src/menu/account.ts saveAscension)
  try {
    window.dispatchEvent(new Event('madorbs:ascension'));
  } catch {
    /* (no window: the tests) */
  }
}

/**
 * Signing in: the account's row (waves_ascension) and this browser's joined. The pacts: this browser's when it has any,
 * else the account's; the best: the most of the two (and the server's checked one). `upload`: the account lacks some.
 */
export function mergeAscension(row: { pacts: unknown; best: number; checked_heat?: number } | null): { upload: boolean } {
  const local = loadAscension();
  if (!row) return { upload: heatOf(local.pacts) > 0 || local.best > 0 };
  const theirs: Pacts = {};
  if (row.pacts && typeof row.pacts === 'object') {
    for (const p of PACTS) {
      const r = Math.floor(Number((row.pacts as Record<string, unknown>)[p.id] ?? 0));
      if (r > 0) theirs[p.id] = Math.min(p.heat.length, r);
    }
  }
  const pacts = heatOf(local.pacts) > 0 ? local.pacts : theirs;
  const best = Math.max(local.best, Number(row.best) || 0, Number(row.checked_heat) || 0);
  try {
    localStorage.setItem(KEY, JSON.stringify({ pacts, best }));
  } catch {
    /* private window */
  }
  return { upload: best > (Number(row.best) || 0) || JSON.stringify(pacts) !== JSON.stringify(theirs) };
}

/** The Ascension level of `pacts`: each pact's rank's heat, summed. */
export function heatOf(pacts: Pacts): number {
  let h = 0;
  for (const p of PACTS) {
    const r = pacts[p.id] ?? 0;
    if (r > 0) h += p.heat[Math.min(r, p.heat.length) - 1];
  }
  return h;
}

/** The most there is (every pact at its top rank). */
export const MAX_HEAT = PACTS.reduce((s, p) => s + p.heat[p.heat.length - 1], 0);

/** Whether the screen is open: the full game, the record past wave 100's Core; or the testers' unlock. */
export function ascensionOpen(record: number, testUnlock = false): boolean {
  if (DEMO) return false;
  return testUnlock || record >= FINAL.wave;
}

/** The run's pacts as WavesRun reads them (none outside the Ascension). */
export interface Ascension {
  heat: number;
  rank(id: PactId): number;
  /** The enemies' life, damage, speed and number; the bosses' life; the energy; the special enemies' waves ahead. */
  life: number;
  hit: number;
  speed: number;
  crowd: number;
  bossLife: number;
  energy: number;
  foesAhead: number;
  oneLife: boolean;
  noHeal: boolean;
  /** The Cores times this. */
  cores: number;
}

export function ascension(pacts: Pacts): Ascension {
  const r = (id: PactId) => pacts[id] ?? 0;
  const heat = heatOf(pacts);
  return {
    heat,
    rank: r,
    life: 1 + ASCEND.tough * r('tough'),
    hit: 1 + ASCEND.fierce * r('fierce'),
    speed: 1 + ASCEND.swift * r('swift'),
    crowd: 1 + ASCEND.crowd * r('crowd'),
    bossLife: 1 + ASCEND.tyrant * r('tyrant'),
    energy: r('scarce') ? ASCEND.scarce : 1,
    foesAhead: ASCEND.foes * r('foes'),
    oneLife: r('oneLife') > 0,
    noHeal: r('noHeal') > 0,
    cores: 1 + ASCEND.cores * heat,
  };
}

/** wave 100's Core down with `heat`: the best one beaten, if it beat it. Whether it did. */
export function ascensionWon(heat: number): boolean {
  const save = loadAscension();
  if (heat <= save.best) return false;
  saveAscension({ ...save, best: heat });
  return true;
}

/** The pacts for the next run of the Waves: the saved ones, when the screen is open and any is taken. */
export function runAscension(testUnlock = false): Ascension | undefined {
  if (!ascensionOpen(loadWavesRecord()?.wave ?? 0, testUnlock)) return undefined;
  const { pacts } = loadAscension();
  return heatOf(pacts) > 0 ? ascension(pacts) : undefined;
}
