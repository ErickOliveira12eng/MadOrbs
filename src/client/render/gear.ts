// The Orb types' gear (Erick, 03/12/2026: the skin and colours stay the player's, the type is something the Orb wears),
// modelled in code like the crowns. It sits on the Orb and turns with the aim (+Y is where it aims), never rolling with it.
//
// The soldier's: a red headband around the upper half, knotted at the back, with two loose tails flapping past the Orb's
// outline (the part read from afar). The others (06/12/2026), each read from above first (the game's camera), then from
// the menu's three-quarter view: the bomber's belt of grenades around the middle, sticking out of the outline; the tank's
// steel plates on the "shoulders" (the sides); the glass's sharp glowing visor across the upper front; the runner's two
// turbines at the back, their flames longer the faster she goes; the collector's red U magnet on the back.
import * as THREE from 'three';
import type { OrbType } from '../../sim/orbTypes';
import type { FoeKind } from '../../sim/player';
import { powerSymbol } from '../powerIcons';
import { POWERS, type PowerKind } from '../waves';
import { newGuns } from './guns';
import { partMaterial } from './parts';
import { lootShape } from './props';

/** The Orb's radius, and how far above its surface the cloth sits. */
const R = 0.25;
const SKIN = R * 1.035;
/** The band: between these angles from the top (radians), tipped so it is higher at the front. */
const FROM = 0.74;
const TO = 1.08;
const TIP = 0.2;
/** The tails: how many pieces, how long, how wide at the knot and at the end. */
const PIECES = 12;
const TAIL = 0.24;
const WIDE = 0.075;
const NARROW = 0.05;

export interface Gear {
  group: THREE.Group;
  /** `time` in seconds; `speed` 0..1, how fast the Orb goes (the tails fly straighter and flap faster). */
  animate(time: number, speed: number): void;
  /** How full what it wears is, 0..1 (the Bubble's bubble: Player.barrier over barrierMax). */
  level?(k: number): void;
  dispose(): void;
}

/** What an Orb of `type` wears (`loot`: what the Thief's crate holds) (an Orb type's, or one of the Waves' special enemies'), or null for those not drawn yet. */
export function makeGear(type: OrbType | FoeKind, loot: string | null = null): Gear | null {
  switch (type) {
    case 'guard':
      return makeShield();
    case 'healer':
      return makeHealCross();
    case 'nest':
      return makeNestShell();
    case 'leech':
      return makeLeechClaws();
    case 'dasher':
      return makeDashFins();
    case 'drone':
      return makeDroneRig();
    case 'bubble':
      return makeBubble();
    case 'thief':
      return makeLoot((loot ?? 'permDamage') as PowerKind);
    case 'soldier':
      return makeHeadband();
    case 'bomber':
      return makeBelt();
    case 'tank':
      return makePlates();
    case 'glass':
      return makeVisor();
    case 'runner':
      return makeTurbines();
    case 'collector':
      return makeMagnet();
    default:
      return null;
  }
}

/** What the pieces of one gear share: its group, the geometries and materials to free, a sphere patch builder. */
function kit() {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const lambert = (color: number) => {
    const m = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
    mats.push(m);
    return m;
  };
  const glow = (color: number, opacity = 1) => {
    const m = new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, blending: opacity < 1 ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: opacity >= 1, side: THREE.DoubleSide, forceSinglePass: true });
    mats.push(m);
    return m;
  };
  const geo = <G extends THREE.BufferGeometry>(g: G): G => (geos.push(g), g);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group) => {
    const out = new THREE.Mesh(geo(g), m);
    parent.add(out);
    return out;
  };
  /**
   * A patch of a sphere of radius `r` around the Orb's centre: centred on the direction `at` in the ground plane (0 = +X,
   * π/2 = +Y where it aims), `wide` radians around, between `from` and `to` radians from the top.
   */
  const patch = (r: number, at: number, wide: number, from: number, to: number, m: THREE.Material, parent: THREE.Object3D = group) =>
    mesh(new THREE.SphereGeometry(r, 40, 8, at + Math.PI - wide / 2, wide, from, to - from).rotateX(Math.PI / 2), m, parent);
  const done = (animate: Gear['animate'] = () => {}): Gear => ({
    group,
    animate,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  });
  return { group, lambert, glow, geo, mesh, patch, done };
}

/** A point on a sphere of radius `r`: `at` around (0 = +X, π/2 = +Y), `down` radians from the top. */
const onSphere = (r: number, at: number, down: number) => new THREE.Vector3(Math.cos(at) * Math.sin(down) * r, Math.sin(at) * Math.sin(down) * r, Math.cos(down) * r);

