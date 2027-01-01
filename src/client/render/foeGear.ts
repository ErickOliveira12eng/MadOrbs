// What the Waves' special enemies wear (src/client/wavesFoes.ts), in code like the Orb types' (gear.ts): made over on
// 01/01/2027 out of the weapons' pieces, each still read from above by the same idea. The Shield-bearer's shield is turned
// by the shield's own facing (Player.guardAngle), slower than the aim, so the player can go round it.
import * as THREE from 'three';
import { powerSymbol } from '../powerIcons';
import { POWERS, type PowerKind } from '../waves';
import { bolt, facing, fade, horn, kept, kit, lights, pot, rad, radial, ringed, sheet, spot, stood, wall, wrap, type Gear, type P2 } from './gearKit';
import { AMBER, ARMOUR, around, bore, box, Build, DARK, GRIP, HOLE, hose, lit, onOrb, ownMaterial, paint, PALE, partMaterial, plate, RED, slab, solid, STEEL, tube, turned, WHITE, type V3 } from './parts';
import { lootShape } from './props';

// ------------------------------------------------------------------ the Shield-bearer

/** The Shield-bearer's: a thick curved wall of steel, framed and bolted, held by four struts, a lit slot to look through. */
function guardShape(): THREE.BufferGeometry {
  const b = new Build();
  b.add(ARMOUR, wall(70, 75, -41, 41, 12, 110, 1));
  b.add(PALE, wall(68, 77.8, -43, 43, 104, 114, 2));
  b.add(DARK, wall(68.4, 77.4, -43, 43, 8, 18, 1.8));
  for (const s of [-1, 1]) b.add(AMBER, wall(69.6, 76.2, s * 32 - 4, s * 32 + 4, 113.6, 114.6, 0.3));
  for (const s of [-1, 1]) {
    b.add(DARK, wall(68.6, 77.2, s * 40.5 - 2.9, s * 40.5 + 2.9, 9, 113, 1.6));
    b.add(DARK, wall(74, 76.8, s * 21 - 1.5, s * 21 + 1.5, 17, 104, 0.9));
    b.add(PALE, ...[13, 109].flatMap((z) => [10.5, 30.5].map((az) => radial(bolt(2.6), s * az, 77.2, z))), ...[35, 61, 87].map((z) => radial(bolt(2.4), s * 40.5, 77, z)));
    for (const [el, z] of [[-26, 27], [32, 80]] as const) {
      const p = onOrb(s * 40, el, 51);
      const q = facing(s * 27, 0);
      b.add(STEEL, hose([p, [q.x * 70.6, q.y * 70.6, z]], 2.5, 2, 6));
      b.add(DARK, stood(pot([[-1, 6.4], [2.4, 6.4], [3.6, 4.6]], 0, 0, 10), spot(s * 40, el), 0, 0, 51));
    }
  }
  // The slot, the band of danger, the boss
  b.add(DARK, wall(74, 77, -16, 16, 80, 96, 1.2));
  b.add(lit(2.1, 0.8, 0.2), wall(75, 77.5, -12.5, 12.5, 85, 91, 0.3));
  for (let i = -4; i <= 4; i++) b.add(i % 2 ? HOLE : AMBER, wall(74.6, 76.1, i * 4.2 - 2.1, i * 4.2 + 2.1, 22, 31, 0.3, 1));
  b.add(DARK, tube([[74, 16], [78, 16], [79.4, 14]], 0, 56, 16));
  b.add(PALE, tube([[78, 12], [80.6, 11], [84, 7], [85.4, 2.4]], 0, 56, 14));
  return b.done();
}

