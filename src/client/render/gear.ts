// What each Orb type wears (Erick, 03/12/2026: the skin and colours stay the player's, the type is something the Orb wears),
// made in code: it sits on the Orb and turns with the aim (+y is where it aims), never rolling with it. Made over on
// 01/01/2027 out of the weapons' pieces (gearKit.ts, parts.ts: cut edges, metal, paint, real thickness), each read from above
// first (the game's camera), then from the menu's three-quarter view, and placed where no weapon goes through it (the
// flamethrower's tanks swallowed the turbines and the magnet; `npx tsx tools/test-gear-shapes.ts` measures it).
//
// The soldier's: a red headband knotted at the back, two loose tails; the tank's steel plates on its shoulders; the runner's
// two turbines, their flames longer the faster she goes; the bomber's belt of grenades; the collector's magnet on its
// back; the glass's lit visor. The Waves' special enemies' are in foeGear.ts.
import * as THREE from 'three';
import type { OrbType } from '../../sim/orbTypes';
import type { FoeKind } from '../../sim/player';
import type { PowerKind } from '../waves';
import { foeShapes, makeFoeGear } from './foeGear';
import { bolt, facing, fade, kept, kit, moved, pot, rad, ringed, sheet, spot, stood, wrap, type Gear, type P2 } from './gearKit';
import { AMBER, ARMOUR, around, box, BRASS, Build, DARK, HOLE, hose, lit, onOrb, ownMaterial, paint, PALE, plate, RED, slab, STEEL, tube, turned, upright, WHITE, type V3 } from './parts';

export type { Gear } from './gearKit';

/** What an Orb may wear: an Orb type's gear, a special enemy's, or the helmet of those who attack the Waves' tech crate. */
export type GearKind = OrbType | FoeKind | 'raider';

/** What an Orb of `type` wears (`loot`: what the Thief's crate holds), or null for nothing. */
export function makeGear(type: GearKind, loot: string | null = null): Gear | null {
  switch (type) {
    case 'soldier':
      return soldier();
    case 'bomber':
      return plain('bomber', bomberShape);
    case 'tank':
      return plain('tank', tankShape);
    case 'glass':
      return glass();
    case 'runner':
      return runner();
    case 'collector':
      return collector();
    default:
      return makeFoeGear(type, (loot ?? 'permDamage') as PowerKind);
  }
}

/** One still shape, nothing that moves. */
const plain = (key: string, make: () => THREE.BufferGeometry): Gear => {
  const k = kit();
  k.wear(kept(key, make));
  return k.done();
};

/** Makes the shapes worn in a run while it loads: an enemy's, first made in the middle of a wave, was a stutter. */
export function prepareGear(): void {
  for (const [key, make] of [...Object.entries({ soldier: soldierShape, bomber: bomberShape, tank: tankShape, glass: glassShape, runner: runnerShape, collector: collectorShape }), ...foeShapes]) kept(key, make);
}

const KINDS: GearKind[] = ['soldier', 'bomber', 'tank', 'glass', 'runner', 'collector', 'guard', 'healer', 'nest', 'leech', 'dasher', 'drone', 'bubble', 'thief', 'raider'];
/** One of each, to draw them before the fight (src/client/rehearsal.ts). */
export const gearSamples = (): THREE.Object3D[] => KINDS.flatMap((kind) => makeGear(kind)?.group ?? []);

// ------------------------------------------------------------------ the tank

