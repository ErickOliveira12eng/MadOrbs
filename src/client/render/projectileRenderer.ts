// Port of Projectile::render / Projectile::renderShadow.
import * as THREE from 'three';
import {
  PROJECTILE_COCKTAIL_MOLOTOV,
  PROJECTILE_DROPED_GRENADE,
  PROJECTILE_DROPED_WEAPON,
  PROJECTILE_FLAME,
  PROJECTILE_GRENADE,
  PROJECTILE_LIFE_PACK,
  PROJECTILE_ROCKET,
} from '../../sim/constants';
import type { Projectile } from '../../sim/projectile';
import { Vec3, randRange } from '../../sim/vec';
import { FX_RENDER_ORDER } from '../fx/effects';
import type { Flats, Rgb } from './flats';
import { makeGun } from './guns';
import { makeProp, PROP_SCALE, type PropName } from './props';

/** The last seconds of an item on the floor, when it blinks. */
const ITEM_BLINK_SECONDS = 5;
/**
 * The items on the floor (a life pack, a dropped weapon or grenade) are drawn after the blood and marks: they lie close
 * to the floor, and a pool of blood drawn after them covered them (Erick, 23/10/2026: the life packs vanished, yet could
 * be taken). In the transparent pass for that (fully opaque all the same), still writing the depth.
 */
const ITEM_RENDER_ORDER = FX_RENDER_ORDER.floorMarks + 2;

/** The light of a flame, of the waves' card rockets (smaller, gold) and of the rest, and how dark a thing's shadow is. */
const FLAME_LIGHT: Rgb = [1, 0xbf / 255, 0];
const CARD_LIGHT: Rgb = [1, 0xc0 / 255, 0x40 / 255];
const LIGHT: Rgb = [1, 1, 1];
const SHADOW_ALPHA = 0.35;

/** What each one is (props.ts); a dropped weapon is its own model (guns.ts). */
const PROPS: Partial<Record<number, PropName>> = {
  [PROJECTILE_ROCKET]: 'rocket',
  [PROJECTILE_GRENADE]: 'grenade',
  [PROJECTILE_DROPED_GRENADE]: 'grenade',
  [PROJECTILE_COCKTAIL_MOLOTOV]: 'molotov',
  [PROJECTILE_LIFE_PACK]: 'life',
};

class ProjectileVisual {
  readonly root = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private modelHolder = new THREE.Group();
  private prev = new Vec3();
  private cur = new Vec3();
  private type: number;
  /** Projectile.size: the waves' smaller card rockets. */
  private size = 1;
  /**
   * An item on the floor: the lowest its model may be drawn, its base on the floor (Erick, 24/10/2026: the life packs
   * showed while bouncing and vanished once still). They come to rest 0.06 to 0.2 above the floor (the physics stops
   * them under 0.2), and the model drawn 0.2 lower (0.3 a weapon) sank into it.
   */
  private floorLift = -Infinity;

  constructor(p: Projectile, scene: THREE.Object3D) {
    this.type = p.projectileType;
    this.prev.copy(p.currentCF.position);
    this.cur.copy(p.currentCF.position);
    this.size = p.size;

    const prop = PROPS[this.type];
    const onFloor = this.type === PROJECTILE_LIFE_PACK || this.type === PROJECTILE_DROPED_WEAPON || this.type === PROJECTILE_DROPED_GRENADE;
    this.model = prop ? makeProp(prop, onFloor) : this.type === PROJECTILE_DROPED_WEAPON ? makeGun(p.weaponID, onFloor) : null;
    if (this.model) {
      let scale = prop ? PROP_SCALE[prop]! : 0.005;
      if (!prop) {
        // (a weapon on the floor turns around its own middle, over its shadow: in hand it is beside the Orb. And a third
        // bigger than in hand: the original's had its straps around it, and was seen from further)
        new THREE.Box3().setFromObject(this.model).getCenter(this.model.position).setZ(0).negate();
        scale *= 1.35;
      }
      if (onFloor) this.model.renderOrder = ITEM_RENDER_ORDER;
      this.modelHolder.add(this.model);
      this.modelHolder.scale.setScalar(scale * this.size);
      this.root.add(this.modelHolder);
      if (onFloor) {
        this.modelHolder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(this.modelHolder);
        if (Number.isFinite(box.min.z)) this.floorLift = 0.005 - box.min.z;
      }
      scene.add(this.root);
    }
  }

