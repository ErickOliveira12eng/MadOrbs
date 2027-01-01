// The pieces our models are made of, in code (no files): boxes with cut edges, turned tubes, side-on and top-down outlines,
// plates that hug the Orb, hoses; each part in its own colour, as metal or as paint. A model is ONE mesh, and everything
// made here shares one material: it costs one draw call. Used by guns.ts (the weapons) and props.ts (the other things).
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import '../engine/renderer'; // colour management off, like the game

export type V3 = readonly [number, number, number];
type Tint = readonly [number, number, number];

// ------------------------------------------------------------------ paints

/** How a part shines: 0 paint and plastic, 1 metal. Colours above 1 light up by themselves (the energy, the lenses). */
export interface Paint {
  tint: Tint;
  metal: number;
  /** The cut edges worn to a lighter tone (times the colour). */
  worn?: number;
  /** How much of the colour each point shows (glass lit from one side, the creases of a cloth). */
  shade?: (x: number, y: number, z: number) => number;
}
export const paint = (hex: number, metal = 0, worn = 1.5): Paint => ({ tint: [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255], metal, worn });
export const lit = (r: number, g: number, b: number): Paint => ({ tint: [r, g, b], metal: 0, worn: 1 });

export const STEEL = paint(0x6b7180, 1, 1.45);
export const ARMOUR = paint(0x9199aa, 1, 1.3);
export const PALE = paint(0xa9afbd, 1, 1.25);
export const DARK = paint(0x3b3f4b, 0.75, 1.7);
export const GRIP = paint(0x24262e, 0, 1.6);
export const HOLE = paint(0x0b0c11, 0, 1);
export const BRASS = paint(0xe0a53c, 1, 1.25);
export const WOOD = paint(0x8a4f2a, 0, 1.35);
export const OLIVE = paint(0x5d6b3c, 0.12, 1.45);
export const AMBER = paint(0xffae2b, 0.1, 1.15);
export const RED = paint(0xc8322a, 0.35, 1.35);
export const WHITE = paint(0xd5dbe6, 0.35, 1.1);

// ------------------------------------------------------------------ shapes

/** A box centred on `at`, its edges cut by `cut`: 44 triangles. */
export function box(size: V3, at: V3, cut = 1): THREE.BufferGeometry {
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

export const solid = (pts: number[]): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
};

/** A turned part along +y: `outline` is [y, radius] from back to front; the ends are closed. */
export function tube(outline: readonly (readonly [number, number])[], x: number, z: number, sides = 16, from = 0): THREE.BufferGeometry {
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
export function plate(outline: readonly (readonly [number, number])[], x: number, width: number, cut = 1): THREE.BufferGeometry {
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
export function hose(points: readonly V3[], r: number, steps = 14, sides = 7): THREE.BufferGeometry {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, r, sides).toNonIndexed();
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.userData.edge = [];
  return g;
}

/** A point on (or off) the Orb: `az` degrees to the right of straight ahead, `el` degrees up, `r` from its centre. */
export const onOrb = (az: number, el: number, r: number): V3 => {
  const [a, e] = [(az * Math.PI) / 180, (el * Math.PI) / 180];
  return [Math.cos(e) * Math.sin(a) * r, Math.cos(e) * Math.cos(a) * r, 50 + Math.sin(e) * r];
};

/** A plate lying on the Orb, its corners and its edge cut: what a weapon is held by. Nothing of it is under `low`. */
export function hug(az: readonly [number, number], el: readonly [number, number], high = 53.8, low = 50.4, cut = 1.3): THREE.BufferGeometry {
  const c = (cut / high) * (180 / Math.PI);
  const [wide, tall] = [az[1] - az[0], el[1] - el[0]];
  const corner = Math.min(7, tall * 0.3, wide * 0.3);
  const across = Math.max(3, Math.ceil(wide / 7));
  const rows = Math.max(1, Math.ceil((tall - corner * 2) / 9));
  const up = [el[0], ...Array.from({ length: rows + 1 }, (_, i) => el[0] + corner + ((tall - corner * 2) * i) / rows), el[1]];
  /** The plate's rows, `i` degrees in all round, `r` from the Orb's centre. */
  const sheet = (i: number, r: number): V3[][] =>
    up.map((e, n) => {
      const k = i + (n === 0 || n === up.length - 1 ? corner : 0);
      return Array.from({ length: across + 1 }, (_, m) => onOrb(az[0] + k + ((wide - k * 2) * m) / across, Math.min(el[1] - i, Math.max(el[0] + i, e)), r));
    });
  const rim = (s: V3[][]): V3[] => [...s[0], ...s.slice(1, -1).map((r) => r[across]), ...[...s[s.length - 1]].reverse(), ...s.slice(1, -1).map((r) => r[0]).reverse()];
  const out: number[] = [];
  const edge: boolean[] = [];
  const middle = onOrb((az[0] + az[1]) / 2, (el[0] + el[1]) / 2, (high + low) / 2);
  const quad = (q: V3[], from: V3, worn: boolean) => {
    // (turned to face away from `from`)
    const [a, b, d] = q.map((p) => new THREE.Vector3(...p));
    const n = b.clone().sub(a).cross(d.clone().sub(a));
    const [p0, p1, p2, p3] = n.dot(a.clone().add(d).multiplyScalar(0.5).sub(new THREE.Vector3(...from))) < 0 ? [...q].reverse() : q;
    out.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    edge.push(worn, worn);
  };
  const top = sheet(c, high);
  for (let n = 0; n + 1 < top.length; n++) for (let m = 0; m < across; m++) quad([top[n][m], top[n + 1][m], top[n + 1][m + 1], top[n][m + 1]], [0, 0, 50], false);
  const rings = [rim(top), rim(sheet(0, high - cut)), rim(sheet(0, low))];
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < rings[k].length; i++) {
      const j = (i + 1) % rings[k].length;
      quad([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]], middle, k === 0);
    }
  const g = solid(out);
  g.userData.edge = edge;
  return g;
}

