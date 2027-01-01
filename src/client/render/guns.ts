// The weapons' models, made here in code (no files) out of the pieces of parts.ts. A weapon is ONE mesh and every Orb
// holding it shares the same shape and material, so it costs the same draw call as the original's. Units and places are
// the original models': z up, the barrel along +y, the Orb a ball of radius 50 around (0, 0, 50), the barrels where
// src/sim/weaponDummies.ts says. Nothing is inside the Orb (Erick, 01/01/2027: "it looks like it goes into the Orb": the
// original's weapons are half buried in it): a plate that hugs the ball holds each one (tools/test-gun-shapes.ts checks).
import * as THREE from 'three';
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
import { AMBER, around, bore, box, BRASS, Build, DARK, GRIP, HOLE, hose, hug, lit, OLIVE, PALE, paint, partMaterial, plate, RED, row, slab, STEEL, tube, turned, WHITE, WOOD, type V3 } from './parts';

/** The machine gun of the single and of the dual (one each side): `x` its barrel, `back` where it starts, `out` which side is out. */
function machineGun(b: Build, x: number, back: number, out: 1 | -1, wide: number): void {
  const z = 49.8;
  const front = back + 22;
  b.add(STEEL, plate([[back, 42.5], [back, 55], [back + 3, 59], [front - 2, 59], [front + 2, 56], [front + 2, 43.5], [front - 3, 40.5], [back + 3, 40.5]], x, wide, 1.5));
  // The cover, its rail and the sight
  b.add(DARK, box([wide * 0.66, 17, 3.4], [x, back + 11, 60], 1.1), ...row(4, back + 4.5, 4.4, (y) => box([wide * 0.46, 2.3, 1.8], [x, y, 62.3], 0.5)));
  b.add(GRIP, box([2.2, 3.4, 5.4], [x, front - 1, 61.6], 0.7));
  // The jacket with its slots, the barrel and the brake
  b.add(DARK, tube([[front, 6.2], [front + 1.4, 7.3], [front + 11.4, 7.3], [front + 12.8, 6]], x, z, 8, Math.PI / 8));
  for (const a of [0, 90, 180]) b.add(HOLE, ...row(2, front + 4, 5.2, (y) => turned(box([2.3, 3.2, 1.2], [x, y, z + 6.6], 0.3), 'y', a - 90, [x, y, z])));
  b.add(PALE, tube([[front + 12, 3.7], [79, 3.7]], x, z, 12));
  b.add(STEEL, tube([[77.4, 4], [78.4, 5.6], [85, 5.6], [86.2, 4.6]], x, z, 12));
  b.add(HOLE, bore(x, 86.3, z, 2.9), ...[80.2, 83].map((y) => box([11.6, 1.4, 2.8], [x, y, z], 0.2)));
  // The port the cases come out of, the cocking handle, a stripe of the game's amber
  b.add(HOLE, box([1, 8, 4.6], [x + out * (wide / 2 - 0.1), back + 13, 53.6], 0.3));
  b.add(PALE, box([4.4, 3, 3], [x + out * (wide / 2 + 1.6), back + 5, 53.6], 0.8));
  b.add(AMBER, box([wide + 0.5, 2.4, 18.6], [x, front - 1.2, 49.8], 1.5));
}

