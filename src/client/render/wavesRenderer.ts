// The waves mode on screen: the crates (wooden boxes drawn here: the original game has no crate
// model), their splinters when they break, and the power-ups waiting on the floor (a bobbing icon
// over a glowing ring). Plain materials, like the rest of the game's look.
import * as THREE from 'three';
import { type Crate, type CrateTier } from '../../sim/crate';
import { FX_RENDER_ORDER } from '../fx/effects';
import { newGuns } from './guns';
import { ownMaterial, partMaterial } from './parts';
import { crateShape, splinterShapes } from './props';
import { powerIcon } from '../powerIcons';
import { POWERS, type PowerKind } from '../waves';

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

const CRATE_SIZE = 0.6;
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
 * The crates' colours by kind (src/sim/crate.ts CrateTier): the plain wooden one; the Horde's rare one, blue planks with
 * bright corners; its epic one, purple planks with gold corners. Planks, seams, frame, corners, their rivets; the glow
 * on the floor under the better ones, and their life bar.
 */
const CRATE_LOOK = [
  { planks: ['#93622f', '#a8763f'], base: '#9a6a3a', frame: '#5c3a1a', corner: '#b9c0cc', rivet: '#6f7685', glow: 0, bar: 0 },
  { planks: ['#2f5f9e', '#3b74bd'], base: '#2d5a94', frame: '#173055', corner: '#bfe4ff', rivet: '#4f86c4', glow: 0x3f9bff, bar: 0x5fb4ff },
  { planks: ['#6a2fa0', '#7f3fbf'], base: '#64309a', frame: '#2f1250', corner: '#ffd56a', rivet: '#b98a2a', glow: 0xb05cff, bar: 0xd08bff },
  // (the waves' golden challenge crate, src/client/wavesEvents.ts)
  { planks: ['#c8961e', '#e0b02c'], base: '#c99a22', frame: '#6e4a08', corner: '#fff3c4', rivet: '#9a6c10', glow: 0xffc21a, bar: 0xffd34d },
  // (the waves' metal crate, LEVELS.metal: steel plates, drawn on their own in crateTexture)
  { planks: ['#8b94a3', '#9aa3b2'], base: '#848d9c', frame: '#3b424e', corner: '#d9e0ea', rivet: '#e8edf4', glow: 0xb9c8e0, bar: 0xe1e8f2 },
  // (the tech crate, POD: dark panels with lit circuits, techTexture)
  { planks: ['#1b2436', '#1b2436'], base: '#1b2436', frame: '#0c111c', corner: '#2ee6ff', rivet: '#0c111c', glow: 0x2ee6ff, bar: 0x5fe27d },
];

