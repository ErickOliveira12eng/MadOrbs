// The testers' "new simulation" (27/11/2026): the rewrite of the movement, the walls, the guns and the explosives,
// played in the real game's offline modes before it replaces this code. It is not in this page: the server hands it to
// the testers' accounts only (/api/next-sim.js, behind their session), and the game uses it through src/sim/hooks.ts.
import type { NextSim } from '../sim/hooks';
import { GameMap } from '../sim/map';

let cached: Promise<NextSim | null> | null = null;

/** The new simulation, read once a visit; null if the server says no (not a tester's account, offline...). */
export function loadNextSim(token: string): Promise<NextSim | null> {
  cached ??= (async () => {
    try {
      const r = await fetch('/api/next-sim.js', { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
      if (!r.ok) return null;
      const url = URL.createObjectURL(new Blob([await r.text()], { type: 'text/javascript' }));
      const mod = (await import(/* @vite-ignore */ url)) as { default: NextSim };
      URL.revokeObjectURL(url);
      return mod.default;
    } catch (e) {
      console.warn('[next-sim]', e);
      return null;
    }
  })();
  const got = cached;
  // (a refusal is asked again next time: the session may have been a stale one)
  void got.then((sim) => {
    if (!sim && cached === got) cached = null;
  });
  return got;
}

/** The maps redone in Mad Orbs' own format (tools/make-waves-level.ts): the game's map name -> our file on the server. */
const NEXT_LEVELS: Readonly<Record<string, string>> = { 'CTF-Invaders': 'waves' };

/**
 * The map `name` from our own file (the testers' accounts, the server's /api/next-levels/), read by the new simulation's
 * reader (src/next/level.ts); null when there is none (the game then loads its .bvm).
 */
export async function loadNextLevel(name: string, token: string, sim: NextSim): Promise<GameMap | null> {
  const file = NEXT_LEVELS[name];
  if (!file || !sim.level) return null;
  try {
    const r = await fetch(`/api/next-levels/${file}.mol`, { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });
    if (!r.ok) return null;
    return GameMap.fromLevel(sim.level.read(new Uint8Array(await r.arrayBuffer())), name);
  } catch (e) {
    console.warn('[next-level]', name, e);
    return null;
  }
}