const CLAW = paint(0x22222b, 0.6, 2);
/** The Leech's: four jointed claws reaching forward, a beacon on its top. */
function leechShape(): THREE.BufferGeometry {
  const b = new Build();
  for (const s of [-1, 1])
    for (const [az, el, drop] of [[46, 12, 0], [74, -20, -14]] as const) {
      const p = onOrb(s * az, el, 51);
      const o = onOrb(s * (az + 3), el, 66);
      const [x, y, z] = [o[0], o[1] + 9, o[2] + drop * 0.3];
      b.add(CLAW, horn([p, o, [x * 0.98, y + 16, z - 2], [x * 0.66, y + 36, z - 6]], 5, 0.6, 9, 7));
      b.add(PALE, horn([[x * 0.86, y + 26, z - 4.2], [x * 0.76, y + 32, z - 5.3], [x * 0.6, y + 40.5, z - 7]], 3.1, 0.3, 4, 6));
      b.add(STEEL, stood(pot([[-1, 8.4], [2.6, 8.4], [4.6, 6]], 0, 0, 10), spot(s * az, el), 0, 0, 51));
      b.add(STEEL, horn([onOrb(s * (az + 2), el, 60), o], 5.5, 5, 2, 9));
    }
  const top = spot(0, 90);
  b.add(DARK, stood(pot([[-1, 15], [2.4, 15], [4, 13]], 0, 0, 16), top, 0, 0, 50.4));
  b.add(STEEL, stood(pot([[3, 11], [6.4, 11], [7.4, 9.8]], 0, 0, 14), top, 0, 0, 50.4));
  b.add(PALE, ...[0, 60, 120, 180, 240, 300].map((a) => stood(bolt(1.5), top, Math.cos(a * rad) * 12.9, Math.sin(a * rad) * 12.9, 53.4)));
  b.add(DARK, hose([[-17, -12, 95], [-20, -15, 110], [-21, -20, 126]], 0.9, 5, 5), stood(pot([[-1, 3.6], [3, 3.6], [4.4, 2]], 0, 0, 8), spot(-125, 65), 0, 0, 50.6));
  b.add(lit(2.2, 0.3, 0.2), pot([[-1.6, 1.4], [0, 2.1], [1.6, 1.4]], -21, -20, 8).translate(0, 0, 127));
  return b.done();
}
/** The beacon's lamp, lit and dark by turns. */
const domeShape = (): THREE.BufferGeometry =>
  new Build()
    .add(lit(2.3, 0.34, 0.2), pot([[106.4, 8.8], [110.4, 8.6], [114.4, 6.6], [117, 3.2]], 0, 0, 12))
    .add(lit(2.4, 1.5, 1.2), pot([[112.8, 2.4], [116.6, 1.6], [117.6, 0.6]], -2.6, 2.6, 6))
    .done();
function leech(): Gear {
  const k = kit();
  k.wear(kept('leech', leechShape));
  const dome = k.wear(kept('leech-dome', domeShape), k.keep(ownMaterial()));
  const halo = k.wear(kept('leech-light', () => lights([[0, 0, 112, 42]])), k.glow(0xff3020, 0.9, true));
  return k.done((time) => {
    const on = Math.sin(time * 18) > 0;
    (dome.material as THREE.MeshMatcapMaterial).color.setScalar(on ? 1 : 0.28);
    halo.visible = on;
  });
}