const MAKERS: Partial<Record<number, () => THREE.BufferGeometry>> = {
  [WEAPON_SMG]: () => {
    const b = new Build();
    const x = 33;
    b.add(DARK, hug([25, 60], [-13, 13]), turned(box([12, 8, 13], [x + 4, 45, 50], 1.8), 'z', -38, [x + 4, 45, 50]));
    machineGun(b, x, 45.5, 1, 13);
    // The magazine, and a grip under the jacket
    b.add(GRIP, turned(box([7.6, 10, 24], [x, 57.5, 30], 1.5), 'x', 13, [x, 57.5, 40]));
    b.add(STEEL, turned(box([8.3, 10.7, 2.3], [x, 57.5, 19], 0.8), 'x', 13, [x, 57.5, 40]));
    b.add(GRIP, box([5.4, 6, 9.5], [x, 73.5, 39], 1.5));
    return b.done();
  },
  [WEAPON_DUAL_MACHINE_GUN]: () => {
    const b = new Build();
    for (const s of [1, -1] as const) {
      // Held by an arm from a plate on the Orb's side; the ammunition box on it, feeding the gun
      const x = 44.86 * s;
      b.add(DARK, hug(s > 0 ? [54, 110] : [-110, -54], [-14, 14]));
      b.add(STEEL, slab([...around(53, 50, 78, 4).map(([px, py]) => [px * s, py] as const), [60 * s, 8], [60 * s, 26], [51.5 * s, 38], [43 * s, 38]], 43, 56, 1.4));
      machineGun(b, x, 35.5, s, 13);
      b.add(OLIVE, box([14, 25, 21], [61.5 * s, -2, 47], 1.7));
      b.add(DARK, box([15, 4, 22], [61.5 * s, -2, 47], 1.2));
      for (let i = 0; i < 7; i++) {
        const k = i / 6;
        b.add(BRASS, tube([[9 + k * 27, 1.7], [18 + k * 27, 1.7], [21 + k * 27, 0.6]], s * (61 - k * 11.5 + Math.sin(k * Math.PI) * 3), 57.5 + Math.sin(k * Math.PI) * 2.6 - k * 3, 7));
      }
    }
    return b.done();
  },
  [WEAPON_SHOTGUN]: () => {
    const b = new Build();
    const [x, z] = [15.9, 49.8];
    b.add(DARK, hug([-3, 39], [-15, 15]));
    // Two barrels side by side on their rib, the pump in wood with its grooves, the receiver behind
    for (const s of [-1, 1]) {
      b.add(STEEL, tube([[68, 6.4], [104, 6.4], [105.5, 7.2], [108.6, 7.2], [109.5, 6.4]], x + s * 6.6, z + 1, 14));
      b.add(HOLE, bore(x + s * 6.6, 109.6, z + 1, 4.8));
    }
    b.add(DARK, box([4, 36, 3], [x, 90, z + 7.8], 0.8), box([28, 4.6, 14.5], [x, 101, z + 1], 1.6));
    b.add(BRASS, tube([[103, 1.4], [106, 1.4]], x, z + 10.4, 8));
    b.add(WOOD, plate([[75, 39.5], [75, 49.5], [77.5, 52.5], [93.5, 52.5], [97, 49.5], [97, 42], [93.5, 38.5], [78, 37.5]], x, 30, 2.2));
    b.add(paint(0x4d2912), ...row(4, 79.5, 4.4, (y) => box([30.6, 1.7, 8.5], [x, y, 45], 0.5)));
    b.add(STEEL, plate([[51.5, 42], [51.5, 55], [56, 61], [68, 61], [73, 57], [73, 42], [68, 38.5], [56, 38.5]], x + 0.5, 25.5, 1.9));
    b.add(DARK, box([16, 15, 3], [x + 0.5, 62, 61.4], 1));
    b.add(HOLE, box([1, 9, 5], [x + 13.1, 69, 54.5], 0.3));
    b.add(AMBER, box([26, 2.3, 21.5], [x + 0.5, 54.6, 49.6], 1.6));
    // Shells ready on its side
    for (const y of [58.4, 64.6, 70.8]) {
      b.add(RED, turned(tube([[y - 6, 2.8], [y + 7, 2.8]], x + 15.6, 47.5, 9), 'x', 90, [x + 15.6, y, 47.5]));
      b.add(BRASS, turned(tube([[y - 9.6, 3.1], [y - 5.6, 3.1]], x + 15.6, 47.5, 9), 'x', 90, [x + 15.6, y, 47.5]));
    }
    return b.done();
  },
  [WEAPON_SNIPER]: () => {
    const b = new Build();
    const [x, z] = [24.45, 49.8];
    b.add(DARK, hug([11, 47], [-13, 13]), hug([80, 106], [-11, 11]));
    b.add(OLIVE, plate([[47.5, 42], [47.5, 54.5], [52, 58], [76, 58], [88, 54], [88, 46], [76, 42], [58, 40]], x + 1, 15.5, 1.9));
    // The stock goes around the Orb's side, to a pad behind it
    const bend = (up: number, low: number): V3[] => [[x + 5, 53, up], [x + 16.5, 40.5, up], [x + 27, 22, (up + low) / 2 + (up - low) * 0.6], [x + 31.5, 0, (up + low) / 2 + (up - low) * 0.65], [x + 28.5, -22, (up + low) / 2 + (up - low) * 0.6], [x + 20.5, -38, (up + low) / 2 + (up - low) * 0.5]];
    b.add(STEEL, hose(bend(52.5, 46), 2.6, 18), hose(bend(46, 52.5), 2.6, 18));
    b.add(OLIVE, turned(box([9, 17, 16], [x + 20, -41.5, 49], 2), 'z', -32, [x + 20, -41.5, 49]));
    b.add(GRIP, turned(box([10, 4, 18.5], [x + 15, -49.5, 49], 1.4), 'z', -32, [x + 15, -49.5, 49]), box([6, 12, 13], [x + 31.6, 2, 49.2], 1.6));
    b.add(DARK, box([10, 30, 5], [x + 1, 66, 58.6], 1.4), box([7.6, 12.6, 14], [x + 1, 66, 37], 1.4));
    b.add(AMBER, box([8.2, 13.2, 2], [x + 1, 66, 32], 0.6));
    // The long barrel, fluted near the stock, and its brake
    b.add(STEEL, tube([[84, 5], [96, 4.5], [97, 3.7], [113, 3.3]], x, z, 12));
    b.add(DARK, tube([[111, 3.8], [112, 5.6], [124.4, 5.6], [126.4, 4.5]], x, z, 8, Math.PI / 8));
    b.add(HOLE, bore(x, 126.5, z, 2.4), ...[115.4, 119.8].map((y) => box([11.8, 2, 3.2], [x, y, z], 0.2)));
    b.add(AMBER, tube([[97.6, 4.3], [100.4, 4.3]], x, z, 12));
    // The scope, on two rings, its lens alight
    const s = 29;
    b.add(GRIP, tube([[17 + s, 4.4], [18 + s, 5.2], [25 + s, 5], [29 + s, 3.6], [45 + s, 3.6], [51 + s, 5.7], [62 + s, 5.9], [63 + s, 5.2]], x, 71, 14));
    b.add(STEEL, box([5.6, 3.8, 9], [x, 60.5, 65.4], 1), box([5.6, 3.8, 9], [x, 72.5, 65.4], 1), tube([[35 + s, 4.2], [40 + s, 4.2]], x, 71, 12));
    b.add(PALE, tube([[61.4 + s, 5.5], [63.3 + s, 5.5]], x, 71, 14));
    b.add(lit(0.35, 1.5, 2.1), tube([[62 + s, 4.4], [63.7 + s, 4.2]], x, 71, 14));
    b.add(lit(0.5, 1.1, 1.5), tube([[16.4 + s, 3.6], [17.2 + s, 3.6]], x, 71, 12));
    b.add(DARK, box([3.8, 3.8, 3.8], [x, 66.5, 75.8], 1));
    // The bolt and the folded feet
    b.add(PALE, turned(tube([[54, 1.5], [65, 1.5]], x + 8, 54, 8), 'z', -75, [x + 8, 54, 54]), box([4.8, 4.8, 4.8], [x + 19, 57, 54], 1.6));
    for (const k of [-1, 1]) b.add(DARK, turned(box([2.4, 24, 2.4], [x + k * 4.6, 98, 43.8], 0.6), 'z', k * -4, [x + k * 4.6, 86, 43.8]));
    return b.done();
  },
  [WEAPON_CHAIN_GUN]: () => {
    const b = new Build();
    const [x, z] = [50.3, 49.8];
    b.add(DARK, hug([42, 116], [-16, 16]));
    // Four barrels held by two collars around an axle
    for (const [dx, dz] of [[10, 0], [-10, 0], [0, 10], [0, -10]]) {
      b.add(PALE, tube([[50, 3.9], [80, 3.9], [81, 4.7], [85.6, 4.7]], x + dx, z + dz, 10));
      b.add(HOLE, bore(x + dx, 85.9, z + dz, 2.9));
    }
    b.add(DARK, tube([[50, 3.4], [82, 3.4], [84, 2]], x, z, 8));
    for (const y of [59, 74.5]) b.add(STEEL, tube([[y, 13.6], [y + 1, 15], [y + 4, 15], [y + 5, 13.6]], x, z, 16));
    b.add(AMBER, tube([[75.9, 15.25], [78.1, 15.25]], x, z, 16));
    // The motor's drum and its cooling fins; the body behind it follows the Orb's side
    b.add(DARK, tube([[38.6, 15], [40.4, 16.6], [52, 16.6], [56, 13]], x, z, 12, Math.PI / 12));
    b.add(STEEL, ...row(3, 41.6, 3.8, (y) => tube([[y, 17.5], [y + 1.8, 17.5]], x, z, 12, Math.PI / 12)));
    b.add(STEEL, slab([...around(53.4, 48, 116, 9), [57, -27], [68, -21], [70, -10], [70, 30], [65, 41], [44, 41]], 37.5, 62.5, 2));
    b.add(DARK, slab([...around(56.5, 62, 106, 6), [61, -14], [66.5, -9], [66.5, 24], [61, 29.5]], 61, 65, 1.2));
    for (const y of [-6, 3, 12, 21]) b.add(AMBER, turned(box([11.5, 3, 1], [61.6, y, 65.3], 0.3), 'z', 28, [61.6, y, 65.3]));
    // The ammunition drum and its belt
    b.add(OLIVE, turned(tube([[-9, 13], [-7.6, 14.5], [7.6, 14.5], [9, 13]], 76, 42, 16), 'z', 90, [76, 0, 42]));
    b.add(DARK, turned(tube([[-10, 6], [10, 6]], 76, 42, 10), 'z', 90, [76, 0, 42]));
    for (let i = 0; i < 6; i++) b.add(BRASS, tube([[11 + i * 1.6, 1.8], [22 + i * 1.6, 1.8], [25 + i * 1.6, 0.6]], 76 - i * 1.3, 53 + i * 1.9, 7));
    return b.done();
  },
  [WEAPON_BAZOOKA]: () => {
    const b = new Build();
    // (a little up and out from the muzzle's point, so the tube lies on the Orb and not in it)
    const [x, z] = [43.2, 91.8];
    b.add(DARK, hug([52, 128], [26, 60], 54.4), ...[-17, 11].map((y) => tube([[y, 10.9], [y + 6, 10.9]], x, z, 18)));
    b.add(OLIVE, tube([[-52, 9.4], [60, 9.4]], x, z, 18));
    // The cone at the back, the rounder mouth, the bands
    b.add(DARK, tube([[-68, 15.6], [-66, 16.2], [-54, 10.4], [-50, 10.4]], x, z, 18));
    b.add(HOLE, tube([[-68.3, 13.4], [-67.4, 13.4]], x, z, 16));
    b.add(OLIVE, tube([[56, 9.4], [62, 14], [78, 14.4], [80, 13.2]], x, z, 18));
    b.add(HOLE, bore(x, 80.1, z, 10.8));
    b.add(DARK, tube([[60.5, 13.6], [61.5, 14.9], [64.5, 14.9], [65.5, 14]], x, z, 18), tube([[34, 10.4], [39, 10.4]], x, z, 18));
    b.add(AMBER, tube([[70, 14.7], [74, 14.9]], x, z, 18), tube([[42, 9.9], [45, 9.9]], x, z, 18));
    // The rocket's nose inside
    b.add(RED, tube([[74, 8.2], [78, 7.4], [83, 4.4], [86, 1.4]], x, z, 14));
    // The sight on its arm, the grip, the shoulder rest
    b.add(DARK, box([4, 7, 12], [x - 9, 30, z + 9], 1), box([8.6, 19, 8.6], [x - 11, 30, z + 16], 1.8));
    b.add(lit(1.9, 0.55, 0.25), box([5.8, 1, 5.8], [x - 11, 39.7, z + 16], 0.4));
    b.add(GRIP, turned(box([6.6, 8.6, 20], [x, 52, z - 17], 1.8), 'x', -12, [x, 52, z - 9]));
    b.add(STEEL, box([4.6, 46, 2.8], [x, 2, z + 10.6], 1), ...[-16, 20].map((y) => box([6.6, 4, 4.6], [x, y, z + 9.8], 1)));
    return b.done();
  },
  [WEAPON_PHOTON_RIFLE]: () => {
    const b = new Build();
    const [x, z] = [28.6, 50];
    const glow = lit(0.35, 1.9, 2.5);
    b.add(DARK, hug([13, 52], [-14, 14]), hug([78, 112], [-12, 12]));
    b.add(WHITE, plate([[47.5, 41], [47.5, 56], [53, 61], [68, 61.5], [79, 58], [79, 42.5], [70, 39], [52, 39]], x + 1, 20.5, 2.1));
    b.add(DARK, box([11, 22, 4.6], [x + 1, 62, 62.3], 1.6));
    b.add(glow, box([21.2, 16, 2.5], [x + 1, 64, 53.5], 0.6), box([4.6, 16, 1.4], [x + 1, 63, 64.8], 0.4));
    // Two rails around a tube of light held by rings
    b.add(DARK, tube([[75, 8.6], [77, 10.8], [82.6, 10.8], [84.6, 8.6]], x, z, 12));
    for (const s of [-1, 1]) b.add(WHITE, plate([[78, 45], [78, 55], [114, 53.5], [124, 51], [124, 48], [114, 46]], x + s * 9.2, 4.8, 1.2));
    b.add(glow, tube([[82, 3.3], [112, 3.3], [116, 1]], x, z, 10));
    for (const y of [89, 100.5]) b.add(STEEL, tube([[y, 5.8], [y + 1, 7.4], [y + 4, 7.4], [y + 5, 5.8]], x, z, 12));
    b.add(DARK, box([23.4, 5.6, 4.8], [x, 111, z], 1.4));
    // The cell on the Orb's side, feeding it
    b.add(DARK, tube([[-16, 6], [-14, 8.2], [10, 8.2], [12, 6]], 62, 50, 12));
    for (const y of [-10, -3.5, 3]) b.add(glow, tube([[y, 8.5], [y + 3, 8.5]], 62, 50, 12));
    b.add(WHITE, box([7, 30, 5.6], [59.5, -2, 58.5], 1.6));
    b.add(GRIP, hose([[62, 11, 50], [63, 25, 50], [58, 40, 50], [47, 53, 50.5], [38, 58, 51]], 2.3, 16));
    return b.done();
  },
  [WEAPON_FLAME_THROWER]: () => {
    const b = new Build();
    const [x, z] = [39.1, 49.8];
    b.add(DARK, hug([33, 69], [-13, 13]), hug([158, 202], [-8, 32]));
    b.add(DARK, turned(box([12, 7, 12], [x + 2.4, 41, 50], 1.8), 'z', -44, [x + 2.4, 41, 50]));
    // The lance: a grip, a cooled pipe and a wide nozzle with its pilot light
    b.add(DARK, plate([[40.5, 42.5], [40.5, 55.5], [45, 59], [52, 59], [58, 55.5], [58, 43.5], [52, 40.5], [45, 40.5]], x + 0.6, 16, 1.8));
    b.add(STEEL, tube([[56, 4.8], [70, 4.8]], x, z, 12));
    b.add(DARK, ...row(3, 58.6, 4, (y) => tube([[y, 7.4], [y + 2, 7.4]], x, z, 12)));
    b.add(BRASS, tube([[68.6, 5.2], [71, 7.2], [78, 10.6], [80.6, 10.9], [81, 10]], x, z, 14));
    b.add(HOLE, bore(x, 81, z, 8.4));
    b.add(STEEL, tube([[54, 1.6], [76, 1.6]], x, 61.6, 8));
    b.add(lit(0.4, 1.2, 2.4), tube([[76, 1.8], [78.6, 2.1], [84, 0.4]], x, 61.6, 8));
    b.add(RED, box([11, 9, 2.8], [x + 0.6, 49, 59.6], 1));
    // Two tanks on its back, strapped, with a valve and the hose to the lance
    for (const s of [-1, 1]) {
      const tx = s * 13.5;
      const lean = (g: THREE.BufferGeometry) => turned(g, 'x', 65, [tx, 0, 70]).translate(0, -64, -3);
      b.add(RED, lean(tube([[-27, 5], [-24, 10], [-20, 12.5], [20, 12.5], [24, 10], [27, 5]], tx, 70, 14)));
      b.add(PALE, lean(tube([[26, 3.4], [32, 3.4]], tx, 70, 9)));
      for (const y of [-12, 9]) b.add(DARK, lean(tube([[y, 13.2], [y + 3.6, 13.2]], tx, 70, 14)));
      b.add(AMBER, lean(tube([[-2, 12.8], [3, 12.8]], tx, 70, 14)));
    }
    b.add(GRIP, hose([[13.5, -51, 96], [32, -42, 92], [53, -22, 79], [61, 2, 65], [57, 26, 56], [47, 46, 53]], 2.8, 20));
    return b.done();
  },
};

