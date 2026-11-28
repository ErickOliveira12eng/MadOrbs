// The match's rules (28/11/2026, the rewrite's core): what a death is worth and where an Orb comes back. Nothing here
// imports src/sim. Written from what the game does today (tools/test-rules.ts plays both side by side).
//
// A death: killing someone of the other side (or anyone, in deathmatch) is a kill and a point for the killer and his
// team (in deathmatch too, where nobody looks at the teams), and a death for the one killed. Killing oneself costs a kill, a point and a death.
// Killing a teammate, or oneself in a team mode, costs the killer a point and a death, and his team a point in team
// deathmatch (the one killed keeps his count). In capture the flag the points are the captures only: kills and deaths
// are counted, nothing else.
//
// A spawn: the spawn point whose nearest rival (in deathmatch everyone, else the other side) is the farthest away; with
// no rival on the field, any of them.

export type Mode = 'dm' | 'tdm' | 'ctf';

export interface Tally {
  kills: number;
  deaths: number;
  score: number;
}

export interface DeathScore {
  killer: Tally;
  victim: Tally;
  /** The killer's team's points. */
  team: number;
}

/** What a death changes. `self`: the Orb killed itself; `teammate`: the killer is on its side in a team mode. */
export function scoreDeath(mode: Mode, self: boolean, teammate: boolean): DeathScore {
  const points = mode === 'ctf' ? 0 : 1;
  const zero = (): Tally => ({ kills: 0, deaths: 0, score: 0 });
  const out: DeathScore = { killer: zero(), victim: zero(), team: 0 };
  if (teammate) {
    // (oneself in a team mode too: the killer is the victim, counted once)
    out.killer.deaths = 1;
    out.killer.score = -points;
    if (mode === 'tdm') out.team = -1;
  } else if (self) {
    out.killer.deaths = 1;
    out.killer.kills = -points;
    out.killer.score = -points;
  } else {
    out.killer.kills = 1;
    out.killer.score = points;
    out.victim.deaths = 1;
    out.team = points;
  }
  return out;
}

export interface Spot {
  x: number;
  y: number;
}

/** The index of the spawn point to use; `dice` gives a number in 0..1 (only with no rival). */
export function pickSpawn(spawns: readonly Spot[], rivals: readonly Spot[], dice: () => number): number {
  if (spawns.length === 0) return -1;
  if (rivals.length === 0) return Math.floor(dice() * spawns.length);
  let best = 0;
  let far = -1;
  spawns.forEach((s, i) => {
    let near = Infinity;
    for (const r of rivals) near = Math.min(near, (s.x - r.x) ** 2 + (s.y - r.y) ** 2);
    if (near > far) {
      far = near;
      best = i;
    }
  });
  return best;
}