const HOT = lit(2.2, 0.95, 0.18);
/** The Dasher's: swept wings edged in hot orange, a tail, two boosters, arrows on its top where it goes. */
function dasherShape(): THREE.BufferGeometry {
  const b = new Build();
  const black = paint(0x25222a, 0.5, 2);
  for (const s of [-1, 1]) {
    const m = (p: P2[]): P2[] => p.map(([x, y]) => [x * s, y] as const);
    b.add(black, slab(m([[43, -14], [56, -24], [75, -64], [63, -58], [52, -47], [36, -38]]), 48, 53.4, 1.6));
    b.add(HOT, slab(m([[55, -21], [58, -23.6], [77, -66], [73.4, -63]]), 49.4, 52.6, 0.5));
    b.add(DARK, wrap(spot(s * 118, 1), [[-15, -9], [15, -9], [18, -5], [18, 5], [15, 9], [-15, 9], [-18, 5], [-18, -5]], 53.6, 50.4, 1.1));
    // The boosters
    b.add(DARK, tube([[-66, 6], [-64.6, 7.4], [-54, 7.4], [-44, 9]], s * 17, 44, 12));
    b.add(STEEL, tube([[-62, 8.2], [-59, 8.2]], s * 17, 44, 12));
    b.add(HOT, tube([[-66.5, 4.8], [-65.8, 4.8]], s * 17, 44, 10));
  }
  b.add(black, plate([[-34, 88], [-50, 105], [-67, 111], [-62, 96], [-57, 74], [-46, 72]], 0, 5, 1.5));
  b.add(HOT, plate([[-33, 90], [-49.4, 107], [-69, 113.6], [-66, 110], [-51, 104.6], [-36, 87.6]], 0, 2.6, 0.5));
  const top = spot(0, 84);
  b.add(DARK, wrap(top, [[0, -30], [19, -14], [19, 14], [12, 20], [-12, 20], [-19, 14], [-19, -14]], 53, 50.4, 1.1));
  for (const v of [-22, -9.5, 3]) b.add(HOT, wrap(top, [[0, v], [14, v + 11.6], [14, v + 18], [0, v + 6.4], [-14, v + 18], [-14, v + 11.6]], 54, 52.6, 0.5));
  return b.done();
}
function dasher(): Gear {
  const k = kit();
  k.wear(kept('dasher', dasherShape));
  const heat = k.glow(0xff7a18, 0.5, true);
  k.wear(kept('dasher-light', () => lights([[0, 6, 106, 34], [-17, -70, 44, 16], [17, -70, 44, 16]])), heat);
  return k.done((time, speed) => {
    heat.opacity = 0.34 + 0.2 * Math.sin(time * 6) + 0.3 * speed;
  });
}

/** The Drone-bearer's little ship, around its own middle: a red hull, four rotors in their rings, an eye, a gun. */
function droneShape(): THREE.BufferGeometry {
  const b = new Build();
  b.add(DARK, slab([[-8, -17], [8, -17], [12, -10], [12, 9], [6, 17], [-6, 17], [-12, 9], [-12, -10]], -6, 2, 1.5));
  b.add(RED, slab([[-7, -14], [7, -14], [10, -8], [10, 7], [5, 14], [-5, 14], [-10, 7], [-10, -8]], 1, 7.4, 2));
  b.add(HOLE, box([9, 9, 1.6], [0, -3, 7.6], 0.5));
  b.add(AMBER, box([13, 2.2, 1.4], [0, -11, 6.9], 0.4));
  for (const x of [-1, 1])
    for (const y of [-1, 1]) {
      const [cx, cy] = [x * 21.5, y * 20];
      b.add(DARK, turned(box([26, 4.2, 3.4], [x * 13, y * 12, 0], 1), 'z', x * y * 43, [x * 13, y * 12, 0]));
      b.add(STEEL, pot([[-4, 4], [3.4, 4], [4.6, 2.8]], cx, cy, 9));
      b.add(paint(0xb02a22, 0.3, 1.5), hose(Array.from({ length: 13 }, (_, i) => [cx + Math.cos((i / 12) * Math.PI * 2) * 13, cy + Math.sin((i / 12) * Math.PI * 2) * 13, 1.4] as V3), 1.5, 18, 5));
    }
  // The eye and the gun under it
  b.add(DARK, tube([[14, 4.8], [18.4, 4.8], [19.4, 3.8]], 0, 0.6, 10));
  b.add(lit(2.3, 0.5, 0.25), tube([[18.6, 3.2], [19.9, 2.8]], 0, 0.6, 9));
  b.add(STEEL, tube([[-4, 2.8], [18, 2.8], [18.6, 3.8], [24, 3.8], [25, 3]], 0, -9, 9));
  b.add(HOLE, bore(0, 25, -9, 1.9));
  return b.done();
}
/** Two blades and the blur behind each. */
function bladesShape(): THREE.BufferGeometry {
  const [pos, strength]: [number[], number[]] = [[], []];
  for (const from of [0, Math.PI])
    for (let i = 0; i < 9; i++) {
      const [a, c] = [from + i * 0.24, from + (i + 1) * 0.24];
      pos.push(0, 0, 0, Math.cos(a) * 12, Math.sin(a) * 12, 0, Math.cos(c) * 12, Math.sin(c) * 12, 0);
      const f = ((i + 1) / 9) ** 2;
      strength.push(f, f, f);
    }
  return fade(solid(pos), strength);
}
/** How big the drone is drawn (a cell in its units). */
const DRONE = 0.0047;
function drone(): Gear {
  const k = kit();
  const ship = new THREE.Group();
  // (FOES.drone.at: 0.27 right, 0.14 back, 0.58 high; the gear's middle is the Orb's, 0.25 up)
  ship.position.set(0.27, -0.14, 0.33);
  k.group.add(ship);
  const hull = new THREE.Mesh(kept('drone', droneShape), partMaterial());
  hull.scale.setScalar(DRONE);
  ship.add(hull);
  const blades = kept('drone-blades', bladesShape);
  const blur = k.glow(0xffb0a4, 0.55, true);
  const rotors = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => {
    const r = new THREE.Mesh(blades, blur);
    r.scale.setScalar(DRONE);
    r.position.set(x * 21.5 * DRONE, y * 20 * DRONE, 0.023);
    ship.add(r);
    return r;
  });
  return k.done((time) => {
    rotors.forEach((r, i) => (r.rotation.z = time * (i % 2 ? -28 : 28)));
    ship.position.z = 0.33 + 0.025 * Math.sin(time * 3.2);
    ship.rotation.z = 0.15 * Math.sin(time * 1.3);
  });
}

