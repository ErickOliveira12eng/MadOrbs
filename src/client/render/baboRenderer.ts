// Babo rendering: port of Player::render, Player::updateSkin, Weapon::render and NuzzleFlash::render.
import * as THREE from 'three';
import { PI, WEAPON_KNIVES, WEAPON_NUCLEAR, WEAPON_SHIELD, WEAPON_FLAME_THROWER } from '../../sim/constants';
import { weaponDefs } from '../../sim/gameVar';
import type { Player, SkinInfo } from '../../sim/player';
import { Vec3 } from '../../sim/vec';
import { weaponDummies } from '../../sim/weaponDummies';
import { createDkoObject3D, setDkoFrame } from '../engine/dko';
import type { Flats } from './flats';
import { gunReach, makeGun } from './guns';
import { isPart } from './parts';
import { makeProp } from './props';
import { loadTextureAsync } from '../engine/textures';
import { paintSkin, type Painted, type PaintJob } from './skinPaint';
import { paintLater } from './skinPainter';
import type { SkinPixels } from './skinUpscale';
import { makeCrown } from './crown';
import { makeGear, type Gear, type GearKind } from './gear';
import { finishMaterial, setFinish } from './finish';
import { neonFloorLight, setNeonTime } from './neon';
import { drawnColors, neonTones } from '../skins';
import type { OrbType } from '../../sim/orbTypes';
import type { CrownTier } from '../../sim/crowns';
import { getModel, getTexture, MODEL_SHIELD_MAGNET, TEXTURES } from '../assets';

/** NUZZLE_DELAY (Weapon.h) */
const NUZZLE_DELAY = 0.1;
const WEAPON_SCALE = 0.005;
/** How dark an Orb's shadow is. */
const SHADOW_ALPHA = 0.75;

// ------------------------------------------------------------------ GLU sphere

