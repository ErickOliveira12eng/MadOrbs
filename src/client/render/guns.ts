// The weapons' models, made here in code (no files): boxes with cut edges, turned tubes and side-on outlines, each part in
// its own colour, as metal or as paint. A weapon is ONE mesh and every Orb holding it shares the same shape and material,
// so it costs the same draw call as the original's. Units and places are the original models': z up, the barrel along +y,
// the Orb a ball of radius 50 around (0, 0, 50), the muzzles where src/sim/weaponDummies.ts says.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  WEAPON_BAZOOKA,
  WEAPON_CHAIN_GUN,
  WEAPON_DUAL_MACHINE_GUN,
  WEAPON_FLAME_THROWER,
  WEAPON_PHOTON_RIFLE,
  WEAPON_SHOTGUN,
  WEAPON_SMG,
  WEAPON_SNIPER,
} from '../../sim/constants';
import '../engine/renderer'; // colour management off, like the game

type V3 = readonly [number, number, number];
type Tint = readonly [number, number, number];

// ------------------------------------------------------------------ paints

/** How a part shines: 0 paint and plastic, 1 metal. Colours above 1 light up by themselves (the energy, the lenses). */
interface Paint {
  tint: Tint;
  metal: number;
  /** The cut edges worn to a lighter tone (times the colour). */
  worn?: number;
}
const paint = (hex: number, metal = 0, worn = 1.5): Paint => ({ tint: [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255], metal, worn });
const lit = (r: number, g: number, b: number): Paint => ({ tint: [r, g, b], metal: 0, worn: 1 });

const STEEL = paint(0x6b7180, 1, 1.45);
const PALE = paint(0xa9afbd, 1, 1.25);
const DARK = paint(0x3b3f4b, 0.75, 1.7);
const GRIP = paint(0x24262e, 0, 1.6);
const HOLE = paint(0x0b0c11, 0, 1);
const BRASS = paint(0xe0a53c, 1, 1.25);
const WOOD = paint(0x8a4f2a, 0, 1.35);
const OLIVE = paint(0x5d6b3c, 0.12, 1.45);
const SAND = paint(0xb89a64, 0.1, 1.25);
const AMBER = paint(0xffae2b, 0.1, 1.15);
const RED = paint(0xc8322a, 0.35, 1.35);
const WHITE = paint(0xd5dbe6, 0.35, 1.1);

// ------------------------------------------------------------------ shapes

/** A box centred on `at`, its edges cut by `cut`: 44 triangles. */
function box(size: V3, at: V3, cut = 1): THREE.BufferGeometry {
  const h = size.map((s) => s / 2);
  const c = Math.min(cut, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
  // Each corner has three points: one on each of the faces that meet there
  const point = (s: V3, face: number): V3 => [0, 1, 2].map((k) => s[k] * (k === face ? h[k] : h[k] - c)) as unknown as V3;
  const out: number[] = [];
  const poly = (pts: V3[]) => {
    // (turned to face outwards: the box holds its centre)
    const [a, b, d] = pts;
    const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]));
    const mid = pts.reduce((m, p) => m.add(new THREE.Vector3(...p)), new THREE.Vector3());
    const list = n.dot(mid) < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i + 1 < list.length; i++) out.push(...list[0], ...list[i], ...list[i + 1]);
  };
  const S = [-1, 1];
  for (let k = 0; k < 3; k++) {
    const [u, v] = [(k + 1) % 3, (k + 2) % 3];
    const sign = (a: number, b: number, d: number): V3 => {
      const s = [0, 0, 0];
      s[k] = a;
      s[u] = b;
      s[v] = d;
      return s as unknown as V3;
    };
    for (const a of S) poly([sign(a, -1, -1), sign(a, 1, -1), sign(a, 1, 1), sign(a, -1, 1)].map((s) => point(s, k)));
    // The edges along axis k, between the faces u and v
    for (const b of S) for (const d of S) poly([point(sign(-1, b, d), u), point(sign(1, b, d), u), point(sign(1, b, d), v), point(sign(-1, b, d), v)]);
  }
  for (const x of S) for (const y of S) for (const z of S) poly([0, 1, 2].map((f) => point([x, y, z], f)));
  return solid(out).translate(...at);
}

const solid = (pts: number[]): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
};

