// Draws orbs (the game's babo: GLU sphere with its recoloured skin) into 2D canvases. The whole
// start screen shares this one WebGL context: the previews, the style gallery and the background.
import { makeCrown } from '../client/render/crown';
import { makeGear, type Gear } from '../client/render/gear';
import type { OrbType } from '../sim/orbTypes';
import type { CrownTier } from '../sim/crowns';
import * as THREE from 'three';
import '../client/engine/renderer'; // colour management off, like the game
import { createGluSphere, loadSkinBase, recolorSkin, recolorSkinHD, skinKey } from '../client/render/baboRenderer';
import { finishMaterial, setFinish } from '../client/render/finish';
import { neonHalo, setNeonTime } from '../client/render/neon';
import type { Finish } from '../sim/finishes';
import { touchOnly } from './pcOnly';
import type { SkinInfo } from '../sim/player';
import { weaponDefs } from '../sim/gameVar';
import { WEAPON_SMG } from '../sim/constants';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createDkoObject3D, loadDko } from '../client/engine/dko';
import { makeGun, newGuns } from '../client/render/guns';

const SIZE = 1024;
const MAX_TEXTURES = 80;
/** Of them, the big orbs' (2.7 MB each on the graphics card, 1024x512). */
const MAX_BIG = 16;
/**
 * The big orbs get their skin 1024x512: the 64x32 originals look blurry up close, and at 512x256 a slanted line still
 * waved a little on a computer's screen (Erick, 31/12/2026: the Fita). 512x256 where it is enough: a phone, whose pixels
 * are smaller and which takes longer to work it out, and the neon, all soft light.
 */
const hdScale = (finish: Finish | undefined): number => (finish === 'neon' || touchOnly() ? 8 : 16);
/** How wide the light around a neon Orb is, in Orbs: up to the edge of its picture. */
const HALO = 1.27;

/** Turned so that the skin's band faces the viewer (the poles of the texture look pinched). */
export const FRONT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.35, 0, 0.5));

/** The eye (skin14: its pupil is the texture's top rows, the sphere's +z pole), looking at the camera. */
export const EYE_SKIN = 'skin14';
const EYE_FRONT = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1.9, 1.25).normalize());

/** The skins with a side to show: the smile (its other side is sad), the helmet's visor. */
const FRONTS: Readonly<Record<string, THREE.Quaternion>> = {
  [EYE_SKIN]: EYE_FRONT,
  skin18: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.57, 0, Math.PI)),
  skin08: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0, 0.25)),
};

/** How a skin faces the viewer at rest. */
export function frontFor(skin: string): THREE.Quaternion {
  return FRONTS[skin] ?? FRONT;
}

/**
 * An orb turning on its own (the pedestal, the picker's preview): it rolls towards the viewer; the
 * eye only sways, so it keeps looking at us.
 */
export function turning(skin: string, t: number, speed: number): THREE.Quaternion {
  if (skin === EYE_SKIN) {
    const sway = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(t * 0.9) * 0.18, 0, Math.sin(t * 0.6) * 0.35));
    return sway.multiply(EYE_FRONT);
  }
  const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0.2).normalize(), -t * speed);
  return roll.multiply(frontFor(skin));
}

/** A crown at rest faces the viewer with a point (its five points: one at the front). */
const CROWN_FRONT = -Math.PI / 2;
/** Where an Orb holding a weapon aims in the studio: to the viewer's right and a little towards them. */
const WEAPON_AIM = -Math.PI * 0.38;
/**
 * How far a held weapon sits out of the Orb in the studio (the Orb's radius is 0.25): only the SMG, short, whose body hid
 * inside the Orb seen from the front; the others where the game holds them (Erick: pushed out, the chain gun and the
 * double machine gun came off the Orb and the bazooka sat too far forward).
 */
const WEAPON_OUT: Partial<Record<number, number>> = { [WEAPON_SMG]: 0.09 };
/** The studio's weapons smooth over edges under this angle (the round barrels read as round, not as eight flat faces). */
const WEAPON_CREASE = (52 * Math.PI) / 180;

/**
 * A weapon model without its strap (Erick: on the double machine gun a piece stuck out over the Orb): the straps are loose
 * shells of the same mesh hugging the Orb (every point within STRAP_NEAR of its centre, model units: the Orb's radius is 50,
 * its centre at z 50) and crossing it (STRAP_SPAN wide), on the double machine gun, the chain gun, the shotgun, the sniper
 * and the photon rifle. The game draws them around a top-down Orb; in the studio's front view they float.
 */
