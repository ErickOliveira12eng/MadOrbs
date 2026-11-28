// The match around the fighting (28/11/2026, the rewrite's core, second part): the flags of capture the flag, which
// side a newcomer joins, when the sides are evened out, and when a match is over. Nothing here imports src/sim: the
// players and the flags come in as plain objects, and what comes out is what happened (the game applies it). Written
// from what the game does today (tools/test-match.ts plays both side by side, with the same dice).
//
// The flags: an Orb of the other side touching a flag takes it (on its pod, or wherever it fell); its own side touching
// it on the ground sends it home; a carrier reaching its own flag's pod, with that flag at home, scores. A flag on its
// pod is touched closer (FLAGS.pod) than one on the ground (FLAGS.ground). Each flag in turn, the players in order, the
// first one that does something is the only one for that flag this tick.
//
// The sides: a newcomer joins the side with fewer players, then the one behind, then either. When one side has two
// players more than the other for MATCH.balanceTime seconds, half the difference changes sides: bots first, then whoever
// played the least, never a flag carrier.
//
// The end: deathmatch ends on time or when someone reaches the score limit (no winner shown); team deathmatch when a
// side reaches the score limit (time up: no winner); capture the flag when a side reaches the captures limit, or on time
// (the side with more captures, or a draw).

export type Side = 0 | 1;

export interface FlagSpot {
  /** 'home' on its pod, 'down' on the ground, or the id of the player carrying it. */
  state: 'home' | 'down' | number;
  x: number;
  y: number;
}

export interface Runner {
  id: number;
  side: number;
  alive: boolean;
  x: number;
  y: number;
}

export interface FlagMove {
  flag: Side;
  kind: 'took' | 'returned' | 'captured';
  player: number;
}

export const FLAGS = {
  /** How close to touch a flag on its pod, and one on the ground. */
  pod: 0.25,
  ground: 0.5,
};

/** Flag i is side i's own. Changes `flags` (the pods: where a flag goes home) and says what happened, in order. */
export function touchFlags(flags: [FlagSpot, FlagSpot], pods: readonly [{ x: number; y: number }, { x: number; y: number }], runners: readonly Runner[]): FlagMove[] {
  const out: FlagMove[] = [];
  for (const i of [0, 1] as const) {
    const flag = flags[i];
    if (flag.state !== 'home' && flag.state !== 'down') continue;
    const at = flag.state === 'home' ? pods[i] : flag;
    const reach = flag.state === 'home' ? FLAGS.pod : FLAGS.ground;
    const other = flags[1 - i];
    for (const p of runners) {
      if (!p.alive || (p.x - at.x) ** 2 + (p.y - at.y) ** 2 > reach * reach) continue;
      if (p.side === 1 - i) {
        flag.state = p.id;
        out.push({ flag: i, kind: 'took', player: p.id });
        break;
      }
      if (p.side === i && flag.state === 'down') {
        Object.assign(flag, { state: 'home', x: pods[i].x, y: pods[i].y });
        out.push({ flag: i, kind: 'returned', player: p.id });
        break;
      }
      if (p.side === i && other.state === p.id) {
        Object.assign(other, { state: 'home', x: pods[1 - i].x, y: pods[1 - i].y });
        out.push({ flag: (1 - i) as Side, kind: 'captured', player: p.id });
        break;
      }
    }
  }
  return out;
}

/** The side a newcomer joins (the counts and the points of each side, blue first); `dice` in 0..1, only on a tie. */
export function pickSide(blue: number, red: number, bluePoints: number, redPoints: number, dice: () => number): Side {
  if (red !== blue) return red > blue ? 0 : 1;
  if (bluePoints !== redPoints) return bluePoints < redPoints ? 0 : 1;
  return dice() < 0.5 ? 0 : 1;
}

export interface Member {
  id: number;
  side: number;
  bot: boolean;
  /** Seconds played in this match. */
  played: number;
  carrying: boolean;
}