/** A turned part along +y: `outline` is [y, radius] from back to front; the ends are closed. */
function tube(outline: readonly (readonly [number, number])[], x: number, z: number, sides = 16, from = 0): THREE.BufferGeometry {
  const out: number[] = [];
  const edge: boolean[] = [];
  const line = [[outline[0][0], 0], ...outline, [outline.at(-1)![0], 0]] as [number, number][];
  const at = (i: number, [y, r]: readonly [number, number]): V3 => {
    const a = from + (i / sides) * Math.PI * 2;
    return [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
  };
  for (let k = 0; k + 1 < line.length; k++) {
    const [p, q] = [line[k], line[k + 1]];
    // (only its short slopes are cut edges: not the long thin faces around it)
    const cut = p[1] > 0 && q[1] > 0 && p[1] !== q[1] && Math.hypot(q[0] - p[0], q[1] - p[1]) < 2.4;
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [at(i, p), at(i + 1, p), at(i + 1, q), at(i, q)];
      if (p[1] > 0) out.push(...a, ...c, ...b), edge.push(cut);
      if (q[1] > 0) out.push(...a, ...d, ...c), edge.push(cut);
    }
  }
  const g = solid(out);
  g.userData.edge = edge;
  return g;
}

/** A side-on outline ([y, z] points, either way round) `width` thick around `x`, its edges cut by `cut`. */
function plate(outline: readonly (readonly [number, number])[], x: number, width: number, cut = 1): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([y, z]) => new THREE.Vector2(y, z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - cut * 2, bevelEnabled: true, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, -(width - cut * 2) / 2);
  // (drawn in y and z, pulled along x)
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  g.translate(x, 0, 0);
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  flat.deleteAttribute('normal');
  flat.clearGroups();
  return flat;
}

/** A hose or cable through `points`. */
function hose(points: readonly V3[], r: number, steps = 14, sides = 7): THREE.BufferGeometry {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides).toNonIndexed();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.userData.edge = [];
  return g;
}

/** Turned by `deg` around an axis through `at`. */
function turned(g: THREE.BufferGeometry, axis: 'x' | 'y' | 'z', deg: number, at: V3): THREE.BufferGeometry {
  const r = (deg * Math.PI) / 180;
  g.translate(-at[0], -at[1], -at[2]);
  if (axis === 'x') g.rotateX(r);
  else if (axis === 'y') g.rotateY(r);
  else g.rotateZ(r);
  return g.translate(...at);
}

/** The parts of a weapon, put together as one shape. */
class Build {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(p: Paint, ...geoms: THREE.BufferGeometry[]): this {
    for (const g of geoms) {
      const pos = g.getAttribute('position');
      const n = pos.count;
      const color = new Float32Array(n * 3);
      const metal = new Float32Array(n).fill(p.metal);
      const [a, b, c, f] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let t = 0; t < n; t += 3) {
        a.fromBufferAttribute(pos, t);
        b.fromBufferAttribute(pos, t + 1).sub(a);
        c.fromBufferAttribute(pos, t + 2).sub(a);
        f.crossVectors(b, c);
        const area = f.length() / 2;
        f.normalize();
        // A thin sloping strip is a cut edge: worn
        const known = g.userData.edge as boolean[] | undefined;
        const long = Math.max(b.length(), c.length(), b.distanceTo(c));
        const slope = Math.max(Math.abs(f.x), Math.abs(f.y), Math.abs(f.z)) < 0.93;
        const k = (known ? known[t / 3] : slope && (2 * area) / (long || 1) < 1.9) ? (p.worn ?? 1) : 1;
        for (let i = 0; i < 3; i++) color.set([p.tint[0] * k, p.tint[1] * k, p.tint[2] * k], (t + i) * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(color, 3));
      g.setAttribute('metal', new THREE.BufferAttribute(metal, 1));
      g.userData = {};
      this.parts.push(toCreasedNormals(g, 0.6));
    }
    return this;
  }

  done(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)!;
    // The underside gets less light (the floor is dark), so the shape reads from above and from the side
    const [pos, nor, col] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('color')];
    for (let i = 0; i < pos.count; i++) {
      if (col.getX(i) + col.getY(i) + col.getZ(i) > 3.05) continue;
      const k = 0.8 + 0.2 * Math.min(1, Math.max(0, nor.getZ(i) * 0.6 + 0.7));
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    }
    g.computeBoundingSphere();
    return g;
  }
}