const STRAP_NEAR = 66;
const STRAP_SPAN = 60;
export function withoutStrap(geom: THREE.BufferGeometry, toModel: THREE.Matrix4): THREE.BufferGeometry {
  if (geom.index) return geom;
  const pos = geom.getAttribute('position');
  const n = pos.count;
  // The loose shells: the triangles joined by shared corners
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const join = (a: number, b: number) => (parent[find(a)] = find(b));
  const at = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    const j = at.get(k);
    if (j === undefined) at.set(k, i);
    else join(i, j);
  }
  for (let t = 0; t + 2 < n; t += 3) join(t, t + 1), join(t, t + 2);
  const centre = new THREE.Vector3(0, 0, 50);
  const v = new THREE.Vector3();
  const shells = new Map<number, { far: number; box: THREE.Box3 }>();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let s = shells.get(r);
    if (!s) shells.set(r, (s = { far: 0, box: new THREE.Box3() }));
    v.fromBufferAttribute(pos, i).applyMatrix4(toModel);
    s.far = Math.max(s.far, v.distanceTo(centre));
    s.box.expandByPoint(v);
  }
  const strap = (r: number) => {
    const s = shells.get(r)!;
    const size = s.box.getSize(v);
    return s.far <= STRAP_NEAR && Math.max(size.x, size.y) >= STRAP_SPAN;
  };
  if (![...shells.keys()].some(strap)) return geom;
  const keep: number[] = [];
  for (let t = 0; t + 2 < n; t += 3) if (!strap(find(t))) keep.push(t, t + 1, t + 2);
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geom.attributes)) {
    const a = attr as THREE.BufferAttribute;
    const data = new Float32Array(keep.length * a.itemSize);
    keep.forEach((i, j) => {
      for (let c = 0; c < a.itemSize; c++) data[j * a.itemSize + c] = a.array[i * a.itemSize + c];
    });
    out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  return out;
}

/** A worn crown on a turning orb (the pedestal, the picker): it sways a little around the front, upright. */
export const crownSway = (t: number): number => CROWN_FRONT + Math.sin(t * 0.7) * 0.45;

/** How much wider the start screen's view is around an Orb wearing gear (its canvas shown as much bigger: menu.css). */
export const GEAR_ROOM = 1.5;
/** The field of view `fov` (degrees) seen GEAR_ROOM times wider. */
function wider(fov: number): number {
  return (2 * Math.atan(GEAR_ROOM * Math.tan(((fov / 2) * Math.PI) / 180)) * 180) / Math.PI;
}