const CURE = lit(0.35, 1.9, 0.7);
function healerShape(): THREE.BufferGeometry {
  const b = new Build();
  b.add(WHITE, wall(50.3, 54, -180, 180, 41, 59, 1.2, 48));
  b.add(CURE, wall(53, 54.6, -180, 180, 47.6, 52.4, 0.3, 48));
  // Its little crosses
  for (const az of [45, 135, 225, 315]) {
    b.add(DARK, radial(box([22, 22, 3], [0, 0, 0.6], 2), az, 54, 50));
    b.add(CURE, radial(box([14, 5, 2], [0, 0, 2.4], 0.5), az, 54, 50), radial(box([5, 14, 2], [0, 0, 2.4], 0.5), az, 54, 50));
  }
  return b.done();
}
/** A thick cross lying flat around the origin, its face lit. */
function crossShape(): THREE.BufferGeometry {
  const plus = (r: number, w: number): P2[] => [[w, r], [w, w], [r, w], [r, -w], [w, -w], [w, -r], [-w, -r], [-w, -w], [-r, -w], [-r, w], [-w, w], [-w, r]];
  return new Build().add(WHITE, slab(plus(25, 10), -5, 5, 2)).add(DARK, slab(plus(21.6, 6.8), -5.6, 5.6, 0.4)).add(CURE, slab(plus(20.4, 5.6), -7, 7, 1)).done();
}
/** The Healer's: a thick lit cross over it, turning, and a medic's band around its middle. */
function healer(): Gear {
  const k = kit();
  k.wear(kept('healer', healerShape));
  const cross = k.wear(kept('healer-cross', crossShape));
  const halo = k.glow(0x35ff78, 0.6, true);
  k.wear(kept('healer-light', () => lights([[0, 0, 122, 46]])), halo);
  return k.done((time) => {
    cross.rotation.z = time * 1.6;
    cross.position.z = 0.4 + 0.02 * Math.sin(time * 2.4);
    halo.opacity = 0.42 + 0.2 * Math.sin(time * 4);
  });
}