/** A muzzle's dark hole, just off its front. */
const bore = (x: number, y: number, z: number, r: number): THREE.BufferGeometry => tube([[y - 0.5, r], [y + 0.15, r]], x, z, 12);
/** `n` things in a row along +y. */
const row = <T>(n: number, from: number, step: number, make: (y: number) => T): T[] => Array.from({ length: n }, (_, i) => make(from + i * step));

// ------------------------------------------------------------------ the weapons

/** The machine gun of the single, the dual (one each side) and nothing else: `x` its barrel, `out` which side is out. */
function machineGun(b: Build, x: number, out: 1 | -1, belt: boolean): void {
  const z = 50;
  b.add(STEEL, plate([[-22, 42], [-22, 57], [-14, 61], [40, 61], [47, 57], [47, 43], [40, 40], [-14, 40]], x, 17, 1.6));
  // The cover, its rail and the sights
  b.add(DARK, box([11, 40, 4], [x, 16, 62.5], 1.2), ...row(7, 1, 5, (y) => box([8, 2.6, 2], [x, y, 65], 0.5)));
  b.add(GRIP, box([2.4, 4, 6], [x, 41, 64.5], 0.7));
  // The jacket with its slots, the barrel and the brake
  b.add(DARK, tube([[46, 7.4], [47.5, 8.6], [62, 8.6], [63.5, 7.2]], x, z, 8, Math.PI / 8));
  for (const a of [0, 90, 180]) b.add(HOLE, ...row(2, 51.5, 6, (y) => turned(box([2.6, 3.6, 1.2], [x, y, z + 7.8], 0.3), 'y', a - 90, [x, y, z])));
  b.add(PALE, tube([[63, 4.2], [71, 4.2]], x, z, 12));
  b.add(STEEL, tube([[69.5, 4.6], [70.5, 6.2], [78, 6.2], [79.4, 5]], x, z, 12));
  b.add(HOLE, bore(x, 79.5, z, 3.2), ...[72.6, 75.8].map((y) => box([12.8, 1.5, 3], [x, y, z], 0.2)));
  // The port the cases come out of, the cocking handle, a stripe of the game's amber
  b.add(HOLE, box([1, 11, 5], [x + out * 8.4, 22, 54], 0.3));
  b.add(PALE, box([5, 3.4, 3.4], [x + out * 10.5, 33, 54], 0.8));
  b.add(AMBER, box([17.5, 2.6, 21.6], [x, 42.4, 50.3], 1.6));
  if (belt) {
    // The belt: its box on the outer side, the rounds going in
    b.add(OLIVE, box([13, 24, 20], [x + out * 15, 6, 43], 1.6));
    b.add(DARK, box([14, 4, 21], [x + out * 15, 6, 43], 1.2));
    for (let i = 0; i < 6; i++) {
      const a = (i / 5) * Math.PI * 0.5;
      const [px, pz] = [x + out * (15 - Math.sin(a) * 6.5), 54 + Math.cos(a) * 0 + Math.sin(a) * 6.5];
      b.add(BRASS, tube([[2, 1.7], [12, 1.7], [15, 0.6]], px, pz, 7));
    }
  } else {
    // The magazine, ahead of the Orb, and a grip under the jacket
    b.add(GRIP, turned(box([9, 11, 27], [x, 37, 29], 1.6), 'x', 14, [x, 37, 40]));
    b.add(STEEL, turned(box([9.8, 11.8, 2.4], [x, 37, 17], 0.8), 'x', 14, [x, 37, 40]));
    b.add(GRIP, box([6.5, 7, 12], [x, 56, 37], 1.6));
  }
}