const shapes = new Map<number, THREE.BufferGeometry>();

/** The weapon's shape (made the first time it is asked for, shared by all); null for the ones drawn from their files. */
export function gunShape(weaponID: number): THREE.BufferGeometry | null {
  let g = shapes.get(weaponID);
  const make = MAKERS[weaponID];
  if (!g && make) shapes.set(weaponID, (g = make()));
  return g ?? null;
}

/** A weapon to hold (or lying on the floor), in the original models' units. */
export function makeGun(weaponID: number, onFloor = false): THREE.Mesh | null {
  const g = gunShape(weaponID);
  return g && new THREE.Mesh(g, partMaterial(onFloor));
}

/** How much past the original's muzzle the barrel ends (the flash goes there; the shots still start where they did). */
const REACH: Partial<Record<number, V3>> = {
  [WEAPON_SMG]: [0, 6.6, 0],
  [WEAPON_DUAL_MACHINE_GUN]: [0, 6.6, 0],
  [WEAPON_CHAIN_GUN]: [0, 6.2, 0],
  [WEAPON_BAZOOKA]: [8, 1, 7.8],
  [WEAPON_PHOTON_RIFLE]: [0, 62, 0],
  [WEAPON_FLAME_THROWER]: [0, 9, 0],
};
export const gunReach = (weaponID: number): V3 => REACH[weaponID] ?? [0, 0, 0];

/** Where the cases come out, one per muzzle (the original's ports would be beside the Orb, behind the weapon). */
const PORTS: Partial<Record<number, readonly V3[]>> = {
  [WEAPON_SMG]: [[40.5, 58.5, 54]],
  [WEAPON_SHOTGUN]: [[30, 69, 55]],
  [WEAPON_SNIPER]: [[34, 62, 56]],
  [WEAPON_DUAL_MACHINE_GUN]: [[52.5, 48.5, 54], [-52.5, 48.5, 54]],
  [WEAPON_CHAIN_GUN]: [[71, 26, 55]],
};
export const gunPort = (weaponID: number, muzzle: number): V3 | undefined => PORTS[weaponID]?.[muzzle] ?? PORTS[weaponID]?.[0];

/** These weapons and the things of props.ts in place of the old models: for now only on ?armas=novas, to compare (Erick, 01/01/2027). */
export const newGuns = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).get('armas') === 'novas';