/** gluSphere(radius, slices, stacks) with gluQuadricTexture — same vertex/UV layout as GLU. */
export function createGluSphere(radius: number, slices: number, stacks: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const drho = Math.PI / stacks;
  const dtheta = (2 * Math.PI) / slices;
  for (let i = 0; i <= stacks; i++) {
    const rho = i * drho;
    const t = 1 - i / stacks;
    for (let j = 0; j <= slices; j++) {
      const theta = j === slices ? 0 : j * dtheta;
      const x = -Math.sin(theta) * Math.sin(rho);
      const y = Math.cos(theta) * Math.sin(rho);
      const z = Math.cos(rho);
      pos.push(x * radius, y * radius, z * radius);
      nor.push(x, y, z);
      uv.push(j / slices, t);
    }
  }
  const row = slices + 1;
  for (let i = 0; i < stacks; i++) {
    for (let j = 0; j < slices; j++) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      // GL_QUAD_STRIP winding of gluSphere (outside, counter-clockwise)
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// The original's gluSphere(0.25, 16, 16) looked faceted and bent the skin's drawing: twice the slices
const baboSphere = createGluSphere(0.25, 32, 24);
const botSphere = createGluSphere(0.15, 8, 8);

// ------------------------------------------------------------------ skins

/** The looks asked for so far: the texture, once it is ready. */
const looks = new Map<string, { tex: THREE.Texture | null; wait: Promise<THREE.Texture> }>();

/** The babos in game get their skin 4x bigger, with sharp edges (skinUpscale.ts). */
export const GAME_SKIN_SCALE = 4;

/** What a skin's texture depends on: the skin, and its colours or its finish. */
export const skinKey = (info: SkinInfo): string => `${info.skin}|${info.finish ?? `${info.redDecal}|${info.greenDecal}|${info.blueDecal}`}`;

const sameTone = (a: readonly number[], b: readonly number[]): boolean => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** Player::updateSkin for the babos in game (one per skin and colours, kept), worked out away from the page: a wave's new enemies stalled it. */
function lookOf(info: SkinInfo): { tex: THREE.Texture | null; wait: Promise<THREE.Texture> } {
  const key = skinKey(info);
  const known = looks.get(key);
  if (known) return known;
  const wait = loadSkinBase(info.skin).then((src) => recolorSkinLater(src, info, GAME_SKIN_SCALE));
  const look: { tex: THREE.Texture | null; wait: Promise<THREE.Texture> } = { tex: null, wait };
  looks.set(key, look);
  // (its file didn't come: the next one to wear it asks again)
  wait.then((tex) => (look.tex = tex), () => looks.delete(key));
  return look;
}

/** The looks a fight will bring, asked for while it loads; `ready`: each one, when it is. */
export function prepareSkins(infos: readonly SkinInfo[], ready: (tex: THREE.Texture) => void): void {
  for (const info of infos) lookOf(info).wait.then(ready, () => {});
}

/** One look, ready (or its file didn't come): the player's own, before the match is shown. */
export const skinReady = (info: SkinInfo): Promise<unknown> => lookOf(info).wait.catch(() => null);

/** What skinPaint.ts needs for `info` at `scale` times the 64x32 skins (a bigger picture, 256 wide, is made less bigger: the same size). */
function paintJob(src: THREE.Texture, info: SkinInfo, scale: number, still: boolean): PaintJob {
  const base = src.image as SkinPixels;
  return { skin: info.skin, base, scale: Math.max(1, Math.round((scale * 64) / base.width)), still, paint: info.finish === 'neon' ? neonTones(info.skin) : drawnColors(info) };
}

function skinTexture(src: THREE.Texture, { data, width, height }: Painted, anisotropy: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  tex.flipY = src.flipY;
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Player::updateSkin at `scale` times the 64x32 skin: drawn edges come out smooth and sharp,
 * gradients stay gradients (src/client/render/skinUpscale.ts). Not cached: the caller owns the texture.
 */
export const recolorSkinHD = (src: THREE.Texture, info: SkinInfo, scale: number, anisotropy = 4, still = false): THREE.DataTexture =>
  skinTexture(src, paintSkin(paintJob(src, info, scale, still)), anisotropy);

/** The same worked out in the page's worker (skinPainter.ts): the page goes on meanwhile. */
export const recolorSkinLater = async (src: THREE.Texture, info: SkinInfo, scale: number, anisotropy = 4, still = false): Promise<THREE.DataTexture> =>
  skinTexture(src, await paintLater(paintJob(src, info, scale, still)), anisotropy);

/** The skin's original texture (its red, green and blue areas take the three decal colours). */
export function loadSkinBase(skin: string): Promise<THREE.Texture> {
  return loadTextureAsync(`main/skins/${skin}.tga`);
}

/**
 * Player::updateSkin: recolour the 64x32 skin with the three decal colours
 * finalColor = (redDecal * r + greenDecal * g + blueDecal * b) / (r + g + b).
 * Not cached: the caller owns (and disposes) the texture.
 */
export function recolorSkin(src: THREE.Texture, info: SkinInfo): THREE.DataTexture {
  if (info.finish === 'neon') return recolorSkinHD(src, info, GAME_SKIN_SCALE); // (its light is worked out on the bigger one)
  const img = src.image as { data: Uint8Array | Uint8ClampedArray; width: number; height: number };
  const w = img.width;
  const h = img.height;
  const out = new Uint8Array(w * h * 4);
  const [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = drawnColors(info);
  for (let i = 0; i < w * h; i++) {
    const r = img.data[i * 4] / 255;
    const g = img.data[i * 4 + 1] / 255;
    const b = img.data[i * 4 + 2] / 255;
    const sum = r + g + b;
    let fr = 0;
    let fg = 0;
    let fb = 0;
    if (sum > 0) {
      fr = (rr * r + gr * g + br * b) / sum;
      fg = (rg * r + gg * g + bg * b) / sum;
      fb = (rb * r + gb * g + bb * b) / sum;
    }
    out[i * 4] = Math.min(255, fr * 255);
    out[i * 4 + 1] = Math.min(255, fg * 255);
    out[i * 4 + 2] = Math.min(255, fb * 255);
    out[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.flipY = src.flipY;
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ------------------------------------------------------------------ shared materials

function additiveMaterial(tex: THREE.Texture, color = 0xffffff, depthTest = true): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: tex,
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest,
    side: THREE.DoubleSide,
    forceSinglePass: true, // (three.js would draw a see-through two-sided one twice, and set its shader up again each time)
  });
}

function quad(x0: number, y0: number, x1: number, y1: number): THREE.BufferGeometry {
  // glTexCoord (0,1)(0,0)(1,0)(1,1) on (x0,y1)(x0,y0)(x1,y0)(x1,y1) in the XY plane
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y1, 0, x0, y0, 0, x1, y0, 0, x1, y1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 1, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

const neonGeom = quad(-0.95, -0.95, 0.95, 0.95);
const glowGeom25 = quad(-25, -25, 25, 25);
const glowGeom1000 = quad(-1000, -1000, 1000, 1000);
/** The shapes every weapon shares: not a model's own (WeaponVisual.dispose). */
const sharedGeoms = new Set<THREE.BufferGeometry>([glowGeom25, glowGeom1000]);

// ------------------------------------------------------------------ weapon visual

/** NuzzleFlash: a muzzle's light on the floor and its flash, drawn with everybody's (flats.ts). `at` in model units. */
class NuzzleFlashVisual {
  private delay = 0;
  private spin = 0;

  constructor(private readonly at: readonly [number, number, number]) {}

  shoot(): void {
    this.delay = NUZZLE_DELAY;
    this.spin = Math.random() * 2 * PI;
  }

  update(delay: number): void {
    this.delay = Math.max(0, this.delay - delay);
  }

  /** NuzzleFlash::render, of a weapon held at (x, y), turned by `angle` and drawn at `scale`. */
  draw(flats: Flats, x: number, y: number, angle: number, scale: number): void {
    if (this.delay <= 0) return;
    const k = this.delay / NUZZLE_DELAY;
    const [c, s] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
    const [px, py, pz] = this.at;
    const [wx, wy] = [x + c * px - s * py, y + s * px + c * py];
    // The original draws the light below the ground with the depth test off; here just above it (4 units), so the walls hide it
    flats.muzzleLight(wx, wy, 4 * scale, 500 * scale, k * k * 0.25);
    const size = ((1 - k) * 2 + 0.5) * scale;
    flats.flash(wx, wy, pz * scale, angle, this.spin, 50 * size, 100 * size, k);
  }
}

/** The weapon model held by a babo (Weapon::render), in weapon model space (scaled by .005). */
class WeaponVisual {
  readonly weaponID: number;
  readonly group = new THREE.Group();
  readonly flashes: NuzzleFlashVisual[] = [];
  private model: THREE.Object3D;
  private magnet: THREE.Object3D | null = null;
  private shieldCopies: THREE.Object3D[] = [];
  private shieldGlow: THREE.Mesh | null = null;
  private shieldGlowMat: THREE.MeshBasicMaterial | null = null;
  private nukeGlow: THREE.Mesh | null = null;

  constructor(weaponID: number, onBot = false) {
    this.weaponID = weaponID;
    const def = weaponDefs[weaponID];
    if (weaponID === WEAPON_KNIVES) {
      // (the original's model: Erick, 01/01/2027, turning the others on)
      // (the picture's soft edge blended in, not cut at 0.3 as the original's GL_ALPHA_TEST: the cut edge was jagged,
      // Erick 21/12/2026; drawn after the Orb, which still hides what is behind it)
      this.model = createDkoObject3D(getModel(def.model), 0, { alphaTest: 0.04, depthWrite: false });
      this.model.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && 'map' in m) m.transparent = true;
      });
      this.group.add(this.model);
    } else if (weaponID === WEAPON_SHIELD) {
      this.magnet = createDkoObject3D(getModel(MODEL_SHIELD_MAGNET), 0);
      this.group.add(this.magnet);
      const model = getModel(def.model);
      this.model = createDkoObject3D(model, 0, { blending: 'additive' });
      this.group.add(this.model);
      for (let i = 1; i <= 10; i++) {
        const copy = createDkoObject3D(model, 0, { blending: 'additive', depthWrite: false });
        const holder = new THREE.Group();
        holder.rotation.z = ((36 * i) * Math.PI) / 180;
        holder.add(copy);
        this.group.add(holder);
        this.shieldCopies.push(copy);
      }
      this.shieldGlowMat = additiveMaterial(getTexture(TEXTURES.shotGlow), 0x00e6ff, false);
      this.shieldGlow = new THREE.Mesh(glowGeom25, this.shieldGlowMat);
      this.shieldGlow.renderOrder = 6;
      this.group.add(this.shieldGlow);
    } else if (weaponID === WEAPON_NUCLEAR) {
      this.model = makeProp('nuke');
      this.group.add(this.model);
      if (onBot) {
        const mat = additiveMaterial(getTexture(TEXTURES.shotGlow), 0xff4040, false);
        mat.opacity = 0.5;
        this.nukeGlow = new THREE.Mesh(glowGeom1000, mat);
        this.nukeGlow.renderOrder = 6;
        this.nukeGlow.visible = false;
        this.group.add(this.nukeGlow);
      }
    } else {
      // (the Mini Bot's antenna is the original's)
      this.model = makeGun(weaponID) ?? createDkoObject3D(getModel(def.model), 0);
      this.group.add(this.model);
      const reach = gunReach(weaponID);
      const dummies = weaponDummies[weaponID]?.flashes ?? [];
      for (const d of dummies) {
        this.flashes.push(new NuzzleFlashVisual([d.position[0] + reach[0], d.position[1] + reach[1], d.position[2] + reach[2]]));
      }
    }
  }

  update(delay: number): void {
    for (const f of this.flashes) f.update(delay);
  }

  /** `modelAnim` comes from the sim weapon; `nukeFrameID`/`nukeActive` for the blinking nuke bot. */
  render(modelAnim: number, nukeFrameID = 0, nukeActive = false): void {
    if (this.weaponID === WEAPON_KNIVES) setDkoFrame(this.model, modelAnim);
    else if (this.weaponID === WEAPON_SHIELD) {
      if (this.magnet) setDkoFrame(this.magnet, modelAnim);
      setDkoFrame(this.model, modelAnim);
      for (const c of this.shieldCopies) setDkoFrame(c, modelAnim);
      if (this.shieldGlow && this.shieldGlowMat) {
        this.shieldGlow.visible = modelAnim < 10;
        this.shieldGlowMat.opacity = 1 - modelAnim / 10;
      }
    } else if (this.nukeGlow) {
      this.nukeGlow.visible = nukeActive && nukeFrameID % 45 < 23;
    }
  }

  /** The model's own shapes and materials go from the video card (every enemy of the waves is born with a new one). */
  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || isPart(o)) return;
      if (!sharedGeoms.has(o.geometry)) o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
  }
}