const MAKERS: Partial<Record<number, () => THREE.BufferGeometry>> = {
  [WEAPON_SMG]: () => {
    const b = new Build();
    machineGun(b, 33, 1, false);
    return b.done();
  },
  [WEAPON_DUAL_MACHINE_GUN]: () => {
    const b = new Build();
    machineGun(b, 44.86, 1, true);
    machineGun(b, -44.86, -1, true);
    return b.done();
  },
  [WEAPON_SHOTGUN]: () => {
    const b = new Build();
    const [x, z] = [16, 50];
    // Two barrels side by side on their rib, the pump in wood with its grooves, the receiver behind
    for (const s of [-1, 1]) {
      b.add(STEEL, tube([[20, 6.6], [104, 6.6], [105.5, 7.4], [108.6, 7.4], [109.5, 6.6]], x + s * 6.8, z + 1, 14));
      b.add(HOLE, bore(x + s * 6.8, 109.6, z + 1, 4.9));
    }
    b.add(DARK, box([4, 60, 3], [x, 78, z + 8], 0.8), box([29, 5, 15], [x, 96, z + 1], 1.6));
    b.add(BRASS, tube([[103, 1.4], [106, 1.4]], x, z + 10.6, 8));
    b.add(WOOD, plate([[57, 39], [57, 50], [60, 53], [86, 53], [90, 50], [90, 42], [86, 38], [61, 37]], x, 31, 2.4));
    b.add(paint(0x4d2912), ...row(5, 64, 5, (y) => box([31.6, 1.8, 9], [x, y, 45], 0.5)));
    b.add(STEEL, plate([[-16, 41], [-16, 56], [-8, 62], [44, 62], [52, 57], [52, 42], [46, 38], [-8, 38]], x + 1, 27, 2));
    b.add(DARK, box([18, 40, 3], [x + 1, 22, 62.6], 1));
    b.add(HOLE, box([1, 14, 6], [x + 14.6, 46, 54], 0.3));
    // Shells ready on its side
    for (const y of [36, 42.4, 48.8]) {
      b.add(RED, turned(tube([[y - 6, 2.9], [y + 8, 2.9]], x + 17.6, 50, 9), 'x', 90, [x + 17.6, y, 50]));
      b.add(BRASS, turned(tube([[y - 10, 3.2], [y - 5.6, 3.2]], x + 17.6, 50, 9), 'x', 90, [x + 17.6, y, 50]));
    }
    return b.done();
  },
  [WEAPON_SNIPER]: () => {
    const b = new Build();
    const [x, z] = [24.5, 50];
    b.add(OLIVE, plate([[20, 42], [20, 55], [26, 58], [62, 58], [76, 54], [76, 46], [62, 42], [30, 40]], x + 2, 17, 2));
    // The stock goes around the Orb's side, to a pad behind it
    b.add(STEEL, hose([[x + 6, 42, 52], [x + 16, 34, 52.5], [x + 25, 20, 53], [x + 30.5, 0, 53], [x + 28, -22, 52], [x + 20, -37, 51]], 2.7, 16), hose([[x + 6, 42, 46], [x + 16, 34, 46], [x + 25, 20, 45], [x + 30.5, 0, 44], [x + 28, -22, 43], [x + 20, -37, 43]], 2.7, 16));
    b.add(OLIVE, turned(box([9, 17, 16], [x + 19, -40, 47.5], 2), 'z', -32, [x + 19, -40, 47.5]));
    b.add(GRIP, turned(box([10, 4, 18.5], [x + 14, -48, 47.5], 1.4), 'z', -32, [x + 14, -48, 47.5]), box([6, 12, 13], [x + 30, 2, 48.5], 1.6));
    b.add(DARK, box([11, 40, 6], [x + 1, 44, 59], 1.4), box([8, 13, 14], [x + 2, 50, 37], 1.4));
    b.add(AMBER, box([8.6, 13.6, 2], [x + 2, 50, 32], 0.6));
    // The long barrel, fluted near the stock, and its brake
    b.add(STEEL, tube([[56, 5.2], [84, 4.6], [85, 3.7], [112, 3.3]], x, z, 12));
    b.add(DARK, tube([[110, 3.8], [111, 5.8], [124, 5.8], [126.4, 4.6]], x, z, 8, Math.PI / 8));
    b.add(HOLE, bore(x, 126.5, z, 2.4), ...[114.5, 119].map((y) => box([12.2, 2, 3.4], [x, y, z], 0.2)));
    b.add(AMBER, tube([[86, 4.4], [89, 4.4]], x, z, 12));
    // The scope, on two rings, its lens alight
    b.add(GRIP, tube([[14, 4.6], [15, 5.4], [23, 5.2], [27, 3.7], [45, 3.7], [51, 5.9], [63, 6.1], [64, 5.4]], x, 72, 14));
    b.add(STEEL, box([6, 4, 10], [x, 30, 66], 1), box([6, 4, 10], [x, 43, 66], 1), tube([[34, 4.3], [39, 4.3]], x, 72, 12));
    b.add(PALE, tube([[62.5, 5.7], [64.4, 5.7]], x, 72, 14));
    b.add(lit(0.35, 1.5, 2.1), tube([[63, 4.5], [64.8, 4.3]], x, 72, 14));
    b.add(lit(0.5, 1.1, 1.5), tube([[13.4, 3.8], [14.2, 3.8]], x, 72, 12));
    b.add(DARK, box([4, 4, 4], [x, 36.5, 77], 1));
    // The bolt and the folded feet
    b.add(PALE, turned(tube([[38, 1.5], [49, 1.5]], x + 9, 54, 8), 'z', -75, [x + 9, 38, 54]), box([5, 5, 5], [x + 20, 41, 54], 1.6));
    for (const s of [-1, 1]) b.add(DARK, turned(box([2.6, 34, 2.6], [x + s * 5, 88, 43.5], 0.6), 'z', s * -4, [x + s * 5, 72, 43.5]));
    return b.done();
  },
  [WEAPON_CHAIN_GUN]: () => {
    const b = new Build();
    const [x, z] = [50.3, 50];
    // Four barrels held by two collars around an axle
    for (const [dx, dz] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) {
      b.add(PALE, tube([[30, 3.9], [74, 3.9], [75, 4.7], [79, 4.7]], x + dx, z + dz, 10));
      b.add(HOLE, bore(x + dx, 79.3, z + dz, 2.9));
    }
    b.add(DARK, tube([[30, 3.4], [76, 3.4], [78, 2]], x, z, 8));
    for (const y of [47, 68]) b.add(STEEL, tube([[y, 13.6], [y + 1, 15], [y + 4, 15], [y + 5, 13.6]], x, z, 16));
    b.add(AMBER, tube([[69.4, 15.25], [71.6, 15.25]], x, z, 16));
    // The motor's drum, its cooling fins, the body behind
    b.add(DARK, tube([[16, 15], [18, 17], [33, 17], [37, 13]], x, z, 12, Math.PI / 12));
    b.add(STEEL, ...row(3, 20, 4.6, (y) => tube([[y, 17.9], [y + 2, 17.9]], x, z, 12, Math.PI / 12)));
    b.add(STEEL, plate([[-26, 42], [-26, 58], [-18, 65], [14, 65], [19, 60], [19, 40], [14, 36], [-18, 36]], x, 24, 2.2));
    b.add(DARK, box([16, 26, 4], [x, -3, 66], 1.2));
    for (const y of [-12, -4, 4]) b.add(AMBER, turned(box([16.6, 3.4, 1], [x, y, 68], 0.3), 'z', 28, [x, y, 68]));
    // The ammunition drum and its belt
    b.add(OLIVE, turned(tube([[-10, 13], [-8.6, 14.5], [8.6, 14.5], [10, 13]], x + 15, 40, 16), 'z', 90, [x + 15, 0, 40]));
    b.add(DARK, turned(tube([[-11, 6], [11, 6]], x + 15, 40, 10), 'z', 90, [x + 15, 0, 40]));
    for (let i = 0; i < 6; i++) b.add(BRASS, tube([[1 + i * 0.6, 1.9], [13 + i * 0.6, 1.9], [16 + i * 0.6, 0.6]], x + 16 - i * 1.1, 54 + i * 2.1, 7));
    return b.done();
  },
  [WEAPON_BAZOOKA]: () => {
    const b = new Build();
    const [x, z] = [35.2, 84];
    b.add(OLIVE, tube([[-46, 10.5], [60, 10.5]], x, z, 18));
    // The cone at the back, the rounder mouth, the bands
    b.add(DARK, tube([[-60, 17], [-58, 17.6], [-46, 11.4], [-43, 11.4]], x, z, 18));
    b.add(HOLE, tube([[-60.3, 14.6], [-59.4, 14.6]], x, z, 16));
    b.add(OLIVE, tube([[56, 10.5], [62, 15], [78, 15.4], [80, 14.2]], x, z, 18));
    b.add(HOLE, bore(x, 80.1, z, 11.4));
    b.add(DARK, tube([[60.5, 14.6], [61.5, 15.9], [64.5, 15.9], [65.5, 15]], x, z, 18), ...[-28, 30].map((y) => tube([[y, 11.6], [y + 5, 11.6]], x, z, 18)));
    b.add(AMBER, tube([[70, 15.7], [74, 15.9]], x, z, 18), tube([[38, 10.9], [41, 10.9]], x, z, 18));
    // The rocket's nose inside
    b.add(RED, tube([[74, 8.6], [78, 7.6], [83, 4.6], [86, 1.4]], x, z, 14));
    // The sight on its arm, the shield, the grips
    b.add(DARK, box([4, 7, 13], [x - 12, 22, 94], 1), box([9, 20, 9], [x - 14, 22, 102], 1.8));
    b.add(lit(1.9, 0.55, 0.25), box([6, 1, 6], [x - 14, 32.2, 102], 0.4));
    b.add(GRIP, turned(box([7, 9, 20], [x, 40, 66], 1.8), 'x', -12, [x, 40, 74]), box([13, 24, 6], [x, -4, 73], 1.8));
    b.add(STEEL, box([5, 46, 3], [x, 4, 95.5], 1), ...[-14, 22].map((y) => box([7, 4, 5], [x, y, 94.6], 1)));
    return b.done();
  },
  [WEAPON_PHOTON_RIFLE]: () => {
    const b = new Build();
    const [x, z] = [28.6, 50];
    const glow = lit(0.35, 1.9, 2.5);
    b.add(WHITE, plate([[8, 40], [8, 56], [16, 62], [36, 63], [48, 59], [48, 42], [38, 38], [14, 38]], x + 1, 22, 2.2));
    b.add(DARK, box([12, 30, 5], [x + 1, 28, 64], 1.6));
    b.add(glow, box([22.8, 20, 2.6], [x + 1, 32, 54], 0.6), box([5, 22, 1.4], [x + 1, 30, 66.6], 0.4));
    // Two rails around a tube of light held by rings
    b.add(DARK, tube([[44, 9], [46, 11.4], [52, 11.4], [54, 9]], x, z, 12));
    for (const s of [-1, 1]) b.add(WHITE, plate([[48, 45], [48, 55], [112, 53.5], [122, 51], [122, 48], [112, 46]], x + s * 9.4, 5, 1.2));
    b.add(glow, tube([[52, 3.4], [110, 3.4], [114, 1]], x, z, 10));
    for (const y of [66, 82, 98]) b.add(STEEL, tube([[y, 6], [y + 1, 7.6], [y + 4, 7.6], [y + 5, 6]], x, z, 12));
    b.add(DARK, box([24, 6, 5], [x, 108, z], 1.4));
    // The cell on its side, feeding it
    b.add(DARK, tube([[-14, 6], [-12, 8.4], [12, 8.4], [14, 6]], x + 23, 49, 12));
    for (const y of [-8, -1.5, 5]) b.add(glow, tube([[y, 8.7], [y + 3, 8.7]], x + 23, 49, 12));
    b.add(WHITE, box([7, 30, 6], [x + 19, -1, 58], 1.6));
    b.add(GRIP, hose([[x + 23, 13, 49], [x + 23.5, 26, 49], [x + 19, 38, 49], [x + 11, 46, 50]], 2.4));
    return b.done();
  },
  [WEAPON_FLAME_THROWER]: () => {
    const b = new Build();
    const [x, z] = [39, 50];
    // The lance: a grip, a cooled pipe and a wide nozzle with its pilot light
    b.add(DARK, plate([[10, 42], [10, 56], [16, 60], [25, 60], [33, 56], [33, 43], [25, 40], [16, 40]], x, 18, 1.8));
    b.add(STEEL, tube([[28, 5], [56, 5]], x, z, 12));
    b.add(DARK, ...row(4, 33, 5.4, (y) => tube([[y, 7.8], [y + 2.6, 7.8]], x, z, 12)));
    b.add(BRASS, tube([[53, 5.4], [56, 7.4], [66, 11], [69.4, 11.2], [69.8, 10.4]], x, z, 14));
    b.add(HOLE, bore(x, 69.8, z, 8.6));
    b.add(STEEL, tube([[36, 1.7], [64, 1.7]], x, 62.5, 8));
    b.add(lit(0.4, 1.2, 2.4), tube([[64, 1.9], [67, 2.2], [72, 0.4]], x, 62.5, 8));
    b.add(RED, box([12, 12, 3], [x, 21, 61], 1));
    // Two tanks on its back, strapped, with a valve and the hose to the lance
    for (const s of [-1, 1]) {
      const tx = s * 13.5;
      b.add(RED, turned(tube([[-27, 5], [-24, 10], [-20, 12.5], [20, 12.5], [24, 10], [27, 5]], tx, 70, 14), 'x', 65, [tx, 0, 70]).translate(0, -58, -2));
      b.add(PALE, turned(tube([[26, 3.4], [32, 3.4]], tx, 70, 9), 'x', 65, [tx, 0, 70]).translate(0, -58, -2));
      for (const y of [-12, 9]) b.add(DARK, turned(tube([[y, 13.2], [y + 3.6, 13.2]], tx, 70, 14), 'x', 65, [tx, 0, 70]).translate(0, -58, -2));
      b.add(AMBER, turned(tube([[-2, 12.8], [3, 12.8]], tx, 70, 14), 'x', 65, [tx, 0, 70]).translate(0, -58, -2));
    }
    b.add(GRIP, hose([[13.5, -44, 84], [30, -36, 90], [50, -20, 78], [57, 2, 62], [53, 22, 55], [43, 31, 52]], 2.9, 20));
    return b.done();
  },
};