/** The bomber's: a leather belt a little below the middle, grenades hanging around it (none in front, where the gun is). */
export function makeBelt(): Gear {
  const k = kit();
  const leather = k.lambert(0x5b3b22);
  const edge = k.lambert(0x33200f);
  const olive = k.lambert(0x55652c);
  const ribs = k.lambert(0x3a461c);
  const metal = k.lambert(0xb9c0c8);
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.12;
  k.group.add(tilt);
  const zone = (r: number, from: number, to: number, m: THREE.Material) => k.patch(r, 0, Math.PI * 2, from, to, m, tilt);
  zone(R * 1.05, 1.6, 1.86, leather);
  zone(R * 1.055, 1.58, 1.62, edge);
  zone(R * 1.055, 1.84, 1.88, edge);
  // (a buckle at the back)
  k.patch(R * 1.07, -Math.PI / 2, 0.36, 1.62, 1.84, metal, tilt);
  k.patch(R * 1.075, -Math.PI / 2, 0.22, 1.66, 1.8, leather, tilt);
  const ball = k.geo(new THREE.SphereGeometry(1, 14, 10));
  const ring = k.geo(new THREE.TorusGeometry(1, 0.22, 6, 14));
  const lever = k.geo(new THREE.BoxGeometry(1, 1, 1));
  const cap = k.geo(new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2));
  for (const deg of [30, 0, -30, -62, -118, -150, 180, 150]) {
    const at = (deg * Math.PI) / 180;
    const g = new THREE.Group();
    g.position.copy(onSphere(R * 1.15, at, 1.73));
    g.rotation.z = at;
    tilt.add(g);
    const body = new THREE.Mesh(ball, olive);
    body.scale.set(0.034, 0.034, 0.044);
    g.add(body);
    // (the grooves of the pineapple)
    for (const z of [-0.016, 0.006]) {
      const r = new THREE.Mesh(ring, ribs);
      r.scale.setScalar(0.0335);
      r.position.z = z;
      g.add(r);
    }
    const top = new THREE.Mesh(cap, metal);
    top.scale.set(0.014, 0.014, 0.016);
    top.position.z = 0.05;
    g.add(top);
    const spoon = new THREE.Mesh(lever, metal);
    spoon.scale.set(0.008, 0.012, 0.05);
    spoon.position.set(0.024, 0, 0.032);
    spoon.rotation.y = 0.35;
    g.add(spoon);
  }
  return k.done();
}

/** The tank's: two layered steel plates on each side of the upper half, with a darker rim and rivets. */
export function makePlates(): Gear {
  const k = kit();
  const steel = k.lambert(0x8f9aa8);
  const light = k.lambert(0xb7c1cd);
  const rim = k.lambert(0x3d4552);
  const ball = k.geo(new THREE.SphereGeometry(1, 8, 6));
  for (const at of [0, Math.PI]) {
    // (the lower plate first, the upper over it: they overlap like a pauldron's)
    k.patch(R * 1.085, at, 1.5, 0.98, 1.4, rim);
    k.patch(R * 1.09, at, 1.42, 1.0, 1.36, steel);
    k.patch(R * 1.13, at, 1.34, 0.5, 1.06, rim);
    k.patch(R * 1.135, at, 1.26, 0.53, 1.02, light);
    for (const [off, down] of [[-0.5, 0.62], [0.5, 0.62], [-0.55, 1.22], [0.55, 1.22], [0, 0.58]] as const) {
      const rivet = new THREE.Mesh(ball, rim);
      rivet.scale.setScalar(0.011);
      rivet.position.copy(onSphere(down < 1 ? R * 1.145 : R * 1.1, at + off, down));
      k.group.add(rivet);
    }
  }
  return k.done();
}

/**
 * The glass's: a visor across the upper front, pointed at both ends, glowing cyan in a dark frame, its light breathing.
 * Built as a strip on the sphere whose height narrows to a point at each end.
 */