export const MATCH = {
  /** How long the sides may stay uneven (a difference of two or more) before players are moved. */
  balanceTime: 4,
};

/** One tick of the evening out: the clock (0: the sides are even, or it just ran out) and who changes sides. */
export function balanceSides(members: readonly Member[], clock: number, dt: number, wait = MATCH.balanceTime): { clock: number; move: number[]; to: Side } {
  const blue = members.filter((m) => m.side === 0);
  const red = members.filter((m) => m.side === 1);
  const none = (c: number): { clock: number; move: number[]; to: Side } => ({ clock: c, move: [], to: 0 });
  if (Math.abs(blue.length - red.length) <= 1) return none(0);
  if (clock === 0) return none(wait);
  if (clock - dt > 0) return none(clock - dt);
  const [big, to]: [Member[], Side] = blue.length > red.length ? [blue, 1] : [red, 0];
  const count = Math.floor(Math.abs(blue.length - red.length) / 2);
  const move = big
    .filter((m) => !m.carrying)
    .sort((a, b) => Number(b.bot) - Number(a.bot) || a.played - b.played)
    .slice(0, count)
    .map((m) => m.id);
  return { clock: 0, move, to };
}

export type Mode = 'dm' | 'tdm' | 'ctf';
export type Outcome = 'playing' | 'blue' | 'red' | 'draw' | 'over';

export interface Standing {
  timeUp: boolean;
  /** The best player's points (deathmatch). */
  top: number;
  /** The sides' points (team deathmatch) and captures (capture the flag). */
  bluePoints: number;
  redPoints: number;
  blueCaptures: number;
  redCaptures: number;
  /** 0: none. */
  scoreLimit: number;
  captureLimit: number;
}

/** Whether the match is over, and how. */
export function matchOutcome(mode: Mode, s: Standing): Outcome {
  const reached = (blue: number, red: number, limit: number): Outcome => {
    if (limit <= 0) return 'playing';
    if (blue === red && red >= limit) return 'draw';
    if (blue >= limit) return 'blue';
    if (red >= limit) return 'red';
    return 'playing';
  };
  if (mode === 'dm') return s.timeUp || (s.scoreLimit > 0 && s.top >= s.scoreLimit) ? 'over' : 'playing';
  if (mode === 'tdm') return s.timeUp ? 'over' : reached(s.bluePoints, s.redPoints, s.scoreLimit);
  if (s.timeUp) return s.blueCaptures === s.redCaptures ? 'draw' : s.blueCaptures > s.redCaptures ? 'blue' : 'red';
  return reached(s.blueCaptures, s.redCaptures, s.captureLimit);
}

// The clock: the match's time left and the round's count down to 0 (and stay there); a match that is over waits
// `wait` seconds on its end screen, then the map changes (the next one, or the same, everything back to the start).

export interface Clock {
  /** Seconds left in the match and in the round (0: up, or no limit). */
  matchLeft: number;
  roundLeft: number;
  /** Seconds until the map changes, once the match is over (0: not yet over, or already changed). */
  changeIn: number;
}

/** A match starting: its time, no change waiting. */
export function freshClock(matchTime: number, roundTime: number): Clock {
  return { matchLeft: matchTime, roundLeft: roundTime, changeIn: 0 };
}

/** One tick of the end screen's wait: true when it runs out (time to change the map: do it before counting down). */
export function waitOut(c: Clock, dt: number): boolean {
  if (c.changeIn <= 0) return false;
  c.changeIn -= dt;
  if (c.changeIn > 0) return false;
  c.changeIn = 0;
  return true;
}

/** One tick of the match's and the round's time. */
export function countDown(c: Clock, dt: number): void {
  c.matchLeft = Math.max(0, c.matchLeft - dt);
  c.roundLeft = Math.max(0, c.roundLeft - dt);
}

/** The match's time is up (only where there is a limit). */
export function timeUp(c: Clock, matchTime: number): boolean {
  return matchTime > 0 && c.matchLeft === 0;
}
