// The testers' "new simulation" (27/11/2026): the rewrite of the movement, the walls, the guns and the explosives,
// played in the real game's offline modes before it replaces this code. It is not in this page: the server hands it to
// the testers' accounts only (/api/next-sim.js, behind their session), and the game uses it through src/sim/hooks.ts.
import type { NextSim } from '../sim/hooks';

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
