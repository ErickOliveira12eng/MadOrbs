// The waves mode on screen: the crates (props.ts: the original game has no crate model), their
// splinters when they break, and the power-ups waiting on the floor (a bobbing icon over a glowing
// ring). Plain materials, like the rest of the game's look.
import * as THREE from 'three';
import { TECH_CRATE_SIZE, type Crate, type CrateTier } from '../../sim/crate';
import { FX_RENDER_ORDER } from '../fx/effects';
import { DKP_ONE, DKP_ONE_MINUS_SRC_ALPHA, DKP_SRC_ALPHA, QuadBatch } from '../fx/quadBatch';
import { ownMaterial, partMaterial } from './parts';
import { crateShape, crateWear, splinterShapes } from './props';
import { powerIcon } from '../powerIcons';
import { POD, POWERS, type PowerKind } from '../waves';

/**
 * The transparent pieces are drawn after the blood and marks on the floor (FX_RENDER_ORDER.floorMarks): before them,
 * a pool of blood covered them (the tutorial's Bomb vanished under the blood of the three that fell there). The glows
 * on the floor first, then what stands above it.
 */
const ON_FLOOR = FX_RENDER_ORDER.floorMarks + 1;
const ABOVE_FLOOR = FX_RENDER_ORDER.floorMarks + 2;

/** An enemy under the poison or ice shots (streaks over it and ripples where it goes, light purple or light blue). */
export interface AilmentMark {
  id: number;
  x: number;
  y: number;
  poison: boolean;
  ice: boolean;
  /** The Burning card's fire (orange). */
  burn?: boolean;
}

/** A power-up on the floor, as the run keeps it. */
export interface FloorPower {
  id: number;
  kind: PowerKind;
  x: number;
  y: number;
  /** Seconds it has waited. */
  age: number;
  /** Seconds it may wait. */
  life: number;
}

/**
 * The poison and ice looks: light purple, light blue. The poison was light green until 02/11/2026 (Erick: green looks
 * like life, and the healing is green): purple, the poison of the Japanese games (Pokémon, Dragon Quest).
 */
const POISON_LOOK = new THREE.Color(0xa64dff);
const ICE_LOOK = new THREE.Color(0x7fd4ff);
const BURN_LOOK = new THREE.Color(0xff7a1a);
const MAX_STREAKS = 400;
const MAX_RIPPLES = 160;
const RIPPLE_LIFE = 0.7;
const CRATE_HEIGHT = 0.5;

/**
 * What goes with each kind of crate (src/sim/crate.ts CrateTier; its own look is in props.ts): the glow on the floor under
 * the better ones, and their life bar. The plain wooden one, the Horde's rare and epic ones, the waves' golden challenge
 * crate (src/client/wavesEvents.ts), the metal one (LEVELS.metal), the tech crate (POD).
 */
const CRATE_LOOK = [
  { glow: 0, bar: 0 },
  { glow: 0x3f9bff, bar: 0x5fb4ff },
  { glow: 0xb05cff, bar: 0xd08bff },
  { glow: 0xffc21a, bar: 0xffd34d },
  { glow: 0xb9c8e0, bar: 0xe1e8f2 },
  { glow: 0x2ee6ff, bar: 0x5fe27d },
];
/** The crates are drawn in the weapons' units, 200 a cell. */
const CRATE_SCALE = 0.005;

/**
 * The tech crate (POD): its load is a ring on the floor around it that closes, its edge and width in cells; its life is the
 * HUD's bar over it (HudLayer.updateCrateBar). It was two bars one over the other until 01/01/2027, the load's the big bright
 * one: a friend of Erick's "didn't notice the crate taking damage, after a while it opens by itself". Under attack (a blow in
 * the last POD.alarm seconds) its lights and the floor in the ring turn red, steady: they don't blink with each blow.
 */
const LOAD = { edge: 0.94, width: 0.14, calm: new THREE.Color(0x2ee6ff), alarm: new THREE.Color(0xff2a14) };
/** A blow throws it the way the blow goes (`kick`, cells a second), and a spring brings it back (`pull`, `drag`), leaning as it goes (`lean`). */
const KNOCK = { kick: 3.4, pull: 900, drag: 22, lean: 1.8 };

