// Draws orbs (the game's babo: GLU sphere with its recoloured skin) into 2D canvases. The whole
// start screen shares this one WebGL context: the previews, the style gallery and the background.
import { makeCrown } from '../client/render/crown';
import { makeGear, type Gear } from '../client/render/gear';
import type { OrbType } from '../sim/orbTypes';
import type { CrownTier } from '../sim/crowns';
import * as THREE from 'three';
import '../client/engine/renderer'; // colour management off, like the game
import { createGluSphere, loadSkinBase, recolorSkin, recolorSkinHD } from '../client/render/baboRenderer';
import type { SkinInfo } from '../sim/player';
import { weaponDefs } from '../sim/gameVar';
import { WEAPON_SMG } from '../sim/constants';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createDkoObject3D, loadDko } from '../client/engine/dko';

const SIZE = 1024;
const MAX_TEXTURES = 80;
/** The big orbs get their skin 8x bigger (512x256): the 64x32 originals look blurry up close. */
const HD_SCALE = 8;

/** Turned so that the skin's band faces the viewer (the poles of the texture look pinched). */
export const FRONT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.35, 0, 0.5));

/** The eye (skin14: its pupil is the texture's top rows, the sphere's +z pole), looking at the camera. */
export const EYE_SKIN = 'skin14';
const EYE_FRONT = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1.9, 1.25).normalize());

/** How a skin faces the viewer at rest. */
export function frontFor(skin: string): THREE.Quaternion {
  return skin === EYE_SKIN ? EYE_FRONT : FRONT;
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
  return roll.multiply(FRONT);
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

/** A worn crown on a turning orb (the pedestal, the picker): it sways a little around the front, upright. */
export const crownSway = (t: number): number => CROWN_FRONT + Math.sin(t * 0.7) * 0.45;

export class OrbStudio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(16, 1, 0.1, 20);
  /** With a crown on: a little wider and higher, so its points fit. */
  private readonly crownCamera = new THREE.PerspectiveCamera(21, 1, 0.1, 20);
  /** Holding a weapon (the prepare screen): wider still, the Orb smaller, so the weapon and the gear fit whole. */
  private readonly weaponCamera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  /** The crowns, made when first worn (src/client/render/crown.ts). */
  private readonly crowns = new Map<CrownTier, THREE.Group>();
  private readonly material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly sphere: THREE.Mesh;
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
    this.weaponCamera.position.copy(this.camera.position);
    this.weaponCamera.up.set(0, 0, 1);
    this.weaponCamera.lookAt(0.05, 0, 0.06);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.5 * Math.PI));
    const sun = new THREE.DirectionalLight(0xffffff, 1.0 * Math.PI);
    sun.position.set(-1.3, -1.2, 2.4);
    this.scene.add(sun);
    this.sphere = new THREE.Mesh(createGluSphere(0.25, 48, 32), this.material);
    this.scene.add(this.sphere);
  }

  /**
   * The skin recoloured with its three decal colours (Player::updateSkin); `hd` for the big orbs
   * (the pedestal, the picker's preview): 8x bigger, with sharp edges (src/client/render/skinUpscale.ts).
   */
  async texture(info: SkinInfo, hd = false): Promise<THREE.DataTexture> {
    const key = `${info.skin}|${info.redDecal}|${info.greenDecal}|${info.blueDecal}|${hd}`;
    const cached = this.textures.get(key);
    if (cached) {
      this.textures.delete(key);
      this.textures.set(key, cached);
      return cached;
    }
    const base = await loadSkinBase(info.skin);
    const tex = hd ? recolorSkinHD(base, info, HD_SCALE, this.renderer.capabilities.getMaxAnisotropy()) : recolorSkin(base, info);
    this.textures.set(key, tex);
    for (const [k, t] of this.textures) {
      if (this.textures.size <= MAX_TEXTURES) break;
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
          const obj = createDkoObject3D(model, 0);
          // (seen this big, the models' flat faces showed: a smooth shading over the soft edges, the hard ones kept)
          obj.traverse((o) => {
            if (o instanceof THREE.Mesh) o.geometry = toCreasedNormals(o.geometry, WEAPON_CREASE);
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
  draw(canvas: HTMLCanvasElement, tex: THREE.Texture, rotation: THREE.Quaternion, crown: CrownTier | null = null, crownTurn = 0, type: OrbType | null = null, weapon: number | null = null): void {
    // Holding a weapon (the prepare screen), the Orb aims to the viewer's right, so the weapon shows side on; else the
    // gear faces a little to the side, swaying with the crown (the knot and tails show behind)
    const aim = weapon !== null ? WEAPON_AIM + Math.sin(performance.now() / 1400) * 0.2 : Math.PI * 0.78 + (crownTurn - CROWN_FRONT);
    for (const [id, g] of this.weapons) if (g) g.visible = id === weapon;
    if (weapon !== null) {
      const g = this.weaponGroup(weapon);
      if (g) {
        g.visible = true;
        g.rotation.z = aim;
        // (pushed out along its barrel: seen from the front, a short weapon's body hid inside the Orb; the game sees it from above)
        const out = WEAPON_OUT[weapon] ?? 0;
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
    if (this.material.map !== tex) {
      if (!this.material.map) this.material.needsUpdate = true;
      this.material.map = tex;
    }
    this.sphere.quaternion.copy(rotation);
    // 1.25 times the pixels the target needs, scaled down smoothly (smoother edges than the GPU's own antialiasing alone)
    const n = Math.min(SIZE, Math.ceil(Math.max(canvas.width, canvas.height) * 1.25));
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(0, 0, n, n);
    this.renderer.setViewport(0, 0, n, n);
    this.renderer.render(this.scene, weapon !== null ? this.weaponCamera : crown ? this.crownCamera : this.camera);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // GL's viewport starts at the bottom left
    ctx.drawImage(this.renderer.domElement, 0, SIZE - n, n, n, 0, 0, canvas.width, canvas.height);
  }

  /** A still picture of the orb, as a data URL (for <img> elements). */
  async picture(info: SkinInfo, size: number, rotation = frontFor(info.skin), hd = false, crown: CrownTier | null = null): Promise<string> {
    const tex = await this.texture(info, hd);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    this.draw(canvas, tex, rotation, crown, CROWN_FRONT);
    return canvas.toDataURL('image/png');
  }
}
