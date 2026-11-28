// An Orb's tick around its moving and shooting (28/11/2026, the rewrite: the game's part): its clocks, coming back to
// life, and the keys that throw a grenade or a molotov or use the second weapon. Nothing here imports src/sim. Written
// from what the game does today (tools/test-turn.ts plays matches with this part and without it, everything else the
// same).
//
// Clocks: the spawn's protection and immunity, the waits after a throw and after the second weapon, the gun's flash and
// its frames, the red of a hit on one's own screen (a quarter as fast), all run down to 0; the shot's shake on the
// camera shrinks by its length a second. Coming back: a dead Orb on a side waits its time, then comes back on its own
// (when the rules say so) or at its next click; it asks once. The keys: the second weapon when nothing is waiting, then
// a grenade (not while the second weapon waits), then a molotov (when the rules have them), each only with some left.

export interface Clocks {
  protection: number;
  immune: number;
  /** The waits after a throw and after the second weapon. */
  throwWait: number;
  meleeWait: number;
  /** The gun shown firing (seconds), and its frames. */
  flash: number;
  flashFrames: number;
  /** The red of a hit on one's own screen. */
  hurt: number;
  /** The camera's shake from one's own shot. */
  shake: { x: number; y: number; z: number };
}

export const TURN = {
  /** The red of a hit fades this times as fast as a second. */
  hurtFade: 0.25,
};

/** One tick of an Orb's clocks (changes them). */
export function tickClocks(c: Clocks, dt: number): void {
  const down = (v: number, by = dt): number => Math.max(0, v - by);
  const len = Math.sqrt(c.shake.x * c.shake.x + c.shake.y * c.shake.y + c.shake.z * c.shake.z);
  if (len > 0) {
    const to = Math.max(0, len - dt);
    c.shake.x = (c.shake.x / len) * to;
    c.shake.y = (c.shake.y / len) * to;
    c.shake.z = (c.shake.z / len) * to;
  }
  c.protection = down(c.protection);
  c.immune = down(c.immune);
  if (c.flashFrames > 0) c.flashFrames--;
  c.hurt = down(c.hurt, dt * TURN.hurtFade);
  c.flash = down(c.flash);
  c.throwWait = down(c.throwWait);
  c.meleeWait = down(c.meleeWait);
}

export interface Coming {
  /** Seconds before it may come back. */
  wait: number;
  asked: boolean;
}

/** One tick of a dead Orb on a side: true when it asks to come back now. */
export function comeBack(c: Coming, dt: number, onItsOwn: boolean, clicked: boolean): boolean {
  if (c.wait < 0) return false;
  c.wait -= dt;
  if (c.wait > 0) return false;
  c.wait = 0;
  if ((onItsOwn || clicked) && !c.asked) {
    c.asked = true;
    return true;
  }
  return false;
}

export interface Hands {
  /** The keys pressed this tick. */
  melee: boolean;
  grenade: boolean;
  molotov: boolean;
  throwWait: number;
  meleeWait: number;
  grenades: number;
  molotovs: number;
  /** Has a gun in hand, and a second weapon; a minibot out (its keys are its own). */
  armed: boolean;
  second: boolean;
  minibot: boolean;
  /** The rules allow the second weapon, and molotovs. */
  secondOn: boolean;
  molotovOn: boolean;
}

/** What the keys do this tick, in order; the waits each one starts are the game's (it says, by `wait`). */
export function useHands(h: Hands, wait: { melee: number; grenade: number; molotov: number }): ('melee' | 'grenade' | 'molotov')[] {
  const out: ('melee' | 'grenade' | 'molotov')[] = [];
  let { throwWait, meleeWait } = h;
  if (!h.minibot && h.melee && throwWait === 0 && meleeWait === 0 && h.secondOn && h.second) {
    out.push('melee');
    meleeWait = wait.melee;
  }
  if (h.grenade && throwWait === 0 && h.grenades > 0 && meleeWait === 0 && h.armed) {
    out.push('grenade');
    throwWait = wait.grenade;
  }
  if (h.molotov && throwWait === 0 && h.molotovs > 0 && h.molotovOn && h.armed) {
    out.push('molotov');
    throwWait = wait.molotov;
  }
  return out;
}
