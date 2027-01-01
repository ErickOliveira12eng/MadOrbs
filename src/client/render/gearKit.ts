// What an Orb wears is made of: pieces that follow the ball (plates of any outline, walls, horns, parts stood on it), and what
// every gear shares (its group, its lights, the shapes made once). Used by gear.ts (the Orb types') and foeGear.ts (the Waves'
// special enemies'). Units: 200 a map cell like the weapons (guns.ts), the Orb a ball of radius 50 around (0, 0, 50), +y where
// it aims.
import * as THREE from 'three';
import { around, cutEdges, partMaterial, slab, solid, tube, upright, type V3 } from './parts';

export type P2 = readonly [number, number];
export const rad = Math.PI / 180;

// ------------------------------------------------------------------ pieces that follow the Orb

/** A way to lay a drawing on the Orb: (u, v) to a direction from its centre; u to the right and v up, seen from outside. */
export type Chart = (u: number, v: number) => THREE.Vector3;
export const facing = (az: number, el: number): THREE.Vector3 => new THREE.Vector3(Math.cos(el * rad) * Math.sin(az * rad), Math.cos(el * rad) * Math.cos(az * rad), Math.sin(el * rad));
/** Around the point `az`, `el`: u and v in units along the Orb. */
export const spot = (az: number, el: number, roll = 0): Chart => {
  const c = facing(az, el);
  const up = facing(az, el + 90);
  const right = c.clone().negate().cross(up);
  const [cs, sn] = [Math.cos(roll * rad), Math.sin(roll * rad)];
  return (u, v) => {
    const [x, y] = [u * cs - v * sn, u * sn + v * cs];
    const far = Math.hypot(x, y) || 1e-9;
    const a = far / 50;
    return c.clone().multiplyScalar(Math.cos(a)).addScaledVector(right, (x / far) * Math.sin(a)).addScaledVector(up, (y / far) * Math.sin(a));
  };
};
/** Around the Orb: u the degrees to the right of straight ahead, v the degrees up, all of it tipped up in front by `tip`. */
export const ringed = (tip = 0): Chart => {
  const ax = new THREE.Vector3(1, 0, 0);
  // (u grows to the left seen from outside in front: turned over, so that u is to the right)
  return (u, v) => facing(-u, v).applyAxisAngle(ax, tip * rad);
};

const area = (p: readonly P2[]): number => p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0) / 2;
/** Its sides cut in pieces no longer than `step`. */
const fine = (p: readonly P2[], step: number): P2[] =>
  p.flatMap((a, i) => {
    const b = p[(i + 1) % p.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n }, (_, k): P2 => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
/** Moved `d` to the left of its way (into an outline drawn counter-clockwise, out of a hole drawn clockwise). */
const inset = (p: readonly P2[], d: number): P2[] =>
  p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length];
    const c = p[(i + 1) % p.length];
    const n = (q: P2, r: P2): P2 => {
      const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
      return [-(r[1] - q[1]) / l, (r[0] - q[0]) / l];
    };
    const [m, k] = [n(a, b), n(b, c)];
    const s = Math.max(0.35, 1 + m[0] * k[0] + m[1] * k[1]);
    return [b[0] + ((m[0] + k[0]) / s) * d, b[1] + ((m[1] + k[1]) / s) * d];
  });

/**
 * A plate of any outline lying on the Orb (hug of parts.ts is the plain one): from `low` up to `high` from its centre, its
 * edges cut by `cut` and worn. `swell` lifts its middle; `step` how finely it follows the ball (in the chart's units).
 */
