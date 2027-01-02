// The game's other things, made here in code like the weapons (guns.ts) out of the pieces of parts.ts: what flies (the
// rocket, the grenade, the molotov, the cases), what lies on the floor (the first-aid case), the nuke an Orb carries, the
// turret, the mine and the crates. The knives are still the original's (Erick, 01/01/2027). One shape each, shared by all
// of its kind. Units: 200 a map cell like the weapons, 400 for what the original drew at half size (the first four:
// PROP_SCALE); z up.
import * as THREE from 'three';
import { AMBER, BRASS, box, Build, DARK, GRIP, HOLE, hose, hug, lit, OLIVE, onOrb, paint, PALE, partMaterial, plate, RED, slab, STEEL, tube, turned, upright, WHITE, type Paint, type V3 } from './parts';

const GOLD = paint(0xf0b02c, 0.45, 1.25);
const at0: V3 = [0, 0, 0];
/** `n` copies around the upright axis. */
const ring = (n: number, make: (i: number) => THREE.BufferGeometry, from = 0): THREE.BufferGeometry[] => Array.from({ length: n }, (_, i) => turned(make(i), 'z', from + (i * 360) / n, at0));
/** A turned part standing up. */
const pot = (outline: readonly (readonly [number, number])[], x = 0, y = 0, sides = 16, from = 0): THREE.BufferGeometry => upright(tube(outline, 0, 0, sides, from)).translate(x, y, 0);