export function makeVisor(): Gear {
  const k = kit();
  const strip = (r: number, wide: number, mid: number, high: number) => {
    const N = 28;
    const pos = new Float32Array((N + 1) * 6);
    const index: number[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const at = Math.PI / 2 - wide / 2 + wide * u;
      // (full height in the middle, a sharp point at each end, a little swept up at the tips)
      const h = high * (1 - Math.abs(2 * u - 1) ** 2.2);
      const lift = 0.16 * Math.abs(2 * u - 1) ** 2;
      const top = onSphere(r, at, mid - lift - h / 2);
      const bottom = onSphere(r, at, mid - lift + h / 2);
      pos.set([top.x, top.y, top.z, bottom.x, bottom.y, bottom.z], i * 6);
      if (i < N) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  };
  k.mesh(strip(R * 1.03, 2.6, 1.14, 0.56), k.lambert(0x161a26));
  k.mesh(strip(R * 1.045, 2.35, 1.14, 0.38), k.glow(0x7cf6ff));
  k.mesh(strip(R * 1.05, 1.2, 1.1, 0.09), k.glow(0xeaffff));
  const halo = k.glow(0x3fe0ff, 0.45) as THREE.MeshBasicMaterial;
  k.mesh(strip(R * 1.08, 2.7, 1.14, 0.66), halo);
  return k.done((time) => {
    halo.opacity = 0.32 + 0.18 * Math.sin(time * 3.2);
  });
}

/** The runner's: two turbines on the back, their flames flickering and longer the faster she goes. */
export function makeTurbines(): Gear {
  const k = kit();
  const body = k.lambert(0xc2cad6);
  const dark = k.lambert(0x262b36);
  const band = k.lambert(0xe0662a);
  const fire = k.glow(0xff9a3c, 0.85) as THREE.MeshBasicMaterial;
  const core = k.glow(0xfff1b0, 0.9) as THREE.MeshBasicMaterial;
  const can = k.geo(new THREE.CylinderGeometry(1, 0.86, 1, 18));
  const ring = k.geo(new THREE.CylinderGeometry(1, 1, 1, 18, 1, true));
  const cone = k.geo(new THREE.ConeGeometry(1, 1, 14, 1, true).rotateX(Math.PI).translate(0, -0.5, 0));
  // (a strap between them, across the back)
  const strap = new THREE.Mesh(k.geo(new THREE.BoxGeometry(1, 1, 1)), dark);
  strap.scale.set(0.2, 0.03, 0.035);
  strap.position.set(0, -R * 1.02, 0.06);
  k.group.add(strap);
  const flames: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const x = side * 0.105;
    const z = 0.07;
    const g = new THREE.Group();
    g.position.set(x, -Math.sqrt(R * R - x * x - z * z) - 0.035, z);
    k.group.add(g);
    const shell = new THREE.Mesh(can, body);
    shell.scale.set(0.046, 0.15, 0.046);
    g.add(shell);
    const stripe = new THREE.Mesh(ring, band);
    stripe.scale.set(0.048, 0.025, 0.048);
    stripe.position.y = 0.03;
    g.add(stripe);
    const nozzle = new THREE.Mesh(ring, dark);
    nozzle.scale.set(0.041, 0.03, 0.041);
    nozzle.position.y = -0.085;
    g.add(nozzle);
    const flame = new THREE.Mesh(cone, fire);
    flame.position.y = -0.095;
    g.add(flame);
    const inner = new THREE.Mesh(cone, core);
    inner.position.y = -0.095;
    g.add(inner);
    flames.push(flame, inner);
  }
  const animate = (time: number, speed: number) => {
    flames.forEach((f, i) => {
      const flicker = 0.85 + 0.15 * Math.sin(time * 31 + i * 1.7) + 0.08 * Math.sin(time * 53 + i);
      const inner = i % 2 === 1;
      const len = (0.05 + speed * 0.13) * flicker * (inner ? 0.55 : 1);
      const r = inner ? 0.018 : 0.03;
      f.scale.set(r, len, r);
    });
  };
  animate(0, 0);
  return k.done(animate);
}

