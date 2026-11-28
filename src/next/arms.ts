// The second weapons (28/11/2026, the rewrite: the game's part): the knife, the instant shield and the nuke bot (a little
// robot that rolls out, turns to the nearest rival it can see and blows up). Nothing here imports src/sim. Written from
// what the game does today (tools/test-arms.ts plays matches with this part and without it, everything else the same).
//
// The knife cuts everyone around the Orb (ARMS.knife.reach), the same damage near or far, never the Orb itself. The
// shield makes the Orb take half the damage for ARMS.shield.seconds. The nuke bot stays where it was put (nothing in
// the game pushes it: the original's had a speed and a friction that nothing ever used); it turns to the nearest rival
// within ARMS.bot.sight it can see from its gun (a little to its side); it beeps every ARMS.bot.beepEvery ticks and
// blows up after the rules' seconds.

export type Second = 'knife' | 'shield' | 'nuke' | 'minibot';

export const ARMS = {
  knife: { reach: 1 },
  shield: { seconds: 2 },
  bot: { sight: 6, gunSide: 0.1, beepEvery: 45, ticksPerSecond: 30 },
};

/** What the second weapon does when used. */
export function useSecond(kind: Second): { do: 'cut'; reach: number } | { do: 'shield'; seconds: number } | { do: 'bot' } | { do: 'none' } {
  if (kind === 'knife') return { do: 'cut', reach: ARMS.knife.reach };
  if (kind === 'shield') return { do: 'shield', seconds: ARMS.shield.seconds };
  if (kind === 'nuke') return { do: 'bot' };
  return { do: 'none' };
}

/**
 * The rival the bot turns to (by index, -1: none): the nearest within sight that its gun sees. `clear(from, to)`: no
 * wall between the two points.
 */
export function botTarget(
  bot: { x: number; y: number; z: number },
  rivals: readonly { x: number; y: number; z: number }[],
  clear: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => boolean,
): number {
  let best = -1;
  let bestD = Infinity;
  const sight = ARMS.bot.sight ** 2;
  rivals.forEach((r, i) => {
    const d = (bot.x - r.x) ** 2 + (bot.y - r.y) ** 2 + (bot.z - r.z) ** 2;
    if (!(d < sight && d < bestD)) return;
    // Its gun sits a little to the right of where it looks (the look turned a quarter round, then this long)
    const len = Math.sqrt((r.x - bot.x) ** 2 + (r.y - bot.y) ** 2 + (r.z - bot.z) ** 2);
    const [ux, uy, uz] = [(r.x - bot.x) / len, (r.y - bot.y) / len, (r.z - bot.z) / len];
    const k = ARMS.bot.gunSide / Math.sqrt(uy * uy + ux * ux + uz * uz);
    const gun = { x: bot.x + uy * k, y: bot.y - ux * k, z: bot.z + uz * k };
    if (clear(gun, r)) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** The bot's count, one a tick from when it rolled out: a beep now, and whether it blows up now. */
export function botTick(ticks: number, seconds: number): { beep: boolean; boom: boolean } {
  return { beep: ticks % ARMS.bot.beepEvery === 0, boom: ticks >= ARMS.bot.ticksPerSecond * seconds };
}