const CRUST = paint(0x3a2144, 0.18, 1);
/** Where its pods are, degrees around. */
const PODS = [75.7, 15.7, -44.3, -104.3, -164.3, -224.3];
/** The Nest's: a crust of horns over its top, broken at the rim, and lit pods between them. */
function nestShape(): THREE.BufferGeometry {
  const b = new Build();
  const top = ringed(0);
  const rim = (az: number): number => 36 - 7 * Math.sin(az * rad * 6) - 4 * Math.sin(az * rad * 11 + 1);
  const on = (az: number, t: number, lift: number): V3 => {
    const el = 90 - (90 - rim(az)) * t;
    const d = top(-az, el).multiplyScalar(50 + lift * (1 + 0.16 * Math.sin(az * rad * 9 + t * 9)));
    return [d.x, d.y, d.z + 50];
  };
  const N = 54;
  const crust = { ...CRUST, shade: (x: number, y: number, z: number) => 0.86 + 0.3 * Math.max(0, Math.sin(x * 0.2 + Math.sin(y * 0.16) * 2) * Math.sin(y * 0.19 + z * 0.1)) };
  b.add(crust, sheet(10, N, (i, j) => on((j / N) * 360, Math.max(0.002, i / 10), i === 10 ? 0.2 : 3.2), true));
  // (dark where they grow from the crust, pale at the tip)
  const bone = { ...paint(0x8a5aa0, 0.3, 1), shade: (x: number, y: number, z: number) => 0.34 + 1.05 * Math.min(1, Math.max(0, (Math.hypot(x, y, z - 50) - 54) / 20)) ** 1.3 };
  for (let ring = 0; ring < 3; ring++) {
    const [down, n] = [0.34 + ring * 0.33, 4 + ring * 3];
    for (let i = 0; i < n; i++) {
      const az = (i / n) * 360 + ring * 21;
      const el = 90 - down / rad;
      const len = 16 + 7 * ((i + ring) % 2) + ring;
      b.add(bone, horn([onOrb(az, el, 50), onOrb(az, el - 2, 50 + len * 0.55), onOrb(az, el + 3, 50 + len)], 6.2, 0.4, 5, 7));
    }
  }
  b.add(bone, horn([[0, 0, 100], [1, -1, 113], [-1, 2, 126]], 7, 0.4, 5, 7));
  for (const az of PODS) {
    b.add(lit(2.2, 0.75, 1.9), stood(pot([[-1, 6], [2, 7], [5, 6.4], [7.6, 4], [8.6, 1.4]], 0, 0, 10), spot(az, 28), 0, 0, 50));
    b.add(paint(0x2c1834, 0.25, 1), stood(pot([[-1, 9], [2, 9], [3.4, 7.2]], 0, 0, 10), spot(az, 28), 0, 0, 50));
  }
  return b.done();
}
function nest(): Gear {
  const k = kit();
  k.wear(kept('nest', nestShape));
  const pods = k.glow(0xff3cc8, 0.8, true);
  k.wear(kept('nest-light', () => lights(PODS.map((az) => [...onOrb(az, 28, 58), 21] as const))), pods);
  return k.done((time) => {
    pods.opacity = 0.5 + 0.35 * Math.sin(time * 3.5);
  });
}

// ------------------------------------------------------------------ the tech crate's attackers