  tick(p: Projectile): void {
    this.prev.copy(this.cur);
    this.cur.copy(p.currentCF.position);
  }

  render(p: Projectile, alpha: number, flats: Flats): void {
    const x = this.prev.x + (this.cur.x - this.prev.x) * alpha;
    const y = this.prev.y + (this.cur.y - this.prev.y) * alpha;
    const z = this.prev.z + (this.cur.z - this.prev.z) * alpha;
    const cf = p.currentCF;
    if (this.type === PROJECTILE_FLAME) {
      flats.glow(x, y, 1, FLAME_LIGHT, randRange(0.1, 0.15) * (1 - z));
      return;
    }
    if (this.type === PROJECTILE_ROCKET) flats.flash(x, y, z, (cf.angle * Math.PI) / 180, randRange(0, 2 * Math.PI), 0.125 * this.size, -0.5 * this.size, 1);
    if (this.type === PROJECTILE_ROCKET || this.type === PROJECTILE_COCKTAIL_MOLOTOV) flats.glow(x, y, 2.5, this.size < 1 ? CARD_LIGHT : LIGHT, randRange(0.05, 0.25));

    const h = this.modelHolder;
    h.position.set(x, y, z);
    h.quaternion.identity();
    switch (this.type) {
      case PROJECTILE_ROCKET:
        h.rotateZ((cf.angle * Math.PI) / 180);
        break;
      case PROJECTILE_GRENADE:
      case PROJECTILE_COCKTAIL_MOLOTOV: {
        const axis = new THREE.Vector3(cf.vel.x, cf.vel.y, 0);
        if (axis.lengthSq() > 0) h.quaternion.setFromAxisAngle(axis.normalize(), (p.rotation * Math.PI) / 180);
        break;
      }
      case PROJECTILE_LIFE_PACK:
        h.position.z = Math.max(this.floorLift, z - 0.2);
        break;
      case PROJECTILE_DROPED_WEAPON:
        h.position.z = Math.max(this.floorLift, z - 0.3);
        h.rotateZ((p.rotation * Math.PI) / 180);
        break;
      case PROJECTILE_DROPED_GRENADE:
        h.position.z = Math.max(this.floorLift, z);
        break;
    }
    // Items on the floor (a life pack, a dropped weapon or grenade) blink their last seconds before
    // they go, faster at the end: they used to vanish without warning
    if (this.type === PROJECTILE_LIFE_PACK || this.type === PROJECTILE_DROPED_WEAPON || this.type === PROJECTILE_DROPED_GRENADE) {
      const left = p.duration;
      h.visible = !(left < ITEM_BLINK_SECONDS) || Math.floor(performance.now() / (left < 2 ? 70 : 140)) % 2 === 0;
    }
    if (h.visible) flats.shadow(x + 0.1, y - 0.1, 0.25, SHADOW_ALPHA, true);
  }

  dispose(): void {
    this.root.removeFromParent();
  }
}

export class ProjectileRenderer {
  private visuals = new Map<number, ProjectileVisual>();
  private scene: THREE.Object3D;

  constructor(scene: THREE.Object3D) {
    this.scene = scene;
  }

  /** Sync with the simulation after each tick. */
  tick(projectiles: Projectile[]): void {
    const alive = new Set<number>();
    for (const p of projectiles) {
      alive.add(p.uniqueID);
      let v = this.visuals.get(p.uniqueID);
      if (!v) {
        v = new ProjectileVisual(p, this.scene);
        this.visuals.set(p.uniqueID, v);
      } else v.tick(p);
    }
    for (const [id, v] of this.visuals) {
      if (!alive.has(id)) {
        v.dispose();
        this.visuals.delete(id);
      }
    }
  }

  render(projectiles: Projectile[], alpha: number, flats: Flats): void {
    for (const p of projectiles) this.visuals.get(p.uniqueID)?.render(p, alpha, flats);
  }

  clear(): void {
    for (const v of this.visuals.values()) v.dispose();
    this.visuals.clear();
  }
}
