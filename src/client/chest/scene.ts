// The chest's opening, as a scene of the game: the player's Orb shoots it open with the dual machine gun, it blows apart,
// up to three of his Orbs in the material drawn roll out, he shoots at the one he wants (Erick, 01/01/2027: "ficou
// sensacional"). Seven phases, each ended by the player or by its own clock; opening.ts puts the texts, the pointer, the
// keys and the controller over it. With nothing left to win, Cores come out instead.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Finish } from '../../sim/finishes';
import { weaponDefs } from '../../sim/gameVar';
import type { SkinInfo } from '../../sim/player';
import { Vec3, rotateAboutAxis } from '../../sim/vec';
import { weaponDummies } from '../../sim/weaponDummies';
import { createDkoObject3D, loadDko } from '../engine/dko';
import { addGameLights, createRenderer } from '../engine/renderer';
import { loadTextureAsync } from '../engine/textures';
import { Effects, NuzzleFlashFx, WEAPON_DUAL_MACHINE_GUN, WEAPON_SNIPER } from '../fx/effects';
import { DKP_ONE, DKP_ONE_MINUS_SRC_ALPHA, DKP_SRC_ALPHA } from '../fx/particles';
import { createGluSphere, loadSkinBase, recolorSkinHD } from '../render/baboRenderer';
import { finishMaterial, setFinish } from '../render/finish';
import { gunPort, gunReach, makeGun, newGuns } from '../render/guns';
import { neonFloorLight, neonHalo, setNeonTime } from '../render/neon';
import { makeProp } from '../render/props';
import { CHEST, Chest, beamTexture, coreTexture, cutBox, glowTexture, rayTexture, roomLight, waveTexture, type Piece } from './model';
import { ChestSounds } from './sound';

/**
 * idle: closed, being shot; charge: about to blow; boom; pick: the prizes on the floor; shot: at the one chosen; prize: it
 * shown large; worn: on the player's Orb.
 */
export type Phase = 'idle' | 'charge' | 'boom' | 'pick' | 'shot' | 'prize' | 'worn';
/** What comes out: Orbs in a material, or Cores. */
export type Loot = Finish | 'cores';

const LIGHT: Record<Loot, THREE.Color> = { gold: new THREE.Color(1, 0.72, 0.2), chrome: new THREE.Color(0.78, 0.88, 1), neon: new THREE.Color(0, 0.92, 1), cores: new THREE.Color(0.37, 0.94, 0.88) };
const PINK = new THREE.Color(1, 0.2, 0.86);
const ENERGY = new THREE.Color(0.2, 0.85, 1);
const WHITE = new THREE.Color(1, 1, 1);
const Z = new THREE.Vector3(0, 0, 1);
const DOWN = new THREE.Vector3(0, 0, -1);
const UP = new Vec3(0, 0, 1);
/** Where things stand: the chest, the player's Orb, the prizes' row. */
const AT = { chest: 0.42, me: -2.02, slotY: 0.16 };
/** The places in that row, for one prize, two or three. */
const SLOTS = [[0], [-0.62, 0.62], [-1.02, 0, 1.02]];
const ORB = 0.25;
/** The prizes are shown bigger than an Orb in the match. */
const BIG = 1.42;
/** The one chosen, shown large. */
const LARGE = 2;
const SHOTS = 30;
const CHARGE = 1.3;
/** The scene is never drawn bigger than this (a 4K screen gets it a little softer). */
const MOST_PIXELS = 5_000_000;

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const TICK = 1 / 30;
const GUN = WEAPON_DUAL_MACHINE_GUN;

/** An Orb in any material, with the light it throws. */
class OrbView {
  readonly root = new THREE.Group();
  readonly ball: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly plain = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly fine = finishMaterial();
  private readonly halo = new THREE.Mesh(new THREE.PlaneGeometry(ORB * 2 * 1.35, ORB * 2 * 1.35), neonHalo(1.35));
  readonly glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }));
  private readonly neon = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), neonFloorLight());
  readonly shadow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private finish: Finish | undefined;
  private map: THREE.Texture | null = null;

  constructor(shadow: THREE.Texture) {
    this.ball = new THREE.Mesh(sphere, this.plain);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false, opacity: 0.8 }));
    this.shadow.renderOrder = -4;
    this.glow.renderOrder = -3;
    this.neon.renderOrder = -2;
    this.halo.renderOrder = 9;
    this.root.add(this.ball, this.halo);
  }
  async wear(look: SkinInfo): Promise<void> {
    const tex = recolorSkinHD(await loadSkinBase(look.skin), look, 8, 8);
    this.finish = look.finish;
    if (look.finish) setFinish(this.fine, look.finish, tex);
    else this.shows(tex, 0);
    this.ball.material = look.finish ? this.fine : this.plain;
    this.map?.dispose();
    this.map = tex;
  }
  /** A Core instead of an Orb. */
  core(): void {
    this.finish = undefined;
    this.shows(coreTexture(), 0x2a9d94);
    this.ball.material = this.plain;
    this.map?.dispose();
    this.map = null;
  }
  private shows(map: THREE.Texture, lit: number): void {
    if (!this.plain.map) this.plain.needsUpdate = true;
    this.plain.map = map;
    this.plain.emissive.set(lit);
  }
  /** Over the veil and the rays (the prize shown large), or in its place among the rest. */
  front(on: boolean): void {
    for (const m of [this.plain, this.fine]) if (m.transparent !== on) (m.transparent = on), (m.needsUpdate = true);
    this.ball.renderOrder = on ? 63 : 0;
    this.halo.renderOrder = on ? 62 : 9;
  }
  /** On the floor's layers: the shadow and the light under it. */
  floor(scene: THREE.Object3D): void {
    scene.add(this.shadow, this.glow, this.neon);
  }
  place(eye: THREE.Quaternion): void {
    const p = this.root.position;
    const k = this.root.scale.x;
    const high = Math.max(0, p.z - ORB * k);
    const on = this.root.visible;
    this.shadow.visible = on;
    this.shadow.position.set(p.x + 0.08 * k, p.y - 0.08 * k, 0.014);
    this.shadow.scale.setScalar(k * (1 + high * 0.4));
    this.shadow.material.opacity = 0.8 / (1 + high * 2.4);
    this.halo.visible = this.finish === 'neon';
    this.halo.quaternion.copy(eye);
    this.neon.visible = on && this.finish === 'neon' && high < 1.4;
    this.neon.position.set(p.x, p.y, 0.02);
    this.neon.scale.setScalar(k * (1 - Math.min(0.6, high * 0.5)));
    this.glow.visible = on && this.glow.material.opacity > 0.01;
    this.glow.position.set(p.x, p.y, 0.018);
  }
}
const sphere = createGluSphere(ORB, 64, 48);
const bit = cutBox(0.11, 0.08, 0.02, 0.006);
const bits = [0x4a5596, 0xffa51c, 0xc4ccea, 0x272c55].map((color, i) => new THREE.MeshStandardMaterial({ color, metalness: i === 1 ? 0.3 : 0.75, roughness: 0.55 }));
/** At rest the skin's best side faces us; `t` rolls it on. */
const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.55, 0, 0.5));
const roll = (t: number): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0.2).normalize(), -t).multiply(face);