/** The collector's: a red U magnet with silver poles standing on the back. */
export function makeMagnet(): Gear {
  const k = kit();
  const red = k.lambert(0xd42a2a);
  const shade = k.lambert(0x8f1616);
  const silver = k.lambert(0xdfe4ea);
  const spark = k.glow(0x8ff0ff, 0.6) as THREE.MeshBasicMaterial;
  const U = new THREE.Group();
  // (behind the Orb, standing nearly straight, the poles up and a touch back, clear of the Orb; Erick, 06/12/2026: it leant
  // forward into it)
  U.position.set(0, -R - 0.045, -0.02);
  U.rotation.x = 0.12;
  U.scale.setScalar(1.3);
  k.group.add(U);
  const bend = 0.07;
  const thick = 0.026;
  const arc = k.geo(new THREE.TorusGeometry(bend, thick, 10, 24, Math.PI).rotateZ(Math.PI).rotateX(Math.PI / 2));
  const arm = k.geo(new THREE.CylinderGeometry(thick, thick, 1, 12).rotateX(Math.PI / 2));
  k.mesh(arc, red, U).position.z = 0.0;
  for (const side of [-1, 1]) {
    const a = new THREE.Mesh(arm, side < 0 ? red : shade);
    a.scale.set(1, 1, 0.07);
    a.position.set(side * bend, 0, 0.035);
    U.add(a);
    const pole = new THREE.Mesh(arm, silver);
    pole.scale.set(1.04, 1.04, 0.035);
    pole.position.set(side * bend, 0, 0.087);
    U.add(pole);
  }
  // (a faint spark between the poles)
  const glowBall = k.mesh(new THREE.SphereGeometry(1, 10, 8), spark, U);
  glowBall.position.set(0, 0, 0.09);
  return k.done((time) => {
    const p = 0.5 + 0.5 * Math.sin(time * 4);
    glowBall.scale.set(0.05 + 0.02 * p, 0.012, 0.012 + 0.006 * p);
    spark.opacity = 0.25 + 0.35 * p;
  });
}

export function makeHeadband(): Gear {
  const cloth = new THREE.MeshLambertMaterial({ color: 0xd8262c, side: THREE.DoubleSide });
  const dark = new THREE.MeshLambertMaterial({ color: 0x8e1218, side: THREE.DoubleSide });
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.rotation.x = TIP;
  group.add(tilt);
  const geos: THREE.BufferGeometry[] = [];
  // A zone of a sphere around the up axis (three.js builds them around Y)
  const zone = (r: number, from: number, to: number, mat: THREE.Material) => {
    const g = new THREE.SphereGeometry(r, 48, 3, 0, Math.PI * 2, from, to - from).rotateX(Math.PI / 2);
    geos.push(g);
    tilt.add(new THREE.Mesh(g, mat));
  };
  zone(SKIN, FROM, TO, cloth);
  // (a darker hem on each side, to part it from any skin, a red one too)
  zone(SKIN * 1.004, FROM - 0.035, FROM + 0.025, dark);
  zone(SKIN * 1.004, TO - 0.025, TO + 0.035, dark);

  // The knot, at the back, on the band's middle
  const mid = (FROM + TO) / 2;
  const at = new THREE.Vector3(0, -Math.sin(mid) * SKIN, Math.cos(mid) * SKIN);
  const ball = new THREE.SphereGeometry(1, 16, 12);
  geos.push(ball);
  const knot = new THREE.Mesh(ball, dark);
  knot.scale.set(0.05, 0.036, 0.04);
  knot.position.copy(at);
  tilt.add(knot);

  // The two tails: a strip each, its points moved every frame
  const root = at.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), TIP);
  const tails = [-1, 1].map((side) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((PIECES + 1) * 6), 3));
    const index: number[] = [];
    for (let i = 0; i < PIECES; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    geos.push(g);
    const mesh = new THREE.Mesh(g, cloth);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { g, side };
  });

  const animate = (time: number, speed: number) => {
    const rate = 7 + speed * 9;
    for (const { g, side } of tails) {
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      // (apart in a V, closing a little at speed)
      const spread = (0.46 - speed * 0.2) * side;
      for (let i = 0; i <= PIECES; i++) {
        const u = i / PIECES;
        const wave = Math.sin(time * rate - u * 5 + side) * 0.035 * u;
        const angle = spread + wave * 3;
        const len = u * TAIL * (side < 0 ? 1 : 0.84);
        const x = root.x + side * 0.012 + Math.sin(angle) * len;
        const y = root.y - Math.cos(angle) * len;
        const z = root.z - u * u * 0.07 * (1 - speed * 0.6) + wave * 0.5;
        const half = (WIDE + (NARROW - WIDE) * u) / 2;
        const nx = Math.cos(angle) * half;
        const ny = Math.sin(angle) * half;
        // (a swallow-tail cut at the end)
        const cut = i === PIECES ? 0.022 : 0;
        p.setXYZ(i * 2, x - nx, y - ny - cut, z);
        p.setXYZ(i * 2 + 1, x + nx, y + ny - cut, z);
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    }
  };
  animate(0, 0);

  return {
    group,
    animate,
    dispose() {
      for (const g of geos) g.dispose();
      cloth.dispose();
      dark.dispose();
    },
  };
}

/**
 * The Shield-bearer's (a Waves enemy, Erick 20/12/2026): a tall curved steel shield in front, a rim, a boss in the middle
 * and rivets. Turned by the shield's own facing (Player.guardAngle), slower than the aim, so the player can go round it.
 */