/** Steel armour on its shoulders, two plates each side, bolted, and an engine's grille behind. */
function tankShape(): THREE.BufferGeometry {
  const b = new Build();
  for (const s of [1, -1]) {
    const side = spot(s * 84, 28);
    const low = spot(s * 84, 1);
    const m = (p: P2[]): P2[] => p.map(([u, v]) => [u * s, v] as const);
    // The lower plate, its edge striped, under the upper one
    b.add(DARK, wrap(low, m([[-33, -16], [33, -16], [39, -9], [39, 16], [-39, 16], [-39, -9]]), 53.6, 50.4, 1.1));
    for (let i = -3; i <= 3; i++) b.add(AMBER, wrap(low, m([[i * 9.4 - 4.2, -13.5], [i * 9.4 + 0.6, -13.5], [i * 9.4 + 4.8, -6], [i * 9.4, -6]]), 54.1, 53.2, 0.3));
    b.add(DARK, wrap(side, m([[-36, -22], [36, -22], [42, -15], [31.5, 13], [25, 19], [-25, 19], [-31.5, 13], [-42, -15]]), 54.6, 50.4, 1.4));
    b.add(ARMOUR, wrap(side, m([[-33, -18.5], [33, -18.5], [37.5, -13.5], [28.5, 11], [22.5, 16], [-22.5, 16], [-28.5, 11], [-37.5, -13.5]]), 57.2, 54, 1.7));
    // A raised rib down its middle and its bolts
    b.add(PALE, wrap(side, m([[-6.5, -16], [6.5, -16], [4.6, 13.5], [-4.6, 13.5]]), 59.2, 56.6, 1.5));
    for (const [u, v] of [[-30, -11.5], [30, -11.5], [-22, 9.5], [22, 9.5]] as const) b.add(PALE, stood(bolt(2.9), side, u * s, v, 57.1));
    b.add(HOLE, ...[-1, 1].map((k) => wrap(side, m([[k * 17 - 5, -8], [k * 17 + 5, -8], [k * 17 + 4.4, -4.6], [k * 17 - 4.4, -4.6]]), 57.5, 56.8, 0.2)));
  }
  // The engine's grille, behind
  const back = spot(180, 13);
  b.add(DARK, wrap(back, [[-22, -14], [22, -14], [25, -10], [20, 11], [16, 14], [-16, 14], [-20, 11], [-25, -10]], 53.7, 50.4, 1.2));
  for (const v of [-8.4, -2.8, 2.8, 8.4]) b.add(HOLE, wrap(back, [[-17 + v * 0.16, v - 1.6], [17 - v * 0.16, v - 1.6], [17 - v * 0.16, v + 1.6], [-17 + v * 0.16, v + 1.6]], 54, 53.2, 0.1));
  for (const v of [-5.6, 0, 5.6]) b.add(STEEL, wrap(back, [[-18, v - 1], [18, v - 1], [18, v + 1], [-18, v + 1]], 54.8, 53.2, 0.7));
  return b.done();
}

// ------------------------------------------------------------------ the runner