/** The crate's sides: planks with dark seams, a darker frame and metal corners. */
function crateTexture(tier: CrateTier = 0): THREE.CanvasTexture {
  const look = CRATE_LOOK[tier];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  // A canvas in memory: a GPU canvas is wiped when the browser resets the GPU (a long pause), and three.js then
  // uploads the texture again from it (black crates)
  const g = c.getContext('2d', { willReadFrequently: true })!;
  if (tier === 4 || tier === 5) {
    if (tier === 5) techTexture(g);
    else metalTexture(g);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  }
  g.fillStyle = look.base;
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 4; i++) {
    const y = i * 32;
    g.fillStyle = look.planks[i % 2];
    g.fillRect(0, y + 2, 128, 28);
    g.fillStyle = 'rgba(60,32,10,0.35)';
    for (let k = 0; k < 6; k++) g.fillRect(Math.random() * 128, y + 4 + Math.random() * 24, 20 + Math.random() * 30, 1.5);
  }
  // Frame and the cross brace
  g.strokeStyle = look.frame;
  g.lineWidth = 12;
  g.strokeRect(6, 6, 116, 116);
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(12, 12);
  g.lineTo(116, 116);
  g.stroke();
  // Metal corners
  g.fillStyle = look.corner;
  for (const [x, y] of [[0, 0], [104, 0], [0, 104], [104, 104]]) g.fillRect(x, y, 24, 24);
  g.fillStyle = look.rivet;
  for (const [x, y] of [[8, 8], [112, 8], [8, 112], [112, 112]]) g.fillRect(x, y, 6, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The metal crate's sides: brushed steel, a thick frame with rivets, a riveted X brace. */
function metalTexture(g: CanvasRenderingContext2D): void {
  const look = CRATE_LOOK[4];
  const steel = g.createLinearGradient(0, 0, 128, 128);
  steel.addColorStop(0, '#a7b0be');
  steel.addColorStop(0.5, '#7d8696');
  steel.addColorStop(1, '#9aa3b2');
  g.fillStyle = steel;
  g.fillRect(0, 0, 128, 128);
  // Brushed lines
  for (let i = 0; i < 60; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(20,24,32,0.12)';
    g.fillRect(0, Math.random() * 128, 128, 1);
  }
  // The frame and the X brace
  g.strokeStyle = look.frame;
  g.lineWidth = 14;
  g.strokeRect(7, 7, 114, 114);
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(14, 14);
  g.lineTo(114, 114);
  g.moveTo(114, 14);
  g.lineTo(14, 114);
  g.stroke();
  // A light edge on the frame
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  g.lineWidth = 2;
  g.strokeRect(1, 1, 126, 126);
  // Rivets along the frame and in the middle
  const rivet = (x: number, y: number) => {
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.arc(x + 1, y + 1, 3.6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = look.rivet;
    g.beginPath();
    g.arc(x, y, 3.2, 0, Math.PI * 2);
    g.fill();
  };
  for (const p of [7, 36, 64, 92, 121]) {
    rivet(p, 7);
    rivet(p, 121);
    rivet(7, p);
    rivet(121, p);
  }
  rivet(64, 64);
}

/** The tech crate's sides: dark panels, cyan circuits running to a lit core in the middle. */
function techTexture(g: CanvasRenderingContext2D): void {
  const look = CRATE_LOOK[5];
  g.fillStyle = look.base;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = look.frame;
  g.lineWidth = 12;
  g.strokeRect(6, 6, 116, 116);
  g.strokeStyle = 'rgba(140, 200, 255, 0.35)';
  g.lineWidth = 2;
  g.strokeRect(13, 13, 102, 102);
  g.strokeStyle = look.corner;
  g.shadowColor = look.corner;
  g.shadowBlur = 8;
  g.lineWidth = 4;
  for (let k = 0; k < 4; k++) {
    g.save();
    g.translate(64, 64);
    g.rotate((k * Math.PI) / 2);
    g.beginPath();
    g.moveTo(20, 0);
    g.lineTo(34, 0);
    g.lineTo(46, 14);
    g.lineTo(46, 34);
    g.moveTo(34, 0);
    g.lineTo(46, -12);
    g.stroke();
    g.restore();
  }
  g.fillStyle = '#eaffff';
  g.beginPath();
  g.arc(64, 64, 15, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.shadowBlur = 0;
  // Lit corners
  g.fillStyle = look.corner;
  for (const [x, y] of [[4, 4], [108, 4], [4, 108], [108, 108]]) g.fillRect(x, y, 16, 16);
}

/** The tech crate's load: a wide cyan bar over its life. */
const LOAD = { width: 1.1, height: 0.13, above: 0.72 };

interface CrateView {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial | THREE.MeshMatcapMaterial;
  tier: CrateTier;
  shake: number;
  /** The tech crate's load bar (its back and its fill). */
  load?: { back: THREE.Mesh; fill: THREE.Mesh };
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
  private readonly crateGeometry = new THREE.BoxGeometry(CRATE_SIZE, CRATE_SIZE, CRATE_HEIGHT);
  private readonly crateTextures = [crateTexture(0), crateTexture(1), crateTexture(2), crateTexture(3), crateTexture(4), crateTexture(5)];
  private readonly crateGlowGeometry = new THREE.CircleGeometry(0.62, 32);
  private readonly barGeometry = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  private readonly barBack = new THREE.MeshBasicMaterial({ color: 0x0a0a12, transparent: true, opacity: 0.75, depthWrite: false });
  private readonly barMaterials = new Map<number, THREE.MeshBasicMaterial>();
  private readonly splinterGeometry = new THREE.BoxGeometry(0.12, 0.04, 0.03);
  private readonly splinterMaterial = new THREE.MeshBasicMaterial({ color: 0x8a5a2b });
  private readonly ringGeometry = new THREE.RingGeometry(0.22, 0.3, 32);
  private readonly crates = new Map<number, CrateView>();
  private loadMaterial: THREE.MeshBasicMaterial | null = null;
  private readonly powers = new Map<number, PowerView>();
  private splinters: Splinter[] = [];
  // The poison and ice shots' look, after the rainy maps' rain (falling streaks) and its ripples on
  // the floor: over an enemy, light purple (poison) or light blue (ice), the ripples left where it goes
  private readonly streaks: { x: number; y: number; z: number; color: THREE.Color }[] = [];
  private readonly streakPositions = new Float32Array(MAX_STREAKS * 6);
  private readonly streakColors = new Float32Array(MAX_STREAKS * 6);
  private readonly streakGeometry = new THREE.BufferGeometry();
  private readonly streakLines: THREE.LineSegments;
  private readonly rippleGeometry = new THREE.RingGeometry(0.05, 0.075, 20);
  private ripples: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; age: number }[] = [];
  private spareRipples: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial; age: number }[] = [];
  /** Per enemy: time to its next streak and next ripple. */
  private readonly ailmentClock = new Map<number, { streak: number; ripple: number }>();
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
    this.root.add(this.streakLines);
  }

  /** Streaks falling over the poisoned or chilled enemies, ripples left on the floor where they go. */
  private renderAilments(ailments: readonly AilmentMark[], dt: number): void {
    const seen = new Set<number>();
    for (const a of ailments) {
      seen.add(a.id);
      let clock = this.ailmentClock.get(a.id);
      if (!clock) this.ailmentClock.set(a.id, (clock = { streak: 0, ripple: 0 }));
      const colors = [a.poison ? POISON_LOOK : null, a.ice ? ICE_LOOK : null, a.burn ? BURN_LOOK : null].filter((c): c is THREE.Color => !!c);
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
    for (let i = 0; i < MAX_STREAKS; i++) {
      const st = this.streaks[i];
      const o = i * 6;
      if (!st) {
        this.streakPositions.fill(0, o, o + 6);
        this.streakColors.fill(0, o, o + 6);
        continue;
      }
      this.streakPositions.set([st.x, st.y, st.z, st.x, st.y, Math.max(0.03, st.z - 0.22)], o);
      this.streakColors.set([st.color.r, st.color.g, st.color.b, st.color.r * 0.3, st.color.g * 0.3, st.color.b * 0.3], o);
    }
    this.streakGeometry.attributes.position.needsUpdate = true;
    this.streakGeometry.attributes.color.needsUpdate = true;
    this.streakGeometry.setDrawRange(0, this.streaks.length * 2);

    // Ripples grow and fade
    this.ripples = this.ripples.filter((r) => {
      r.age += dt;
      const k = r.age / RIPPLE_LIFE;
      if (k >= 1) {
        r.mesh.visible = false;
        this.spareRipples.push(r);
        return false;
      }
      r.mesh.scale.setScalar(1 + k * 3.5);
      r.material.opacity = 0.75 * (1 - k);
      return true;
    });
  }

  private addRipple(x: number, y: number, color: THREE.Color): void {
    if (this.ripples.length >= MAX_RIPPLES) return;
    let r = this.spareRipples.pop();
    if (!r) {
      const material = new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const mesh = new THREE.Mesh(this.rippleGeometry, material);
      mesh.renderOrder = ON_FLOOR;
      this.root.add(mesh);
      r = { mesh, material, age: 0 };
    }
    r.age = 0;
    r.material.color.copy(color);
    // The poison's purple laid over the floor (added to a light sand floor it turned pink); the ice's light added to it
    const blending = color === POISON_LOOK ? THREE.NormalBlending : THREE.AdditiveBlending;
    if (r.material.blending !== blending) {
      r.material.blending = blending;
      r.material.needsUpdate = true;
    }
    r.mesh.position.set(x, y, 0.025);
    r.mesh.visible = true;
    this.ripples.push(r);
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

  /** A crate was hit: it shakes; broken, it flies apart. */
  crateHit(crateID: number, x: number, y: number, broken: boolean): void {
    const view = this.crates.get(crateID);
    if (view) view.shake = 0.18;
    if (broken) this.crateBurst(x, y, view?.tier);
  }

  /** A crate's splinters flying apart. */
  crateBurst(x: number, y: number, tier: CrateTier = 0): void {
    const pieces = newGuns() ? splinterShapes(tier) : null;
    for (let i = 0; i < 14; i++) {
      const mesh = pieces ? new THREE.Mesh(pieces[[0, 0, 1, 0, 2][i % 5]], partMaterial()) : new THREE.Mesh(this.splinterGeometry, this.splinterMaterial);
      if (pieces) mesh.scale.setScalar(0.005);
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

  /** The tech crate (POD): bigger, its glow beating faster as it loads, the load's bar over its life's. */
  private renderLoad(crate: Crate, view: CrateView, time: number): void {
    view.mesh.rotation.z = 0;
    view.mesh.scale.setScalar(newGuns() ? 1.25 * 0.005 : 1.25);
    if (view.glow) view.glow.scale.setScalar(1.2 + 0.6 * crate.charge + 0.12 * Math.sin(time * (3 + 9 * crate.charge)));
    if (!view.load) {
      const back = new THREE.Mesh(this.barGeometry, this.barBack);
      const fill = new THREE.Mesh(this.barGeometry, (this.loadMaterial ??= new THREE.MeshBasicMaterial({ color: 0x2ee6ff, transparent: true, depthWrite: false })));
      back.renderOrder = ABOVE_FLOOR + 1;
      fill.renderOrder = ABOVE_FLOOR + 2;
      this.root.add(back, fill);
      view.load = { back, fill };
    }
    const x = crate.position.x - LOAD.width / 2;
    const y = crate.position.y + LOAD.above;
    view.load.back.position.set(x - 0.03, y, CRATE_HEIGHT + 0.05);
    view.load.back.scale.set(LOAD.width + 0.06, LOAD.height + 0.06, 1);
    view.load.fill.position.set(x, y, CRATE_HEIGHT + 0.06);
    view.load.fill.scale.set(Math.max(0.001, LOAD.width * crate.charge), LOAD.height, 1);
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
        const made = newGuns();
        const material = made ? ownMaterial() : new THREE.MeshBasicMaterial({ map: this.crateTextures[crate.tier] });
        const mesh = new THREE.Mesh(made ? crateShape(crate.tier) : this.crateGeometry, material);
        mesh.scale.setScalar(made ? 0.005 : 1);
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
        view = { mesh, material, tier: crate.tier, shake: 0, glow, bar: null };
        this.crates.set(crate.id, view);
      }
      view.shake = Math.max(0, view.shake - dt);
      const jolt = view.shake > 0 ? Math.sin(time * 70) * 0.04 * (view.shake / 0.18) : 0;
      view.mesh.position.set(crate.position.x + jolt, crate.position.y, CRATE_HEIGHT / 2);
      if (crate.tier === 5) this.renderLoad(crate, view, time);
      const left = Math.max(0, crate.life / crate.maxLife);
      const shade = 0.55 + 0.45 * left;
      view.material.color.setRGB(shade, shade, shade);
      if (view.glow) {
        view.glow.position.set(crate.position.x, crate.position.y, 0.02);
        (view.glow.material as THREE.MeshBasicMaterial).opacity = 0.32 + 0.1 * Math.sin(time * 4 + crate.id);
      }
      // Its life over it: the better ones (the plain one breaks in a few shots)
      if (!view.bar && crate.tier > 0) {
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
      if (view.load) this.root.remove(view.load.back, view.load.fill);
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
    }
    for (const m of this.barMaterials.values()) m.dispose();
    this.barBack.dispose();
    this.barGeometry.dispose();
    this.crateGlowGeometry.dispose();
    this.loadMaterial?.dispose();
    for (const v of this.powers.values()) {
      (v.icon.material as THREE.SpriteMaterial).map?.dispose();
      v.icon.material.dispose();
      (v.ring.material as THREE.Material).dispose();
    }
    this.crateGeometry.dispose();
    for (const tex of this.crateTextures) tex.dispose();
    if (this.zoneView) {
      this.zoneView.ring.geometry.dispose();
      this.zoneView.ringMaterial.dispose();
      this.zoneView.discMaterial.dispose();
      (this.zoneView.held.material as THREE.MeshBasicMaterial).dispose();
    }
    this.splinterGeometry.dispose();
    this.splinterMaterial.dispose();
    this.ringGeometry.dispose();
    this.streakGeometry.dispose();
    (this.streakLines.material as THREE.Material).dispose();
    this.rippleGeometry.dispose();
    for (const r of [...this.ripples, ...this.spareRipples]) r.material.dispose();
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