export function makeShield(): Gear {
  const k = kit();
  const steel = k.lambert(0x9aa4b1);
  const light = k.lambert(0xc9d1db);
  const rim = k.lambert(0x3a414c);
  const wide = 1.5;
  // (a piece of a cylinder standing on the ground plane, its middle on +Y, its axis up)
  const arc = (r: number, w: number, low: number, high: number, m: THREE.Material) =>
    k.mesh(new THREE.CylinderGeometry(r, r, high - low, 28, 1, true, Math.PI - w / 2, w).rotateX(Math.PI / 2).translate(0, 0, (low + high) / 2), m);
  arc(0.352, wide + 0.1, -0.2, 0.32, rim);
  arc(0.36, wide, -0.18, 0.3, steel);
  // (a lighter band across, and its boss)
  arc(0.364, wide - 0.05, 0.04, 0.09, light);
  const boss = k.mesh(new THREE.SphereGeometry(1, 16, 12), light);
  boss.scale.set(0.06, 0.03, 0.06);
  boss.position.set(0, 0.37, 0.065);
  const ball = k.geo(new THREE.SphereGeometry(1, 8, 6));
  for (const at of [-0.62, -0.31, 0.31, 0.62]) {
    for (const z of [-0.14, 0.26]) {
      const rivet = new THREE.Mesh(ball, rim);
      rivet.scale.setScalar(0.012);
      const a = Math.PI / 2 + at;
      rivet.position.set(Math.cos(a) * 0.366, Math.sin(a) * 0.366, z);
      k.group.add(rivet);
    }
  }
  return k.done();
}

/** The Healer's (a Waves enemy): a green cross floating over it, turning, in a soft green glow. */
export function makeHealCross(): Gear {
  const k = kit();
  const green = k.glow(0x4dff7a);
  const white = k.lambert(0xf2fff4);
  const halo = k.glow(0x3cff6e, 0.5) as THREE.MeshBasicMaterial;
  const cross = new THREE.Group();
  cross.position.z = R + 0.15;
  k.group.add(cross);
  const box = k.geo(new THREE.BoxGeometry(1, 1, 1));
  for (const [w, h] of [[0.2, 0.065], [0.065, 0.2]] as const) {
    const edge = new THREE.Mesh(box, white);
    edge.scale.set(w + 0.028, h + 0.028, 0.03);
    cross.add(edge);
    const bar = new THREE.Mesh(box, green);
    bar.scale.set(w, h, 0.045);
    cross.add(bar);
  }
  const glowBall = k.mesh(new THREE.SphereGeometry(1, 14, 10), halo, cross);
  glowBall.scale.set(0.16, 0.16, 0.05);
  // (a thin green ring around the middle of the Orb)
  k.patch(R * 1.04, 0, Math.PI * 2, 1.5, 1.64, green);
  return k.done((time) => {
    cross.rotation.z = time * 1.6;
    cross.position.z = R + 0.15 + 0.02 * Math.sin(time * 2.4);
    halo.opacity = 0.3 + 0.2 * Math.sin(time * 4);
  });
}

/**
 * The Nest's (a Waves enemy that stays put and lets out bots): a dark shell of spikes over its top half, and glowing pods
 * between them that pulse, faster as the next bot nears (no clock here: an even pulse).
 */