const TURBINE = { x: 31, z: 31, from: -41.5, out: 7 };
/** Two turbines low at its back corners, each on an arm; their fire is drawn apart. */
function runnerShape(): THREE.BufferGeometry {
  const b = new Build();
  const orange = paint(0xf0661c, 0.2, 1.25);
  for (const s of [1, -1]) {
    const { x, z, from } = TURBINE;
    b.add(DARK, wrap(spot(s * 146, -17), [[-12, -9], [12, -9], [15, -5], [15, 5], [11, 9], [-11, 9], [-15, 5], [-15, -5]], 53.8, 50.4, 1.2));
    const way = new THREE.Matrix4().makeTranslation(s * x, from, z).multiply(new THREE.Matrix4().makeRotationZ(s * TURBINE.out * rad)).multiply(new THREE.Matrix4().makeTranslation(0, -from, 0));
    const put = (g: THREE.BufferGeometry): THREE.BufferGeometry => moved(g, way);
    // (along -y: the back)
    const can = (o: readonly P2[], sides = 16): THREE.BufferGeometry => put(tube([...o].reverse().map(([y, r]) => [from - y, r] as const), 0, 0, sides));
    b.add(PALE, can([[0, 6.4], [1.4, 8.6], [5, 9.8]]));
    b.add(HOLE, can([[-0.5, 5.6], [0.4, 5.6]], 12));
    b.add(WHITE, can([[4.6, 9.4], [6, 10.3], [22, 10.3], [25, 9.2]]));
    b.add(orange, can([[10, 10.7], [15, 10.7]]));
    b.add(DARK, can([[7, 10.6], [8.2, 10.6]]), can([[24, 8.4], [25, 9.9], [28.4, 9.9], [29.4, 8.8]]));
    b.add(STEEL, can([[29, 8.9], [39, 6.9], [40, 6.2]], 10));
    b.add(DARK, ...Array.from({ length: 5 }, (_, i) => put(turned(box([1.5, 9.4, 1.5], [0, from - 34.4, 8.1], 0.4), 'y', i * 72, [0, 0, 0]))));
    b.add(lit(2.3, 1.15, 0.35), can([[39.7, 5.1], [40.4, 5.1]], 10));
    // Its wing, and a small one on top
    b.add(WHITE, put(slab([[s * 9, from - 9], [s * 20, from - 22], [s * 21, from - 33], [s * 17, from - 33], [s * 9, from - 25]].map(([p, q]) => [p, q] as const), -1.4, 1.4, 0.7)));
    b.add(orange, put(slab([[s * 17.4, from - 19], [s * 20.3, from - 22.4], [s * 21.4, from - 33.4], [s * 17.2, from - 33.4]], -1.7, 1.7, 0.6)));
    b.add(WHITE, put(plate([[from - 10, 9], [from - 21, 16.5], [from - 28, 16.5], [from - 24, 9]], 0, 2.6, 0.8)));
    // The arm that holds it
    const a = onOrb(s * 148, -15, 52);
    b.add(STEEL, hose([a, [a[0] + s * 1.5, a[1] - 7, a[2] - 1], [s * (x + 1.4), from - 9, z + 2]], 3.1, 6, 6));
    b.add(DARK, put(box([12, 7, 6], [0, from - 12, 8.4], 1.4)));
  }
  return b.done();
}
function runner(): Gear {
  const k = kit();
  k.wear(kept('runner', runnerShape));
  const flame = (r: number): THREE.LatheGeometry => k.keep(new THREE.LatheGeometry([[0.55, 0], [0.9, 0.1], [1, 0.22], [0.82, 0.45], [0.45, 0.75], [0, 1]].map(([x, y]) => new THREE.Vector2(x * r, y)), 12).rotateX(Math.PI) as THREE.LatheGeometry);
  const [outer, inner] = [flame(0.034), flame(0.019)];
  const [fire, core] = [k.glow(0xff8a2c, 0.75), k.glow(0xfff0b0, 0.95)];
  const flames: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const a = s * TURBINE.out * rad;
    const end = 40;
    for (const [g, m] of [[outer, fire], [inner, core]] as const) {
      const f = new THREE.Mesh(g, m);
      f.position.set((s * TURBINE.x + Math.sin(a) * end) * 0.005, (TURBINE.from - Math.cos(a) * end) * 0.005, TURBINE.z * 0.005 - 0.25);
      f.rotation.z = a;
      k.group.add(f);
      flames.push(f);
    }
  }
  const animate = (time: number, speed: number) => {
    flames.forEach((f, i) => {
      const flicker = 0.85 + 0.15 * Math.sin(time * 31 + i * 1.7) + 0.08 * Math.sin(time * 53 + i);
      f.scale.set(1, (0.06 + speed * 0.15) * flicker * (i % 2 ? 0.6 : 1), 1);
    });
  };
  animate(0, 0);
  return k.done(animate);
}

// ------------------------------------------------------------------ the soldier

/** The band (degrees up), tipped up in front, under a crown's foot behind; its knot a little to the left, clear of what
 *  hangs behind. */
