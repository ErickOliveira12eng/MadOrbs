// Vectors in 3D (28/11/2026, the rewrite's core, fifth part): the plain math the rest of the game moves things with. The
// same methods as the game's vectors of today (src/sim/vec.ts), so that the switch can swap one for the other, written
// from what each one has to give (tools/test-vec.ts checks them against today's on random numbers). The world: x and y
// on the floor, z up; angles in degrees.

export class Vec3 {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  static from(a: ArrayLike<number>): Vec3 {
    return new Vec3(a[0] ?? 0, a[1] ?? 0, a[2] ?? 0);
  }

  set(x: number, y: number, z: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  copy(v: { x: number; y: number; z: number }): this {
    return this.set(v.x, v.y, v.z);
  }

  clone(): Vec3 {
    return new Vec3(this.x, this.y, this.z);
  }

  /** The component by index (0 x, 1 y, 2 z). */
  get(i: number): number {
    return i === 0 ? this.x : i === 1 ? this.y : this.z;
  }

  setAt(i: number, value: number): this {
    if (i === 0) this.x = value;
    else if (i === 1) this.y = value;
    else this.z = value;
    return this;
  }

  add(v: Vec3): Vec3 {
    return new Vec3(this.x + v.x, this.y + v.y, this.z + v.z);
  }

  sub(v: Vec3): Vec3 {
    return new Vec3(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  mul(s: number): Vec3 {
    return new Vec3(this.x * s, this.y * s, this.z * s);
  }

  div(s: number): Vec3 {
    return new Vec3(this.x / s, this.y / s, this.z / s);
  }

  neg(): Vec3 {
    return new Vec3(-this.x, -this.y, -this.z);
  }

  addIn(v: Vec3): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z);
  }

  subIn(v: Vec3): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z);
  }

  mulIn(s: number): this {
    return this.set(this.x * s, this.y * s, this.z * s);
  }

  /** this += v * s */
  addScaledIn(v: Vec3, s: number): this {
    return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s);
  }

  length(): number {
    return Math.sqrt(this.lengthSq());
  }

  lengthSq(): number {
    return this.x * this.x + this.y * this.y + this.z * this.z;
  }

  /** To length 1 (a zero vector stays zero). */
  normalizeIn(): this {
    const len = this.length();
    return len > 0 ? this.set(this.x / len, this.y / len, this.z / len) : this;
  }

  dot(v: Vec3): number {
    return this.x * v.x + this.y * v.y + this.z * v.z;
  }

  cross(v: Vec3): Vec3 {
    return new Vec3(this.y * v.z - this.z * v.y, this.z * v.x - this.x * v.z, this.x * v.y - this.y * v.x);
  }

  equals(v: Vec3): boolean {
    return this.x === v.x && this.y === v.y && this.z === v.z;
  }
}

export const normalize = (v: Vec3): Vec3 => v.normalizeIn();
export const dot = (a: Vec3, b: Vec3): number => a.dot(b);
export const cross = (a: Vec3, b: Vec3): Vec3 => a.cross(b);
export const distanceSquared = (a: Vec3, b: Vec3): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
export const distance = (a: Vec3, b: Vec3): number => Math.sqrt(distanceSquared(a, b));

/** The direction bounced off a face (its normal of length 1). */
export const reflect = (u: Vec3, normal: Vec3): Vec3 => u.sub(normal.mul(2 * u.dot(normal)));

/** `p` turned by `degrees` around `axis` (of length 1), the right-hand way (Rodrigues' formula). */
export function rotateAboutAxis(p: Vec3, degrees: number, axis: Vec3): Vec3 {
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  // p cos a + (axis x p) sin a + axis (axis . p)(1 - cos a)
  return p
    .mul(c)
    .add(axis.cross(p).mul(s))
    .add(axis.mul(axis.dot(p) * (1 - c)));
}

/** A cubic Bezier through x0 and x3, pulled toward x1 and x2 (t from 0 to 1). */
export function cubic(x0: Vec3, x1: Vec3, x2: Vec3, x3: Vec3, t: number): Vec3 {
  const u = 1 - t;
  return x0
    .mul(u * u * u)
    .add(x1.mul(3 * t * u * u))
    .add(x2.mul(3 * t * t * u))
    .add(x3.mul(t * t * t));
}

/** A number between `from` and `to` (dice: 0..1). */
export const randRange = (from: number, to: number, dice: () => number = Math.random): number => from + dice() * (to - from);

/** Each component between the two's (dice: 0..1, x then y then z). */
export const randVec = (from: Vec3, to: Vec3, dice: () => number = Math.random): Vec3 =>
  new Vec3(randRange(from.x, to.x, dice), randRange(from.y, to.y, dice), randRange(from.z, to.z, dice));