export function wrap(chart: Chart, outline: readonly P2[], high: number, low = 50.4, cut = 1.2, o: { holes?: readonly (readonly P2[])[]; step?: number; inch?: number; swell?: (u: number, v: number) => number } = {}): THREE.BufferGeometry {
  const { holes = [], step = 8, inch = cut, swell = () => 0 } = o;
  const loops = [area(outline) > 0 ? outline : [...outline].reverse(), ...holes.map((h) => (area(h) < 0 ? h : [...h].reverse()))].map((l) => fine(l, step));
  const tops = loops.map((l) => inset(l, inch));
  const out: number[] = [];
  const edge: boolean[] = [];
  const point = ([u, v]: P2, r: number): V3 => {
    const d = chart(u, v).multiplyScalar(r + (r > low ? swell(u, v) : 0));
    return [d.x, d.y, d.z + 50];
  };
  const tri = (a: V3, b: V3, c: V3, worn: boolean) => {
    out.push(...a, ...b, ...c);
    edge.push(worn);
  };
  // The top, cut until it follows the ball (an edge longer than a step is halved, on both its sides alike)
  const flat = tops.flat();
  const split = (a: P2, b: P2, c: P2): void => {
    const l = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]), Math.hypot(a[0] - c[0], a[1] - c[1])];
    const k = l.indexOf(Math.max(...l));
    if (l[k] <= step * 1.5) return tri(point(a, high), point(b, high), point(c, high), false);
    const [p, q, r] = k === 0 ? [a, b, c] : k === 1 ? [b, c, a] : [c, a, b];
    const m: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    split(p, m, r);
    split(m, q, r);
  };
  const v2 = (l: readonly P2[]) => l.map(([x, y]) => new THREE.Vector2(x, y));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(v2(tops[0]), tops.slice(1).map(v2))) {
    const [a, b, c] = [flat[i], flat[j], flat[k]];
    if (area([a, b, c]) > 0) split(a, b, c);
    else split(a, c, b);
  }
  // The cut edge and the wall
  loops.forEach((l, n) => {
    for (let i = 0; i < l.length; i++) {
      const j = (i + 1) % l.length;
      const [t0, t1] = [point(tops[n][i], high), point(tops[n][j], high)];
      const [e0, e1] = [point(l[i], high - cut), point(l[j], high - cut)];
      const [b0, b1] = [point(l[i], low), point(l[j], low)];
      tri(e0, e1, t1, true), tri(e0, t1, t0, true);
      tri(b0, b1, e1, false), tri(b0, e1, e0, false);
    }
  });
  const g = solid(out);
  g.userData.edge = edge;
  return g;
}

/** Moved by `m`, its worn edges kept. */
export const moved = (g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry => {
  const edge = cutEdges(g);
  g.applyMatrix4(m);
  g.userData.edge = edge;
  return g;
};

/** A part made standing on z = 0, stood on the Orb at a chart's point, `r` from its centre. */
export function stood(g: THREE.BufferGeometry, chart: Chart, u: number, v: number, r: number, spin = 0): THREE.BufferGeometry {
  const d = chart(u, v);
  const e = chart(u, v + 0.5).sub(chart(u, v - 0.5)).normalize();
  const x = e.clone().cross(d);
  const m = new THREE.Matrix4().makeBasis(x, e, d).multiply(new THREE.Matrix4().makeRotationZ(spin * rad));
  m.setPosition(d.x * r, d.y * r, d.z * r + 50);
  return moved(g, m);
}
/** A turned part standing up. */
export const pot = (outline: readonly P2[], x = 0, y = 0, sides = 12, from = 0): THREE.BufferGeometry => upright(tube(outline, 0, 0, sides, from)).translate(x, y, 0);
export const bolt = (r: number): THREE.BufferGeometry => pot([[-0.4, r], [1.1, r], [1.9, r * 0.6]], 0, 0, 7);
/** A sheet of rows and columns of points (`closed`: its last column joins the first), its faces turned away from `from`. */
export function sheet(rows: number, cols: number, at: (i: number, j: number) => V3, closed = false, from: V3 = [0, 0, 50]): THREE.BufferGeometry {
  const out: number[] = [];
  const p = Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: cols + 1 }, (_, j) => at(i, closed && j === cols ? 0 : j)));
  const [o, a0, b0, d0] = [new THREE.Vector3(...from), ...[p[rows >> 1][0], p[rows >> 1][1], p[(rows >> 1) + 1]?.[0] ?? p[0][0]].map((q) => new THREE.Vector3(...q))];
  const flip = b0.sub(a0).cross(d0.sub(a0)).dot(a0.clone().sub(o)) < 0;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const [a, b, c, d] = [p[i][j], p[i][j + 1], p[i + 1][j + 1], p[i + 1][j]];
      if (flip) out.push(...a, ...c, ...b, ...a, ...d, ...c);
      else out.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  const g = solid(out);
  g.userData.edge = [];
  return g;
}
/** A horn: a turned part along a curve, from `r0` thick to `r1`. */
export function horn(points: readonly V3[], r0: number, r1: number, steps = 8, sides = 7): THREE.BufferGeometry {
  const c = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const f = c.computeFrenetFrames(steps, false);
  const at = (i: number, j: number): V3 => {
    const p = c.getPointAt(i / steps);
    const a = (j / sides) * Math.PI * 2;
    const r = i === steps ? Math.min(r1, 0.3) : r0 + (r1 - r0) * (i / steps);
    p.addScaledVector(f.normals[i], Math.cos(a) * r).addScaledVector(f.binormals[i], Math.sin(a) * r);
    return [p.x, p.y, p.z];
  };
  const mid = c.getPointAt((steps >> 1) / steps);
  return sheet(steps, sides, at, true, [mid.x, mid.y, mid.z]);
}
/** A wall around the Orb: between two distances from its axis, two angles and two heights. */
export const wall = (r0: number, r1: number, a0: number, a1: number, z0: number, z1: number, cut = 1.2, n = Math.max(1, Math.ceil((a1 - a0) / 7))): THREE.BufferGeometry =>
  slab([...around(r1, a0, a1, n), ...around(r0, a1, a0, n)], z0, z1, cut);