const HAT = paint(0xffbe17, 0.1, 1.35);
/** A builder's helmet: a shell with three ridges, a brim around it, longer in front. */
function helmetShape(): THREE.BufferGeometry {
  const b = new Build();
  // (v grows to the back there)
  const top = spot(0, 90);
  const ring = (r: number, n = 26): P2[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r] as const);
  const swell = (u: number, v: number): number => 6 * Math.cos((Math.min(33, Math.hypot(u, v)) / 33) * (Math.PI / 2));
  b.add(HAT, wrap(top, ring(33), 56.6, 50.4, 2.2, { swell, step: 5 }));
  const ridge = (u: number, w: number, v: number, high: number): THREE.BufferGeometry =>
    sheet(14, 6, (i, j) => {
      const [side, up] = ([[-1, 0], [-1, 0.72], [-0.6, 1], [0.6, 1], [1, 0.72], [1, 0], [0, 0]] as const)[j];
      const at = (v * (i - 7)) / 7;
      const r = 55 + swell(u, at) + (high - 55) * up * Math.min(1, (v - Math.abs(at)) / 3);
      const d = top(u + side * w, at).multiplyScalar(r);
      return [d.x, d.y, d.z + 50];
    }, true, [0, 0, 104]);
  b.add(HAT, ridge(0, 3.8, 29.5, 59.8), ridge(-13.5, 2.3, 26, 58.5), ridge(13.5, 2.3, 26, 58.5));
  // The band under it, and the brim: smaller than the Orb, its red shows all around it from above
  b.add(GRIP, wall(33.6, 37, -180, 180, 89.4, 93.6, 0.8, 30));
  b.add(HAT, wall(34.4, 40.4, -180, 180, 87, 90, 1.2, 30));
  const bill = (r: number, by: number): P2[] => Array.from({ length: 13 }, (_, i) => {
    const az = (-66 + i * 11) * rad;
    return [Math.sin(az) * (r + by * Math.cos(az * 1.36)), Math.cos(az) * (r + by * Math.cos(az * 1.36))] as const;
  });
  b.add(HAT, slab([...bill(39, 11), ...bill(36.4, 0).reverse()], 86.2, 89.2, 1.1));
  return b.done();
}
/** What an enemy puts on to attack the Waves' tech crate (Player.raider): it drops onto its head as it sets off. */
function helmet(): Gear {
  const k = kit();
  const hat = k.wear(kept('helmet', helmetShape));
  let from = 0;
  return k.done((time) => {
    from ||= time;
    hat.position.z = -0.25 + 0.5 * Math.max(0, 1 - (time - from) / 0.2) ** 2;
  });
}

// ------------------------------------------------------------------ the Thief

