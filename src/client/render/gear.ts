// The Orb types' gear (Erick, 03/12/2026: the skin and colours stay the player's, the type is something the Orb wears),
// modelled in code like the crowns. It sits on the Orb and turns with the aim (+Y is where it aims), never rolling with it.
//
// The soldier's: a red headband around the upper half, knotted at the back, with two loose tails flapping past the Orb's
// outline (the part read from afar).
import * as THREE from 'three';
import type { OrbType } from '../../sim/orbTypes';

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
  dispose(): void;
}

/** What an Orb of `type` wears, or null for those not drawn yet. */
export function makeGear(type: OrbType): Gear | null {
  return type === 'soldier' ? makeHeadband() : null;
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