/** A part standing on z = 0, turned to look away from the Orb's axis at `az`, `r` from it. */
export const radial = (g: THREE.BufferGeometry, az: number, r: number, z: number): THREE.BufferGeometry => {
  const d = facing(az, 0);
  const up = new THREE.Vector3(0, 0, 1);
  return moved(g, new THREE.Matrix4().makeBasis(up.clone().cross(d), up, d).setPosition(d.x * r, d.y * r, z));
};

// ------------------------------------------------------------------ what every gear shares

export interface Gear {
  group: THREE.Group;
  /** `time` in seconds; `speed` 0..1, how fast the Orb goes (the tails fly straighter and flap faster). */
  animate(time: number, speed: number): void;
  /** How full what it wears is, 0..1 (the Bubble's bubble: Player.barrier over barrierMax). */
  level?(k: number): void;
  dispose(): void;
}

const shapes = new Map<string, THREE.BufferGeometry>();
/** A shape made once, everybody's. */
export const kept = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = shapes.get(key);
  if (!g) shapes.set(key, (g = make()));
  return g;
};
/** How strong a light is at each of its points: its alpha and never a darker colour (the menu's canvas is see-through: a dark rim would show). */
export const fade = (g: THREE.BufferGeometry, strength: readonly number[]): THREE.BufferGeometry => g.setAttribute('color', new THREE.Float32BufferAttribute(strength.flatMap((a) => [1, 1, 1, a]), 4));

/** One gear's group and what it must free; its solid parts are one shared shape in the one material of all parts. */
export function kit() {
  const group = new THREE.Group();
  const own: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => (own.push(x), x);
  /** A shape at the Orb's scale, around its centre. */
  const wear = (shape: THREE.BufferGeometry, material: THREE.Material = partMaterial()): THREE.Mesh => {
    const m = new THREE.Mesh(shape, material);
    m.scale.setScalar(0.005);
    m.position.z = -0.25;
    group.add(m);
    return m;
  };
  /** Light: it only adds. `faded`: its shape says how strong it is at each point (`fade`). */
  const glow = (color: number, opacity: number, faded = false): THREE.MeshBasicMaterial =>
    keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, vertexColors: faded, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  const done = (animate: Gear['animate'] = () => {}): Gear => ({ group, animate, dispose: () => own.forEach((o) => o.dispose()) });
  return { group, keep, wear, glow, done };
}

/** Soft lights lying flat ([x, y, z, radius]) as one shape: bright in the middle, nothing at their edge. */
export function lights(at: readonly (readonly [number, number, number, number])[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const strength: number[] = [];
  const N = 20;
  for (const [x, y, z, r] of at)
    for (let i = 0; i < N; i++) {
      const p = (a: number, q: number): number[] => [x + Math.cos((a / N) * Math.PI * 2) * r * q, y + Math.sin((a / N) * Math.PI * 2) * r * q, z];
      // (two rings: the light falls fast, then slowly)
      pos.push(x, y, z, ...p(i, 0.45), ...p(i + 1, 0.45), ...p(i, 0.45), ...p(i, 1), ...p(i + 1, 1), ...p(i, 0.45), ...p(i + 1, 1), ...p(i + 1, 0.45));
      strength.push(1, 0.34, 0.34, 0.34, 0, 0, 0.34, 0, 0.34);
    }
  return fade(solid(pos), strength);
}
