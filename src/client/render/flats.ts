// The flat pictures that go with every Orb and every shot: the shadows on the floor, the light a muzzle or a flame throws
// on it, the flash of a shot. Drawn together, one draw call a kind however many there are (02/01/2027, Erick: the frames
// dropped at wave 40 in the browser; each had been a mesh of its own). Filled again every frame: between begin and end,
// whoever has one on screen adds it.
import * as THREE from 'three';
import type { FxTexture, FxTextureArray } from '../fx/fxTextures';
import { DKP_ONE, DKP_ONE_MINUS_SRC_ALPHA, DKP_SRC_ALPHA, QuadBatch } from '../fx/quadBatch';
import { TEXTURES } from '../assets';

export type Rgb = readonly [number, number, number];
const WHITE: Rgb = [1, 1, 1];
const BLACK: Rgb = [0, 0, 0];
/** How much of the flame's picture is drawn: up to its last row. The picture repeats, and past it the base's red showed at the tip. */
const FLAME_TIP = 0.965;

export class Flats {
  private readonly shadowTex: FxTexture;
  private readonly glowTex: FxTexture;
  private readonly flashTex: FxTexture;
  /** A floor decal (MAP_RENDER_ORDER): under everything else. */
  private readonly shadows: QuadBatch;
  /** A muzzle's light on the floor, which the walls hide; the flashes over it. */
  private readonly lights: QuadBatch;
  private readonly flashes: QuadBatch;
  /** The flames' and rockets' glow, over the walls too. */
  private readonly glows: QuadBatch;
  private readonly all: QuadBatch[];

  constructor(scene: THREE.Object3D, textures: FxTextureArray) {
    this.shadowTex = textures.get(TEXTURES.baboShadow);
    this.glowTex = textures.get(TEXTURES.shotGlow);
    this.flashTex = textures.get(TEXTURES.nuzzleFlash);
    this.shadows = new QuadBatch(textures, { renderOrder: -950, name: 'shadows' });
    this.lights = new QuadBatch(textures, { renderOrder: 5, name: 'muzzleLights', initialCapacity: 64 });
    this.flashes = new QuadBatch(textures, { renderOrder: 6, name: 'muzzleFlashes', initialCapacity: 64 });
    this.glows = new QuadBatch(textures, { renderOrder: 7, depthTest: false, name: 'shotGlows' });
    this.all = [this.shadows, this.lights, this.flashes, this.glows];
    scene.add(...this.all.map((b) => b.mesh));
  }

  begin(): void {
    for (const b of this.all) b.begin();
  }

  end(): void {
    for (const b of this.all) b.end();
  }

  /** An Orb's shadow in the picture's own colours, or a thing's, in black. */
  shadow(x: number, y: number, half: number, alpha: number, dark = false): void {
    const [r, g, b] = dark ? BLACK : WHITE;
    this.shadows.push(x, y, 0.025, half, 0, 0, 0, half, 0, r, g, b, alpha, this.shadowTex, 1, DKP_SRC_ALPHA, DKP_ONE_MINUS_SRC_ALPHA);
  }

  glow(x: number, y: number, half: number, [r, g, b]: Rgb, alpha: number): void {
    this.glows.push(x, y, 0.03, half, 0, 0, 0, half, 0, r, g, b, alpha, this.glowTex, 1, DKP_SRC_ALPHA, DKP_ONE);
  }

  muzzleLight(x: number, y: number, z: number, half: number, alpha: number): void {
    this.lights.push(x, y, z, half, 0, 0, 0, half, 0, 1, 1, 1, alpha, this.glowTex, 1, DKP_SRC_ALPHA, DKP_ONE);
  }

  /**
   * A flame: two pictures crossed along the way it points (`angle`, like an Orb's: 0 up the map), turned around it by
   * `spin`; `long` under 0 leaves backwards. Both angles in radians.
   */
  flash(x: number, y: number, z: number, angle: number, spin: number, half: number, long: number, alpha: number): void {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const [u, v] = [Math.cos(spin) * half, Math.sin(spin) * half];
    const [dx, dy] = [(-s * long * FLAME_TIP) / 2, (c * long * FLAME_TIP) / 2];
    this.flashes.push(x + dx, y + dy, z, c * u, s * u, -v, dx, dy, 0, 1, 1, 1, alpha, this.flashTex, FLAME_TIP, DKP_SRC_ALPHA, DKP_ONE);
    this.flashes.push(x + dx, y + dy, z, -c * v, -s * v, -u, dx, dy, 0, 1, 1, 1, alpha, this.flashTex, FLAME_TIP, DKP_SRC_ALPHA, DKP_ONE);
  }

  dispose(): void {
    for (const b of this.all) b.dispose();
  }
}