/** What an Orb holds that is drawn from the original's files, to draw them before the fight (src/client/rehearsal.ts). */
export const heldSamples = (): THREE.Object3D[] => [WEAPON_KNIVES, WEAPON_SHIELD].map((id) => new WeaponVisual(id).group);

/**
 * The Reflector's bubble: the Instant Shield's animation (Shield.DKO: frames 1-12 open, 13-20 closing)
 * held open while it lasts: opening in 0.2 s (the glow flashes), closing in the last 0.5 s.
 */
function reflectorFrame(elapsed: number, left: number): number {
  if (left < 0.5) return 12 + 8 * (1 - left / 0.5);
  if (elapsed < 0.2) return (elapsed / 0.2) * 6;
  return 6;
}

// ------------------------------------------------------------------ babo

export class BaboVisual {
  readonly root = new THREE.Group();
  private sphere: THREE.Mesh;
  private sphereMat: THREE.MeshLambertMaterial;
  /** The Orb's material while it wears a finish (SkinInfo.finish). */
  private finishMat: THREE.MeshMatcapMaterial | null = null;
  /** A neon Orb's light on the floor around it. */
  private neonLight: THREE.Mesh | null = null;
  private weaponHolder = new THREE.Group();
  private weapon: WeaponVisual | null = null;
  private melee: WeaponVisual | null = null;
  /** The waves' Reflector card: the Instant Shield's bubble, up while it lasts. */
  private reflector: WeaponVisual | null = null;
  /** The Survival crown it wears (Player.crown), upright on the Orb, turned with the aim like the weapon. */
  private crown: THREE.Group | null = null;
  private crownTier: CrownTier | null = null;
  /** The Orb type's gear (Player.orbType), on the Orb and turned with the aim like the crown; its tails' pace. */
  private gear: Gear | null = null;
  private gearType: GearKind | null = null;
  private gearLoot: string | null = null;
  /** The Shield-bearer's shield as drawn (degrees), eased toward Player.guardAngle (it moves at 30 Hz). */
  private guardShown: number | null = null;
  private guardTarget: number | null = null;
  private gearSpeed = 0;
  private roll = new THREE.Quaternion();
  /** The roll at the previous tick: frames in between interpolate, like the position. */
  private prevRoll = new THREE.Quaternion();
  private prevPos = new Vec3();
  private curPos = new Vec3();
  private prevAngle = 0;
  private curAngle = 0;
  private skinKey = '';
  private skinAsked: SkinInfo | null = null;
  private wasAlive = false;
  // Nuke bot
  private botRoot = new THREE.Group();
  private botSphere: THREE.Mesh;
  private botWeaponHolder = new THREE.Group();
  private botNuke: WeaponVisual | null = null;
  private botAntenna: THREE.Object3D;
  private botPrev = new Vec3();
  private botCur = new Vec3();
  private botRoll = new THREE.Quaternion();
  private botPrevRoll = new THREE.Quaternion();
  private botAngle = 0;