/** A top-down outline ([x, y] points) from `z0` up to `z1`, its edges cut by `cut`: what follows the Orb's side. */
export function slab(outline: readonly (readonly [number, number])[], z0: number, z1: number, cut = 1.2): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: z1 - z0 - cut * 2, bevelEnabled: true, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1, curveSegments: 1 });
  g.translate(0, 0, z0 + cut);
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  flat.deleteAttribute('normal');
  flat.clearGroups();
  return flat;
}

/** [x, y] points around the Orb at its middle's height, `r` from its centre, from `a` to `b` degrees. */
export const around = (r: number, a: number, b: number, n = 8): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const p = onOrb(a + ((b - a) * i) / n, 0, r);
    return [p[0], p[1]];
  });

/** Turned by `deg` around an axis through `at`. */
export function turned(g: THREE.BufferGeometry, axis: 'x' | 'y' | 'z', deg: number, at: V3): THREE.BufferGeometry {
  const r = (deg * Math.PI) / 180;
  g.translate(-at[0], -at[1], -at[2]);
  if (axis === 'x') g.rotateX(r);
  else if (axis === 'y') g.rotateY(r);
  else g.rotateZ(r);
  return g.translate(...at);
}

/** A part made along +y, stood up (+y becomes up). */
export const upright = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const edge = g.userData.edge as boolean[] | undefined;
  g.rotateX(Math.PI / 2);
  if (edge) g.userData.edge = edge;
  return g;
};

/** Which of a part's triangles are cut edges (a thin sloping strip), to be drawn worn; ask before turning it off the axes. */
export function cutEdges(g: THREE.BufferGeometry): boolean[] {
  if (g.userData.edge) return g.userData.edge as boolean[];
  const pos = g.getAttribute('position');
  const [a, b, c, f] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  return Array.from({ length: pos.count / 3 }, (_, t) => {
    a.fromBufferAttribute(pos, t * 3);
    b.fromBufferAttribute(pos, t * 3 + 1).sub(a);
    c.fromBufferAttribute(pos, t * 3 + 2).sub(a);
    f.crossVectors(b, c);
    const thin = f.length() / (Math.max(b.length(), c.length(), b.distanceTo(c)) || 1);
    f.normalize();
    return Math.max(Math.abs(f.x), Math.abs(f.y), Math.abs(f.z)) < 0.93 && thin < 1.9;
  });
}

/** The parts of a model, put together as one shape. */
export class Build {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(p: Paint, ...geoms: THREE.BufferGeometry[]): this {
    for (const g of geoms) {
      const pos = g.getAttribute('position');
      const n = pos.count;
      const color = new Float32Array(n * 3);
      const metal = new Float32Array(n).fill(p.metal);
      const edge = cutEdges(g);
      for (let t = 0; t < n; t++) {
        const k = (edge[Math.floor(t / 3)] ? (p.worn ?? 1) : 1) * (p.shade?.(pos.getX(t), pos.getY(t), pos.getZ(t)) ?? 1);
        color.set([p.tint[0] * k, p.tint[1] * k, p.tint[2] * k], t * 3);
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
    g.userData.shared = true;
    return g;
  }
}

/** Made here: its shape is everybody's, never thrown away with the one that held it. */
export const isPart = (o: THREE.Object3D): boolean => o instanceof THREE.Mesh && !!(o.geometry as THREE.BufferGeometry).userData.shared;

/** A muzzle's dark hole, just off its front. */
export const bore = (x: number, y: number, z: number, r: number): THREE.BufferGeometry => tube([[y - 0.5, r], [y + 0.15, r]], x, z, 12);
/** `n` things in a row along +y. */
export const row = <T>(n: number, from: number, step: number, make: (y: number) => T): T[] => Array.from({ length: n }, (_, i) => make(from + i * step));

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

let shine: THREE.DataTexture | null = null;
/**
 * A material of one's own, to tint or fade by itself (a crate, darker as it breaks); it costs no more than the shared one.
 * Its `userData.alarm.value`, 0 to 1, turns what is lit red (the tech crate under attack).
 */
export function ownMaterial(onFloor = false): THREE.MeshMatcapMaterial {
  const m = new THREE.MeshMatcapMaterial({ matcap: (shine ??= shineTexture()), vertexColors: true, transparent: onFloor });
  const alarm = { value: 0 };
  m.userData.alarm = alarm;
  m.onBeforeCompile = (s) => {
    s.uniforms.alarm = alarm;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float metal;\nvarying float vMetal;\nuniform float alarm;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nif ( max( color.g, color.b ) > 1.2 ) vColor.rgb = mix( vColor.rgb, vec3( 2.5, 0.5, 0.3 ), alarm );')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMetal = metal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMetal;').replace(
      'vec4 matcapColor = texture2D( matcap, uv );',
      // (each kind in its half of the picture, scaled by 1.9: the colours are the paint's own in full light)
      'vec2 half0 = vec2( clamp( uv.x, 0.01, 0.99 ) * 0.5, uv.y );\n\tvec4 matcapColor = 1.55 * mix( texture2D( matcap, half0 ), texture2D( matcap, half0 + vec2( 0.5, 0.0 ) ), vMetal );',
    );
  };
  return m;
}

const shared: (THREE.MeshMatcapMaterial | undefined)[] = [];
/** The one material of everything made here; `onFloor`: the same, drawn after the blood and the marks on the floor. */
export const partMaterial = (onFloor = false): THREE.MeshMatcapMaterial => (shared[Number(onFloor)] ??= ownMaterial(onFloor));
