// The Horde's own cards on screen (src/client/hordeArms.ts): the blades turning around the player (a bright gold blade
// over a soft glow), the drones (a little flying saucer: a silver hull shaded top to bottom, an orange dome, lights
// running round its rim and a glow under it, with its shadow on the floor; Erick, 29/11/2026: the cyan diamond read as
// the energy on the floor), and the energy field (a violet disc breathing with a ring at its reach). The player's cards
// are gold elsewhere; the drones and the field have their own colours so they read apart from the shots. All of it
// around the player as drawn, turned on between two ticks (they shook at 30 Hz).
import * as THREE from 'three';
import { FX_RENDER_ORDER } from '../fx/effects';
import type { ArmsView } from '../hordeArms';

const ABOVE_FLOOR = FX_RENDER_ORDER.floorMarks + 2;

export class HordeArmsRenderer {
  private readonly root = new THREE.Group();
  private readonly bladeGeometry = new THREE.BoxGeometry(0.52, 0.11, 0.04);
  private readonly bladeMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  private readonly glowGeometry = new THREE.CircleGeometry(0.2, 24);
  // (blended, not added: added on the light sand it went white)
  private readonly bladeGlow = new THREE.MeshBasicMaterial({ color: 0xffb428, transparent: true, opacity: 0.3, depthWrite: false });
  private readonly hullGeometry = shadedSaucer();
  private readonly hullMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly domeGeometry = new THREE.SphereGeometry(0.075, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly domeMaterial = new THREE.MeshBasicMaterial({ color: 0xff8a2e });
  private readonly lightGeometry = new THREE.SphereGeometry(0.022, 8, 6);
  private readonly lightMaterial = new THREE.MeshBasicMaterial({ color: 0xfff1a8 });
  private readonly thrustGeometry = new THREE.CircleGeometry(0.16, 20);
  private readonly thrustMaterial = new THREE.MeshBasicMaterial({ color: 0xff7a1e, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly shadowGeometry = new THREE.CircleGeometry(0.19, 20);
  private readonly shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
  private readonly auraDisc: THREE.Mesh;
  private readonly auraRing: THREE.Mesh;
  private readonly auraDiscMaterial = new THREE.MeshBasicMaterial({ color: 0x9a5cff, transparent: true, opacity: 0.16, depthWrite: false });
  private readonly auraRingMaterial = new THREE.MeshBasicMaterial({ color: 0xa66bff, transparent: true, opacity: 0.75, depthWrite: false });
  private readonly blades: { blade: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private readonly drones: { ship: THREE.Group; lights: THREE.Group; thrust: THREE.Mesh; shadow: THREE.Mesh }[] = [];

  constructor(private readonly scene: THREE.Scene) {
    this.auraDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 48), this.auraDiscMaterial);
    this.auraRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), this.auraRingMaterial);
    for (const m of [this.auraDisc, this.auraRing]) {
      m.renderOrder = ABOVE_FLOOR;
      m.frustumCulled = false;
      m.visible = false;
      this.root.add(m);
    }
    scene.add(this.root);
  }

  /** `at`: the player as drawn; `lead`: the seconds since the view's tick (what they turned since). */
  render(view: ArmsView, at: { x: number; y: number }, lead: number, time: number): void {
    // Blades
    while (this.blades.length < view.blades.length) {
      const blade = new THREE.Mesh(this.bladeGeometry, this.bladeMaterial);
      const glow = new THREE.Mesh(this.glowGeometry, this.bladeGlow);
      glow.renderOrder = ABOVE_FLOOR;
      this.root.add(glow, blade);
      this.blades.push({ blade, glow });
    }
    this.blades.forEach((v, i) => {
      const b = view.blades[i];
      v.blade.visible = v.glow.visible = !!b;
      if (!b) return;
      const a = b.a + b.w * lead;
      const x = at.x + Math.cos(a) * b.r;
      const y = at.y + Math.sin(a) * b.r;
      v.blade.position.set(x, y, 0.32);
      // (spinning on itself as it goes round)
      v.blade.rotation.set(0, 0, a * 3 + time * 9);
      v.glow.position.set(x, y, 0.04);
    });
    // Drones
    while (this.drones.length < view.drones.length) {
      const ship = new THREE.Group();
      const hull = new THREE.Mesh(this.hullGeometry, this.hullMaterial);
      const dome = new THREE.Mesh(this.domeGeometry, this.domeMaterial);
      dome.position.z = 0.02;
      const lights = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const l = new THREE.Mesh(this.lightGeometry, this.lightMaterial);
        const a = (k * Math.PI * 2) / 5;
        l.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, -0.005);
        lights.add(l);
      }
      ship.add(hull, dome, lights);
      ship.scale.setScalar(1.25);
      const thrust = new THREE.Mesh(this.thrustGeometry, this.thrustMaterial);
      const shadow = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
      thrust.renderOrder = shadow.renderOrder = ABOVE_FLOOR;
      this.root.add(shadow, thrust, ship);
      this.drones.push({ ship, lights, thrust, shadow });
    }
    this.drones.forEach((v, i) => {
      const d = view.drones[i];
      v.ship.visible = v.thrust.visible = v.shadow.visible = !!d;
      if (!d) return;
      const a = d.a + d.w * lead;
      const x = at.x + Math.cos(a) * d.r;
      const y = at.y + Math.sin(a) * d.r;
      const z = 0.55 + Math.sin(time * 4 + i) * 0.05;
      v.ship.position.set(x, y, z);
      // (leaning into the turn, the lights running round)
      v.ship.rotation.set(Math.sin(a) * 0.35, -Math.cos(a) * 0.35, 0);
      v.lights.rotation.z = time * 4;
      v.thrust.position.set(x, y, z - 0.06);
      v.thrust.scale.setScalar(1 + Math.sin(time * 28 + i) * 0.12);
      v.shadow.position.set(x + 0.08, y - 0.08, 0.03);
    });
    // The field
    const a = view.aura;
    this.auraDisc.visible = this.auraRing.visible = !!a;
    if (a) {
      const breath = 1 + Math.sin(time * 3) * 0.03;
      this.auraDisc.position.set(at.x, at.y, 0.03);
      this.auraRing.position.set(at.x, at.y, 0.035);
      this.auraDisc.scale.setScalar(a.radius * breath);
      this.auraRing.scale.setScalar(a.radius * breath);
      this.auraDiscMaterial.opacity = 0.16 + Math.sin(time * 3) * 0.04;
    }
  }

  dispose(): void {
    this.scene.remove(this.root);
    const geometries = [this.bladeGeometry, this.glowGeometry, this.hullGeometry, this.domeGeometry, this.lightGeometry, this.thrustGeometry, this.shadowGeometry];
    for (const g of [...geometries, this.auraDisc.geometry, this.auraRing.geometry]) g.dispose();
    const materials = [this.bladeMaterial, this.bladeGlow, this.hullMaterial, this.domeMaterial, this.lightMaterial, this.thrustMaterial, this.shadowMaterial];
    for (const m of [...materials, this.auraDiscMaterial, this.auraRingMaterial]) m.dispose();
  }
}

/** The saucer's hull: a flattened sphere, light on top and dark underneath (no lights in the scene: vertex colours). */
function shadedSaucer(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.16, 24, 12);
  g.scale(1, 1, 0.32);
  const pos = g.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(0xf2f5fa);
  const bottom = new THREE.Color(0x3b4250);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const k = THREE.MathUtils.clamp(0.5 + pos.getZ(i) / 0.1, 0, 1);
    c.copy(bottom).lerp(top, k * k);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}