  constructor(scene: THREE.Object3D) {
    this.sphereMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.sphere = new THREE.Mesh(baboSphere, this.sphereMat);
    this.weaponHolder.scale.setScalar(WEAPON_SCALE);
    this.root.add(this.sphere, this.weaponHolder);

    this.botSphere = new THREE.Mesh(botSphere, this.sphereMat);
    this.botWeaponHolder.scale.setScalar(0.003);
    this.botAntenna = createDkoObject3D(getModel(weaponDefs[13].model), 0);
    this.botWeaponHolder.add(this.botAntenna);
    this.botRoot.add(this.botSphere, this.botWeaponHolder);
    this.botRoot.visible = false;

    scene.add(this.root, this.botRoot);
    this.root.visible = false;
  }

  /** The crown on the Orb, or none (the model's geometry and matcaps are shared; its materials are its own). */
  private setCrown(tier: CrownTier | null): void {
    this.crownTier = tier;
    if (this.crown) {
      this.crown.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
      this.crown.removeFromParent();
      this.crown = null;
    }
    if (!tier) return;
    this.crown = makeCrown(tier);
    this.root.add(this.crown);
  }

  private setGear(type: GearKind | null, loot: string | null = null): void {
    this.gearType = type;
    this.gearLoot = loot;
    if (this.gear) {
      this.gear.group.removeFromParent();
      this.gear.dispose();
      this.gear = null;
    }
    if (!type) return;
    this.gear = makeGear(type, loot);
    if (this.gear) this.root.add(this.gear.group);
  }

