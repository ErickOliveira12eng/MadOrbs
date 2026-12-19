// The Horde's own cards on screen (src/client/hordeArms.ts): the blades turning around the player (a bright gold blade
// over a soft glow), the drones (a little quadcopter: a dark X body with a motor at each arm's end, a teal rotor
// spinning over each one, an orange light in the middle and its shadow on the floor; Erick, 30/11/2026, from an icon he
// sent: the flying saucer of the day before was too big), and the energy field (a violet disc breathing with a ring at
// its reach). The player's cards are gold elsewhere; the drones and the field have their own colours so they read apart
// from the shots. All of it around the player as drawn, turned on between two ticks (they shook at 30 Hz).
import * as THREE from 'three';
import { FX_RENDER_ORDER } from '../fx/effects';
import type { ArmsView } from '../hordeArms';
import { makeLightning, makeMine, makeTurret } from './cardProps';

const ABOVE_FLOOR = FX_RENDER_ORDER.floorMarks + 2;

/** The drone's size: the arm tips this far from its middle, diagonally (cells; an Orb is 0.25 across its radius). */
const DRONE_ARM = 0.11;

export class HordeArmsRenderer {
  private readonly root = new THREE.Group();
  private readonly bladeGeometry = new THREE.BoxGeometry(0.52, 0.11, 0.04);
  private readonly bladeMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6d8 });
  private readonly glowGeometry = new THREE.CircleGeometry(0.2, 24);
  // (blended, not added: added on the light sand it went white)
  private readonly bladeGlow = new THREE.MeshBasicMaterial({ color: 0xffb428, transparent: true, opacity: 0.3, depthWrite: false });
  // The drone: two crossed arms, a hub, a motor at each tip, a rotor (an open ring, so its turning shows) over each motor
  private readonly armGeometry = new THREE.BoxGeometry(DRONE_ARM * 2 * Math.SQRT2, 0.032, 0.02);
  private readonly hubGeometry = new THREE.CylinderGeometry(0.048, 0.048, 0.03, 18).rotateX(Math.PI / 2);
  private readonly motorGeometry = new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12).rotateX(Math.PI / 2);
  private readonly bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x1c2027 });
  private readonly rimGeometry = new THREE.RingGeometry(0.04, 0.048, 18);
  private readonly rimMaterial = new THREE.MeshBasicMaterial({ color: 0x3a414d });
  private readonly rotorGeometry = new THREE.RingGeometry(0.036, 0.047, 24, 1, 0, Math.PI * 1.65);
  private readonly rotorMaterial = new THREE.MeshBasicMaterial({ color: 0x22d3b8, side: THREE.DoubleSide });
  private readonly blurGeometry = new THREE.CircleGeometry(0.044, 20);
  private readonly blurMaterial = new THREE.MeshBasicMaterial({ color: 0x22d3b8, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  private readonly lightGeometry = new THREE.SphereGeometry(0.016, 10, 8);
  private readonly lightMaterial = new THREE.MeshBasicMaterial({ color: 0xff8a2e });
  private readonly shadowGeometry = new THREE.CircleGeometry(0.11, 20);
  private readonly shadowMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.26, depthWrite: false });
  private readonly auraDisc: THREE.Mesh;
  private readonly auraRing: THREE.Mesh;
  private readonly auraDiscMaterial = new THREE.MeshBasicMaterial({ color: 0x9a5cff, transparent: true, opacity: 0.16, depthWrite: false });
  private readonly auraRingMaterial = new THREE.MeshBasicMaterial({ color: 0xa66bff, transparent: true, opacity: 0.75, depthWrite: false });
  private readonly blades: { blade: THREE.Mesh; glow: THREE.Mesh }[] = [];
  private readonly drones: { ship: THREE.Group; rotors: THREE.Mesh[]; light: THREE.Mesh; shadow: THREE.Mesh }[] = [];
  // The test cards' (src/client/render/cardProps.ts)
  private readonly turrets: ReturnType<typeof makeTurret>[] = [];
  private readonly mines: ReturnType<typeof makeMine>[] = [];
  private readonly bolts: { seed: number; bolt: ReturnType<typeof makeLightning> }[] = [];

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

  /** A drone's pieces, its middle at the group's origin. */
  private makeDrone(): { ship: THREE.Group; rotors: THREE.Mesh[]; light: THREE.Mesh } {
    const ship = new THREE.Group();
    for (const turn of [Math.PI / 4, -Math.PI / 4]) {
      const arm = new THREE.Mesh(this.armGeometry, this.bodyMaterial);
      arm.rotation.z = turn;
      ship.add(arm);
    }
    const hub = new THREE.Mesh(this.hubGeometry, this.bodyMaterial);
    const rim = new THREE.Mesh(this.rimGeometry, this.rimMaterial);
    rim.position.z = 0.016;
    const light = new THREE.Mesh(this.lightGeometry, this.lightMaterial);
    light.position.z = 0.02;
    ship.add(hub, rim, light);
    const rotors: THREE.Mesh[] = [];
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      const x = Math.cos(a) * DRONE_ARM;
      const y = Math.sin(a) * DRONE_ARM;
      const motor = new THREE.Mesh(this.motorGeometry, this.bodyMaterial);
      motor.position.set(x, y, 0.005);
      const blur = new THREE.Mesh(this.blurGeometry, this.blurMaterial);
      blur.position.set(x, y, 0.024);
      const rotor = new THREE.Mesh(this.rotorGeometry, this.rotorMaterial);
      rotor.position.set(x, y, 0.026);
      ship.add(motor, blur, rotor);
      rotors.push(rotor);
    }
    return { ship, rotors, light };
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
      const d = this.makeDrone();
      const shadow = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
      shadow.renderOrder = ABOVE_FLOOR;
      this.root.add(shadow, d.ship);
      this.drones.push({ ...d, shadow });
    }
    this.drones.forEach((v, i) => {
      const d = view.drones[i];
      v.ship.visible = v.shadow.visible = !!d;
      if (!d) return;
      const a = d.a + d.w * lead;
      const x = at.x + Math.cos(a) * d.r;
      const y = at.y + Math.sin(a) * d.r;
      const z = 0.55 + Math.sin(time * 4 + i) * 0.04;
      v.ship.position.set(x, y, z);
      // (nose along the way it goes round, leaning a little into the turn)
      v.ship.rotation.set(0, 0, 0);
      v.ship.rotateZ(a + Math.PI / 2);
      v.ship.rotateY(0.22);
      // (each rotor spinning, the two pairs opposite ways, as a quadcopter's do)
      v.rotors.forEach((r, k) => (r.rotation.z = (k % 2 ? -1 : 1) * time * 38 + k));
      // (its light blinking)
      v.light.visible = (time * 2 + i * 0.37) % 1 < 0.6;
      v.shadow.position.set(x + 0.06, y - 0.06, 0.03);
    });
    this.renderTest(view, lead, time);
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

  /** The turrets, the mines and the Storm's bolts (the test cards). */
  private renderTest(view: ArmsView, lead: number, time: number): void {
    const now = (view.time ?? 0) + lead;
    const turrets = view.turrets ?? [];
    while (this.turrets.length < turrets.length) {
      const t = makeTurret();
      this.root.add(t.root);
      this.turrets.push(t);
    }
    this.turrets.forEach((t, i) => {
      const v = turrets[i];
      t.root.visible = !!v;
      if (!v) return;
      t.root.position.set(v.x, v.y, 0);
      t.aim(v.x + Math.cos(v.a), v.y + Math.sin(v.a), v.shot >= 0 && now - v.shot < 0.07);
      // (it sinks into the floor in its last half second)
      t.root.position.z = v.left < 0.5 ? -0.5 * (0.5 - v.left) : 0;
    });
    const mines = view.mines ?? [];
    while (this.mines.length < mines.length) {
      const m = makeMine();
      this.root.add(m.root);
      this.mines.push(m);
    }
    this.mines.forEach((m, i) => {
      const v = mines[i];
      m.root.visible = !!v;
      if (!v) return;
      m.root.position.set(v.x, v.y, 0);
      m.tick(time + i * 0.3, v.armed);
    });
    const bolts = view.bolts ?? [];
    for (const b of bolts) {
      if (this.bolts.some((o) => o.seed === b.seed)) continue;
      const free = this.bolts.find((o) => !bolts.some((x) => x.seed === o.seed));
      const bolt = free?.bolt ?? makeLightning();
      if (!free) {
        this.root.add(bolt.root);
        this.bolts.push({ seed: b.seed, bolt });
      } else free.seed = b.seed;
      bolt.strike(b.x, b.y, b.seed);
    }
    for (const o of this.bolts) {
      const b = bolts.find((x) => x.seed === o.seed);
      if (!b) o.bolt.root.visible = false;
      else o.bolt.at(Math.max(0, now - b.at));
    }
  }

  dispose(): void {
    for (const o of [...this.turrets, ...this.mines, ...this.bolts.map((b) => b.bolt)]) {
      o.root.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry.dispose();
          (c.material as THREE.Material).dispose();
        }
      });
    }
    this.scene.remove(this.root);
    const geometries = [this.bladeGeometry, this.glowGeometry, this.armGeometry, this.hubGeometry, this.motorGeometry, this.rimGeometry, this.rotorGeometry, this.blurGeometry, this.lightGeometry, this.shadowGeometry];
    for (const g of [...geometries, this.auraDisc.geometry, this.auraRing.geometry]) g.dispose();
    const materials = [this.bladeMaterial, this.bladeGlow, this.bodyMaterial, this.rimMaterial, this.rotorMaterial, this.blurMaterial, this.lightMaterial, this.shadowMaterial];
    for (const m of [...materials, this.auraDiscMaterial, this.auraRingMaterial]) m.dispose();
  }
}