const MAKERS = {
  /** The first-aid case, 80 wide. */
  life: () => {
    const b = new Build();
    b.add(WHITE, box([80, 80, 14], [0, 0, 7.5], 4));
    // (the lid bright and the cross large, raised: what is read from above, at a few pixels)
    b.add(lit(1.12, 1.14, 1.18), box([79, 79, 9], [0, 0, 16], 3));
    b.add(DARK, box([82.5, 82.5, 2.6], [0, 0, 12.2], 1), ...[-1, 1].flatMap((x) => [-1, 1].map((y) => box([13, 13, 13], [x * 36.5, y * 36.5, 7.2], 3))));
    b.add(PALE, ...[-20, 20].map((x) => box([9, 4, 9], [x, -41, 12], 1.2)));
    b.add(DARK, box([30, 5, 5], [0, 43, 12], 1.6));
    b.add(paint(0x0b6b2e), box([68, 27, 3], [0, 0, 20.4], 1.2), box([27, 68, 3], [0, 0, 20.4], 1.2));
    b.add(lit(0.12, 1.22, 0.34), box([62, 21, 5], [0, 0, 21.6], 1.8), box([21, 62, 5], [0, 0, 21.6], 1.8));
    return b.done();
  },
  grenade: () => {
    const b = new Build();
    b.add(paint(0x35471f), pot([[-20, 6], [-17, 11], [-8, 13.6], [2, 13.6], [10, 10.5], [13, 7]], 0, 0, 12));
    // The segments
    for (const [z, r, h, w] of [[-13.2, 12, 6.6, 7], [-4.6, 14, 7.4, 8.6], [4.2, 12.9, 7, 7.8]])
      b.add(paint(0x7f9440, 0.1, 1.4), ...ring(8, () => turned(box([w, 4.6, h], [0, r, z], 1.3), 'x', z * 1.1, [0, r, z])));
    b.add(STEEL, pot([[12, 6.4], [13, 7.8], [18, 7.8], [20, 6]], 0, 0, 10));
    // The lever, down its side, and the pin's ring
    b.add(PALE, plate([[-5, 19.5], [-5, 22.5], [10, 23.4], [17, 19], [21, 5], [22.4, -11], [19.6, -11], [18, 4], [14, 15.6], [8.6, 19.6]], 0, 7.4, 0.8));
    b.add(BRASS, hose(Array.from({ length: 9 }, (_, i) => [-12 + Math.cos((i / 8) * Math.PI * 2) * 6, 1, 17 + Math.sin((i / 8) * Math.PI * 2) * 6] as V3), 1.2, 16, 5), turned(pot([[0, 1.3], [7, 1.3]], 0, 0, 6), 'y', -90, at0).translate(-2, 1, 17));
    return b.done();
  },
  molotov: () => {
    const b = new Build();
    b.add(paint(0x3f7a3a, 0.65, 1.2), pot([[-27, 11.5], [-25, 14.5], [8, 14.5], [15, 13], [27, 6], [44, 5.4], [45, 6.8], [49, 6.8], [50, 5.4]], 0, 0, 14));
    b.add(paint(0xe8dcb8), pot([[-17, 15.1], [3, 15.1]], 0, 0, 14));
    b.add(RED, pot([[-11, 15.5], [-4, 15.5]], 0, 0, 14));
    // The rag, its end on fire
    b.add(paint(0xc9b184), hose([[0, 0, 46], [0.6, 0, 56], [5, 1.5, 62], [11, 2, 58], [13, 2, 51]], 3.6, 10, 6));
    b.add(lit(2.1, 0.85, 0.16), pot([[55, 2], [61, 6.4], [68, 6], [77, 2.6], [84, 0.4]], 1, 0, 8));
    b.add(lit(2.2, 1.7, 0.6), pot([[60, 1], [64, 3.6], [71, 2.6], [77, 0.4]], 1.6, -4.6, 7));
    return b.done();
  },
  /** Along +y, its tail at 0 (the flame goes there). */
  rocket: () => {
    const b = new Build();
    b.add(DARK, tube([[0, 8.4], [1.4, 9.4], [9, 6.4], [13, 6.4]], 0, 0, 12));
    b.add(lit(2, 1, 0.3), tube([[-0.6, 6], [0.6, 6]], 0, 0, 10));
    b.add(OLIVE, tube([[11, 8.4], [13, 10], [60, 10], [62, 8.6]], 0, 0, 14));
    b.add(AMBER, tube([[46, 10.5], [53, 10.5]], 0, 0, 14));
    b.add(DARK, tube([[59, 9.6], [60, 11], [64, 11], [65, 9.6]], 0, 0, 14));
    b.add(RED, tube([[63, 10], [67, 12.6], [77, 11.8], [87, 7.8], [94, 3.4]], 0, 0, 14));
    b.add(PALE, tube([[92, 4], [94, 4], [100, 1.2], [103, 0.8]], 0, 0, 8));
    for (const a of [45, 135, 225, 315]) b.add(DARK, turned(plate([[3, 7], [3, 20], [6, 22.5], [14, 22.5], [33, 9]], 0, 2.6, 0.8), 'y', a, at0));
    return b.done();
  },
  /** An empty case, along y (200 a cell). */
  casing: () =>
    new Build()
      .add(BRASS, tube([[-8, 3.3], [-6.8, 3.3], [-6.2, 2.5], [-5.4, 3.1], [3.6, 3.1], [5.6, 2.3], [7.8, 2.3]], 0, 0, 7))
      .add(HOLE, tube([[7.5, 1.7], [7.95, 1.7]], 0, 0, 7))
      .done(),
  /** The bomb on a nuke carrier's back, its sign up. */
  nuke: () => {
    const b = new Build();
    const [az, r] = [-130, 74];
    const c = onOrb(az, 0, r);
    b.add(DARK, hug([-168, -92], [-16, 16]), ...[-1, 1].map((s) => turned(box([7, 26, 14], [0, 58, 50], 1.6), 'z', -az + s * 15, [0, 0, 50])));
    b.add(GOLD, pot([[24, 18], [26, 20.5], [66, 20.5], [68, 18.5]], c[0], c[1], 18));
    b.add(DARK, ...[[22, 6], [41, 5], [59.5, 6]].map(([z, h]) => pot([[z, 20.6], [z + 1, 22.4], [z + h - 1, 22.4], [z + h, 20.6]], c[0], c[1], 18)));
    // The sign: three black blades around a dot on a yellow lid
    b.add(lit(1.35, 1.02, 0.12), pot([[66.5, 18], [69, 18], [70, 17]], c[0], c[1], 24));
    const wedge = (a: number) => {
      const p = (deg: number, k: number): [number, number] => [Math.cos((deg * Math.PI) / 180) * k, Math.sin((deg * Math.PI) / 180) * k];
      return slab([p(a - 30, 5.4), p(a - 30, 15.4), p(a - 10, 15.8), p(a + 10, 15.8), p(a + 30, 15.4), p(a + 30, 5.4)], 69.6, 71.4, 0.5).translate(c[0], c[1], 0);
    };
    b.add(HOLE, wedge(90), wedge(210), wedge(330), pot([[69.6, 3.6], [71.4, 3.2]], c[0], c[1], 12));
    // Pipes down its sides, a lamp
    for (const s of [-1, 1]) b.add(PALE, pot([[26, 2.4], [64, 2.4]], c[0] + s * 15, c[1] - s * 17.5, 8));
    b.add(lit(2.2, 0.25, 0.2), ...[0, 120, 240].map((a) => pot([[66, 2.6], [70, 2.6], [71.6, 1.4]], c[0] + Math.cos(((a + 30) * Math.PI) / 180) * 19.4, c[1] + Math.sin(((a + 30) * Math.PI) / 180) * 19.4, 8)));
    return b.done();
  },
  /** The turret's legs and post, to z 32. */
  turretBase: () => {
    const b = new Build();
    b.add(DARK, ...ring(3, () => plate([[14, 5], [14, 15], [28, 13], [52, 6.5], [52, 2], [44, 2]], 0, 9, 1.4), 60));
    b.add(GRIP, ...ring(3, () => box([17, 13, 6], [0, 52, 3.2], 2), 60));
    b.add(AMBER, ...ring(3, () => turned(box([9.8, 4, 1.6], [0, 38, 11.4], 0.5), 'x', -15, [0, 38, 11.4]), 60));
    b.add(STEEL, pot([[2, 20], [4, 23.5], [10, 23.5], [14, 18], [15, 12]], 0, 0, 12), pot([[14, 9], [33, 9]], 0, 0, 12));
    b.add(DARK, pot([[22, 10.6], [23, 11.6], [27, 11.6], [28, 10.6]], 0, 0, 12));
    return b.done();
  },
  /** Its head, looking to +y, turning around the post. */
  turretHead: () => {
    const b = new Build();
    b.add(DARK, pot([[30, 15], [32, 17], [35, 17]], 0, 0, 14), slab([[-16, -24], [16, -24], [20, -16], [20, 12], [12, 22], [-12, 22], [-20, 12], [-20, -16]], 33, 40, 1.6));
    b.add(GOLD, slab([[-11, -27], [11, -27], [17, -20], [18, 6], [11, 19], [-11, 19], [-18, 6], [-17, -20]], 38, 57, 3));
    b.add(DARK, box([17, 19, 3.6], [0, -9, 57.6], 1.3));
    b.add(GRIP, ...[-15, -9, -3].map((y) => box([13, 2.6, 2], [0, y, 59.8], 0.6)));
    b.add(lit(0.35, 1.8, 2.3), box([13, 2.6, 5.6], [0, 18.6, 50.5], 1), box([7, 4, 1.6], [0, 7, 57], 0.5));
    for (const s of [-1, 1]) {
      b.add(STEEL, tube([[12, 5], [14, 6.8], [32, 6.8], [34, 5]], s * 10.4, 46, 10));
      b.add(PALE, tube([[32, 3.6], [72, 3.6]], s * 10.4, 46, 10));
      b.add(DARK, tube([[64, 4.2], [65.4, 5.8], [76, 5.8], [77.4, 4.8]], s * 10.4, 46, 10));
      b.add(HOLE, tube([[77, 3], [77.7, 3]], s * 10.4, 46, 10));
      b.add(OLIVE, box([11, 24, 17], [s * 24.5, -7, 46], 2));
      b.add(AMBER, box([11.6, 3, 17.6], [s * 24.5, -13, 46], 1.6));
    }
    b.add(DARK, pot([[56, 1], [76, 0.7]], -12, -20, 5));
    b.add(lit(2.2, 0.35, 0.25), pot([[75, 1.2], [78, 1.8], [80, 0.8]], -12, -20, 7));
    return b.done();
  },
  /** 64 wide, lying on the floor; its lamp (in the middle) is drawn by who places it: it blinks. */
  mine: () => {
    const b = new Build();
    b.add(OLIVE, pot([[0, 29], [2, 32], [6, 32], [9.6, 25], [10.4, 25]], 0, 0, 24));
    // (the danger's stripes, on the slope)
    for (let i = 0; i < 12; i++) b.add(i % 2 ? HOLE : AMBER, turned(turned(box([12.6, 8.4, 1.6], [0, 28.6, 8.3], 0.5), 'x', -28, [0, 28.6, 8.3]), 'z', i * 30, at0));
    b.add(DARK, pot([[9.6, 20], [11, 21.4], [13.6, 21.4], [15, 19.6]], 0, 0, 18));
    b.add(STEEL, pot([[14.4, 11], [16, 11.6], [17, 10.4]], 0, 0, 14));
    b.add(PALE, ...ring(3, () => pot([[14, 2.6], [17.4, 2.6], [18.2, 1.6]], 0, 15.6, 8), 30));
    return b.done();
  },
} satisfies Record<string, () => THREE.BufferGeometry>;
export type PropName = keyof typeof MAKERS;