  setSkin(info: SkinInfo): void {
    // (asked every tick, for every Orb: the same look as the last one before its name is written out)
    const was = this.skinAsked;
    if (was && was.skin === info.skin && was.finish === info.finish && sameTone(was.redDecal, info.redDecal) && sameTone(was.greenDecal, info.greenDecal) && sameTone(was.blueDecal, info.blueDecal)) return;
    this.skinAsked = { skin: info.skin, finish: info.finish, redDecal: [...info.redDecal], greenDecal: [...info.greenDecal], blueDecal: [...info.blueDecal] };
    const key = skinKey(info);
    if (key === this.skinKey) return;
    this.skinKey = key;
    const { tex, wait } = lookOf(info);
    if (tex) return this.wearSkin(info, tex);
    // (not ready: it keeps what it wears until then; a new one, its plain colour)
    if (!this.sphereMat.map) this.sphereMat.color.setRGB(...info.greenDecal);
    void wait.then((t) => this.skinKey === key && this.wearSkin(info, t), () => {});
  }

  private wearSkin(info: SkinInfo, tex: THREE.Texture): void {
    if (info.finish) setFinish((this.finishMat ??= finishMaterial()), info.finish, tex);
    else {
      // (one picture for another needs no new program)
      if (!this.sphereMat.map) this.sphereMat.needsUpdate = true;
      this.sphereMat.map = tex;
      this.sphereMat.color.setHex(0xffffff);
    }
    this.sphere.material = this.botSphere.material = info.finish ? this.finishMat! : this.sphereMat;
    const neon = info.finish === 'neon';
    if (neon && !this.neonLight) {
      this.neonLight = new THREE.Mesh(neonGeom, neonFloorLight());
      this.neonLight.renderOrder = -949; // (over the shadow, floor decal layer)
      this.root.add(this.neonLight);
    }
    if (this.neonLight) this.neonLight.visible = neon;
  }