export function makeNestShell(): Gear {
  const k = kit();
  const shell = k.lambert(0x2a1630);
  const tip = k.lambert(0x55305e);
  const pod = k.glow(0xff4fd8) as THREE.MeshBasicMaterial;
  const podGlow = k.glow(0xff3cc8, 0.55) as THREE.MeshBasicMaterial;
  // (a crust over the top, broken at the rim)
  k.patch(R * 1.04, 0, Math.PI * 2, 0, 0.95, shell);
  const cone = k.geo(new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0));
  const up = new THREE.Vector3(0, 1, 0);
  const spikes: [number, number, number][] = [];
  for (let ring = 0; ring < 3; ring++) {
    const down = 0.3 + ring * 0.32;
    const n = 5 + ring * 3;
    for (let i = 0; i < n; i++) spikes.push([(i / n) * Math.PI * 2 + ring * 0.4, down, 0.07 + 0.03 * ((i + ring) % 2)]);
  }
  spikes.push([0, 0, 0.1]);
  for (const [at, down, len] of spikes) {
    const dir = onSphere(1, at, down);
    const s = new THREE.Mesh(cone, (Math.round(at * 10) + Math.round(down * 10)) % 3 === 0 ? tip : shell);
    s.scale.set(0.022, len, 0.022);
    s.position.copy(dir.clone().multiplyScalar(R * 1.02));
    s.quaternion.setFromUnitVectors(up, dir);
    k.group.add(s);
  }
  const ball = k.geo(new THREE.SphereGeometry(1, 10, 8));
  const pods: THREE.Mesh[] = [];
  for (let i = 0; i < 6; i++) {
    const at = (i / 6) * Math.PI * 2 + 0.25;
    const g = new THREE.Mesh(ball, pod);
    g.scale.setScalar(0.022);
    g.position.copy(onSphere(R * 1.06, at, 1.08));
    k.group.add(g);
    const h = new THREE.Mesh(ball, podGlow);
    h.position.copy(g.position);
    k.group.add(h);
    pods.push(h);
  }
  return k.done((time) => {
    const p = 0.5 + 0.5 * Math.sin(time * 3.5);
    for (const h of pods) h.scale.setScalar(0.035 + 0.025 * p);
    podGlow.opacity = 0.3 + 0.4 * p;
  });
}

/**
 * The Leech's (a Waves enemy that runs at the player, sticks to him and goes off): four black claws reaching forward
 * from its sides, a red light on top blinking fast, and a short antenna.
 */
export function makeLeechClaws(): Gear {
  const k = kit();
  const black = k.lambert(0x17140f);
  const steel = k.lambert(0x6c6f75);
  const red = k.glow(0xff2a1a) as THREE.MeshBasicMaterial;
  const halo = k.glow(0xff3020, 0.6) as THREE.MeshBasicMaterial;
  // (the claws: bent cones, two on each side, pointing forward and in)
  const claw = k.geo(new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0));
  const up = new THREE.Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    for (const [at, down] of [[0.55, 1.25], [0.95, 1.75]] as const) {
      const a = Math.PI / 2 - side * at;
      const base = onSphere(R * 0.98, a, down);
      const dir = new THREE.Vector3(Math.cos(a) * 0.55 - side * 0.35 * Math.sin(a), Math.sin(a) * 0.55 + 0.8, -0.15).normalize();
      const c = new THREE.Mesh(claw, black);
      c.scale.set(0.022, 0.13, 0.022);
      c.position.copy(base);
      c.quaternion.setFromUnitVectors(up, dir);
      k.group.add(c);
    }
  }
  // (the light on top and its antenna)
  const cap = k.mesh(new THREE.CylinderGeometry(1, 1.1, 1, 14).rotateX(Math.PI / 2), steel);
  cap.scale.set(0.05, 0.05, 0.03);
  cap.position.z = R + 0.005;
  const bulb = k.mesh(new THREE.SphereGeometry(1, 14, 10), red);
  bulb.scale.setScalar(0.04);
  bulb.position.z = R + 0.035;
  const glowBall = k.mesh(new THREE.SphereGeometry(1, 14, 10), halo);
  glowBall.position.z = R + 0.035;
  const rod = k.mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 6).rotateX(Math.PI / 2), black);
  rod.scale.z = 0.1;
  rod.position.set(-0.04, -0.05, R + 0.06);
  rod.rotation.x = -0.4;
  return k.done((time) => {
    const on = Math.sin(time * 18) > 0;
    red.color.setHex(on ? 0xff2a1a : 0x5a0a06);
    halo.opacity = on ? 0.6 : 0;
    glowBall.scale.setScalar(on ? 0.075 : 0.04);
  });
}

/**
 * The Dasher's (a Waves enemy that dashes along a red line, Erick 21/12/2026): two swept black fins at its back and a
 * glowing orange chevron on its top pointing where it goes.
 */