const shapes = new Map<string, THREE.BufferGeometry>();
const kept = (key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry => {
  let g = shapes.get(key);
  if (!g) shapes.set(key, (g = make()));
  return g;
};
/** How big the first four are drawn, in cells a unit: the grenade a third bigger than the original's (a dot from above). */
export const PROP_SCALE: Partial<Record<PropName, number>> = { life: 0.0025, grenade: 0.0034, molotov: 0.0025, rocket: 0.0025 };
/** Its shape, made the first time it is asked for. */
export const propShape = (name: PropName): THREE.BufferGeometry => kept(name, MAKERS[name]);
/** One of them, in the original models' units (`onFloor`: drawn after the blood and the marks, for what lies there). */
export const makeProp = (name: PropName, onFloor = false): THREE.Mesh => new THREE.Mesh(propShape(name), partMaterial(onFloor));

// ------------------------------------------------------------------ crates

/** A crate's paints: its planks (one after the other), the beams, the metal of its corners, what shines in its middle. */
interface CratePaint {
  planks: Paint[];
  beam: Paint;
  metal: Paint;
  rivet: Paint;
  gem?: Paint;
}
const shades = (hex: number, metal = 0): Paint[] => [1, 0.88, 1.08, 0.94, 1.02].map((k) => ({ ...paint(hex, metal, 1.28), tint: paint(hex).tint.map((c) => c * k) as unknown as V3 }));
/** By kind (src/sim/crate.ts CrateTier): wood; the Horde's rare and epic ones; the golden challenge; steel; the tech crate. */
const CRATES: CratePaint[] = [
  { planks: shades(0xaa733a), beam: paint(0x70441f, 0, 1.4), metal: PALE, rivet: DARK },
  { planks: shades(0x3b78c8), beam: paint(0x1d3c6e, 0, 1.5), metal: paint(0xc4e4fa, 1, 1.15), rivet: paint(0x2a5d9c, 0.5), gem: lit(0.3, 1.1, 2.2) },
  { planks: shades(0x8a46cc), beam: paint(0x43206c, 0, 1.5), metal: BRASS, rivet: paint(0x6e4a12, 0.5), gem: lit(1.5, 0.5, 2.2) },
  { planks: shades(0xe3ab2b, 0.35), beam: paint(0x8a5a10, 0.3, 1.5), metal: paint(0xfff0bc, 1, 1.1), rivet: paint(0x8a5a10, 0.5), gem: lit(2.1, 1.5, 0.4) },
  { planks: shades(0x98a1b1, 1), beam: paint(0x4a5160, 1, 1.5), metal: PALE, rivet: paint(0xdfe5ee, 1, 1.1) },
  { planks: shades(0x27324a, 0.55), beam: paint(0x141b2b, 0.5, 1.8), metal: DARK, rivet: lit(0.25, 1.7, 2.1), gem: lit(0.5, 2, 2.3) },
];

/**
 * A crate, 120 wide and 100 tall around its middle: the boards of its lid and sides with the dark between them, a frame of
 * beams, a brace, metal corners with their bolts. `lid` false: nothing across its top (a sign is painted there: the Thief's).
 */
function crate(p: CratePaint, steel: boolean, lid = true): THREE.BufferGeometry {
  const b = new Build();
  b.add(HOLE, box([108, 108, 90], at0, 2));
  // The boards: five on the lid, four on each side; of steel, one plate each, braced
  const around = (make: () => THREE.BufferGeometry[]): THREE.BufferGeometry[] => [0, 90, 180, 270].flatMap((a) => make().map((g) => turned(g, 'z', a, at0)));
  if (steel) {
    b.add(p.planks[0], box([104, 104, 7], [0, 0, 43.4], 1.5), ...around(() => [box([100, 7, 90], [0, 53, 0], 1.5)]));
    b.add(p.beam, ...around(() => [42, -42].map((a) => turned(box([116, 5, 9], [0, 56, 0], 1.4), 'y', a, [0, 56, 0]))));
    b.add(p.rivet, ...around(() => [tube([[58, 3.4], [60, 3.4], [61, 2]], 0, 0, 8)]));
  } else {
    for (let i = 0; i < 5; i++) b.add(p.planks[i % p.planks.length], box([104, 18.4, 7], [0, -41.6 + i * 20.8, 43.4], 1.5));
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < 4; i++) b.add(p.planks[(i * 2 + side) % p.planks.length], turned(box([100, 7, 20], [0, 53.4, -33.6 + i * 22.4], 1.5), 'z', side * 90, at0));
  }
  // The frame: on the lid, down the corners, along the bottom
  for (const s of [-1, 1]) {
    b.add(p.beam, box([118, 13, 8], [0, s * 52.5, 46], 1.8), box([13, 93, 8], [s * 52.5, 0, 46], 1.8));
    for (const t of [-1, 1]) b.add(p.beam, box([13, 13, 96], [s * 53, t * 53, -1], 1.8));
    b.add(p.beam, box([100, 8, 12], [0, s * 56, -43], 1.6), box([8, 100, 12], [s * 56, 0, -43], 1.6));
    b.add(p.beam, box([100, 7, 11], [0, s * 56.4, 41], 1.6), box([7, 100, 11], [s * 56.4, 0, 41], 1.6));
  }
  if (lid) {
    b.add(p.beam, turned(box([12, 130, 5.4], [0, 0, 47.4], 1.6), 'z', 45, at0));
    if (steel || p.gem) b.add(p.beam, turned(box([12, 130, 5], [0, 0, 47.2], 1.6), 'z', -45, at0));
  }
  // The corners, above and below, each with its bolts
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      b.add(p.metal, box([25, 25, 15], [x * 48.6, y * 48.6, 43.8], 2.2), box([25, 25, 13], [x * 48.6, y * 48.6, -44], 2));
      b.add(p.rivet, pot([[50, 4], [52.6, 4], [53.6, 2.8]], x * 48.6, y * 48.6, 8));
    }
  if (steel) for (const s of [-1, 1]) for (const d of [-24, 0, 24]) b.add(p.rivet, pot([[49, 2.8], [51.2, 2.8], [52, 1.8]], d, s * 52.5, 8), pot([[49, 2.8], [51.2, 2.8], [52, 1.8]], s * 52.5, d, 8));
  if (lid && p.gem) {
    b.add(p.metal, pot([[47, 17], [51, 17], [53, 14.5]], 0, 0, 8, Math.PI / 8));
    b.add(p.gem, pot([[52, 12], [54, 12], [57, 7.5]], 0, 0, 8, Math.PI / 8));
  }
  return b.done();
}