  /** Nuzzle flash trigger (Weapon::shoot -> nuzzleFlashes[firingNuzzle]->shoot()). */
  fire(weaponID: number, nuzzleID: number): void {
    if (this.weapon && this.weapon.weaponID === weaponID && weaponID !== WEAPON_FLAME_THROWER) {
      this.weapon.flashes[nuzzleID]?.shoot();
    }
  }

  /** Called after every simulation tick. */
  tick(player: Player, delay: number): void {
    this.setSkin(player.displaySkin);
    // (the Avatar card darkens the Orb: its colours, Player.displaySkin, or the finish it wears)
    this.finishMat?.color.setScalar(player.shade);
    if (player.crown !== this.crownTier) this.setCrown(player.crown);
    const gearType = player.foe ?? (player.raider ? 'raider' : player.orbType);
    if (gearType !== this.gearType || player.loot !== this.gearLoot) this.setGear(gearType, player.loot);
    this.guardTarget = player.foe === 'guard' ? player.guardAngle : null;
    this.gear?.level?.(player.barrierMax > 0 ? player.barrier / player.barrierMax : 0);
    this.gearSpeed = Math.min(1, Math.hypot(player.currentCF.vel.x, player.currentCF.vel.y) / 3.25);
    const alive = player.isAlive;
    const pos = player.currentCF.position;
    this.prevRoll.copy(this.roll);
    // (a jump no Orb can make in one tick, the fastest dash is ~0.4 of a cell, is a new place, not a move: the Waves reuse
    // a fallen bot and it can die and be born somewhere else between two ticks of this visual, and it slid across the map
    // like a huge dash, Erick 06/12/2026)
    const jumped = Math.hypot(pos.x - this.curPos.x, pos.y - this.curPos.y) > 1.5;
    if (alive && (!this.wasAlive || jumped)) {
      this.prevPos.copy(pos);
      this.curPos.copy(pos);
      this.roll.identity(); // matrix.LoadIdentity() on spawn
      this.prevRoll.identity();
      this.prevAngle = this.curAngle = player.currentCF.angle;
    } else {
      this.prevPos.copy(this.curPos);
      this.curPos.copy(pos);
      this.prevAngle = this.curAngle;
      this.curAngle = player.currentCF.angle;
    }
    this.wasAlive = alive;

    // Roll the ball ("On fait rouler la bouboule"). The original rolled by currentCF - lastCF inside
    // Player::update, before Map::performCollision set lastCF = currentCF; here the game update is
    // over, so the tick's movement is taken from the positions this visual keeps.
    if (alive) {
      const mv = this.curPos.sub(this.prevPos);
      const len = mv.length();
      if (len > 0) {
        const angle = PI * len;
        const right = new THREE.Vector3(mv.y, -mv.x, 0); // cross(mouvement, (0,0,1))
        if (right.lengthSq() > 0) {
          right.normalize();
          const q = new THREE.Quaternion().setFromAxisAngle(right, -angle);
          this.roll.premultiply(q).normalize();
        }
      }
    }

    // Weapons
    const wid = player.weapon ? player.weapon.weaponID : -1;
    if (!this.weapon || this.weapon.weaponID !== wid) {
      this.weapon?.dispose();
      this.weapon = wid >= 0 ? new WeaponVisual(wid) : null;
      if (this.weapon) this.weaponHolder.add(this.weapon.group);
    }
    const mid = player.meleeWeapon ? player.meleeWeapon.weaponID : -1;
    if (!this.melee || this.melee.weaponID !== mid) {
      this.melee?.dispose();
      this.melee = mid >= 0 ? new WeaponVisual(mid) : null;
      if (this.melee) this.weaponHolder.add(this.melee.group);
    }
    this.weapon?.update(delay);
    this.melee?.update(delay);
    if (player.reflectTime > 0 && !this.reflector) {
      this.reflector = new WeaponVisual(WEAPON_SHIELD);
      this.weaponHolder.add(this.reflector.group);
    }

    // Nuke bot
    const bot = player.minibot;
    this.botPrevRoll.copy(this.botRoll);
    if (bot && alive) {
      if (!this.botRoot.visible) {
        this.botPrev.copy(bot.currentCF.position);
        this.botCur.copy(bot.currentCF.position);
        this.botRoll.identity();
        this.botPrevRoll.identity();
        if (!this.botNuke) {
          this.botNuke = new WeaponVisual(WEAPON_NUCLEAR, true);
          this.botWeaponHolder.add(this.botNuke.group);
        }
      } else {
        this.botPrev.copy(this.botCur);
        this.botCur.copy(bot.currentCF.position);
      }
      const mv = this.botCur.sub(this.botPrev);
      const len = mv.length();
      if (len > 0) {
        const angle = 0.5 * PI * len * 4;
        const right = new THREE.Vector3(mv.y, -mv.x, 0);
        if (right.lengthSq() > 0) {
          this.botRoll.premultiply(new THREE.Quaternion().setFromAxisAngle(right.normalize(), -angle)).normalize();
        }
      }
      this.botAngle = bot.currentCF.angle;
      this.botRoot.visible = true;
    } else {
      this.botRoot.visible = false;
    }
  }