// ------------------------------------------------------------------ material

const SIZE = 128;
/** What a ball of paint (left) and one of metal (right) show from any side: one small picture, no lights needed. */
function shineTexture(): THREE.DataTexture {
  const data = new Uint8Array(SIZE * 2 * SIZE * 4);
  const smooth = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let kind = 0; kind < 2; kind++) {
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        let x = ((i + 0.5) / SIZE) * 2 - 1;
        let y = ((j + 0.5) / SIZE) * 2 - 1;
        const far = Math.hypot(x, y);
        if (far > 0.99) {
          x *= 0.99 / far;
          y *= 0.99 / far;
        }
        const z = Math.sqrt(1 - x * x - y * y);
        // The lamp up and to the left, a cold light from the other side
        const key = Math.max(0, x * -0.42 + y * 0.62 + z * 0.66);
        let v: number;
        if (kind === 0) v = 0.3 + 0.5 * key + 0.16 * key ** 18;
        else {
          // Metal: a bright sky above a dark horizon, a streak under it
          const up = y + z * 0.35 - x * 0.22;
          v = 0.2 + 0.42 * smooth(-0.15, 0.55, up) + 0.16 * smooth(-0.35, -0.8, up) + 0.5 * key ** 22 + 0.12 * key;
        }
        const rim = smooth(0.72, 1, far) * Math.max(0, x * 0.8 - y * 0.3 + 0.15);
        const o = (j * SIZE * 2 + i + kind * SIZE) * 4;
        data[o] = Math.min(255, (v + rim * 0.1) * 255);
        data[o + 1] = Math.min(255, (v + rim * 0.16) * 255);
        data[o + 2] = Math.min(255, (v * 1.03 + rim * 0.3) * 255);
        data[o + 3] = 255;
      }
    }
  }
  const t = new THREE.DataTexture(data, SIZE * 2, SIZE);
  t.colorSpace = THREE.NoColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let shared: THREE.MeshMatcapMaterial | null = null;