/**
 * The tech crate: a dark hull of panels with lit seams, a lit core on each side and on top. `wear` shows how much of its life
 * is gone (Erick, 01/01/2027: a friend of his "didn't notice the crate taking damage"): 1 a panel torn off its lid, its wires
 * bare, bullet holes, a beam bent; 2 about to break: one panel left, hanging, the frame open, its insides burning.
 */
function techCrate(p: CratePaint, wear = 0): THREE.BufferGeometry {
  const b = new Build();
  const glow = lit(0.25, 1.75, 2.15);
  const ember = lit(2.3, 0.95, 0.2);
  const burnt = paint(0x2b211f, 0.15, 1.9);
  const bare = paint(0xb9c3d4, 1, 1.2);
  // The lid's panels that are gone, and how far the one that hangs is turned
  const gone = (x: number, y: number): boolean => (wear === 1 ? x > 0 && y > 0 : wear === 2 ? x > 0 || y > 0 : false);
  const panel = (x: number, y: number): Paint => (wear === 2 || (wear === 1 && x < 0 && y > 0) ? burnt : p.planks[x + y === 0 ? 1 : 0]);
  if (!wear) b.add(glow, box([109, 109, 91], at0, 2));
  else b.add(glow, box([109, 109, 78], [0, 0, -6.5], 2));
  // Four panels on the lid and on each side, their seams lit, a core in the middle of each
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      if (gone(x, y)) {
        // Torn off: a dark hole, its wires and cells burning in it, what is left of the panel along its edges
        const [cx, cy] = [x * 25.4, y * 25.4];
        b.add(HOLE, box([50, 50, 3], [cx, cy, 33], 0.5));
        b.add(ember, box([13, 19, 6], [cx + 9, cy - 8, 35], 1.5), box([17, 8, 6], [cx - 10, cy + 12, 35], 1.5), hose([[cx - 21, cy - 15, 35], [cx - 9, cy - 5, 42], [cx + 2, cy - 17, 37], [cx + 4, cy - 23, 36]], 1.9));
        b.add(p.metal, box([9, 46, 5], [cx + 21, cy, 36], 1.5), hose([[cx - 20, cy + 2, 35], [cx - 4, cy + 6, 44], [cx + 8, cy + 18, 38], [cx + 21, cy + 15, 36]], 2.3));
        b.add(burnt, turned(box([22, 8, 6], [cx - 13, cy + 21, 43.5], 1.6), 'z', 9, [cx - 13, cy + 21, 43.5]), turned(box([8, 17, 6], [cx - 21, cy - 15, 43.5], 1.6), 'z', -11, [cx - 21, cy - 15, 43.5]));
        continue;
      }
      const top = [box([48, 48, 7], [x * 25.4, y * 25.4, 44.6], 2.2)];
      b.add(panel(x, y), ...(wear === 2 ? top.map((g) => turned(turned(g, 'x', -7, [0, y * 49, 44.6]), 'y', 6, [x * 49, 0, 44.6])) : top));
      if (wear) b.add(glow, box([50.6, 50.6, 12], [x * 25.4, y * 25.4, 35.6], 1));
    }
  // (the sides' too: a few of them gone)
  const open = (side: number, x: number, z: number): boolean => (wear === 1 ? z > 0 && ((side === 0 && x < 0) || (side === 2 && x > 0) || (side === 3 && x > 0)) : wear === 2 && (z > 0 ? x > 0 || side !== 1 : side === 3 && x < 0));
  for (let side = 0; side < 4; side++)
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const way = (g: THREE.BufferGeometry): THREE.BufferGeometry => turned(g, 'z', side * 90, at0);
        if (open(side, x, z)) {
          b.add(HOLE, way(box([47, 3, 36], [x * 25.4, 53.6, z * 20.6], 0.6)));
          b.add(ember, way(box([18, 5, 7], [x * 25.4 - 6, 54.4, z * 20.6 + 5], 1)), way(box([7, 5, 16], [x * 25.4 + 12, 54.4, z * 20.6 - 4], 1)));
        } else b.add(wear === 2 ? burnt : p.planks[x + z === 0 ? 1 : 0], way(box([48, 7, 39], [x * 25.4, 54, z * 20.6], 2.2)));
      }
  // The circuits, from each core to the edges (the ones on a panel that is gone went with it)
  const line = (ax: number, ay: number, bx: number, by: number): THREE.BufferGeometry => {
    const l = Math.hypot(bx - ax, by - ay) + 3;
    return turned(box([l, 3.4, 2.4], [0, 0, 48.4], 0.6), 'z', (Math.atan2(by - ay, bx - ax) * 180) / Math.PI, at0).translate((ax + bx) / 2, (ay + by) / 2, 0);
  };
  const traces = (off?: (x: number, y: number) => boolean): THREE.BufferGeometry[] =>
    [0, 90, 180, 270].flatMap((a) =>
      [line(20, 9, 31, 9), line(31, 9, 41, 19), line(41, 19, 41, 38), line(20, -9, 29, -9), line(29, -9, 41, -21), line(41, -21, 41, -29)]
        .map((g) => turned(g, 'z', a, at0))
        .filter((g) => {
          if (!off) return true;
          g.computeBoundingBox();
          const c = g.boundingBox!.getCenter(new THREE.Vector3());
          return !off(c.x, c.y);
        }),
    );
  if (wear < 2) b.add(glow, ...traces(wear ? gone : undefined));
  // (the same on the sides, a little lower than they are wide)
  if (!wear) for (let side = 0; side < 4; side++) b.add(glow, ...traces().map((g) => turned(turned(g.scale(1, 0.82, 1).translate(0, 0, 8.6), 'x', -90, at0), 'z', side * 90, at0)));
  // Bullet holes: bare metal around a dark middle
  for (const [x, y, r] of wear === 1 ? [[-34, -12, 6.5], [-15, -36, 5], [33, -33, 7], [14, -28, 4.5], [-37, 31, 6]] : wear === 2 ? [[-36, -33, 7], [-22, -14, 6], [-13, -38, 5]] : []) {
    const h = wear === 2 ? 50 : 47.6;
    b.add(bare, pot([[h, r], [h + 1, r * 0.92]], x, y, 9));
    b.add(HOLE, pot([[h + 0.6, r * 0.62], [h + 1.4, r * 0.6]], x, y, 8));
  }
  b.add(p.beam, pot([[46, 23], [50, 23], [52, 20.5]], 0, 0, 8, Math.PI / 8));
  b.add(wear === 2 ? ember : p.gem!, pot([[51, 16.5], [53.4, 16.5], [55.4, 13]], 0, 0, 8, Math.PI / 8));
  if (wear) b.add(p.beam, turned(box([35, 3.2, 3], [0, 0, 55], 0.6), 'z', 28, at0), turned(box([17, 2.6, 3], [7, 0, 55.2], 0.6), 'z', -42, at0));
  b.add(p.beam, ...ring(4, () => tube([[56, 16], [58, 16], [59, 14]], 0, 0, 8, Math.PI / 8)));
  b.add(wear === 2 ? ember : p.gem!, ...ring(4, () => tube([[58.4, 11], [59.6, 11], [60.4, 9]], 0, 0, 8, Math.PI / 8)));
  for (const s of [-1, 1]) {
    // (the beams of the lid that give way: bent, then broken in two with a gap)
    const broken = (g: (from: number, to: number) => THREE.BufferGeometry, at: (v: number) => V3): THREE.BufferGeometry[] =>
      wear === 1 ? [turned(g(-59, 4), 'z', -3.5, at(-59)), turned(g(0, 59), 'z', 3.5, at(59))] : [turned(g(-59, -20), 'z', -9, at(-59)), turned(g(24, 59), 'z', 13, at(59))];
    b.add(p.beam, ...(wear && s > 0 ? broken((u, v) => box([v - u, 11, 9], [(u + v) / 2, 54, 45.6], 2), (v) => [v, 54, 45.6]) : [box([118, 11, 9], [0, s * 54, 45.6], 2)]));
    b.add(p.beam, ...(wear === 2 && s > 0 ? broken((u, v) => box([11, v - u, 9], [54, (u + v) / 2, 45.6], 2), (v) => [54, v, 45.6]) : [box([11, 98, 9], [s * 54, 0, 45.6], 2)]));
    b.add(p.beam, box([118, 11, 9], [0, s * 54, -45.6], 2), box([11, 98, 9], [s * 54, 0, -45.6], 2));
    for (const t of [-1, 1]) {
      // (the corner by the torn panel goes dark, then short)
      const hurt = s > 0 && t > 0 && wear > 0;
      const tall = hurt && wear === 2 ? 76 : 97;
      b.add(p.beam, box([17, 17, tall], [s * 51.5, t * 51.5, (tall - 97) / 2], 3));
      if (!hurt) b.add(glow, turned(box([9, 9, 3], [s * 51.5, t * 51.5, 50], 0.8), 'z', 45, [s * 51.5, t * 51.5, 50]));
    }
  }
  return b.done();
}