  /** Called every rendered frame; `alpha` interpolates between the last two ticks. `gone`: not drawn at all. */
  render(player: Player, alpha: number, flats: Flats, gone = false): void {
    const alive = player.isAlive && !gone;
    this.root.visible = alive;
    if (!alive) {
      this.botRoot.visible = false;
      return;
    }
    const x = this.prevPos.x + (this.curPos.x - this.prevPos.x) * alpha;
    const y = this.prevPos.y + (this.curPos.y - this.prevPos.y) * alpha;
    const z = this.prevPos.z + (this.curPos.z - this.prevPos.z) * alpha;
    // A bigger babo (the campaign's bosses): scaled from the floor, so it still sits on it
    const k = player.radius / 0.25;
    flats.shadow(x + 0.1 * k, y - 0.1 * k, 0.5 * k, SHADOW_ALPHA);
    if (this.neonLight?.visible) {
      this.neonLight.position.set(x, y, 0.026);
      this.neonLight.scale.setScalar(k);
      setNeonTime(performance.now() / 1000);
    }
    this.sphere.position.set(x, y, z + (k - 1) * 0.25);
    this.sphere.scale.setScalar(k);
    this.weaponHolder.scale.setScalar(WEAPON_SCALE * k);
    this.sphere.quaternion.slerpQuaternions(this.prevRoll, this.roll, alpha);
    this.weaponHolder.position.set(x, y, 0);
    let da = this.curAngle - this.prevAngle;
    if (da > 180) da -= 360;
    if (da < -180) da += 360;
    this.weaponHolder.rotation.set(0, 0, ((this.prevAngle + da * alpha) * Math.PI) / 180);
    if (this.crown) {
      this.crown.position.copy(this.sphere.position);
      this.crown.scale.setScalar(k);
      this.crown.rotation.z = this.weaponHolder.rotation.z;
    }
    if (this.gear) {
      this.gear.group.position.copy(this.sphere.position);
      this.gear.group.scale.setScalar(k);
      // (the Shield-bearer's shield: its own facing, eased between the ticks)
      if (this.guardTarget !== null) {
        if (this.guardShown === null) this.guardShown = this.guardTarget;
        this.guardShown += (((this.guardTarget - this.guardShown + 540) % 360) - 180) * 0.35;
        this.gear.group.rotation.z = (this.guardShown * Math.PI) / 180;
      } else {
        this.guardShown = null;
        this.gear.group.rotation.z = this.weaponHolder.rotation.z;
      }
      this.gear.animate(performance.now() / 1000, this.gearSpeed);
    }
    this.weapon?.render(player.weapon?.modelAnim ?? 0);
    for (const f of this.weapon?.flashes ?? []) f.draw(flats, x, y, this.weaponHolder.rotation.z, WEAPON_SCALE * k);
    if (this.melee) {
      // (folded, the knives are inside the Orb: 8 draws an enemy for nothing)
      const anim = player.meleeWeapon?.modelAnim ?? 0;
      this.melee.group.visible = this.melee.weaponID !== WEAPON_KNIVES || anim > 0;
      this.melee.render(anim);
    }
    if (this.reflector) {
      const on = player.reflectTime > 0;
      this.reflector.group.visible = on;
      if (on) this.reflector.render(reflectorFrame(player.reflectSpan - player.reflectTime, player.reflectTime));
    }

    if (this.botRoot.visible && player.minibot) {
      const bx = this.botPrev.x + (this.botCur.x - this.botPrev.x) * alpha;
      const by = this.botPrev.y + (this.botCur.y - this.botPrev.y) * alpha;
      const bz = this.botPrev.z + (this.botCur.z - this.botPrev.z) * alpha;
      flats.shadow(bx + 0.06, by - 0.06, 0.25, SHADOW_ALPHA);
      this.botSphere.position.set(bx, by, bz);
      this.botSphere.quaternion.slerpQuaternions(this.botPrevRoll, this.botRoll, alpha);
      this.botWeaponHolder.position.set(bx, by, 0);
      this.botWeaponHolder.rotation.set(0, 0, (this.botAngle * Math.PI) / 180);
      const melee = player.meleeWeapon;
      this.botNuke?.render(0, melee?.nukeFrameID ?? 0, !!melee && melee.currentFireDelay > 0);
    }
  }

  /** Interpolated position (for names, sounds...). */
  get renderPosition(): Vec3 {
    return new Vec3(this.sphere.position.x, this.sphere.position.y, this.sphere.position.z);
  }

  dispose(): void {
    this.weapon?.dispose();
    this.melee?.dispose();
    this.reflector?.dispose();
    this.setCrown(null);
    this.setGear(null);
    this.finishMat?.dispose();
    this.root.removeFromParent();
    this.botRoot.removeFromParent();
  }
}