export function makeDashFins(): Gear {
  const k = kit();
  const dark = k.lambert(0x1c1410);
  const edge = k.lambert(0x5a3020);
  const hot = k.glow(0xff8a1a) as THREE.MeshBasicMaterial;
  const halo = k.glow(0xff6a10, 0.5) as THREE.MeshBasicMaterial;
  // (the fins: flat swept wedges out of the back sides)
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.lineTo(0.08, -0.1);
  fin.lineTo(0.065, -0.13);
  fin.lineTo(0, -0.07);
  const finGeo = k.geo(new THREE.ExtrudeGeometry(fin, { depth: 0.018, bevelEnabled: false }).translate(0, 0, -0.009));
  for (const side of [-1, 1]) {
    const f = new THREE.Mesh(finGeo, side < 0 ? dark : dark);
    f.scale.x = side;
    f.position.set(side * R * 0.8, -R * 0.5, 0.06);
    f.rotation.y = side * 0.35;
    k.group.add(f);
    const lip = new THREE.Mesh(finGeo, edge);
    lip.scale.set(side * 0.6, 0.6, 1.3);
    lip.position.set(side * R * 0.82, -R * 0.52, 0.06);
    lip.rotation.y = side * 0.35;
    k.group.add(lip);
  }
  // (the chevron: two bars in a V on its top, the point forward)
  const bar = k.geo(new THREE.BoxGeometry(1, 1, 1));
  const chevron = new THREE.Group();
  chevron.position.set(0, 0.02, R + 0.012);
  k.group.add(chevron);
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(bar, hot);
    b.scale.set(0.13, 0.035, 0.02);
    b.position.set(side * 0.042, -0.03, 0);
    b.rotation.z = side * 0.75;
    chevron.add(b);
  }
  const glowBall = k.mesh(new THREE.SphereGeometry(1, 12, 8), halo, chevron);
  glowBall.scale.set(0.12, 0.09, 0.03);
  return k.done((time, speed) => {
    halo.opacity = 0.3 + 0.25 * Math.sin(time * 6) + 0.2 * speed;
  });
}

/**
 * The Drone-bearer's: a little red quadcopter hovering over its right shoulder, its rotors turning and a light blinking
 * (its shots come from there: FOES.drone.at in src/client/wavesFoes.ts, the same place).
 */
export function makeDroneRig(): Gear {
  const k = kit();
  const body = k.lambert(0x26262a);
  const red = k.lambert(0xc4241e);
  const rotorMat = k.glow(0xff5a4a, 0.55) as THREE.MeshBasicMaterial;
  const light = k.glow(0xffd23a) as THREE.MeshBasicMaterial;
  const ship = new THREE.Group();
  // (FOES.drone.at: 0.27 right, 0.14 back, 0.58 high; the gear's middle is the Orb's, R up)
  ship.position.set(0.27, -0.14, 0.58 - R);
  ship.scale.setScalar(1.8);
  k.group.add(ship);
  const arm = k.geo(new THREE.BoxGeometry(1, 1, 1));
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const m = new THREE.Mesh(arm, body);
    m.scale.set(0.15, 0.018, 0.014);
    m.rotation.z = a;
    ship.add(m);
  }
  const hub = k.mesh(new THREE.CylinderGeometry(1, 1, 1, 12).rotateX(Math.PI / 2), red, ship);
  hub.scale.set(0.035, 0.035, 0.022);
  const motor = k.geo(new THREE.CylinderGeometry(1, 1, 1, 10).rotateX(Math.PI / 2));
  const ring = k.geo(new THREE.RingGeometry(0.62, 1, 18, 1, 0, Math.PI * 1.5));
  const rotors: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const x = Math.cos(a) * 0.053;
    const y = Math.sin(a) * 0.053;
    const m = new THREE.Mesh(motor, red);
    m.scale.set(0.014, 0.014, 0.02);
    m.position.set(x, y, 0.004);
    ship.add(m);
    const r = new THREE.Mesh(ring, rotorMat);
    r.scale.setScalar(0.03);
    r.position.set(x, y, 0.017);
    ship.add(r);
    rotors.push(r);
  }
  const bulb = k.mesh(new THREE.SphereGeometry(1, 10, 8), light, ship);
  bulb.scale.setScalar(0.012);
  bulb.position.z = 0.016;
  return k.done((time) => {
    rotors.forEach((r, i) => (r.rotation.z = time * (i % 2 ? -28 : 28)));
    ship.position.z = 0.58 - R + 0.025 * Math.sin(time * 3.2);
    ship.rotation.z = 0.15 * Math.sin(time * 1.3);
    light.color.setHex(Math.sin(time * 9) > 0 ? 0xffd23a : 0x6a4a10);
  });
}

/**
 * The Thief's (a Waves enemy that runs away with a crate): a black mask with two white eyes in front, and on its back a
 * crate held by two straps, in the colour of the power-up it holds (`kind`), whose symbol is painted on its lid.
 */
