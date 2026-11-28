// Following an Orb driven by another machine (28/11/2026, the rewrite's core, fifth part), and the state an Orb moves
// with. Nothing here imports src/sim. Written from what the game does today (tools/test-follow.ts runs both on the same
// keyframes).
//
// Each machine sends where its Orb is a few times a second: a keyframe (the tick it was taken on, the place, the speed,
// where its mouse was on the map).
//
// The page (Timeline): the other Orbs are drawn FOLLOW.delay ticks behind their newest keyframe, each on its own clock,
// on a smooth curve between the two keyframes around that moment (their speeds pulling the curve, a third of the way
// between them each). The clock moves a tick a tick and eases a tenth of the way back when the keyframes come faster or
// slower; more than FOLLOW.snap ticks off, it jumps. Past the newest keyframe the Orb keeps its speed for up to
// FOLLOW.ahead ticks, then waits. A keyframe older than the newest is dropped (much older: the Orb's clock started over,
// a new life or map). At most FOLLOW.keep keyframes are kept.
//
// The server (Follower): from where the Orb is when a keyframe arrives, a curve to it over as many ticks as the
// keyframes are apart (the speeds pulling it a third of the way, in seconds), the aim eased the same way but pulled
// ahead by the move; past it, the Orb keeps its speed until FOLLOW.snap ticks, then is put on the keyframe.

import { cubic, Vec3 } from './vec';

export const FOLLOW = {
  /** Seconds a tick (30 a second). */
  tick: 1 / 30,
  delay: 3,
  snap: 15,
  ease: 0.1,
  ahead: 10,
  keep: 16,
  /** A keyframe this many ticks older than the newest starts the clock over. */
  restart: 60,
};

/** The state an Orb (or a thing thrown) moves with: where, how fast, which tick, which way, where its mouse is. */
export class Frame {
  position = new Vec3();
  vel = new Vec3();
  frameID = 0;
  angle = 0;
  mousePosOnMap = new Vec3();

  copyFrom(o: Frame): this {
    this.position.copy(o.position);
    this.vel.copy(o.vel);
    this.frameID = o.frameID;
    this.angle = o.angle;
    this.mousePosOnMap.copy(o.mousePosOnMap);
    return this;
  }

  clone(): Frame {
    return new Frame().copyFrom(this);
  }
}

interface Key {
  frame: number;
  pos: Vec3;
  vel: Vec3;
  mouse: Vec3;
}

/** The page's: the other Orbs a moment late, smoothly. */
export class Timeline {
  private keys: Key[] = [];
  private clock = 0;

  add(frame: number, pos: Vec3, vel: Vec3, mouse: Vec3): void {
    const last = this.keys[this.keys.length - 1];
    if (last && frame <= last.frame) {
      if (last.frame - frame < FOLLOW.restart) return;
      this.reset();
    }
    this.keys.push({ frame, pos: pos.clone(), vel: vel.clone(), mouse: mouse.clone() });
    if (this.keys.length > FOLLOW.keep) this.keys.shift();
  }

  reset(): void {
    this.keys = [];
    this.clock = 0;
  }

  /** One tick: where to show the Orb now (into `out`), or false with no keyframe yet. */
  step(out: Frame): boolean {
    const keys = this.keys;
    if (!keys.length) return false;
    const newest = keys[keys.length - 1];
    const target = newest.frame - FOLLOW.delay;
    this.clock += 1;
    const off = target - this.clock;
    this.clock = Math.abs(off) > FOLLOW.snap ? target : this.clock + off * FOLLOW.ease;
    const f = this.clock;
    const n = keys.findIndex((k) => k.frame >= f);
    if (n < 0) {
      out.position.copy(newest.pos).addScaledIn(newest.vel, Math.min(f - newest.frame, FOLLOW.ahead) * FOLLOW.tick);
      out.vel.copy(newest.vel);
      out.mousePosOnMap.copy(newest.mouse);
      return true;
    }
    if (n === 0) {
      out.position.copy(keys[0].pos);
      out.vel.copy(keys[0].vel);
      out.mousePosOnMap.copy(keys[0].mouse);
      return true;
    }
    const a = keys[n - 1];
    const b = keys[n];
    const t = (f - a.frame) / (b.frame - a.frame);
    const pull = ((b.frame - a.frame) * FOLLOW.tick) / 3;
    out.position = cubic(a.pos, a.pos.add(a.vel.mul(pull)), b.pos.sub(b.vel.mul(pull)), b.pos, t);
    out.vel = a.vel.add(b.vel.sub(a.vel).mul(t));
    out.mousePosOnMap = a.mouse.add(b.mouse.sub(a.mouse).mul(t));
    if (n > 1) keys.splice(0, n - 1);
    return true;
  }
}

/** The server's: a curve from where the Orb is to its newest keyframe. */
export class Follower {
  private from = new Frame();
  private to = new Frame();
  private progress = 0;

  /** A keyframe arrives (`now`: the Orb as it is; its speed becomes the keyframe's). Older ones are ignored. */
  key(frame: number, pos: Vec3, vel: Vec3, mouse: Vec3, now: Frame): void {
    if (this.to.frameID > frame || (this.to.frameID === frame && frame !== 0)) return;
    this.from.copyFrom(now);
    this.from.frameID = this.to.frameID;
    this.progress = 0;
    now.vel.copy(vel);
    this.to.frameID = frame;
    this.to.position.copy(pos);
    this.to.vel.copy(vel);
    this.to.mousePosOnMap.copy(mouse);
    if (this.from.frameID === 0) this.from.copyFrom(this.to);
  }

  /** One tick of the Orb (changes `cf`). */
  step(cf: Frame, dt: number): void {
    const { from, to } = this;
    this.progress++;
    const ticks = to.frameID - from.frameID;
    if (this.progress > ticks) {
      if (this.progress < FOLLOW.snap) cf.position.addScaledIn(cf.vel, dt);
      else cf.position.copy(to.position);
      return;
    }
    if (this.progress < 0 || ticks <= 0) {
      cf.position.copy(to.position);
      cf.mousePosOnMap.copy(to.mousePosOnMap);
      return;
    }
    const t = this.progress / ticks;
    const pull = (ticks * FOLLOW.tick) / 3;
    cf.position = cubic(from.position, from.position.add(from.vel.mul(pull)), to.position.sub(to.vel.mul(pull)), to.position, t);
    const move = to.mousePosOnMap.sub(from.mousePosOnMap).mul(pull);
    cf.mousePosOnMap = cubic(from.mousePosOnMap, from.mousePosOnMap.add(move), to.mousePosOnMap.add(move), to.mousePosOnMap, t);
  }
}