const R = 0.25;
/** A flat paint of one colour, seen from both sides. */
const flat = (k: ReturnType<typeof kit>, color: number): THREE.MeshLambertMaterial => k.keep(new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
/** A patch of a ball of radius `r` around the Orb's middle: centred on `at` (0 = +x, π/2 = +y, where it aims), `wide` radians around, from `from` to `to` radians down from the top. */
const patch = (k: ReturnType<typeof kit>, r: number, at: number, wide: number, from: number, to: number, m: THREE.Material): void =>
  void k.group.add(new THREE.Mesh(k.keep(new THREE.SphereGeometry(r, 40, 8, at + Math.PI - wide / 2, wide, from, to - from).rotateX(Math.PI / 2)), m));

/**
 * The Thief's: a black mask with two white eyes in front, and on its back a crate held by two straps, in the colour of the
 * power-up it holds (`kind`), whose symbol is painted on its lid.
 */
function thief(kind: PowerKind): Gear {
  const k = kit();
  const strap = flat(k, 0x5b3b22);
  const tint = new THREE.Color(POWERS[kind].color);
  // (the mask: a band around the front)
  patch(k, R * 1.03, Math.PI / 2, 2.5, 0.62, 1.12, flat(k, 0x0c0c10));
  const ball = k.keep(new THREE.SphereGeometry(1, 12, 8));
  const white = k.keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(ball, white);
    eye.scale.set(0.04, 0.026, 0.026);
    eye.position.setFromSphericalCoords(R * 1.03, 0.86, side * 0.36).set(eye.position.x, eye.position.z, eye.position.y);
    eye.rotation.z = side * -0.3;
    k.group.add(eye);
    patch(k, R * 1.04, -Math.PI / 2 + side * 1.15, 0.18, 0.1, 1.5, strap);
  }
  // (the crate, a little over the top and out at the back)
  const crate = new THREE.Group();
  crate.position.set(0, -R * 0.72, R * 0.78);
  k.group.add(crate);
  const S = 0.32;
  const box = new THREE.Mesh(lootShape(tint.getHex()), partMaterial());
  box.scale.set(S / 112, S / 112, (S * 0.84) / 100);
  crate.add(box);
  // (painted flat on the lid, between the corners: Erick didn't like an icon floating over it)
  const icon = k.keep(new THREE.CanvasTexture(powerSymbol(kind)));
  icon.anisotropy = 4;
  const ink = k.keep(new THREE.MeshBasicMaterial({ map: icon, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
  const lid = new THREE.Mesh(k.keep(new THREE.PlaneGeometry(S * 1.02, S * 1.02)), ink);
  lid.position.z = S * 0.425;
  crate.add(lid);
  const halo = k.glow(tint.getHex(), 0.3);
  const light = new THREE.Mesh(k.keep(new THREE.CircleGeometry(S * 1.15, 24)), halo);
  light.position.set(0, -R * 0.72, -R * 0.6);
  k.group.add(light);
  return k.done((time, speed) => {
    // (it bounces on its back as it runs)
    crate.rotation.z = 0.1 * speed * Math.sin(time * 14);
    crate.position.z = R * 0.78 + 0.012 * speed * Math.abs(Math.sin(time * 14));
    halo.opacity = 0.25 + 0.15 * Math.sin(time * 5);
  });
}

// ------------------------------------------------------------------ the Bubble

/** A cyan bubble around it, as full as what it still takes (Gear.level); gone when broken. */
function bubble(): Gear {
  const k = kit();
  const skin = k.glow(0x5ad8ff, 0.22);
  const rim = k.glow(0xbff2ff, 0.4);
  const ball = new THREE.Mesh(k.keep(new THREE.SphereGeometry(R * 1.55, 28, 18)), skin);
  const band = new THREE.Mesh(k.keep(new THREE.TorusGeometry(R * 1.55, 0.008, 6, 48)), rim);
  const band2 = new THREE.Mesh(k.keep(new THREE.TorusGeometry(R * 1.55, 0.006, 6, 48)), rim);
  band2.rotation.x = Math.PI / 2;
  k.group.add(ball, band, band2);
  let full = 1;
  return {
    ...k.done((time) => {
      const on = full > 0.02;
      ball.visible = band.visible = band2.visible = on;
      if (!on) return;
      const wobble = 1 + 0.025 * Math.sin(time * 5);
      ball.scale.setScalar((0.82 + 0.18 * full) * wobble);
      band.scale.copy(ball.scale);
      band2.scale.copy(ball.scale);
      band.rotation.z = time * 0.8;
      band2.rotation.y = time * 1.1;
      skin.opacity = 0.1 + 0.16 * full + 0.04 * Math.sin(time * 7);
      rim.opacity = 0.2 + 0.35 * full;
    }),
    level(v: number) {
      full = v;
    },
  };
}

// ------------------------------------------------------------------

/** What a special enemy of `type` wears (`loot`: what the Thief's crate holds), or a raider; null for an ordinary Orb. */
export function makeFoeGear(type: string, loot: PowerKind): Gear | null {
  switch (type) {
    case 'guard': {
      const k = kit();
      k.wear(kept('guard', guardShape));
      return k.done();
    }
    case 'leech':
      return leech();
    case 'dasher':
      return dasher();
    case 'drone':
      return drone();
    case 'healer':
      return healer();
    case 'nest':
      return nest();
    case 'thief':
      return thief(loot);
    case 'bubble':
      return bubble();
    case 'raider':
      return helmet();
    default:
      return null;
  }
}

/** The shapes made while a run loads (gear.ts, prepareGear). */
export const foeShapes: readonly (readonly [string, () => THREE.BufferGeometry])[] = [
  ['guard', guardShape],
  ['leech', leechShape],
  ['leech-dome', domeShape],
  ['dasher', dasherShape],
  ['drone', droneShape],
  ['healer', healerShape],
  ['healer-cross', crossShape],
  ['nest', nestShape],
  ['helmet', helmetShape],
];