export function makeLoot(kind: PowerKind): Gear {
  const k = kit();
  const black = k.lambert(0x0c0c10);
  const eye = k.glow(0xffffff);
  const tint = new THREE.Color(POWERS[kind].color);
  const plank = k.lambert(tint.getHex());
  const dark = k.lambert(tint.clone().multiplyScalar(0.4).getHex());
  const bright = k.lambert(tint.clone().lerp(new THREE.Color(0xffffff), 0.75).getHex());
  const strap = k.lambert(0x5b3b22);
  const halo = k.glow(tint.getHex(), 0.3) as THREE.MeshBasicMaterial;
  // (the mask: a band around the front, the knot's two ends behind the sides)
  k.patch(R * 1.03, Math.PI / 2, 2.5, 0.62, 1.12, black);
  const ball = k.geo(new THREE.SphereGeometry(1, 12, 8));
  for (const side of [-1, 1]) {
    const e = new THREE.Mesh(ball, eye);
    e.scale.set(0.04, 0.026, 0.026);
    e.position.copy(onSphere(R * 1.03, Math.PI / 2 - side * 0.36, 0.86));
    e.rotation.z = side * -0.3;
    k.group.add(e);
    k.patch(R * 1.04, -Math.PI / 2 + side * 1.15, 0.18, 0.1, 1.5, strap);
  }
  // (the crate, a little over the top and out at the back)
  const box = k.geo(new THREE.BoxGeometry(1, 1, 1));
  const crate = new THREE.Group();
  crate.position.set(0, -R * 0.72, R * 0.78);
  k.group.add(crate);
  const S = 0.32;
  const part = (m: THREE.Material, w: number, d: number, h: number, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(box, m);
    b.scale.set(w, d, h);
    b.position.set(x, y, z);
    crate.add(b);
  };
  const made = newGuns();
  if (made) {
    const box3 = new THREE.Mesh(lootShape(tint.getHex()), partMaterial());
    box3.scale.set(S / 112, S / 112, (S * 0.84) / 100);
    crate.add(box3);
  } else part(dark, S, S, S * 0.8, 0, 0, 0);
  for (const i of made ? [] : [-1, 0, 1]) {
    part(plank, S * 0.86, S * 0.25, S * 0.84, 0, i * S * 0.29, 0);
    part(plank, S * 1.03, S * 0.25, S * 0.62, 0, i * S * 0.29, 0);
  }
  if (!made) for (const x of [-1, 1]) for (const y of [-1, 1]) part(bright, S * 0.2, S * 0.2, S * 0.88, x * S * 0.43, y * S * 0.43, 0);
  // (painted flat on the lid, between the corners: Erick didn't like an icon floating over it)
  const icon = new THREE.CanvasTexture(powerSymbol(kind));
  icon.anisotropy = 4;
  const paint = new THREE.MeshBasicMaterial({ map: icon, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const lid = k.mesh(new THREE.PlaneGeometry(S * 1.02, S * 1.02), paint, crate);
  lid.position.z = S * 0.425;
  const glow = k.mesh(new THREE.CircleGeometry(S * 1.15, 24), halo);
  glow.position.set(0, -R * 0.72, -R * 0.6);
  const done = k.done((time, speed) => {
    // (it bounces on its back as it runs)
    crate.rotation.z = 0.1 * speed * Math.sin(time * 14);
    crate.position.z = R * 0.78 + 0.012 * speed * Math.abs(Math.sin(time * 14));
    halo.opacity = 0.25 + 0.15 * Math.sin(time * 5);
  });
  return {
    ...done,
    dispose() {
      done.dispose();
      icon.dispose();
      paint.dispose();
    },
  };
}

/** The Bubble's: a cyan bubble around it, as full as what it still takes (Gear.level); gone when broken. */
export function makeBubble(): Gear {
  const k = kit();
  const skin = k.glow(0x5ad8ff, 0.22) as THREE.MeshBasicMaterial;
  const rim = k.glow(0xbff2ff, 0.4) as THREE.MeshBasicMaterial;
  const bubble = k.mesh(new THREE.SphereGeometry(R * 1.55, 28, 18), skin);
  const band = k.mesh(new THREE.TorusGeometry(R * 1.55, 0.008, 6, 48), rim);
  const band2 = k.mesh(new THREE.TorusGeometry(R * 1.55, 0.006, 6, 48), rim);
  band2.rotation.x = Math.PI / 2;
  let full = 1;
  return {
    ...k.done((time) => {
      const on = full > 0.02;
      bubble.visible = band.visible = band2.visible = on;
      if (!on) return;
      const wobble = 1 + 0.025 * Math.sin(time * 5);
      bubble.scale.setScalar((0.82 + 0.18 * full) * wobble);
      band.scale.copy(bubble.scale);
      band2.scale.copy(bubble.scale);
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