/** How worn the tech crate looks with this much of its life left (crateShape's `wear`). */
export const crateWear = (left: number): number => (left > 0.66 ? 0 : left > 0.33 ? 1 : 2);

/** The crate of a kind, 200 units a cell, around its middle; `wear`: the tech crate's, 0 to 2 (crateWear). */
export const crateShape = (tier: number, wear = 0): THREE.BufferGeometry => kept(`crate${tier}-${wear}`, () => (tier === 5 ? techCrate(CRATES[5], wear) : crate(CRATES[tier], tier === 4)));

/** The Thief's crate, in the colour of what it holds, its lid clear for the sign. */
export const lootShape = (color: number): THREE.BufferGeometry => {
  const c = paint(color).tint;
  const mix = (k: number, white: number): Paint => ({ tint: c.map((v) => (v * k) * (1 - white) + white) as unknown as V3, metal: 0, worn: 1.35 });
  return kept(`loot${color}`, () => crate({ planks: [mix(1, 0), mix(0.9, 0), mix(1.05, 0)], beam: mix(0.45, 0), metal: { ...mix(1, 0.72), metal: 0.8 }, rivet: mix(0.4, 0) }, false, false));
};

/** What flies out of a broken one: a board, a piece of beam, a metal corner. */
export const splinterShapes = (tier: number): THREE.BufferGeometry[] => {
  const p = CRATES[tier];
  return [0, 1, 2].map((i) => kept(`splinter${tier}-${i}`, () => new Build().add(i === 0 ? p.planks[0] : i === 1 ? p.beam : p.metal, i === 0 ? box([34, 15, 5], at0, 1.6) : i === 1 ? box([24, 9, 8], at0, 1.8) : box([13, 13, 9], at0, 2)).done()));
};

/** Makes every shape the waves may need (once a page). */
export function prepareProps(): void {
  for (const name of Object.keys(MAKERS) as PropName[]) propShape(name);
  for (let tier = 0; tier < CRATES.length; tier++) crateShape(tier), splinterShapes(tier);
  for (const wear of [1, 2]) crateShape(5, wear);
}

/** One of each, to draw them before the fight (src/client/rehearsal.ts); the materials: in the air, and lying on the floor. */
export const propSamples = (): THREE.Object3D[] => [...[...shapes.values()].map((g) => new THREE.Mesh(g, partMaterial())), makeProp('life', true)];

// ------------------------------------------------------------------ the turret's two parts, placed

/** The turret's two meshes at the map's scale: the legs, and the head (turn it around z; it looks to +x). */
export function turretParts(): { base: THREE.Mesh; head: THREE.Group } {
  const base = makeProp('turretBase');
  base.scale.setScalar(0.005);
  const gun = makeProp('turretHead');
  gun.scale.setScalar(0.005);
  gun.rotation.z = -Math.PI / 2;
  return { base, head: new THREE.Group().add(gun) };
}