interface CrateView {
  mesh: THREE.Mesh;
  /** Its own, to darken as it breaks. */
  material: THREE.MeshMatcapMaterial;
  tier: CrateTier;
  shake: number;
  /**
   * The tech crate's load (the ring's track and what is done of it); how far the blows threw it, and how fast it goes (KNOCK);
   * the seconds left of its last blow's alarm, how red it is now (0 to 1), how worn it looks (crateWear).
   */
  load?: { track: THREE.Mesh; fill: THREE.Mesh };
  off: THREE.Vector2;
  speed: THREE.Vector2;
  hot: number;
  red: number;
  wear: number;
  /** The better ones' glow on the floor; the life bar over the crate (its back and its fill). */
  glow: THREE.Mesh | null;
  bar: { back: THREE.Mesh; fill: THREE.Mesh } | null;
}

/** The life bar over a crate: its width and height (cells), how far above the crate's centre on screen. */
const BAR = { width: 0.62, height: 0.075, above: 0.48 };

interface Splinter {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

interface PowerView {
  group: THREE.Group;
  icon: THREE.Sprite;
  ring: THREE.Mesh;
}

interface BlastView {
  ring: THREE.Mesh;
  disc: THREE.Mesh;
  ringMaterial: THREE.MeshBasicMaterial;
  discMaterial: THREE.MeshBasicMaterial;
  radius: number;
  age: number;
}

/** The Blast card's ring: its seconds, and how many show at once (a chain of kills stays light). */
const BLAST_LIFE = 0.45;
const MAX_BLASTS = 12;

export class WavesRenderer {
  private readonly root = new THREE.Group();
  private readonly crateGlowGeometry = new THREE.CircleGeometry(0.62, 32);
  private readonly barGeometry = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  private readonly barBack = new THREE.MeshBasicMaterial({ color: 0x0a0a12, transparent: true, opacity: 0.75, depthWrite: false });
  private readonly barMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private readonly ringGeometry = new THREE.RingGeometry(0.22, 0.3, 32);
  private readonly crates = new Map<number, CrateView>();
  private readonly powers = new Map<number, PowerView>();
  private splinters: Splinter[] = [];
  // The poison and ice shots' look, after the rainy maps' rain (falling streaks) and its ripples on
  // the floor: over an enemy, light purple (poison) or light blue (ice), the ripples left where it goes
  private readonly streaks: { x: number; y: number; z: number; color: THREE.Color }[] = [];
  private readonly streakPositions = new Float32Array(MAX_STREAKS * 6);
  private readonly streakColors = new Float32Array(MAX_STREAKS * 6);
  private readonly streakGeometry = new THREE.BufferGeometry();
  private readonly streakLines: THREE.LineSegments;
  /** (all in one draw: one each, a wave of the forties under the ailments had a hundred and more) */
  private readonly rippleRings = new QuadBatch(null, { renderOrder: ON_FLOOR, name: 'ripples', shape: new THREE.RingGeometry(0.05, 0.075, 20), initialCapacity: MAX_RIPPLES });
  private ripples: { x: number; y: number; color: THREE.Color; age: number }[] = [];
  /** Per enemy: time to its next streak and next ripple. */
  private readonly ailmentClock = new Map<number, { streak: number; ripple: number }>();
  /** (renderAilments' own, filled again each frame) */
  private readonly ailing = new Set<number>();
  private readonly ailColors: THREE.Color[] = [];
  // The Blast card's look: a ring of fire running out to the blast's reach over a quick glow (BLAST_LIFE)
  private readonly blastRingGeometry = new THREE.RingGeometry(0.72, 1, 48);
  private readonly blastDiscGeometry = new THREE.CircleGeometry(1, 40);
  private blasts: BlastView[] = [];
  /** The armed nuke bots' reach (nukeZones). */
  private readonly nukeViews: BlastView[] = [];
  /** The Orbital card's beams (orbitalBeams): a strip of length 1 from its origin, a bright core and a glow. */
  private readonly beamStrip = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  private readonly beamViews: { core: THREE.Mesh; glow: THREE.Mesh; coreMaterial: THREE.MeshBasicMaterial; glowMaterial: THREE.MeshBasicMaterial }[] = [];
  private spareBlasts: BlastView[] = [];
  /** The waves' challenge zone (goalZone): its edge, its floor, how much of it is held. */
  /** The Black Hole card's (blackHole): a dark disc, its edge, rings running inward. */
  private holeView: { disc: THREE.Mesh; edge: THREE.Mesh; rings: THREE.Mesh[]; discMaterial: THREE.MeshBasicMaterial; edgeMaterial: THREE.MeshBasicMaterial; ringMaterials: THREE.MeshBasicMaterial[] } | null = null;
  private zoneView: { ring: THREE.Mesh; disc: THREE.Mesh; held: THREE.Mesh; ringMaterial: THREE.MeshBasicMaterial; discMaterial: THREE.MeshBasicMaterial } | null = null;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.streakGeometry.setAttribute('position', new THREE.BufferAttribute(this.streakPositions, 3));
    this.streakGeometry.setAttribute('color', new THREE.BufferAttribute(this.streakColors, 3));
    this.streakLines = new THREE.LineSegments(
      this.streakGeometry,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.streakLines.frustumCulled = false;
    this.streakLines.renderOrder = ABOVE_FLOOR;
    this.root.add(this.streakLines, this.rippleRings.mesh);
  }