const CLOTH = { low: 28, high: 48, tip: -15, knot: 214 };
const BAND = paint(0xd8262c, 0.06, 1);
const HEM = paint(0x8e1218, 0.05, 1);
const THREAD = lit(1.05, 0.62, 0.5);
/** A cloth band, creased towards its knot, hemmed and sewn. */
function soldierShape(): THREE.BufferGeometry {
  const b = new Build();
  const { low, high, tip, knot } = CLOTH;
  const chart = ringed(-tip);
  const mid = (low + high) / 2;
  /** How near the knot, 0 to 1: the cloth gathers there. */
  const near = (u: number): number => Math.max(0, 1 - Math.abs(((u - knot + 540) % 360) - 180) / 62) ** 1.6;
  const on = (u: number, t: number, lift = 0): V3 => {
    const k = near(u);
    const v = mid + (t - 0.5) * (high - low) * (1 - 0.52 * k);
    // (the creases: shallow waves running along it, deeper where it gathers)
    const w = Math.sin(t * 15 + 2.2 * Math.sin(u * rad * 2 + 0.7)) * (0.34 + 0.9 * k) + Math.sin(t * 7.5 - 1.4 * Math.sin(u * rad * 3)) * 0.3;
    const puff = 3.1 * (1 - Math.abs(2 * t - 1) ** 5);
    const d = chart(-u, v).multiplyScalar(50.3 + puff + w * Math.min(1, puff / 2) + k * 1.2 + lift);
    return [d.x, d.y, d.z + 50];
  };
  const N = 72;
  b.add(BAND, sheet(10, N, (i, j) => on((j / N) * 360, 0.04 + (i / 10) * 0.92), true));
  for (const [f, g] of [[0, 0.1], [0.9, 1]]) b.add(HEM, sheet(2, N, (i, j) => on((j / N) * 360, f + ((g - f) * i) / 2, i === 1 ? 0.9 : 0.1), true));
  // The stitches along each hem
  const S = 46;
  for (const t of [0.17, 0.83]) b.add(THREAD, ...Array.from({ length: S }, (_, i) => ((i + 0.5) / S) * 360).filter((u) => near(u) < 0.45).map((u) => sheet(1, 1, (i, j) => on(u + (j - 0.5) * 3.6, t + (i - 0.5) * 0.04, 0.35))));
  // The knot: the cloth wrapped once around the gathered ends
  const put = (g: THREE.BufferGeometry, r: number): THREE.BufferGeometry => stood(g, chart, -knot, mid, r);
  b.add(HEM, put(pot([[-1.4, 9.6], [2, 10.4], [5.5, 7.4], [6.6, 3]], 0, 0, 10).scale(1.15, 0.82, 1), 52));
  b.add(BAND, put(box([8.4, 17, 8.4], [0, 0, 3.4], 2.9), 52));
  b.add(HEM, put(box([1, 15, 8.9], [-1.9, 0, 3.6], 0.4), 52), put(box([0.9, 14.4, 8.9], [1.7, 0, 3.6], 0.4), 52));
  return b.done();
}
const PIECES = 12;
function soldier(): Gear {
  const k = kit();
  k.wear(kept('soldier', soldierShape));
  const root = ringed(-CLOTH.tip)(-CLOTH.knot, (CLOTH.low + CLOTH.high) / 2).multiplyScalar(54 * 0.005);
  // Its two tails: cloth with two faces and a fold along its middle, its points moved every frame
  const tails = [-1, 1].map((side) => {
    const g = k.keep(new THREE.BufferGeometry());
    const n = (PIECES + 1) * 5;
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = i % 5 === 0 || i % 5 === 4 ? HEM.tint : BAND.tint;
      const s = i % 5 === 2 ? 0.86 : 1;
      col.set([c[0] * s, c[1] * s, c[2] * s], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('metal', new THREE.BufferAttribute(new Float32Array(n), 1));
    const index: number[] = [];
    for (let i = 0; i < PIECES; i++) for (let j = 0; j < 4; j++) index.push(i * 5 + j, i * 5 + 5 + j, i * 5 + 1 + j, i * 5 + 1 + j, i * 5 + 5 + j, i * 5 + 6 + j);
    g.setIndex(index);
    const mesh = new THREE.Mesh(g, clothMaterial());
    mesh.frustumCulled = false;
    k.group.add(mesh);
    return { g, side };
  });
  const animate = (time: number, speed: number) => {
    const rate = 7 + speed * 9;
    for (const { g, side } of tails) {
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const spread = (0.46 - speed * 0.2) * side;
      for (let i = 0; i <= PIECES; i++) {
        const u = i / PIECES;
        const wave = Math.sin(time * rate - u * 5 + side) * 0.035 * u;
        const angle = spread + wave * 3;
        const len = u * 0.25 * (side < 0 ? 1 : 0.84);
        const x = root.x + side * 0.012 + Math.sin(angle) * len;
        const y = root.y - Math.cos(angle) * len;
        const z = root.z - u * u * 0.07 * (1 - speed * 0.6) + wave * 0.5;
        const half = (0.05 + 0.03 * Math.sin(Math.min(1, u * 1.5) * Math.PI * 0.5)) / 2 * (i === 0 ? 0.55 : 1);
        for (let j = 0; j < 5; j++) {
          const w = (j - 2) / 2;
          // (a swallow-tail cut at the end; the middle folded up, the edges rolled under)
          const cut = i === PIECES ? (1 - Math.abs(w)) * -0.03 + 0.012 : 0;
          const fold = (1 - Math.abs(w)) * 0.011 - (Math.abs(w) > 0.9 ? 0.005 : 0);
          p.setXYZ(i * 5 + j, x + Math.cos(angle) * half * w, y + Math.sin(angle) * half * w - cut, z + fold);
        }
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    }
  };
  animate(0, 0);
  return k.done(animate);
}
let cloth: THREE.Material | null = null;
/** The parts' material seen from both sides (the loose cloth). */
const clothMaterial = (): THREE.Material => {
  if (!cloth) (cloth = ownMaterial()).side = THREE.DoubleSide;
  return cloth;
};

// ------------------------------------------------------------------ the bomber

const LEATHER = paint(0x6b4526, 0.08, 1.45);
/** A grenade small enough for a belt, around the upright axis, its lever down the side to -x. */
function belted(b: Build, put: (g: THREE.BufferGeometry) => THREE.BufferGeometry): void {
  const rings: P2[] = [[-9.4, 3], [-8.6, 5.4], [-6.4, 7.6], [-5.6, 7.1], [-4.8, 8.3], [-0.8, 9], [0, 8.1], [0.8, 8.9], [4.4, 7.9], [5.2, 6.7], [6, 6.6], [8, 4.4]];
  const sides = 12;
  // (every third side pressed in: the grooves between its segments)
  const at = (i: number, j: number): V3 => {
    const [z, r] = rings[i];
    const k = j % 3 === 0 && i > 1 && i < rings.length - 1 ? r - 1.6 : r;
    const a = (j / sides) * Math.PI * 2;
    return [Math.cos(a) * k, Math.sin(a) * k, z];
  };
  b.add(paint(0x88a244, 0.12), put(sheet(rings.length - 1, sides, at, true, [0, 0, 0])));
  b.add(AMBER, put(pot([[6.8, 5.4], [8.4, 4.8]], 0, 0, 10)));
  b.add(PALE, put(pot([[8, 3.6], [8.8, 4.4], [11, 4.4], [12.2, 3]], 0, 0, 8)));
  b.add(STEEL, put(turned(plate([[-3, 10.6], [-3, 12.6], [5, 13], [8.4, 10.8], [10.6, 4], [11, -3.6], [9.2, -3.6], [8.6, 3.4], [6.6, 8.6], [4.4, 10.6]], 0, 3.2, 0.6), 'z', 90, [0, 0, 0])));
  b.add(BRASS, put(hose(Array.from({ length: 7 }, (_, i) => [3.4 + Math.cos((i / 6) * Math.PI * 2) * 2.6, -3.6, 9.6 + Math.sin((i / 6) * Math.PI * 2) * 2.6] as V3), 0.75, 10, 4)));
}
const BELT = -14;
/** A leather belt below the middle, grenades hung from it (none in front: the weapon). */
function bomberShape(): THREE.BufferGeometry {
  const b = new Build();
  const tilt = ringed(5);
  const on = (az: number, el: number, r: number): V3 => {
    const d = tilt(-az, el).multiplyScalar(r);
    return [d.x, d.y, d.z + 50];
  };
  const N = 60;
  const across: P2[] = [[BELT - 7.5, 50.2], [BELT - 7.5, 52.8], [BELT - 6.4, 53.8], [BELT + 6.4, 53.8], [BELT + 7.5, 52.8], [BELT + 7.5, 50.2]];
  b.add(LEATHER, sheet(across.length - 1, N, (i, j) => on((j / N) * 360, across[i][0], across[i][1]), true));
  // (its seams)
  const S = 52;
  for (const v of [BELT - 5.2, BELT + 5.2]) b.add(lit(0.95, 0.72, 0.42), ...Array.from({ length: S }, (_, i) => sheet(1, 1, (k, j) => on((i * 360) / S + (j - 0.5) * 3.6, v + (k - 0.5) * 0.8, 54))));
  for (const az of [58, 88, 118, 150, 210, 242, 272, 302]) {
    const p = on(az, BELT, 54);
    const a = Math.atan2(p[1], p[0]) - Math.PI / 2;
    const l = Math.hypot(p[0], p[1]);
    // A loop of leather and its stud hold each one
    b.add(LEATHER, wrap(tilt, [[-az - 4.6, BELT - 9], [-az + 4.6, BELT - 9], [-az + 4.6, BELT + 9], [-az - 4.6, BELT + 9]], 55.6, 53, 0.9, { inch: 0.9 }));
    b.add(BRASS, stood(pot([[0, 1.8], [0.9, 1.8], [1.7, 1]], 0, 0, 8), tilt, -az, BELT + 5.6, 55.4));
    const way = new THREE.Matrix4().makeTranslation(p[0] + (p[0] / l) * 8.2, p[1] + (p[1] / l) * 8.2, p[2] - 11).multiply(new THREE.Matrix4().makeRotationZ(a));
    belted(b, (g) => moved(g, way));
  }
  // The buckle, behind
  b.add(PALE, wrap(tilt, [[168, BELT - 9.6], [192, BELT - 9.6], [192, BELT + 9.6], [168, BELT + 9.6]], 56, 53, 1, { inch: 1, holes: [[[173, BELT - 5], [187, BELT - 5], [187, BELT + 5], [173, BELT + 5]]] }));
  b.add(STEEL, wrap(tilt, [[178.6, BELT - 6], [181.4, BELT - 6], [181.4, BELT + 6], [178.6, BELT + 6]], 56.6, 53.4, 0.7, { inch: 0.7 }));
  return b.done();
}
// ------------------------------------------------------------------ the collector

/** Where it stands: behind, to the left of the flamethrower's tanks, far below a crown (test-gear-shapes.ts), and in sight on
 *  the menu's Orbs. */
const MAGNET = { az: -145, out: 70, z: 50, lean: 18, size: 0.86 };
/** A point of the magnet's own frame (x across it, y towards its poles, z its face) to the Orb's. */
const magnetFrame = (): THREE.Matrix4 => {
  const m = new THREE.Matrix4().makeRotationZ(-MAGNET.az * rad);
  m.multiply(new THREE.Matrix4().makeRotationX(-MAGNET.lean * rad));
  const d = facing(MAGNET.az, 0);
  m.setPosition(d.x * MAGNET.out, d.y * MAGNET.out, MAGNET.z);
  return m.multiply(new THREE.Matrix4().makeScale(MAGNET.size, MAGNET.size, MAGNET.size));
};
/** A horseshoe magnet on its back, its poles out behind: its U is read from above. */
function collectorShape(): THREE.BufferGeometry {
  const b = new Build();
  const frame = magnetFrame();
  const put = (g: THREE.BufferGeometry): THREE.BufferGeometry => moved(g, frame);
  const [R1, R0, H] = [20, 9.4, 5.6];
  const bend = (r: number, a: number, z: number, n = 14): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => [Math.cos((a + ((z - a) * i) / n) * rad) * r, Math.sin((a + ((z - a) * i) / n) * rad) * r]);
  const u = (from: number, to: number): P2[] => [[R1, to], ...[...bend(R1, 0, -180)].map(([x, y]): P2 => [x, y + from]), [-R1, to], [-R0, to], ...bend(R0, -180, 0).map(([x, y]): P2 => [x, y + from]), [R0, to]];
  b.add(RED, put(slab(u(0, 15), -H, H, 1.7)));
  for (const s of [-1, 1]) {
    const x = (s * (R1 + R0)) / 2;
    b.add(DARK, put(box([R1 - R0 + 1.4, 3.4, H * 2 + 1.4], [x, 15.8, 0], 1.2)));
    b.add(PALE, put(box([R1 - R0, 12, H * 2], [x, 22.6, 0], 1.8)));
    b.add(lit(0.5, 1.9, 2.4), put(box([R1 - R0 - 4, 1.2, H * 2 - 4], [x, 28.7, 0], 0.4)));
    // Copper wound on each arm
    b.add(BRASS, ...[0, 3, 6, 9].map((y) => put(box([R1 - R0 + 2.4, 2.5, H * 2 + 2.4], [x, y + 1, 0], 1.1))));
  }
  // What holds it: a foot on the Orb, a block at the bend, its lamp
  const foot = spot(MAGNET.az, 0);
  b.add(DARK, wrap(foot, [[-10, -15], [10, -15], [14, -11], [14, 11], [10, 15], [-10, 15], [-14, 11], [-14, -11]], 54, 50.4, 1.3));
  b.add(DARK, put(box([15, 13, H * 2 + 4], [0, -15.5, 0], 2)));
  b.add(STEEL, put(box([8, 8, H * 2 + 8], [0, -19, 0], 1.6)));
  b.add(lit(0.4, 1.8, 2.3), put(box([6, 4, 1.4], [0, -14.5, H + 2.2], 0.5)));
  for (const [x, v] of [[-9.5, -10.5], [9.5, -10.5], [-9.5, 10.5], [9.5, 10.5]] as const) b.add(PALE, stood(bolt(2), foot, x, v, 53.9));
  return b.done();
}
function collector(): Gear {
  const k = kit();
  k.wear(kept('collector', collectorShape));
  // The current between its poles: a few crooked lines, one at a time, and a light at each pole
  const frame = magnetFrame();
  const holder = new THREE.Group();
  holder.matrixAutoUpdate = false;
  holder.matrix.copy(new THREE.Matrix4().makeTranslation(0, 0, -0.25).multiply(new THREE.Matrix4().makeScale(0.005, 0.005, 0.005)).multiply(frame));
  k.group.add(holder);
  const light = k.glow(0x7fe9ff, 0.9);
  const soft = k.glow(0x35c8ff, 0.35, true);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const arcs = Array.from({ length: 4 }, (_, n) => {
    const pts = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(-14.7 + (i / 7) * 29.4, 29 + Math.sin((i / 7) * Math.PI) * (5 + n) + (i % 7 ? rnd() * 3 : 0), i % 7 ? rnd() * 3.4 : 0));
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < 7; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    const mesh = new THREE.Mesh(k.keep(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 21, 0.95, 4)), light);
    holder.add(mesh);
    return mesh;
  });
  const disc = k.keep(new THREE.CircleGeometry(1, 28));
  fade(disc, Array.from({ length: disc.getAttribute('position').count }, (_, i) => (i === 0 ? 1 : 0)));
  const halo = new THREE.Mesh(disc, soft);
  halo.position.set(0, 31, 0);
  holder.add(halo);
  const animate = (time: number) => {
    const on = Math.floor(time * 14) % 9;
    arcs.forEach((a, i) => (a.visible = on % 4 === i && on < 7));
    halo.scale.set(27, 17 + 2 * Math.sin(time * 9), 1);
    soft.opacity = on < 7 ? 0.75 : 0.3;
  };
  animate(0);
  return k.done(animate);
}