export class OrbStudio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(16, 1, 0.1, 20);
  /** With a crown on: a little wider and higher, so its points fit. */
  private readonly crownCamera = new THREE.PerspectiveCamera(21, 1, 0.1, 20);
  /** Holding a weapon (the prepare screen): wider still, the Orb smaller, so the weapon and the gear fit whole. */
  private readonly weaponCamera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  /**
   * With `room` (the start screen's Orb wearing a type's gear): the same framing seen GEAR_ROOM times wider, so the gear
   * sticking out of the Orb (the turbines, the belt, the magnet) fits; the page shows that canvas GEAR_ROOM times bigger,
   * the Orb the same size. One without and one with the crown.
   */
  private readonly roomCamera = new THREE.PerspectiveCamera(wider(16), 1, 0.1, 20);
  private readonly roomCrownCamera = new THREE.PerspectiveCamera(wider(21), 1, 0.1, 20);
  /** The crowns, made when first worn (src/client/render/crown.ts). */
  private readonly crowns = new Map<CrownTier, THREE.Group>();
  private readonly material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  /** The Orb's material with a finish on (src/client/render/finish.ts), and which one each texture was drawn for. */
  private readonly finishMaterial = finishMaterial();
  private readonly finishes = new WeakMap<THREE.Texture, Finish>();
  private readonly sphere: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  /** The light around a neon Orb, behind it, as wide as the view lets it. */
  private readonly halo = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * HALO, 0.5 * HALO), neonHalo(HALO));
  /** Drawing a picture that won't move (drawStill). */
  private still = false;
  /** Recoloured skins, least recently used first. */
  private readonly textures = new Map<string, THREE.DataTexture>();

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(SIZE, SIZE, false);
    this.renderer.setClearColor(0x000000, 0);
    // A three-quarter view from the front, lit from the top left like in the game
    this.camera.position.set(0, -1.9, 1.25);
    this.camera.up.set(0, 0, 1);
    this.camera.lookAt(0, 0, 0);
    this.crownCamera.position.copy(this.camera.position);
    this.crownCamera.up.set(0, 0, 1);
    this.crownCamera.lookAt(0, 0, 0.1);
    for (const [cam, from] of [[this.roomCamera, this.camera], [this.roomCrownCamera, this.crownCamera]] as const) {
      cam.position.copy(from.position);
      cam.up.set(0, 0, 1);
    }
    this.roomCamera.lookAt(0, 0, 0);
    this.roomCrownCamera.lookAt(0, 0, 0.1);
    this.weaponCamera.position.copy(this.camera.position);
    this.weaponCamera.up.set(0, 0, 1);
    this.weaponCamera.lookAt(0.05, 0, 0.06);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.5 * Math.PI));
    const sun = new THREE.DirectionalLight(0xffffff, 1.0 * Math.PI);
    sun.position.set(-1.3, -1.2, 2.4);
    this.scene.add(sun);
    this.sphere = new THREE.Mesh(createGluSphere(0.25, 96, 64), this.material);
    this.halo.renderOrder = -1;
    this.scene.add(this.halo, this.sphere);
  }

  /**
   * The skin recoloured with its three decal colours (Player::updateSkin); `hd` for the big orbs
   * (the pedestal, the picker's preview): bigger (hdScale), with sharp edges (src/client/render/skinUpscale.ts).
   */
  /** `hd`: the skin upscaled for a big orb (hdScale; a number: that many times, with the edges rounded, for a big still picture). */
  async texture(info: SkinInfo, hd: boolean | number = false): Promise<THREE.DataTexture> {
    const key = `${skinKey(info)}|${hd}`;
    const cached = this.textures.get(key);
    if (cached) {
      this.textures.delete(key);
      this.textures.set(key, cached);
      return cached;
    }
    const base = await loadSkinBase(info.skin);
    const tex = hd ? recolorSkinHD(base, info, hd === true ? hdScale(info.finish) : hd, this.renderer.capabilities.getMaxAnisotropy(), hd !== true) : recolorSkin(base, info);
    this.textures.set(key, tex);
    if (info.finish) this.finishes.set(tex, info.finish);
    let big = [...this.textures.keys()].filter((k) => k.endsWith('|true')).length;
    for (const [k, t] of this.textures) {
      const isBig = k.endsWith('|true');
      if (this.textures.size <= MAX_TEXTURES && !(isBig && big > MAX_BIG)) continue;
      if (isBig) big--;
      t.dispose();
      this.textures.delete(k);
    }
    return tex;
  }

  /** The weapons held (the prepare screen), loaded when first asked for (null: still loading or failed). */
  private readonly weapons = new Map<number, THREE.Group | null>();

  /** The weapon model in the orb's hand, like the game's (WEAPON_SCALE, from the floor, turned with the aim); null while it loads. */
  private weaponGroup(id: number): THREE.Group | null {
    if (this.weapons.has(id)) return this.weapons.get(id)!;
    this.weapons.set(id, null);
    const def = weaponDefs[id];
    if (def)
      void loadDko(def.model)
        .then((model) => {
          const holder = new THREE.Group();
          const gun = newGuns() ? makeGun(id) : null;
          const obj = gun ?? createDkoObject3D(model, 0);
          obj.updateMatrixWorld(true);
          // (seen this big, the models' flat faces showed: a smooth shading over the soft edges, the hard ones kept)
          obj.traverse((o) => {
            if (o instanceof THREE.Mesh && !gun) o.geometry = toCreasedNormals(withoutStrap(o.geometry, o.matrixWorld), WEAPON_CREASE);
          });
          holder.add(obj);
          holder.scale.setScalar(0.005);
          holder.position.z = -0.25;
          holder.visible = false;
          this.scene.add(holder);
          this.weapons.set(id, holder);
        })
        .catch(() => undefined);
    return null;
  }

  /** The types' gear, made when first worn (null: not drawn yet). */
  private readonly gears = new Map<OrbType, Gear | null>();

  /**
   * Draws the orb, turned by `rotation`, over the whole canvas; with `crown`, wearing it upright (never rolling with
   * the orb), turned `crownTurn` radians.
   */
  draw(canvas: HTMLCanvasElement, tex: THREE.Texture, rotation: THREE.Quaternion, crown: CrownTier | null = null, crownTurn = 0, type: OrbType | null = null, weapon: number | null = null, room = false): void {
    // Holding a weapon (the prepare screen), the Orb aims to the viewer's right, so the weapon shows side on; else the
    // gear faces a little to the side, swaying with the crown (the knot and tails show behind)
    const aim = weapon !== null ? WEAPON_AIM + Math.sin(performance.now() / 1400) * 0.2 : Math.PI * 0.78 + (crownTurn - CROWN_FRONT);
    for (const [id, g] of this.weapons) if (g) g.visible = id === weapon;
    if (weapon !== null) {
      const g = this.weaponGroup(weapon);
      if (g) {
        g.visible = true;
        g.rotation.z = aim;
        // (pushed out along its barrel: seen from the front, a short weapon's body hid inside the Orb; the game sees it from above.
        // The ones made in code stand outside it: none)
        const out = newGuns() ? 0 : (WEAPON_OUT[weapon] ?? 0);
        g.position.x = -Math.sin(aim) * out;
        g.position.y = Math.cos(aim) * out;
      }
    }
    for (const [name, gear] of this.gears) if (gear) gear.group.visible = name === type;
    if (type) {
      let gear = this.gears.get(type);
      if (gear === undefined) {
        gear = makeGear(type);
        this.gears.set(type, gear);
        if (gear) this.scene.add(gear.group);
      }
      if (gear) {
        gear.group.visible = true;
        gear.group.rotation.z = aim;
        gear.animate(performance.now() / 1000, 0.3);
      }
    }
    for (const [tier, group] of this.crowns) group.visible = tier === crown;
    if (crown) {
      let group = this.crowns.get(crown);
      if (!group) {
        group = makeCrown(crown);
        this.crowns.set(crown, group);
        this.scene.add(group);
      }
      group.visible = true;
      group.rotation.z = crownTurn;
    }
    const finish = this.finishes.get(tex);
    if (finish) setFinish(this.finishMaterial, finish, tex);
    else if (this.material.map !== tex) {
      if (!this.material.map) this.material.needsUpdate = true;
      this.material.map = tex;
    }
    this.sphere.material = finish ? this.finishMaterial : this.material;
    this.sphere.quaternion.copy(rotation);
    const camera = weapon !== null ? this.weaponCamera : room ? (crown ? this.roomCrownCamera : this.roomCamera) : crown ? this.crownCamera : this.camera;
    this.halo.visible = finish === 'neon';
    this.halo.quaternion.copy(camera.quaternion);
    setNeonTime(this.still ? null : performance.now() / 1000);
    // 1.25 times the pixels the target needs, scaled down smoothly (smoother edges than the GPU's own antialiasing alone)
    const n = Math.min(SIZE, Math.ceil(Math.max(canvas.width, canvas.height) * 1.25));
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, n, n);
    this.renderer.setViewport(0, 0, n, n);
    this.renderer.render(this.scene, camera);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // GL's viewport starts at the bottom left
    ctx.drawImage(this.renderer.domElement, 0, SIZE - n, n, n, 0, 0, canvas.width, canvas.height);
  }

  /** The same on a canvas drawn once: what moves by itself on the Orb (the neon's light) stays where it starts. */
  drawStill(...args: Parameters<OrbStudio['draw']>): void {
    this.still = true;
    this.draw(...args);
    this.still = false;
  }

  /** A still picture of the orb, as a data URL (for <img> elements). */
  async picture(info: SkinInfo, size: number, rotation = frontFor(info.skin), hd: boolean | number = false, crown: CrownTier | null = null): Promise<string> {
    const tex = await this.texture(info, hd);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    this.drawStill(canvas, tex, rotation, crown, CROWN_FRONT);
    return canvas.toDataURL('image/png');
  }

  /** Somebody else's Orb (the rankings' rows): a picture whose skin isn't kept, a list has fifty of them. */
  async portrait(info: SkinInfo, size: number, hd: boolean | number, crown: CrownTier | null = null): Promise<string> {
    const key = `${skinKey(info)}|${hd}`;
    const had = this.textures.has(key);
    const src = await this.picture(info, size, undefined, hd, crown);
    if (!had) {
      this.textures.get(key)?.dispose();
      this.textures.delete(key);
    }
    return src;
  }
}