  /** Streaks falling over the poisoned or chilled enemies, ripples left on the floor where they go. */
  private renderAilments(ailments: readonly AilmentMark[], dt: number): void {
    const seen = this.ailing;
    seen.clear();
    const colors = this.ailColors;
    for (const a of ailments) {
      seen.add(a.id);
      let clock = this.ailmentClock.get(a.id);
      if (!clock) this.ailmentClock.set(a.id, (clock = { streak: 0, ripple: 0 }));
      colors.length = 0;
      if (a.poison) colors.push(POISON_LOOK);
      if (a.ice) colors.push(ICE_LOOK);
      if (a.burn) colors.push(BURN_LOOK);
      clock.streak -= dt;
      while (clock.streak <= 0 && this.streaks.length < MAX_STREAKS) {
        clock.streak += 0.035;
        const color = colors[Math.floor(Math.random() * colors.length)];
        this.streaks.push({ x: a.x + (Math.random() - 0.5) * 0.6, y: a.y + (Math.random() - 0.5) * 0.6, z: 0.9 + Math.random() * 0.4, color });
      }
      clock.ripple -= dt;
      if (clock.ripple <= 0) {
        clock.ripple = 0.12;
        for (const color of colors) this.addRipple(a.x + (Math.random() - 0.5) * 0.25, a.y + (Math.random() - 0.5) * 0.25, color);
      }
    }
    for (const id of this.ailmentClock.keys()) if (!seen.has(id)) this.ailmentClock.delete(id);

    // Streaks fall like the rain; one landing leaves a ripple now and then
    let n = 0;
    for (let i = 0; i < this.streaks.length; i++) {
      const st = this.streaks[i];
      st.z -= dt * 5;
      if (st.z <= 0.03) {
        if (Math.random() < 0.25) this.addRipple(st.x, st.y, st.color);
        continue;
      }
      this.streaks[n++] = st;
    }
    this.streaks.length = n;
    const pos = this.streakPositions;
    const col = this.streakColors;
    for (let i = 0; i < n; i++) {
      const { x, y, z, color: c } = this.streaks[i];
      const o = i * 6;
      pos[o] = pos[o + 3] = x;
      pos[o + 1] = pos[o + 4] = y;
      pos[o + 2] = z;
      pos[o + 5] = Math.max(0.03, z - 0.22);
      col[o] = c.r;
      col[o + 1] = c.g;
      col[o + 2] = c.b;
      col[o + 3] = c.r * 0.3;
      col[o + 4] = c.g * 0.3;
      col[o + 5] = c.b * 0.3;
    }
    this.streakLines.visible = n > 0;
    if (n) {
      for (const attr of [this.streakGeometry.attributes.position, this.streakGeometry.attributes.color] as THREE.BufferAttribute[]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, n * 6);
        attr.needsUpdate = true;
      }
      this.streakGeometry.setDrawRange(0, n * 2);
    }

    this.renderRipples(dt);
  }

  /** The ripples on the floor grow and fade (by themselves: see Effects.render). */
  private renderRipples(dt: number): void {
    let m = 0;
    for (const r of this.ripples) {
      r.age += dt;
      if (r.age < RIPPLE_LIFE) this.ripples[m++] = r;
    }
    this.ripples.length = m;
    this.rippleRings.begin();
    for (const { x, y, color: c, age } of this.ripples) {
      const k = age / RIPPLE_LIFE;
      const size = 1 + k * 3.5;
      // The poison's purple laid over the floor (added to a light sand floor it turned pink); the ice's light added to it
      this.rippleRings.push(x, y, 0.025, size, 0, 0, 0, size, 0, c.r, c.g, c.b, 0.75 * (1 - k), 0, 1, DKP_SRC_ALPHA, c === POISON_LOOK ? DKP_ONE_MINUS_SRC_ALPHA : DKP_ONE);
    }
    this.rippleRings.end();
  }