// ------------------------------------------------------------------ the glass

const VISOR = { el: 29, wide: 76, high: 15 };
/** The outline of the visor, `grow` degrees bigger: pointed at both ends, swept up there. */
const visor = (grow: number, from = -1, to = 1, k = 1): P2[] => {
  const N = 18;
  const w = VISOR.wide + grow * 1.7;
  const edge = (s: 1 | -1): P2[] =>
    Array.from({ length: N + 1 }, (_, i): P2 => {
      const t = from + ((to - from) * i) / N;
      const half = (VISOR.high * (1 - Math.abs(t) ** 2.4) + grow) * k;
      return [t * w, VISOR.el + 11 * t * t + s * half];
    });
  return [...edge(-1), ...edge(1).reverse()];
};
/** A pointed visor of thick lit glass in a metal frame. */
function glassShape(): THREE.BufferGeometry {
  const b = new Build();
  const chart = ringed(0);
  const o = { step: 7, inch: 1.1 };
  const clean = (p: P2[]): P2[] => p.filter((q, i) => Math.hypot(q[0] - p[(i + 1) % p.length][0], q[1] - p[(i + 1) % p.length][1]) > 0.8);
  b.add(DARK, wrap(chart, clean(visor(4)), 53.6, 50.4, 1.3, { ...o, holes: [clean(visor(0.4)).reverse()] }));
  const dome = (u: number, v: number): number => 2.4 * Math.max(0, 1 - ((v - VISOR.el - 11 * (u / VISOR.wide) ** 2) / VISOR.high) ** 2) * Math.max(0, 1 - Math.abs(u / VISOR.wide) ** 3);
  /** Where a point is on the glass: across (-1 to 1) and up (-1 to 1). */
  const where = (x: number, y: number, z: number): P2 => {
    const u = Math.atan2(x, y) / rad / VISOR.wide;
    const v = Math.asin((z - 50) / Math.hypot(x, y, z - 50)) / rad;
    return [u, (v - VISOR.el - 11 * u * u) / (VISOR.high * Math.max(0.2, 1 - Math.abs(u) ** 2.4))];
  };
  const glassy = { ...lit(0.3, 1.16, 1.36), shade: (x: number, y: number, z: number) => {
    const [u, v] = where(x, y, z);
    return 0.62 + 0.5 * Math.max(0, v) ** 1.5 + 0.34 * Math.exp(-((v + 0.55) ** 2) * 9) * (1 - u * u);
  } };
  b.add(glassy, wrap(chart, clean(visor(0.6)), 51.6, 50.2, 0.6, { ...o, step: 3.4, swell: dome }));
  // Two glints across it
  const glint = (u: number, w: number): P2[] => [[u - w, VISOR.el - 8.6], [u + w, VISOR.el - 8.6], [u + w + 7, VISOR.el + 9.4], [u - w + 7, VISOR.el + 9.4]];
  for (const [u, w] of [[13, 4.2], [22.5, 1.5]] as const) b.add(lit(1.5, 2, 2.1), wrap(chart, glint(u, w), 52.1, 51, 0.1, { step: 3.4, swell: dome }));
  // The hinges at its ends
  for (const s of [-1, 1]) b.add(PALE, stood(pot([[-1, 4.4], [1.6, 4.4], [2.6, 3.2]], 0, 0, 10), chart, s * (VISOR.wide + 2), VISOR.el + 11.4, 52)), b.add(DARK, stood(pot([[2.4, 1.8], [3.2, 1.6]], 0, 0, 6), chart, s * (VISOR.wide + 2), VISOR.el + 11.4, 52));
  return b.done();
}
function glass(): Gear {
  const k = kit();
  k.wear(kept('glass', glassShape));
  // Its light spilling past the frame, brightest against it
  const chart = ringed(0);
  const [inner, outer] = [visor(4), visor(13)];
  const N = inner.length;
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i <= N; i++)
    for (const [l, r, c] of [[inner, 52.6, 1], [outer, 50.9, 0]] as const) {
      const d = chart(l[i % N][0], l[i % N][1]).multiplyScalar(r * 0.005);
      pos.push(d.x, d.y, d.z);
      col.push(c);
    }
  const g = k.keep(new THREE.BufferGeometry());
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fade(g, col);
  g.setIndex(Array.from({ length: N }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const halo = k.glow(0x3fe0ff, 0.5, true);
  k.group.add(new THREE.Mesh(g, halo));
  return k.done((time) => {
    halo.opacity = 0.26 + 0.12 * Math.sin(time * 3.2);
  });
}