function gunMaterial(): THREE.MeshMatcapMaterial {
  if (shared) return shared;
  shared = new THREE.MeshMatcapMaterial({ matcap: shineTexture(), vertexColors: true });
  shared.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float metal;\nvarying float vMetal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetal = metal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMetal;').replace(
      'vec4 matcapColor = texture2D( matcap, uv );',
      // (each kind in its half of the picture, scaled by 1.9: the colours are the paint's own in full light)
      'vec2 half0 = vec2( clamp( uv.x, 0.01, 0.99 ) * 0.5, uv.y );\n\tvec4 matcapColor = 1.55 * mix( texture2D( matcap, half0 ), texture2D( matcap, half0 + vec2( 0.5, 0.0 ) ), vMetal );',
    );
  };
  return shared;
}

const shapes = new Map<number, THREE.BufferGeometry>();

/** The weapon's shape (made the first time it is asked for, shared by all); null for the ones drawn from their files. */
export function gunShape(weaponID: number): THREE.BufferGeometry | null {
  let g = shapes.get(weaponID);
  const make = MAKERS[weaponID];
  if (!g && make) shapes.set(weaponID, (g = make()));
  return g ?? null;
}

/** A weapon to hold, in the original models' units. */
export function makeGun(weaponID: number): THREE.Mesh | null {
  const g = gunShape(weaponID);
  return g && new THREE.Mesh(g, gunMaterial());
}

/** One of these (its shape and material are everybody's: never thrown away with the Orb that held it). */
export const isGun = (o: THREE.Object3D): boolean => o instanceof THREE.Mesh && o.material === shared;

/** The weapons made here in place of the original's: for now only on ?armas=novas, to compare (Erick, 01/01/2027). */
export const newGuns = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('armas') === 'novas';