  private addRipple(x: number, y: number, color: THREE.Color): void {
    if (this.ripples.length < MAX_RIPPLES) this.ripples.push({ x, y, color, age: 0 });
  }

  /** The Blast card: a kill blew up there, this far. */
  blastRing(x: number, y: number, radius: number, look: 'fire' | 'ice' | 'heal' = 'fire'): void {
    if (this.blasts.length >= MAX_BLASTS) return;
    let b = this.spareBlasts.pop();
    if (!b) {
      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const discMaterial = new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(this.blastRingGeometry, ringMaterial);
      const disc = new THREE.Mesh(this.blastDiscGeometry, discMaterial);
      ring.renderOrder = disc.renderOrder = ON_FLOOR;
      this.root.add(disc, ring);
      b = { ring, disc, ringMaterial, discMaterial, radius, age: 0 };
    }
    b.radius = radius;
    b.age = 0;
    // (the Frost Nova card's: an icy blue one)
    b.ringMaterial.color.setHex(look === 'ice' ? 0x9be8ff : look === 'heal' ? 0x8dffa8 : 0xffb040);
    b.discMaterial.color.setHex(look === 'ice' ? 0x2f8cff : look === 'heal' ? 0x1fd65a : 0xff5a14);
    b.ring.position.set(x, y, 0.045);
    b.disc.position.set(x, y, 0.04);
    b.ring.visible = b.disc.visible = true;
    this.blasts.push(b);
  }

  /**
   * The armed nuke bots' reach (WavesRun, WAVES.nuke): a red disc and ring on the floor where the blast will land, the
   * ring pulsing faster as the fuse runs out (`k`: 0 armed, 1 the blast).
   */
  nukeZones(zones: readonly { x: number; y: number; radius: number; k: number }[], time: number): void {
    while (this.nukeViews.length < zones.length) {
      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const discMaterial = new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const ring = new THREE.Mesh(this.blastRingGeometry, ringMaterial);
      const disc = new THREE.Mesh(this.blastDiscGeometry, discMaterial);
      ring.renderOrder = disc.renderOrder = ON_FLOOR;
      this.root.add(disc, ring);
      this.nukeViews.push({ ring, disc, ringMaterial, discMaterial, radius: 0, age: 0 });
    }
    this.nukeViews.forEach((v, i) => {
      const z = zones[i];
      v.ring.visible = v.disc.visible = !!z;
      if (!z) return;
      const pulse = 0.5 + 0.5 * Math.sin(time * (6 + 18 * z.k));
      v.ring.position.set(z.x, z.y, 0.046);
      v.disc.position.set(z.x, z.y, 0.041);
      v.ring.scale.setScalar(z.radius);
      v.disc.scale.setScalar(z.radius);
      v.ringMaterial.opacity = 0.55 + 0.45 * pulse;
      v.discMaterial.opacity = 0.1 + 0.18 * z.k + 0.08 * pulse;
    });
  }

