// The test cards' pieces (Erick, 18/12/2026: the Turret, the Mine and the Storm, behind the account's test box): drawn in
// code like the Horde's drone, placed and moved by src/client/render/hordeArmsRenderer.ts from src/client/hordeArms.ts.
// tools/debug/cardpropshots.mjs shows them in a match.
import * as THREE from 'three';
import { makeProp, turretParts } from './props';

const GOLD = 0xffc23a;
const ABOVE_FLOOR = 12;

const basic = (color: number, extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color, ...extra });
const glow = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });
const flat = (mesh: THREE.Mesh, z: number) => {
  mesh.position.z = z;
  mesh.renderOrder = ABOVE_FLOOR;
  return mesh;
};

/** The turret: a dark three-legged base, a steel post, a gold head with two barrels and a cyan eye, turning to its target. */
export function makeTurret() {
  const root = new THREE.Group();
  root.add(flat(new THREE.Mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false })), 0.005));
  root.add(flat(new THREE.Mesh(new THREE.RingGeometry(0.33, 0.35, 48), glow(GOLD, 0.35)), 0.006));
  // (the turret is props.ts's; as big as an Orb: a little smaller read as a pickup)
  for (const c of root.children) c.scale.setScalar(1.45), c.position.multiplyScalar(1.45);
  const { base, head } = turretParts();
  const flash = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), glow(0xffd27a, 0.95));
  flash.position.set(0.41, 0, 0.16);
  flash.visible = false;
  head.add(flash);
  root.add(base, head);
  const tracer = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.025), glow(GOLD, 0.9));
  tracer.renderOrder = 21;
  tracer.visible = false;
  root.add(tracer);
  return {
    root,
    /** Turns the head to (x, y) in world cells; `firing` shows a muzzle flash and a gold tracer to it. */
    aim(x: number, y: number, firing: boolean) {
      const dx = x - root.position.x;
      const dy = y - root.position.y;
      const a = Math.atan2(dy, dx);
      head.rotation.z = a;
      flash.visible = firing;
      tracer.visible = firing;
      if (firing) {
        const d = Math.hypot(dx, dy);
        const from = 0.42;
        tracer.scale.x = Math.max(0.01, d - from);
        tracer.rotation.z = a;
        tracer.position.set(Math.cos(a) * (from + (d - from) / 2), Math.sin(a) * (from + (d - from) / 2), 0.29);
      }
    },
  };
}

/** The mine: a flat dark disc with a black-and-yellow rim and a red light that blinks, a faint red ring breathing round it. */
export function makeMine() {
  const root = new THREE.Group();
  root.add(flat(new THREE.Mesh(new THREE.CircleGeometry(0.14, 24), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false })), 0.004));
  const mine = makeProp('mine');
  mine.scale.setScalar(0.005 / 1.3);
  root.add(mine);
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), basic(0xff2a2a));
  light.position.z = 0.07;
  root.add(light);
  // (around the lamp, on the lid: higher it was a disc floating over the mine)
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.056, 20), glow(0xff3030, 0.6));
  halo.position.z = 0.0745;
  root.add(halo);
  for (const c of root.children) c.scale.multiplyScalar(1.3), c.position.multiplyScalar(1.3);
  const ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), glow(0xff3a3a, 0.4)), 0.006);
  root.add(ring);
  return {
    root,
    /** `t` in seconds; `armed` blinks fast and shows the reach it goes off at. */
    tick(t: number, armed: boolean, reach = 0.7) {
      const on = Math.sin(t * (armed ? 22 : 6)) > 0;
      (light.material as THREE.MeshBasicMaterial).color.setHex(on ? 0xff2a2a : 0x5a1010);
      halo.visible = on;
      const k = (t * (armed ? 2.2 : 0.8)) % 1;
      ring.scale.setScalar(reach * (armed ? 1 : 0.4 + 0.6 * k));
      (ring.material as THREE.MeshBasicMaterial).opacity = armed ? 0.55 : 0.35 * (1 - k);
    },
  };
}

/**
 * The Storm's lightning: a jagged bolt coming down at a slant (seen from above a straight-down bolt is a dot), a white
 * core in a cyan glow, a branch or two, a flash on the floor and a scorch mark that stays a moment.
 */
export function makeLightning() {
  const root = new THREE.Group();
  const core = basic(0xffffff, { transparent: true, depthWrite: false });
  const halo = glow(0x6fd8ff, 0.55);
  const bolt = new THREE.Group();
  root.add(bolt);
  const flash = flat(new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), glow(0x9fe6ff, 0.45)), 0.01);
  const ring = flat(new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), glow(0xcff4ff, 0.7)), 0.011);
  const scorch = flat(new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), new THREE.MeshBasicMaterial({ color: 0x0b0d12, transparent: true, opacity: 0.55, depthWrite: false })), 0.008);
  root.add(scorch, flash, ring);
  const segment = (a: THREE.Vector3, b: THREE.Vector3, width: number) => {
    const d = b.clone().sub(a);
    const len = d.length();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    for (const [mat, r] of [[halo, width * 3.2], [core, width]] as const) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
      m.position.copy(mid);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      m.renderOrder = 45;
      bolt.add(m);
    }
  };
  const path = (from: THREE.Vector3, to: THREE.Vector3, steps: number, jag: number, width: number, rnd: () => number) => {
    let prev = from.clone();
    const pts: THREE.Vector3[] = [prev];
    for (let i = 1; i <= steps; i++) {
      const p = from.clone().lerp(to, i / steps);
      if (i < steps) p.add(new THREE.Vector3((rnd() - 0.5) * jag, (rnd() - 0.5) * jag, (rnd() - 0.5) * jag * 0.5));
      segment(prev, p, width);
      pts.push(p);
      prev = p;
    }
    return pts;
  };
  let age = 99;
  return {
    root,
    /** A new bolt at (x, y): jagged from high up and to one side, with two branches. */
    strike(x: number, y: number, seed = 1) {
      let s = seed;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      bolt.clear();
      root.position.set(x, y, 0);
      const top = new THREE.Vector3(-1.4, 2.4, 6);
      const pts = path(top, new THREE.Vector3(0, 0, 0.05), 11, 0.55, 0.03, rnd);
      for (const at of [3, 6]) path(pts[at], pts[at].clone().add(new THREE.Vector3(rnd() * 1.4 - 0.2, rnd() * 1.2 - 0.6, -1.6)), 4, 0.35, 0.014, rnd);
      age = 0;
    },
    /** `dt` in seconds: the bolt 0.12 s, the flash fading over 0.35 s, the scorch over 2 s. */
    tick(dt: number) {
      this.at(age + dt);
    },
    /** The bolt `seconds` after it struck. */
    at(seconds: number) {
      age = seconds;
      root.visible = age < 2;
      bolt.visible = age < 0.12;
      (flash.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.45 * (1 - age / 0.35));
      ring.scale.setScalar(0.4 + Math.min(1, age / 0.3) * 0.9);
      (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.7 * (1 - age / 0.3));
      (scorch.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.55 * (1 - age / 2));
    },
  };
}