/** The Cores that rain out of a chest with no Orb left in it. */
const coreBall = new THREE.SphereGeometry(0.085, 20, 14);
const coreStuff = new THREE.MeshStandardMaterial({ color: 0x5ff0e0, emissive: 0x1f8f86, metalness: 0.2, roughness: 0.25 });

interface Flying extends Piece {
  loud: boolean;
  /** Its thinnest side's axis (its own), to lie on; and half its length. */
  flat: THREE.Vector3;
  half: number;
}

/**
 * What `root` holds off the graphics card: its shapes, materials and pictures. The ones shared with the rest of the game go
 * too: they are sent again where they are next drawn, and until then would keep this scene's renderer in memory.
 */
function release(root: THREE.Object3D): void {
  const gone = new Set<{ dispose(): void }>();
  root.traverse((o) => {
    const { geometry, material } = o as THREE.Mesh;
    if (geometry) gone.add(geometry);
    for (const m of material ? [material].flat() : []) {
      gone.add(m);
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) gone.add(v);
    }
    if (o instanceof THREE.InstancedMesh) gone.add(o);
  });
  for (const g of gone) g.dispose();
}

export class Opening {
  phase: Phase = 'idle';
  /** The chest's life left (0 to 1). */
  life = 1;
  /** Seconds in this phase, on the real clock. */
  time = 0;
  /** What came out. */
  loot: Loot = 'gold';
  /** The Orbs to choose from, as they look (none with Cores). */
  looks: SkinInfo[] = [];
  picked = -1;
  /** The prize pointed at, or -1. */
  hover = -1;
  /** Called at every change of phase. */
  onPhase: (phase: Phase) => void = () => undefined;
  /** No shaking, no flash (the player's own setting, in the system). */
  calm = false;
  readonly sounds = new ChestSounds();

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  private readonly fx: Effects;
  private chest: Chest;
  private readonly me: OrbView;
  private readonly gun = new THREE.Group();
  private readonly hold = new THREE.Group();
  private flashes: NuzzleFlashFx[] = [];
  private barrel = 0;
  private readonly three: OrbView[];
  private pieces: Flying[] = [];
  private readonly rings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; age: number; life: number; size: number }[] = [];
  private readonly pillar: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly burstRays = new THREE.Group();
  private readonly veil: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly dark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly spark: THREE.PointLight;
  private readonly blaze: THREE.PointLight;
  private readonly core: THREE.PointLight;

  private clock = 0;
  private world = 0;
  private slow = 1;
  private rest = 0;
  private shake = 0;
  private white = 0;
  private aim = 0;
  private aimTo = 0;
  private kick = 0;
  private firing = false;
  private burstLeft = 0;
  private cool = 0;
  private readonly target = new THREE.Vector3(0, AT.chest - CHEST.d / 2, 0.34);
  private queue: { at: number; run: () => void }[] = [];
  private readonly eye = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private wide = true;
  /** Pixels of the canvas for each of the page's. */
  private sharp = Math.min(window.devicePixelRatio || 1, 2);
  private readonly from: THREE.Vector3[] = [];
  private shotAt = 0;

  private constructor(private readonly canvas: HTMLCanvasElement, shadow: THREE.Texture, floor: THREE.Texture, wall: THREE.Texture, number: number) {
    this.renderer = createRenderer({ canvas, antialias: true });
    this.scene.background = new THREE.Color(0x0b0a20);
    this.scene.fog = new THREE.Fog(0x0b0a20);
    this.scene.environment = roomLight(this.renderer);
    const { ambient, sun } = addGameLights(this.scene);
    ambient.intensity *= 0.5;
    ambient.color.set(0xb9bcff);
    sun.intensity *= 0.34;
    sun.color.set(0xcfd4ff);
    const key = new THREE.DirectionalLight(0xfff1dc, 0.42 * Math.PI);
    key.position.set(-1.2, -5, 3.2);
    const lamp = new THREE.SpotLight(0xfff0d6, 92, 14, 0.5, 0.85, 1.6);
    lamp.position.set(-1.1, -3.4, 6.2);
    lamp.target.position.set(0, -0.35, 0);
    this.scene.add(key, lamp, lamp.target);
    this.spark = new THREE.PointLight(0xffc873, 0, 5, 1.6);
    this.blaze = new THREE.PointLight(0xffa040, 0, 12, 1.4);
    this.core = new THREE.PointLight(0x35d9ff, 0, 6, 1.5);
    this.core.position.set(0, AT.chest, 1.5);
    this.scene.add(this.spark, this.blaze, this.core);

    // The arena: the game's steel floor and its blocks around
    for (const t of [floor, wall]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const ground = floor.clone();
    ground.repeat.set(11, 11);
    ground.needsUpdate = true;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(22, 22), new THREE.MeshStandardMaterial({ map: ground, color: 0x9aa0d8, metalness: 0.35, roughness: 0.78, envMapIntensity: 0.35 }));
    plane.renderOrder = -10;
    this.scene.add(plane);
    const block = new THREE.BoxGeometry(1.3, 1.3, 1.15);
    const steel = new THREE.MeshStandardMaterial({ map: wall, color: 0xb4b8ee, metalness: 0.3, roughness: 0.7, envMapIntensity: 0.5 });
    const spots: [number, number, number][] = [];
    for (let x = -5; x <= 5; x++) spots.push([x * 1.3, 3.5, 1]);
    for (const x of [-4, 4]) for (let y = 0; y < 4; y++) spots.push([x * 1.3 + Math.sign(x) * (y > 1 ? 0.65 : 0), 2.2 - y * 1.3, 1]);
    for (const [x, y, h] of [[-2.6, 2.2, 1], [3.9, 2.2, 1], [-3.9, 3.5, 2], [1.3, 3.5, 2], [2.6, 3.5, 2]] as const) spots.push([x, y, h]);
    for (const [x, y, h] of spots) {
      const m = new THREE.Mesh(block, steel);
      m.position.set(x, y, 0.575 + (h - 1) * 1.15);
      this.scene.add(m);
    }

    this.fx = new Effects(this.scene, { sound: (s, at, volume) => this.sounds.effect(s.url, at.x, volume) });
    this.chest = new Chest(number);
    this.chest.root.position.y = AT.chest;
    this.scene.add(this.chest.root);

    this.me = new OrbView(shadow);
    this.me.root.position.set(0, AT.me, ORB);
    this.me.ball.quaternion.copy(roll(0));
    this.me.floor(this.scene);
    this.gun.position.set(0, AT.me, 0);
    this.gun.add(this.hold);
    this.scene.add(this.me.root, this.gun);
    this.three = [0, 1, 2].map(() => {
      const o = new OrbView(shadow);
      o.root.visible = false;
      o.root.scale.setScalar(BIG);
      o.floor(this.scene);
      this.scene.add(o.root);
      return o;
    });

    this.pillar = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.6).rotateX(Math.PI / 2).translate(0, 0, 2.8), new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.pillar.position.set(0, AT.chest, 0);
    this.pillar.renderOrder = 24;
    this.scene.add(this.pillar);
    const ray = new THREE.PlaneGeometry(0.62, 4.4).translate(0, 2.2, 0);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(ray, new THREE.MeshBasicMaterial({ map: rayTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide }));
      m.rotation.z = (i / 16) * Math.PI * 2 + rand(-0.12, 0.12);
      m.scale.set(rand(0.5, 1.3), rand(0.6, 1.1), 1);
      m.userData.o = rand(0.35, 1);
      this.burstRays.add(m);
    }
    this.scene.add(this.burstRays);

    const sheet = (color: number, blending: THREE.Blending, order: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending, depthTest: false, depthWrite: false, fog: false }));
      m.renderOrder = order;
      m.frustumCulled = false;
      this.camera.add(m);
      return m;
    };
    this.veil = sheet(0xffffff, THREE.NormalBlending, 90);
    this.veil.position.z = -0.5;
    this.dark = sheet(0x070616, THREE.NormalBlending, 60);
    this.dark.position.z = -4.2;
    this.dark.scale.setScalar(3);
    this.scene.add(this.camera);
    this.camera.up.set(0, 0, 1);
    this.resize();
    this.eye.copy(this.view().eye);
    this.look.copy(this.view().look);
  }

  /** The scene on `canvas`, with chest `number` closed in it and the player's Orb as it is worn. */
  static async make(canvas: HTMLCanvasElement, number: number, me: SkinInfo): Promise<Opening> {
    const [shadow, floor, wall, smg, shell] = await Promise.all([
      loadTextureAsync('main/textures/BaboShadow.tga'),
      loadTextureAsync('main/textures/themes/modern/tex_floor.tga'),
      loadTextureAsync('main/textures/themes/modern/tex_wall_center.tga'),
      loadDko(weaponDefs[GUN].model),
      loadDko('main/models/Douille.DKO'),
    ]);
    const o = new Opening(canvas, shadow, floor, wall, number);
    const made = newGuns() ? makeGun(GUN) : null;
    const model = made ?? createDkoObject3D(smg, 0);
    model.updateMatrixWorld(true);
    if (!made) {
      model.traverse((m) => {
        if (m instanceof THREE.Mesh) m.geometry = toCreasedNormals(m.geometry, 0.9);
      });
    }
    o.hold.scale.setScalar(0.005);
    o.hold.add(model);
    const brass = createDkoObject3D(shell, 0);
    brass.traverse((m) => {
      if (m instanceof THREE.Mesh) m.material = new THREE.MeshStandardMaterial({ color: 0xd9992e, metalness: 0.9, roughness: 0.35 });
    });
    o.fx.setDouilleModel(0, made ? makeProp('casing') : new THREE.Group().add(brass));
    const reach = made ? gunReach(GUN) : [0, 0, 0];
    o.flashes = weaponDummies[GUN].flashes.map((f) => o.fx.createNuzzleFlash(new Vec3(f.position[0] + reach[0], f.position[1] + reach[1], f.position[2] + reach[2])));
    for (const f of o.flashes) o.hold.add(f.object);
    await o.me.wear(me);
    return o;
  }

  /** What comes out of this chest, ready before it opens: up to three Orbs, or Cores. */
  async load(loot: Loot, looks: SkinInfo[] = []): Promise<void> {
    this.loot = loot;
    this.looks = looks;
    if (loot === 'cores') this.three[0].core();
    await Promise.all(looks.map((l, i) => this.three[i].wear(l)));
  }
  private get slots(): number[] {
    return SLOTS[Math.max(1, this.looks.length) - 1];
  }

  /** A new chest, closed. */
  reset(number: number): void {
    for (const o of [this.chest.root, ...this.pieces.map((p) => p.object), ...this.rings.map((r) => r.mesh)]) {
      o.removeFromParent();
      release(o);
    }
    this.pieces = [];
    this.rings.length = 0;
    this.chest = new Chest(number);
    this.chest.root.position.y = AT.chest;
    this.scene.add(this.chest.root);
    this.fx.clear();
    for (const o of this.three) {
      o.root.visible = false;
      o.root.scale.setScalar(BIG);
      o.glow.material.opacity = 0;
    }
    this.queue = [];
    this.life = 1;
    this.picked = this.hover = -1;
    this.slow = 1;
    this.shake = this.white = 0;
    this.firing = false;
    this.burstLeft = 0;
    this.aimTo = 0;
    this.me.root.visible = this.gun.visible = true;
    this.go('idle');
  }

  private go(phase: Phase): void {
    this.phase = phase;
    this.time = 0;
    this.onPhase(phase);
  }
  private later(seconds: number, run: () => void): void {
    this.queue.push({ at: this.clock + seconds, run });
  }

  /** Everything it will draw, drawn once before it shows: no shader is left to be made in the middle of the blast. */
  warm(): void {
    const mid = new Vec3(0, AT.chest, 0.4);
    const hidden = [...this.three.map((o) => o.root), this.pillar, this.burstRays, this.veil, this.dark];
    for (const o of hidden) o.visible = true;
    this.fx.spawnExplosion(mid, UP, 1.25);
    this.fx.spawnBlastLight(mid, 1);
    this.fx.spawnImpact(new Vec3(0, AT.me, 0.3), new Vec3(0, 0, 0.3), new Vec3(0, -1, 0.2), GUN, 0.1, 'me');
    this.fx.addTrail(new Vec3(0, AT.me, 0.3), mid, 0.05, [1, 1, 1, 1], 1, 1);
    this.fireball(mid);
    this.shards();
    this.ring(AT.chest, 1, 1, WHITE);
    this.fx.update(TICK);
    this.fx.render(this.camera, 1);
    this.renderer.render(this.scene, this.camera);
    for (const o of hidden) o.visible = false;
    for (const p of this.pieces) p.object.removeFromParent();
    for (const r of this.rings) r.mesh.removeFromParent();
    this.pieces = [];
    this.rings.length = 0;
    this.fx.clear();
    this.frame(0);
  }

  /** Fewer pixels, for a graphics card that can't keep up. */
  lighten(): void {
    this.sharp = Math.max(0.6, this.sharp * 0.8);
    this.resize();
  }

  resize(): void {
    const w = this.canvas.clientWidth || 640;
    const h = this.canvas.clientHeight || 480;
    this.renderer.setPixelRatio(Math.min(this.sharp, Math.sqrt(MOST_PIXELS / (w * h))));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.wide = w / h > 1.05;
    this.camera.updateProjectionMatrix();
    // (the dark starts behind the chest, however far back a narrow screen has to look from)
    const fog = this.scene.fog as THREE.Fog;
    fog.near = this.far + 1.4;
    fog.far = this.far + 7.9;
  }
  /** Half of what the camera sees across, at a distance of 1. */
  private get half(): number {
    return Math.tan((this.camera.fov / 2) * (Math.PI / 180)) * this.camera.aspect;
  }
  /** How far back it looks from: on a narrow screen as far as it takes for the three prizes to fit. */
  private get far(): number {
    return Math.max(this.wide ? 7.1 : 7.6, 1.78 / this.half);
  }

  /** Where the camera wants to be now. */
  private view(): { eye: THREE.Vector3; look: THREE.Vector3 } {
    const { far } = this;
    const from = new THREE.Vector3(0, -0.77, 0.64).normalize();
    const look = new THREE.Vector3(0, this.wide ? -0.62 : -0.78, 0.26);
    let k = far;
    if (this.phase === 'idle') {
      const gone = 1 - this.life;
      k = far * (1 - 0.1 * gone);
      look.y += 0.18 * gone;
    } else if (this.phase === 'charge') {
      k = far * (0.9 - 0.26 * smooth(0, CHARGE, this.time));
      look.set(0, AT.chest - 0.5, 0.42);
    } else if (this.phase === 'boom') {
      k = far * 0.98;
      look.y += 0.25;
    } else if (this.phase === 'pick' || this.phase === 'shot') {
      k = Math.max(far * 0.76, 1.62 / this.half);
      look.y += this.wide ? 0.1 : 0.16;
    } else if (this.phase === 'prize') k = far * 0.9;
    else if (this.phase === 'worn') {
      // (close to your Orb in its new look, with room under it for the buttons)
      k = this.wide ? 4.3 : 5.4;
      look.set(0, AT.me - (this.wide ? 0.42 : 0.3), 0.1);
    }
    return { eye: look.clone().addScaledVector(from, k), look };
  }

  /** A point of the scene on the canvas (CSS pixels). */
  on(p: THREE.Vector3): { x: number; y: number } {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }
  /** Where the prize `i` is on the canvas, and its size there. */
  spot(i: number): { x: number; y: number; r: number } {
    const p = this.three[i].root.position;
    const c = this.on(p);
    const e = this.on(p.clone().add(new THREE.Vector3(ORB * this.three[i].root.scale.x, 0, 0)));
    return { ...c, r: Math.abs(e.x - c.x) };
  }
  /** Where the muzzle's owner is on the canvas. */
  get meSpot(): { x: number; y: number } {
    return this.on(this.me.root.position);
  }

  /** Its size there. */
  get meRadius(): number {
    return Math.abs(this.on(this.me.root.position.clone().add(new THREE.Vector3(ORB, 0, 0))).x - this.meSpot.x);
  }

  /** The pointer on the canvas: what the gun aims at. */
  point(x: number, y: number): void {
    const ndc = new THREE.Vector2((x / this.canvas.clientWidth) * 2 - 1, 1 - (y / this.canvas.clientHeight) * 2);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    if (this.phase === 'idle') {
      // (on the chest's front, whatever is pointed at: every shot hits it)
      const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, -1, 0), AT.chest - CHEST.d / 2), new THREE.Vector3());
      if (hit) this.target.set(clamp(hit.x, -0.52, 0.52), AT.chest - CHEST.d / 2, clamp(hit.z, 0.14, 0.78));
      this.aimTo = this.angle(this.target);
    } else if (this.phase === 'pick') {
      const i = this.over(x, y);
      this.hover = i;
      const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.25), new THREE.Vector3());
      if (i >= 0) this.aimTo = this.angle(this.three[i].root.position);
      else if (hit && hit.y > AT.me + 0.4) this.aimTo = this.angle(hit);
    }
  }
  /** Aims at a prize without a pointer (the keys, the controller). */
  aimAt(i: number): void {
    if (this.phase !== 'pick' || !this.looks[i]) return;
    this.hover = i;
    this.aimTo = this.angle(this.three[i].root.position);
  }
  /** The prize under a point of the canvas, or -1 (a generous target, for fingers). */
  over(x: number, y: number): number {
    let best = -1;
    let near = Infinity;
    for (let i = 0; i < this.looks.length; i++) {
      const s = this.spot(i);
      const d = Math.hypot(x - s.x, y - s.y);
      if (d < Math.max(46, s.r * 1.7) && d < near) {
        near = d;
        best = i;
      }
    }
    return best;
  }
  private angle(p: THREE.Vector3): number {
    return (Math.atan2(-(p.x - this.me.root.position.x), p.y - this.me.root.position.y) * 180) / Math.PI;
  }

  /** The trigger. */
  trigger(down: boolean): void {
    if (this.phase !== 'idle') {
      this.firing = false;
      return;
    }
    this.firing = down;
    // (a tap is a short burst)
    if (down) this.burstLeft = Math.max(this.burstLeft, 4);
  }

  private muzzle(): { at: Vec3; dir: Vec3 } {
    const n = weaponDummies[GUN].flashes[this.barrel].position;
    const at = rotateAboutAxis(new Vec3(...n).mul(0.005), this.aim, UP);
    const me = this.me.root.position;
    return { at: new Vec3(at.x + me.x, at.y + me.y, at.z), dir: rotateAboutAxis(new Vec3(0, 1, 0), this.aim, UP) };
  }

  private shoot(): void {
    this.barrel = (this.barrel + 1) % this.flashes.length;
    const { at, dir } = this.muzzle();
    const e = weaponDummies[GUN].ejects[this.barrel] ?? weaponDummies[GUN].ejects[0];
    const me = this.me.root.position;
    const bp = rotateAboutAxis(Vec3.from((newGuns() && gunPort(GUN, this.barrel)) || e.position).mul(0.005), this.aim, UP);
    const brass = {
      pos: new Vec3(bp.x + me.x, bp.y + me.y, bp.z),
      dir: rotateAboutAxis(new Vec3(e.matrix[6], e.matrix[7], e.matrix[8]), this.aim, UP),
      right: rotateAboutAxis(new Vec3(e.matrix[0], e.matrix[1], e.matrix[2]), this.aim, UP),
    };
    const def = weaponDefs[GUN];
    this.fx.weaponFireLocal(GUN, def.damage, at, dir, brass);
    this.flashes[this.barrel].shoot();
    const p = new THREE.Vector3(clamp(this.target.x + rand(-0.11, 0.11), -0.6, 0.6), this.target.y, clamp(this.target.z + rand(-0.09, 0.09), 0.1, 0.8));
    const end = new Vec3(p.x, p.y, p.z);
    this.fx.spawnImpact(at, end, new Vec3(0, -1, 0.2), GUN, def.damage, 'me');
    this.sparks(end, new Vec3(0, -0.8, 0.6), 7, [1, 0.86, 0.5, 1], [1, 0.4, 0.1, 0], 1.6, 4.6, 0.055, 0.35);
    // (a little higher with every shot, so one hears it giving way)
    this.sounds.play('DualMachineGun', 0.33, { rate: 1 + (1 - this.life) * 0.13, vary: 0.03, pan: this.barrel ? 0.14 : -0.14 });
    if (Math.random() < 0.5) this.sounds.play('douille1', 0.2, { rate: 0.55, vary: 0.2, gap: 0.12, low: 2600 });
    this.chest.hit(p, 1);
    this.kick = 1;
    this.shake = Math.max(this.shake, 0.09);
    this.spark.position.set(at.x, at.y, 0.5);
    this.spark.intensity = 5;
    this.life = Math.max(0, this.life - 1 / SHOTS);
    const gone = 1 - this.life;
    for (const l of this.chest.shed(gone)) {
      this.throw(l.object, l.push, l.rest, 1, l);
      const o = new THREE.Vector3();
      l.object.getWorldPosition(o);
      this.sparks(new Vec3(o.x, o.y - 0.1, o.z), new Vec3(0, -0.6, 0.8), 26, [1, 0.8, 0.4, 1], [1, 0.3, 0.05, 0], 2, 6, 0.07, 0.55);
      this.fx.spawnBlastLight(new Vec3(o.x, o.y - 0.12, o.z), 0.42);
      this.sounds.play('Explosion1', 0.34, { rate: 1.7, low: 5200, len: 0.7 });
      this.sounds.play('ric4', 0.35, { rate: 0.6 });
      this.shake = Math.max(this.shake, 0.3);
      this.blaze.intensity = 9;
      this.blaze.position.set(o.x, o.y - 0.4, 0.7);
    }
    if (this.life <= 0) this.charge();
  }

  /** Sparks that fall and die. */
  private sparks(at: Vec3, dir: Vec3, n: number, from: number[], to: number[], slow: number, fast: number, size: number, life: number, spread = 62): void {
    this.fx.dkp.dkpCreateParticleEx(at, at, dir, slow, fast, 0, spread, size * 0.7, size, size * 0.2, size * 0.35, life * 0.5, life * 1.25, from, from, to, to, 0, 360, -90, 90, 0.75, 0, n, n, this.fx.tex_shotGlow, 0, DKP_SRC_ALPHA, DKP_ONE);
  }

  private charge(): void {
    this.firing = false;
    this.burstLeft = 0;
    this.go('charge');
    this.sounds.play('riser', 0.62, { len: CHARGE - 0.14 });
    this.sounds.play('PhotonStart', 0.5, { rate: 1.12, len: CHARGE - 0.12 });
    this.sounds.play('Heartbeat', 0.95, { rate: 1.5, len: CHARGE });
    this.later(CHARGE, () => this.boom());
  }

  private get tint(): THREE.Color {
    if (this.loot !== 'neon') return LIGHT[this.loot].clone();
    return LIGHT.neon.clone().lerp(PINK, 0.5 + 0.5 * Math.sin(this.clock * 9));
  }

  private throw(object: THREE.Object3D, push: THREE.Vector3, rest: number, spin: number, { loud = true, flat = Z, half = 0.05 }: { loud?: boolean; flat?: THREE.Vector3; half?: number } = {}): void {
    this.scene.attach(object);
    this.pieces.push({ flat, half, object, vel: push.clone(), spin: new THREE.Vector3(rand(-7, 7), rand(-7, 7), rand(-7, 7)).multiplyScalar(spin), rest, bounces: 0, age: 0, loud });
  }

  private ring(y: number, size: number, life: number, color: THREE.Color, x = 0): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: waveTexture(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    mesh.position.set(x, y, 0.05);
    mesh.renderOrder = 14;
    this.scene.add(mesh);
    this.rings.push({ mesh, age: 0, life, size });
  }

  private boom(): void {
    const mid = new Vec3(0, AT.chest, 0.4);
    const c = LIGHT[this.loot];
    this.go('boom');
    for (const p of this.chest.burst()) this.throw(p.object, p.lid ? p.push : p.push.clone().multiplyScalar(rand(0.85, 1.15)), p.rest, p.lid ? 0.9 : 1.3, p);
    this.chest.gone();
    this.white = 1;
    this.shake = 1;
    this.slow = 1;
    this.fx.spawnExplosion(mid, UP, 1.25);
    this.fx.spawnBlastLight(mid, 1.5);
    this.fireball(mid);
    for (const [x, y, z, r, at] of [[-0.8, 0.1, 0.5, 1.1, 0.06], [0.85, 0.3, 0.4, 1.15, 0.13], [0.1, -0.55, 0.35, 1, 0.62], [-0.5, 0.5, 0.9, 1, 0.75]] as const) this.later(at, () => this.fx.spawnBlastLight(new Vec3(x, AT.chest + y, z), r));
    this.shards();
    // What had come off is blown away with the rest
    for (const p of this.pieces) {
      if (p.age < 0.01) continue;
      const o = p.object.position;
      const away = new THREE.Vector3(o.x, o.y - AT.chest, 0).normalize();
      p.vel.set(away.x * 3.4, away.y * 2.2, rand(2.2, 3.4));
      p.spin.set(rand(-6, 6), rand(-6, 6), rand(-6, 6));
      p.bounces = 0;
    }
    const hot = [Math.min(1, c.r + 0.25), Math.min(1, c.g + 0.25), Math.min(1, c.b + 0.25), 1];
    const cold = [c.r, c.g, c.b, 0];
    this.sparks(mid, UP, 110, hot, cold, 2.5, 9, 0.09, 1.25, 86);
    this.sparks(mid, UP, 70, [1, 0.85, 0.5, 1], [1, 0.25, 0, 0], 2, 7.5, 0.07, 1.05, 88);
    if (this.loot === 'neon') this.sparks(mid, UP, 80, [1, 0.45, 0.92, 1], [1, 0.1, 0.8, 0], 2.5, 8.5, 0.09, 1.3, 86);
    this.ring(AT.chest, 4.6, 0.75, c.clone().lerp(WHITE, 0.25));
    this.ring(AT.chest, 3.2, 0.55, new THREE.Color(1, 0.5, 0.12));
    this.blaze.position.set(0, AT.chest - 0.3, 1.1);
    this.blaze.color.set(0xffb060);
    this.blaze.intensity = 34;
    this.sounds.play('Explosion1', 1.25, { vary: 0.02 });
    this.sounds.play('Explosion1', 1, { rate: 0.52, low: 1400 });
    this.sounds.play('boom', 0.95);
    this.later(0.92, () => this.reveal());
  }

  /** The fire: white hot, orange, then smoke rolling out over the floor. */
  private fireball(mid: Vec3): void {
    const d = this.fx.dkp;
    const smoke = this.fx.tex_smoke1;
    const from = (s: number) => new Vec3(mid.x - s, mid.y - s, mid.z - s * 0.6);
    const to = (s: number) => new Vec3(mid.x + s, mid.y + s, mid.z + s * 0.8);
    d.dkpCreateParticleEx(from(0.22), to(0.22), UP, 1.2, 5.2, 10, 88, 0.42, 0.62, 0.95, 1.5, 0.34, 0.62, [1, 0.45, 0.1, 0.62], [1, 0.74, 0.3, 0.72], [0.75, 0.08, 0, 0], [1, 0.28, 0.03, 0], 0, 360, -160, 160, 0, 0.9, 30, 30, smoke, 0, DKP_SRC_ALPHA, DKP_ONE);
    d.dkpCreateParticleEx(from(0.1), to(0.1), UP, 0.2, 1.6, 0, 80, 0.7, 0.95, 1.4, 2, 0.14, 0.24, [1, 1, 0.86, 1], [1, 1, 1, 1], [1, 0.6, 0.2, 0], [1, 0.7, 0.3, 0], 0, 360, -90, 90, 0, 0, 5, 5, this.fx.tex_shotGlow, 0, DKP_SRC_ALPHA, DKP_ONE);
    // Tongues of fire thrown up
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand(-0.2, 0.2);
      const v = new Vec3(Math.cos(a) * rand(2.2, 3.6), Math.sin(a) * rand(2, 3.2), rand(3.2, 6));
      for (let k = 0; k < 7; k++) d.dkpCreateParticle(new Vec3(mid.x, mid.y, mid.z), v.mul(1 - k * 0.09), [1, 0.8 - k * 0.07, 0.3 - k * 0.03, 1], [0.9, 0.15, 0, 0], 0.26 - k * 0.022, 0.42 - k * 0.03, 0.75 - k * 0.04, 1, 0, rand(-120, 120), smoke, DKP_SRC_ALPHA, DKP_ONE, 0);
    }
    // The dust, all around along the floor
    const low = new Vec3(mid.x, mid.y, 0.12);
    d.dkpCreateParticleEx(low, low, UP, 2.6, 4.4, 84, 90, 0.3, 0.45, 0.9, 1.35, 0.7, 1.15, [0.62, 0.6, 0.72, 0.5], [0.7, 0.66, 0.74, 0.62], [0.45, 0.45, 0.6, 0], [0.5, 0.5, 0.62, 0], 0, 360, -50, 50, 0, 1, 30, 30, smoke, 0, DKP_SRC_ALPHA, DKP_ONE_MINUS_SRC_ALPHA);
  }

  /** Bits of steel and paint, everywhere. */
  private shards(): void {
    for (let i = 0; i < 34; i++) {
      const a = rand(0, Math.PI * 2);
      const v = rand(1.6, 5.4);
      const m = new THREE.Mesh(bit, bits[i % bits.length]);
      m.scale.set(rand(0.5, 1.7), rand(0.4, 1.2), rand(0.6, 1.6));
      m.position.set(rand(-0.4, 0.4), AT.chest + rand(-0.3, 0.3), rand(0.2, 0.7));
      this.throw(m, new THREE.Vector3(Math.cos(a) * v, Math.sin(a) * v, rand(2.4, 6.6)), 0.015, 1.9, { loud: false });
    }
  }

  /** The prizes roll out of the smoke. */
  private reveal(): void {
    const { loot } = this;
    this.sounds.play('whoosh', 0.9);
    this.later(0.3, () => this.sounds.play(`chime-${loot === 'cores' ? 'gold' : loot}`, loot === 'neon' ? 0.75 : 0.85));
    if (loot === 'neon') {
      this.later(0.62, () => this.sounds.play('unstoppable', 1.5));
      this.later(0.35, () => this.sounds.play('cheerBlueTeam', 0.3, { len: 3.2 }));
    } else if (loot === 'chrome') this.later(0.5, () => this.sounds.play('unlock', 0.5));
    this.ring(AT.chest, 2.4, 0.7, LIGHT[loot]);
    for (const [i, o] of this.three.entries()) {
      if (i >= Math.max(1, this.looks.length)) break;
      o.root.visible = true;
      o.root.position.set(0, AT.chest, 0.3);
      this.from[i] = o.root.position.clone();
    }
    if (loot !== 'cores') return this.go('pick');
    // (nothing to choose: they rain down, and one comes up to us)
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(coreBall, coreStuff);
      const k = rand(0.7, 1.25);
      const a = rand(0, Math.PI * 2);
      const v = rand(0.5, 2.6);
      m.scale.setScalar(k);
      m.position.set(rand(-0.3, 0.3), AT.chest + rand(-0.2, 0.2), rand(0.2, 0.6));
      this.throw(m, new THREE.Vector3(Math.cos(a) * v, Math.sin(a) * v, rand(3.4, 6.4)), 0.085 * k, 1, { loud: false, half: 0 });
    }
    this.picked = 0;
    this.go('prize');
    this.later(0.22, () => this.sounds.play('unlock', 0.9));
  }

  /** Shoot at the prize you want. */
  pick(i: number): void {
    if (this.phase !== 'pick' || this.time < 0.95 || !this.looks[i]) return;
    this.picked = i;
    this.hover = -1;
    this.aimTo = this.angle(this.three[i].root.position);
    this.go('shot');
    this.shotAt = 0;
    this.later(0.16, () => {
      const { at, dir } = this.muzzle();
      const p = this.three[i].root.position;
      const end = new Vec3(p.x, p.y - ORB, p.z);
      this.fx.weaponFireLocal(WEAPON_SNIPER, 0.3, at, dir, null);
      const glow = LIGHT[this.loot];
      for (const [w, len] of [[0.3, 0.5], [0.13, 0.6], [0.05, 0.75]] as const) this.fx.addTrail(at, end, w, [glow.r, glow.g, glow.b, 1], len, 1);
      this.fx.addTrail(at, end, 0.05, [1, 1, 1, 1], 0.6, 1);
      for (const f of this.flashes) f.shoot();
      this.spark.position.set(at.x, at.y, 0.6);
      this.spark.intensity = 12;
      this.kick = 2;
      this.shake = 0.5;
      this.white = 0.35;
      this.shotAt = 0.0001;
      const c = LIGHT[this.loot];
      this.sparks(end, new Vec3(0, -0.5, 0.85), 46, [1, 1, 1, 1], [c.r, c.g, c.b, 0], 1.5, 6, 0.075, 0.8, 80);
      this.ring(p.y, 1.5, 0.5, c.clone().lerp(WHITE, 0.4), p.x);
      this.sounds.play('Sniper', 0.95, { len: 1.5 });
      this.sounds.play('hit', 0.8);
      this.sounds.play('ric2', 0.4);
      // The others go off
      [...this.looks.keys()].filter((k) => k !== i).forEach((k, n) =>
        this.later(0.28 + n * 0.17, () => {
          const o = this.three[k];
          const q = o.root.position;
          this.fx.spawnBlastLight(new Vec3(q.x, q.y, q.z), 0.85);
          this.sparks(new Vec3(q.x, q.y, q.z), UP, 40, [1, 1, 1, 1], [c.r, c.g, c.b, 0], 1.5, 5.5, 0.08, 0.8, 88);
          this.ring(q.y, 1.1, 0.45, c.clone(), q.x);
          o.root.visible = false;
          o.glow.material.opacity = 0;
          this.blaze.position.set(q.x, q.y - 0.3, 0.7);
          this.blaze.intensity = 16;
          this.shake = Math.max(this.shake, 0.4);
          this.sounds.play('Explosion1', 0.55, { rate: 1.3, pan: q.x * 0.35, len: 1.3 });
        }),
      );
      this.from[i] = p.clone();
      this.later(0.72, () => {
        this.from[i] = this.three[i].root.position.clone();
        this.go('prize');
        this.sounds.play('whoosh', 0.7);
        this.later(0.22, () => this.sounds.play('unlock', 0.9));
      });
    });
  }

  /** Wear it now: it flies to the player's Orb. */
  wear(): void {
    const look = this.looks[this.picked];
    if (this.phase !== 'prize' || !look) return;
    this.from[this.picked] = this.three[this.picked].root.position.clone();
    this.go('worn');
    this.sounds.play('whoosh', 0.8);
    this.later(0.42, () => {
      void this.me.wear(look);
      this.three[this.picked].root.visible = false;
      const c = LIGHT[this.loot];
      this.white = 0.3;
      this.shake = 0.3;
      this.ring(AT.me, 1.6, 0.55, c.clone().lerp(WHITE, 0.3));
      this.sparks(new Vec3(0, AT.me, 0.4), UP, 50, [1, 1, 1, 1], [c.r, c.g, c.b, 0], 1.5, 5, 0.08, 0.9, 86);
      this.blaze.position.set(0, AT.me - 0.4, 1);
      this.blaze.color.copy(c);
      this.blaze.intensity = 18;
      this.sounds.play('equip', 1);
      this.sounds.play('buy3', 0.7);
    });
  }

  /** Moves everything on by `real` seconds and draws. */
  frame(real: number): void {
    // (the first frame's own time can be before the moment it was asked for)
    real = clamp(real, 0, 0.05);
    this.clock += real;
    this.sounds.now = this.clock;
    this.time += real;
    // Slow motion right after the blast
    if (this.phase === 'boom') this.slow = this.time < 0.13 ? 1 : this.time < 0.6 ? 0.16 : 0.16 + 0.84 * smooth(0.6, 0.85, this.time);
    else this.slow += (1 - this.slow) * Math.min(1, real * 9);
    const dt = real * this.slow;
    this.world += dt;
    for (const q of this.queue.filter((q) => q.at <= this.clock)) {
      this.queue.splice(this.queue.indexOf(q), 1);
      q.run();
    }

    // The gun
    this.aim += (this.aimTo - this.aim) * Math.min(1, real * 16);
    this.cool -= real;
    if (this.phase === 'idle' && (this.firing || this.burstLeft > 0) && this.cool <= 0) {
      this.cool = weaponDefs[GUN].fireDelay;
      this.burstLeft = Math.max(0, this.burstLeft - 1);
      this.shoot();
    }
    this.kick *= Math.exp(-real * 16);
    this.gun.rotation.z = (this.aim * Math.PI) / 180;
    const back = this.kick * 0.05;
    const s = Math.sin((this.aim * Math.PI) / 180);
    const c = Math.cos((this.aim * Math.PI) / 180);
    this.gun.position.set(this.me.root.position.x + s * back, this.me.root.position.y - c * back, 0);
    for (const f of this.flashes) {
      f.update(real);
      f.render();
    }

    // The chest
    const gone = 1 - this.life;
    const light = ENERGY.clone().lerp(this.tint, smooth(0.35, 0.72, gone));
    let shake = 0;
    let lift = 0;
    if (this.phase === 'idle') {
      this.chest.leak = gone * 0.85;
      // (full: it gives a jump now and then, as if something wanted out)
      const beat = this.clock % 2.6;
      shake = gone > 0 ? gone * 0.3 : beat < 0.5 ? 0.42 * Math.sin((beat / 0.5) * Math.PI) : 0;
    } else if (this.phase === 'charge') {
      const k = clamp(this.time / CHARGE);
      this.chest.leak = 0.85 + k * k * 0.9;
      shake = 0.35 + k * k * 1.7;
      lift = 0.42 * k * k;
      // (a breath before it goes)
      if (this.time > CHARGE - 0.13) shake = 0;
    }
    this.chest.setLight(light);
    this.chest.frame(this.clock, real, this.calm ? shake * 0.35 : shake, lift);
    const inside = this.phase === 'idle' || this.phase === 'charge';
    this.core.color.copy(light);
    this.core.intensity = inside ? 1 + this.chest.leak * 2.6 : Math.max(0, this.core.intensity - real * 14);

    // The prizes
    this.runPrizes(real);
    // Pieces flying
    for (const p of this.pieces) {
      p.age += dt;
      const o = p.object;
      // How far from lying flat it is now, and so how high its middle rests
      const up = p.flat.clone().applyQuaternion(o.quaternion);
      const floor = p.rest + p.half * Math.sqrt(Math.max(0, 1 - up.z * up.z)) * 0.8;
      if (p.bounces > 0) {
        const to = up.z >= 0 ? Z : DOWN;
        const turn = new THREE.Quaternion().setFromUnitVectors(up, to);
        o.quaternion.premultiply(new THREE.Quaternion().slerp(turn, Math.min(1, dt * 7)));
        if (p.bounces >= 5) o.position.z = Math.min(o.position.z, floor);
      }
      if (p.bounces < 5) {
        p.vel.z -= 9.8 * dt;
        o.position.addScaledVector(p.vel, dt);
        const w = p.spin.length() * dt;
        if (w > 0) o.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(p.spin.clone().normalize(), w));
        if (o.position.z < floor && p.vel.z < 0) {
          o.position.z = floor;
          const hard = -p.vel.z;
          p.vel.z = hard > 0.7 ? hard * 0.34 : 0;
          p.vel.x *= 0.6;
          p.vel.y *= 0.6;
          p.spin.multiplyScalar(0.45);
          p.bounces++;
          if (hard > 1.2 && p.loud) {
            this.sounds.play(['douille1', 'douille2', 'douille3'][p.bounces % 3], clamp(hard / 9, 0.08, 0.5), { rate: 0.42, vary: 0.22, pan: o.position.x * 0.3, gap: 0.05 });
            if (hard > 3) this.sounds.play('GrenadeRebond', 0.5, { rate: 0.5, vary: 0.15, pan: o.position.x * 0.3 });
          }
        }
      }
    }
    for (const r of this.rings) {
      // (it runs ahead of the slow motion: hanging there it would look like a drawing on the floor)
      r.age += Math.max(dt, real * 0.62);
      const k = clamp(r.age / r.life);
      r.mesh.scale.setScalar(r.size * (0.12 + 0.88 * (1 - (1 - k) ** 3)));
      r.mesh.material.opacity = (1 - k) ** 1.5 * 0.9;
      if (k >= 1) r.mesh.removeFromParent();
    }
    for (let i = this.rings.length - 1; i >= 0; i--) if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1);

    // The effects run at the game's own pace
    this.rest += dt;
    while (this.rest >= TICK) {
      if (this.phase === 'charge' && this.time < CHARGE - 0.2) this.drawIn();
      this.fx.update(TICK);
      this.rest -= TICK;
    }
    this.spark.intensity *= Math.exp(-real * 20);
    this.blaze.intensity *= Math.exp(-real * 5.5);

    // The camera
    const v = this.view();
    const ease = this.phase === 'charge' ? 5 : this.phase === 'boom' ? 9 : this.phase === 'worn' ? 4.4 : 3.6;
    this.eye.lerp(v.eye, 1 - Math.exp(-real * ease));
    this.look.lerp(v.look, 1 - Math.exp(-real * ease));
    this.shake *= Math.exp(-real * 5.2);
    const j = this.calm ? 0 : this.shake * 0.17 + (this.phase === 'charge' ? 0.012 * smooth(0.2, CHARGE, this.time) : 0);
    this.camera.position.copy(this.eye).add(new THREE.Vector3(Math.sin(this.clock * 83) * j, Math.sin(this.clock * 71 + 1) * j, Math.sin(this.clock * 97 + 2) * j));
    this.camera.lookAt(this.look.x + Math.sin(this.clock * 61) * j * 0.6, this.look.y, this.look.z + Math.sin(this.clock * 89) * j * 0.6);
    this.camera.updateMatrixWorld();

    this.white *= Math.exp(-real * (this.phase === 'boom' ? 7.5 : 10));
    this.veil.material.opacity = this.calm ? this.white * 0.25 : clamp(this.white * 1.1);
    this.veil.visible = this.white > 0.01;
    const shade = this.phase === 'prize' ? 0.72 * smooth(0, 0.35, this.time) : this.phase === 'worn' ? 0.72 * (1 - smooth(0, 0.35, this.time)) : 0;
    this.dark.material.opacity = shade;
    this.dark.visible = shade > 0.01;

    setNeonTime(this.clock);
    this.me.place(this.camera.quaternion);
    for (const o of this.three) o.place(this.camera.quaternion);
    this.fx.render(this.camera, this.rest / TICK);
    this.renderer.render(this.scene, this.camera);
  }

  /** The window closed: the sounds fade, and the scene leaves the graphics card. */
  dispose(): void {
    this.queue = [];
    this.sounds.close();
    for (const f of this.flashes) f.dispose();
    this.fx.dispose();
    release(this.scene);
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** The energy drawn into the chest before it goes. */
  private drawIn(): void {
    const c = this.tint;
    for (let i = 0; i < 5; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(1.3, 2.6);
      const from = new Vec3(Math.cos(a) * r, AT.chest + Math.sin(a) * r, rand(0.05, 1.6));
      const life = rand(0.28, 0.45);
      const vel = new Vec3(0, AT.chest, 0.65).sub(from).mul(1 / life);
      this.fx.dkp.dkpCreateParticle(from, vel, [c.r, c.g, c.b, 0], [Math.min(1, c.r + 0.4), Math.min(1, c.g + 0.4), Math.min(1, c.b + 0.4), 1], 0.05, 0.12, life, 0, 0, 0, this.fx.tex_shotGlow, DKP_SRC_ALPHA, DKP_ONE, 0);
    }
  }

  private runPrizes(real: number): void {
    const c = this.tint;
    const t = this.time;
    const pick = this.phase === 'pick';
    // The light they come out of
    const out = pick ? smooth(0, 0.12, t) * (1 - 0.75 * smooth(0.7, 1.8, t)) : 0;
    this.pillar.material.color.copy(c);
    this.pillar.material.opacity += (out * 0.8 - this.pillar.material.opacity) * Math.min(1, real * 12);
    this.pillar.visible = this.pillar.material.opacity > 0.01;
    this.pillar.scale.set(1 + 0.1 * Math.sin(this.clock * 17), 1, 1 + 0.05 * Math.sin(this.clock * 13));

    this.three.forEach((o, i) => {
      if (!o.root.visible) return;
      const p = o.root.position;
      if (pick) {
        // A throw, two bounces, then it turns in its place
        const at = clamp((t - i * 0.05) / 0.62);
        const slot = new THREE.Vector3(this.slots[i], AT.slotY, ORB * BIG);
        p.lerpVectors(this.from[i], slot, 1 - (1 - at) ** 1.6);
        const hop = t - i * 0.05 - 0.62;
        const z = at < 1 ? Math.sin(at * Math.PI) * 1.15 : hop < 0.3 ? Math.sin((hop / 0.3) * Math.PI) * 0.24 : hop < 0.48 ? Math.sin(((hop - 0.3) / 0.18) * Math.PI) * 0.08 : 0;
        p.z = ORB * BIG + Math.max(0, z);
        const land = [0.62, 0.92, 1.1];
        land.forEach((l, k) => {
          const when = l + i * 0.05;
          if (t >= when && t - real < when) {
            this.sounds.play('GrenadeRebond', [0.9, 0.5, 0.25][k], { rate: 0.72, vary: 0.08, pan: this.slots[i] * 0.35 });
            if (k === 0) this.fx.dkp.dkpCreateParticleEx(new Vec3(p.x, p.y, 0.05), new Vec3(p.x, p.y, 0.05), UP, 0.8, 1.6, 70, 90, 0.12, 0.16, 0.35, 0.5, 0.4, 0.6, [0.6, 0.6, 0.75, 0.5], [0.6, 0.6, 0.75, 0.5], [0.5, 0.5, 0.7, 0], [0.5, 0.5, 0.7, 0], 0, 360, -40, 40, 0, 0, 7, 7, this.fx.tex_smoke1, 0, DKP_SRC_ALPHA, DKP_ONE);
          }
        });
        const on = this.hover === i ? 1.18 : this.hover >= 0 ? 0.94 : 1;
        const k = o.root.scale.x + (BIG * on - o.root.scale.x) * Math.min(1, real * 12);
        o.root.scale.setScalar(k);
        if (at >= 1 && hop > 0.48) p.z = ORB * k;
        o.ball.quaternion.copy(roll(t < 0.75 ? (0.75 - t) * 9 : Math.sin((t - 0.75) * 1.5) * -0.09)).premultiply(new THREE.Quaternion().setFromAxisAngle(Z, t < 0.75 ? 0 : Math.sin((t - 0.75) * 0.8 + i) * 0.3 - Math.sin(i) * 0.3));
        o.glow.material.color.copy(c);
        o.glow.material.opacity = (this.loot === 'neon' ? 0.16 : 0.42) * smooth(0.6, 1, t) * (this.hover === i ? 1.7 : 1);
        o.glow.scale.setScalar(2.1);
      } else if (this.phase === 'shot' && i === this.picked && this.shotAt > 0) {
        // Hit: up it goes
        this.shotAt += real;
        const k = this.shotAt;
        p.z = this.from[i].z + Math.max(0, 3.4 * k - 4.4 * k * k);
        o.ball.quaternion.copy(roll(-k * 11));
      } else if ((this.phase === 'prize' || this.phase === 'worn') && i === this.picked) {
        // (whole on a narrow screen too, with the neon's halo)
        const away = Math.max(3.3, (ORB * LARGE * 1.35) / this.half);
        const front = new THREE.Vector3(0, away * (this.wide ? 0.06 : 0.073), -away).applyQuaternion(this.camera.quaternion).add(this.eye);
        if (this.phase === 'prize') {
          const k = smooth(0, 0.55, t);
          p.lerpVectors(this.from[i], front, k);
          const big = BIG + (LARGE - BIG) * k + 0.18 * Math.sin(k * Math.PI);
          o.root.scale.setScalar(big);
          o.ball.quaternion.copy(roll((0.72 * 11 - Math.PI * 2) * (k - 1) + Math.sin(Math.max(0, t - 0.55) * 1.3) * -0.3)).premultiply(new THREE.Quaternion().setFromAxisAngle(Z, Math.sin(Math.max(0, t - 0.55) * 0.9) * 0.5));
          o.glow.material.opacity *= 1 - k;
        } else {
          const k = smooth(0, 0.42, t);
          p.lerpVectors(this.from[i], this.me.root.position, k);
          o.root.scale.setScalar(LARGE * (1 - k) + k);
        }
      }
    });
    // Rays behind the prize shown large
    const show = this.phase === 'prize' ? smooth(0.2, 0.7, t) : 0;
    this.burstRays.visible = show > 0.01 && this.picked >= 0;
    if (this.burstRays.visible) {
      const o = this.three[this.picked].root;
      const back = new THREE.Vector3(0, 0, -0.75).applyQuaternion(this.camera.quaternion);
      this.burstRays.position.copy(o.position).add(back);
      this.burstRays.quaternion.copy(this.camera.quaternion);
      this.burstRays.rotateZ(this.clock * 0.22);
      for (const m of this.burstRays.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) {
        m.material.color.copy(c);
        m.material.opacity = show * m.userData.o * 0.5;
        m.renderOrder = 61;
      }
    }
    this.three.forEach((o, i) => o.front((this.phase === 'prize' || this.phase === 'worn') && i === this.picked));
    this.me.ball.quaternion.copy(roll(0));
  }
}