  /**
   * The waves' challenge zone to hold (src/client/wavesEvents.ts, GOALS.zone): a golden ring on the floor, a soft disc,
   * and a brighter one growing from the middle as the time inside it adds up (`k`: 0 to 1).
   */
  goalZone(zone: { x: number; y: number; radius: number; k: number } | null, time: number): void {
    if (!zone && !this.zoneView) return;
    if (!this.zoneView) {
      const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, depthWrite: false });
      const discMaterial = new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.14, depthWrite: false });
      const heldMaterial = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.32, depthWrite: false });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 64), ringMaterial);
      const disc = new THREE.Mesh(this.blastDiscGeometry, discMaterial);
      const held = new THREE.Mesh(this.blastDiscGeometry, heldMaterial);
      ring.renderOrder = disc.renderOrder = ON_FLOOR;
      held.renderOrder = ON_FLOOR + 1;
      this.root.add(disc, held, ring);
      this.zoneView = { ring, disc, held, ringMaterial, discMaterial };
    }
    const v = this.zoneView;
    v.ring.visible = v.disc.visible = v.held.visible = !!zone;
    if (!zone) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    v.ring.position.set(zone.x, zone.y, 0.046);
    v.disc.position.set(zone.x, zone.y, 0.041);
    v.held.position.set(zone.x, zone.y, 0.043);
    v.ring.scale.setScalar(zone.radius);
    v.disc.scale.setScalar(zone.radius);
    v.held.scale.setScalar(Math.max(0.001, zone.radius * Math.sqrt(zone.k)));
    v.ringMaterial.opacity = 0.65 + 0.35 * pulse;
    v.discMaterial.opacity = 0.1 + 0.08 * pulse;
  }

  /**
   * The Orbital card's beams (WavesRun, ORBITAL): burning bands from the sky around the player, white gold with a
   * golden glow (the player's cards are gold; the Vesuvius's beam is red); `fade` 0 to 1 as they light and go out.
   */
  /**
   * The Black Hole card pulling (the cards of 29/11/2026): a dark violet disc over its reach, a glowing edge and rings
   * running into the middle; `k` the share of its time left (it fades at the end). Null: gone.
   */
  blackHole(hole: { x: number; y: number; radius: number; k: number } | null, time: number): void {
    if (!hole && !this.holeView) return;
    if (!this.holeView) {
      const discMaterial = new THREE.MeshBasicMaterial({ color: 0x14041f, transparent: true, opacity: 0.55, depthWrite: false });
      const edgeMaterial = new THREE.MeshBasicMaterial({ color: 0xb46bff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const disc = new THREE.Mesh(this.blastDiscGeometry, discMaterial);
      const edge = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 64), edgeMaterial);
      const ringGeometry = new THREE.RingGeometry(0.9, 1, 48);
      const ringMaterials = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x8a3dff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      const rings = ringMaterials.map((m) => new THREE.Mesh(ringGeometry, m));
      disc.renderOrder = ON_FLOOR;
      edge.renderOrder = ON_FLOOR + 1;
      for (const r of rings) r.renderOrder = ON_FLOOR + 1;
      this.root.add(disc, edge, ...rings);
      this.holeView = { disc, edge, rings, discMaterial, edgeMaterial, ringMaterials };
    }
    const v = this.holeView;
    const on = !!hole;
    v.disc.visible = v.edge.visible = on;
    for (const r of v.rings) r.visible = on;
    if (!hole) return;
    const fade = Math.min(1, hole.k * 4, (1 - hole.k) * 8);
    v.disc.position.set(hole.x, hole.y, 0.042);
    v.edge.position.set(hole.x, hole.y, 0.047);
    v.disc.scale.setScalar(hole.radius);
    v.edge.scale.setScalar(hole.radius);
    v.discMaterial.opacity = 0.55 * fade;
    v.edgeMaterial.opacity = (0.6 + 0.3 * Math.sin(time * 9)) * fade;
    v.rings.forEach((r, i) => {
      // (each ring runs from the edge into the middle, a third of the way after the one before)
      const t = (time * 0.9 + i / 3) % 1;
      r.position.set(hole.x, hole.y, 0.045);
      r.scale.setScalar(Math.max(0.05, hole.radius * (1 - t)));
      r.rotation.z = time * 3 + i;
      v.ringMaterials[i].opacity = 0.7 * t * fade;
    });
  }

  orbitalBeams(beams: readonly { x: number; y: number; angle: number; from: number; length: number; fade: number }[], time: number): void {
    while (this.beamViews.length < beams.length) {
      const coreMaterial = new THREE.MeshBasicMaterial({ color: 0xfff4c8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
      const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xffb428, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
      const core = new THREE.Mesh(this.beamStrip, coreMaterial);
      const glow = new THREE.Mesh(this.beamStrip, glowMaterial);
      core.renderOrder = glow.renderOrder = ABOVE_FLOOR;
      core.frustumCulled = glow.frustumCulled = false;
      this.root.add(glow, core);
      this.beamViews.push({ core, glow, coreMaterial, glowMaterial });
    }
    this.beamViews.forEach((v, i) => {
      const b = beams[i];
      v.core.visible = v.glow.visible = !!b;
      if (!b) return;
      const flicker = 0.85 + 0.15 * Math.sin(time * 47 + i);
      const x = b.x + Math.cos(b.angle) * b.from;
      const y = b.y + Math.sin(b.angle) * b.from;
      const length = b.length - b.from;
      v.core.position.set(x, y, 0.3);
      v.glow.position.set(x, y, 0.29);
      v.core.rotation.set(0, 0, b.angle);
      v.glow.rotation.set(0, 0, b.angle);
      v.core.scale.set(length, 0.22 * flicker, 1);
      v.glow.scale.set(length, 0.7 * flicker, 1);
      v.coreMaterial.opacity = 0.95 * b.fade;
      v.glowMaterial.opacity = 0.5 * b.fade;
    });
  }

  /** The blast rings grow out fast and fade. */
  private renderBlasts(dt: number): void {
    this.blasts = this.blasts.filter((b) => {
      b.age += dt;
      const k = b.age / BLAST_LIFE;
      if (k >= 1) {
        b.ring.visible = b.disc.visible = false;
        this.spareBlasts.push(b);
        return false;
      }
      const out = 1 - (1 - k) ** 3;
      b.ring.scale.setScalar(b.radius * (0.2 + 0.8 * out));
      b.ringMaterial.opacity = 1 - k * k;
      b.disc.scale.setScalar(b.radius * (0.2 + 0.8 * out));
      b.discMaterial.opacity = 0.55 * (1 - k) ** 2;
      return true;
    });
  }

  /** A crate was hit, by somebody at `from`: it shakes (the tech crate, thrown the way the blow goes); broken, it flies apart. */
  crateHit(crateID: number, x: number, y: number, broken: boolean, from?: { x: number; y: number }): void {
    const view = this.crates.get(crateID);
    if (view?.tier === 5) {
      view.hot = POD.alarm;
      if (from) view.speed.add(new THREE.Vector2(x - from.x, y - from.y).setLength(KNOCK.kick));
    } else if (view) view.shake = 0.18;
    if (broken) this.crateBurst(x, y, view?.tier);
  }

  /** A crate's splinters flying apart (`n` of them). */
  crateBurst(x: number, y: number, tier: CrateTier = 0, n = 14): void {
    const pieces = splinterShapes(tier);
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(pieces[[0, 0, 1, 0, 2][i % 5]], partMaterial());
      mesh.scale.setScalar(CRATE_SCALE);
      mesh.position.set(x + (Math.random() - 0.5) * 0.4, y + (Math.random() - 0.5) * 0.4, 0.1 + Math.random() * 0.4);
      const a = Math.random() * Math.PI * 2;
      const s = 1.5 + Math.random() * 2.5;
      this.root.add(mesh);
      this.splinters.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, 2 + Math.random() * 3),
        spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12),
        life: 0.9 + Math.random() * 0.4,
      });
    }
  }

  /** The tech crate (POD): bigger, its load closing around it on the floor; red while it is attacked, falling apart with its life. */
  private renderPod(crate: Crate, view: CrateView, left: number, dt: number): void {
    view.hot = Math.max(0, view.hot - dt);
    view.red = Math.max(0, Math.min(1, view.red + (view.hot > 0 ? dt / 0.12 : -dt / 0.5)));
    (view.material.userData.alarm as { value: number }).value = view.red;
    const wear = crateWear(left);
    if (wear !== view.wear) {
      // (a panel or two fly off as it gets worse)
      if (wear > view.wear) this.crateBurst(crate.position.x, crate.position.y, 5, 6);
      view.wear = wear;
      view.mesh.geometry = crateShape(5, wear);
    }
    view.mesh.scale.setScalar(TECH_CRATE_SIZE * CRATE_SCALE);
    const step = Math.min(dt, 1 / 30);
    view.speed.addScaledVector(view.off, -KNOCK.pull * step).multiplyScalar(Math.max(0, 1 - KNOCK.drag * step));
    view.off.addScaledVector(view.speed, step);
    view.mesh.position.x += view.off.x;
    view.mesh.position.y += view.off.y;
    const [rx, ry, rz] = wear === 2 ? [0.07, -0.05, 0.08] : [0, 0, 0];
    view.mesh.rotation.set(rx - view.off.y * KNOCK.lean, ry + view.off.x * KNOCK.lean, rz);
    if (view.glow) {
      view.glow.scale.setScalar((LOAD.edge - LOAD.width) / 0.62);
      (view.glow.material as THREE.MeshBasicMaterial).color.copy(LOAD.calm).lerp(LOAD.alarm, view.red);
    }
    if (!view.load) {
      // (clockwise from the top; each its own shape: how much of it shows is the shape's)
      const ring = () => new THREE.RingGeometry(LOAD.edge - LOAD.width, LOAD.edge, 90, 1, Math.PI / 2, -Math.PI * 2);
      const track = new THREE.Mesh(ring(), new THREE.MeshBasicMaterial({ color: 0x06121a, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.BackSide }));
      const fill = new THREE.Mesh(ring(), new THREE.MeshBasicMaterial({ color: LOAD.calm, transparent: true, depthWrite: false, side: THREE.BackSide }));
      track.renderOrder = ABOVE_FLOOR + 1;
      fill.renderOrder = ABOVE_FLOOR + 2;
      this.root.add(track, fill);
      view.load = { track, fill };
    }
    view.load.track.position.set(crate.position.x, crate.position.y, 0.03);
    view.load.fill.position.set(crate.position.x, crate.position.y, 0.035);
    view.load.fill.geometry.setDrawRange(0, Math.round(90 * Math.min(1, crate.charge)) * 6);
  }

  /** Every frame: the crates and power-ups as they are now, and the splinters flying. */
  render(crates: readonly Crate[], powers: readonly FloorPower[], ailments: readonly AilmentMark[], dt: number, time: number): void {
    this.renderAilments(ailments, dt);
    this.renderBlasts(dt);

    // Crates: new ones appear, broken ones go; a damaged crate darkens
    const seen = new Set<number>();
    for (const crate of crates) {
      seen.add(crate.id);
      let view = this.crates.get(crate.id);
      if (!view) {
        const material = ownMaterial();
        const mesh = new THREE.Mesh(crateShape(crate.tier), material);
        mesh.scale.setScalar(CRATE_SCALE);
        mesh.rotation.z = (crate.id * 0.7) % (Math.PI / 2);
        this.root.add(mesh);
        // The better ones: a glow on the floor in their colour
        const look = CRATE_LOOK[crate.tier];
        let glow: THREE.Mesh | null = null;
        if (look.glow) {
          // (blended, not added: added on the light sand it went white)
          glow = new THREE.Mesh(this.crateGlowGeometry, new THREE.MeshBasicMaterial({ color: look.glow, transparent: true, opacity: 0.4, depthWrite: false }));
          glow.renderOrder = ABOVE_FLOOR;
          this.root.add(glow);
        }
        view = { mesh, material, tier: crate.tier, shake: 0, off: new THREE.Vector2(), speed: new THREE.Vector2(), hot: 0, red: 0, wear: 0, glow, bar: null };
        this.crates.set(crate.id, view);
      }
      view.shake = Math.max(0, view.shake - dt);
      const jolt = view.shake > 0 ? Math.sin(time * 70) * 0.04 * (view.shake / 0.18) : 0;
      view.mesh.position.set(crate.position.x + jolt, crate.position.y, CRATE_HEIGHT / 2);
      const left = Math.max(0, crate.life / crate.maxLife);
      if (crate.tier === 5) this.renderPod(crate, view, left, dt);
      const shade = crate.tier === 5 ? 1 : 0.55 + 0.45 * left;
      view.material.color.setRGB(shade, shade, shade);
      if (view.glow) {
        view.glow.position.set(crate.position.x, crate.position.y, 0.02);
        (view.glow.material as THREE.MeshBasicMaterial).opacity = 0.32 + 0.1 * Math.sin(time * 4 + crate.id) + 0.14 * view.red;
      }
      // Its life over it: the better ones (the plain one breaks in a few shots; the tech crate's is the HUD's)
      if (!view.bar && crate.tier > 0 && crate.tier !== 5) {
        let fillMaterial = this.barMaterials.get(crate.tier);
        if (!fillMaterial) this.barMaterials.set(crate.tier, (fillMaterial = new THREE.MeshBasicMaterial({ color: CRATE_LOOK[crate.tier].bar || 0xffd36b, transparent: true, depthWrite: false })));
        const back = new THREE.Mesh(this.barGeometry, this.barBack);
        const fill = new THREE.Mesh(this.barGeometry, fillMaterial);
        // (the fill after its back)
        back.renderOrder = ABOVE_FLOOR + 1;
        fill.renderOrder = ABOVE_FLOOR + 2;
        this.root.add(back, fill);
        view.bar = { back, fill };
      }
      if (view.bar) {
        const x = crate.position.x - BAR.width / 2;
        const y = crate.position.y + BAR.above;
        view.bar.back.position.set(x - 0.02, y, CRATE_HEIGHT + 0.05);
        view.bar.back.scale.set(BAR.width + 0.04, BAR.height + 0.04, 1);
        view.bar.fill.position.set(x, y, CRATE_HEIGHT + 0.06);
        view.bar.fill.scale.set(Math.max(0.001, BAR.width * left), BAR.height, 1);
      }
    }
    for (const [id, view] of this.crates) {
      if (seen.has(id)) continue;
      this.root.remove(view.mesh);
      view.material.dispose();
      if (view.glow) {
        this.root.remove(view.glow);
        (view.glow.material as THREE.MeshBasicMaterial).dispose();
      }
      if (view.bar) this.root.remove(view.bar.back, view.bar.fill);
      for (const m of view.load ? [view.load.track, view.load.fill] : []) {
        this.root.remove(m);
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      this.crates.delete(id);
    }

    // Power-ups: a bobbing, turning icon over a ring; blinking when about to go
    const here = new Set<number>();
    for (const p of powers) {
      here.add(p.id);
      let view = this.powers.get(p.id);
      if (!view) {
        const tex = new THREE.CanvasTexture(powerIcon(p.kind));
        tex.colorSpace = THREE.NoColorSpace;
        const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
        icon.scale.set(0.5, 0.5, 1);
        icon.renderOrder = ABOVE_FLOOR;
        const ring = new THREE.Mesh(
          this.ringGeometry,
          new THREE.MeshBasicMaterial({ color: new THREE.Color(POWERS[p.kind].color), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }),
        );
        ring.position.z = 0.02;
        ring.renderOrder = ON_FLOOR;
        const group = new THREE.Group();
        group.add(ring, icon);
        this.root.add(group);
        view = { group, icon, ring };
        this.powers.set(p.id, view);
      }
      view.group.position.set(p.x, p.y, 0);
      view.icon.position.z = 0.42 + Math.sin(time * 3 + p.id) * 0.06;
      view.ring.scale.setScalar(1 + Math.sin(time * 4 + p.id) * 0.12);
      const left = p.life - p.age;
      view.group.visible = left > 5 || Math.sin(time * 14) > 0;
    }
    for (const [id, view] of this.powers) {
      if (here.has(id)) continue;
      this.root.remove(view.group);
      (view.icon.material as THREE.SpriteMaterial).map?.dispose();
      view.icon.material.dispose();
      (view.ring.material as THREE.Material).dispose();
      this.powers.delete(id);
    }

    // Splinters: thrown, falling, gone
    this.splinters = this.splinters.filter((s) => {
      s.life -= dt;
      if (s.life <= 0) {
        this.root.remove(s.mesh);
        return false;
      }
      s.vel.z -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      if (s.mesh.position.z < 0.02) {
        s.mesh.position.z = 0.02;
        s.vel.multiplyScalar(0.4);
        s.vel.z = Math.abs(s.vel.z) * 0.3;
      }
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      return true;
    });
  }

  dispose(): void {
    this.root.removeFromParent();
    if (this.holeView) {
      this.holeView.edge.geometry.dispose();
      this.holeView.rings[0].geometry.dispose();
      this.holeView.discMaterial.dispose();
      this.holeView.edgeMaterial.dispose();
      for (const m of this.holeView.ringMaterials) m.dispose();
    }
    for (const v of this.crates.values()) {
      v.material.dispose();
      (v.glow?.material as THREE.MeshBasicMaterial | undefined)?.dispose();
      for (const m of v.load ? [v.load.track, v.load.fill] : []) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    }
    for (const m of this.barMaterials.values()) m.dispose();
    this.barBack.dispose();
    this.barGeometry.dispose();
    this.crateGlowGeometry.dispose();
    for (const v of this.powers.values()) {
      (v.icon.material as THREE.SpriteMaterial).map?.dispose();
      v.icon.material.dispose();
      (v.ring.material as THREE.Material).dispose();
    }
    if (this.zoneView) {
      this.zoneView.ring.geometry.dispose();
      this.zoneView.ringMaterial.dispose();
      this.zoneView.discMaterial.dispose();
      (this.zoneView.held.material as THREE.MeshBasicMaterial).dispose();
    }
    this.ringGeometry.dispose();
    this.streakGeometry.dispose();
    (this.streakLines.material as THREE.Material).dispose();
    this.rippleRings.dispose();
    this.blastRingGeometry.dispose();
    this.blastDiscGeometry.dispose();
    this.beamStrip.dispose();
    for (const v of this.beamViews) {
      v.coreMaterial.dispose();
      v.glowMaterial.dispose();
    }
    for (const b of [...this.blasts, ...this.spareBlasts]) {
      b.ringMaterial.dispose();
      b.discMaterial.dispose();
    }
  }
}
