// The camera's movement (28/11/2026, the rewrite: the page's part): where it looks and how it gets there. Nothing here
// imports src/sim or three.js: numbers in, numbers out (the page's three.js camera draws from them). Written from what
// the game does today (tools/test-view.ts runs both on the same moves).
//
// The aim's "counterweight": the camera looks at a point between the Orb and its aim (VIEW.toOrb parts the Orb's
// place, VIEW.toAim the aim's), and each tick it moves VIEW.ease of the way there a second, from VIEW.height above it.
// So moving the mouse drags the view, which moves the ground under the cursor, which moves the aim further: the aim
// settles at about 1.8 times the cursor's offset, with a smooth lag. With the sniper rifle the camera rises with the
// aim's distance (twice it, from VIEW.sniper.low to VIEW.sniper.high) and may look past the map's edge; otherwise it
// stops where the ground it shows meets the map's edge (a map narrower than the view: centred). An explosion shakes
// it: a jolt each tick in a random direction, VIEW.shake.size of the shake (at most VIEW.shake.most), fading
// VIEW.shake.fade a second.

export interface Spot3 {
  x: number;
  y: number;
  z: number;
}

export const VIEW = {
  toOrb: 5,
  toAim: 4,
  height: 7,
  ease: 2.5,
  sniper: { low: 5, high: 12, by: 2 },
  /** How far it may look past the map's edge before its own clamp (the view's clamp comes after). */
  lookPast: { x: 0, y: 1 },
  /** A jolt of `size` times the shake (half the original's: it gave headaches), at most `most`, fading `fade` a second. */
  // (0.03 since 29/11/2026, Erick: still too much when an explosion hit him; 0.05 before)
  shake: { size: 0.03, most: 2.5, fade: 0.75 },
};

export class Rig {
  /** Where it is, where it heads, where it looks; where it was the tick before (for drawing between ticks). */
  pos: Spot3 = { x: 0, y: 0, z: 0 };
  dest: Spot3 = { x: 0, y: 0, z: 0 };
  look: Spot3 = { x: 0, y: 0, z: 0 };
  prev: Spot3 = { x: 0, y: 0, z: 0 };
  shake = 0;

  /** Straight over a point. */
  jump(p: Spot3): void {
    this.look = { ...p };
    this.dest = { x: p.x, y: p.y, z: p.z + VIEW.height };
    this.pos = { ...this.dest };
    this.prev = { ...this.pos };
  }

  /** Looks between the Orb and its aim (every drawn frame). */
  follow(orb: Spot3, aim: Spot3, mapW: number, mapH: number): void {
    const n = VIEW.toOrb + VIEW.toAim;
    const at = (o: number, a: number): number => (o * VIEW.toOrb + a * VIEW.toAim) / n;
    this.look = { x: at(orb.x, aim.x), y: at(orb.y, aim.y), z: at(orb.z, aim.z) };
    const past = VIEW.lookPast;
    this.look.x = Math.min(mapW + past.x, Math.max(-past.x, this.look.x));
    this.look.y = Math.min(mapH + past.y, Math.max(-past.y, this.look.y));
  }

  /**
   * One tick. `halfH`: half the ground the view shows from top to bottom (and `aspect` its width over height): it stops
   * at the map's edge; `sniperReach`: the sniper's aim distance (null without one); `drift`: a free camera's speed.
   */
  tick(dt: number, mapW: number, mapH: number, halfH: number, aspect: number, sniperReach: number | null, dice: () => number, drift?: { x: number; y: number }): void {
    this.prev = { ...this.pos };
    if (drift) {
      this.look.x += drift.x * dt;
      this.look.y += drift.y * dt;
    }
    if (sniperReach === null) {
      const halfW = halfH * aspect;
      this.look.x = mapW <= halfW * 2 ? mapW / 2 : Math.min(mapW - halfW, Math.max(halfW, this.look.x));
      this.look.y = mapH <= halfH * 2 ? mapH / 2 : Math.min(mapH - halfH, Math.max(halfH, this.look.y));
    }
    const up = sniperReach === null ? VIEW.height : Math.min(VIEW.sniper.high, Math.max(VIEW.sniper.low, sniperReach * VIEW.sniper.by));
    this.dest = { x: this.look.x, y: this.look.y, z: this.look.z + up };
    const k = VIEW.ease * dt;
    this.pos.x += (this.dest.x - this.pos.x) * k;
    this.pos.y += (this.dest.y - this.pos.y) * k;
    this.pos.z += (this.dest.z - this.pos.z) * k;
    if (this.shake > 0) {
      this.shake = Math.min(this.shake, VIEW.shake.most);
      const a = dice() * 2 * Math.PI;
      const s = this.shake * VIEW.shake.size;
      this.pos.x += Math.cos(a) * s;
      this.pos.y += Math.sin(a) * s;
      this.shake = Math.max(0, this.shake - dt * VIEW.shake.fade);
    }
  }

  /** Where to draw it between two ticks (alpha 0: the tick before, 1: now). */
  at(alpha: number): Spot3 {
    const p = this.prev;
    return { x: p.x + (this.pos.x - p.x) * alpha, y: p.y + (this.pos.y - p.y) * alpha, z: p.z + (this.pos.z - p.z) * alpha };
  }
}
