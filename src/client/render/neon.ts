// The neon finish (src/sim/finishes.ts): the skin's drawing as a neon sign. The first one was two bright colours on a dark
// Orb, and painting them by hand gave almost the same (Erick, 31/12/2026: "devia ter algo que ele não consegue fazer
// isso"), so it does what a paint can't: the drawing's edges are tubes of light, white inside; their light spills over the
// dark Orb and past it; and it runs: every few seconds a flash crosses the Orb and leaves the cyan pink and the pink cyan.
import * as THREE from 'three';
import type { SkinMix } from './skinUpscale';

type Rgb = readonly [number, number, number];
const CYAN: Rgb = [0, 240, 255];
const PINK: Rgb = [255, 43, 214];
/** The Orb with no light on it. */
const DARK: Rgb = [10, 15, 40];

/** How far a tube's own light and its glow reach over the Orb, in degrees. */
const TUBE = 6;
const GLOW = 18;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Softens a closed line of values, `half` of them to each side (a box, twice). */
function soften(line: Float32Array, half: number): void {
  const n = line.length;
  const wide = Math.min(half, n / 2);
  const sum = new Float64Array(n + 1);
  const out = new Float32Array(n);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + line[i];
    // (the line's sum up to `t`, wherever it falls, round and round)
    const upTo = (t: number): number => {
      const turns = Math.floor(t / n);
      const at = t - turns * n;
      const i = Math.min(n - 1, Math.floor(at));
      return turns * sum[n] + sum[i] + (at - i) * line[i];
    };
    for (let i = 0; i < n; i++) out[i] = (upTo(i + 0.5 + wide) - upTo(i + 0.5 - wide)) / (2 * wide);
    line.set(out);
  }
}

/** A map of the Orb (w round it, h from pole to pole) spread `degrees` each way over the ball itself. */
function spread(map: Float32Array, w: number, h: number, degrees: number): Float32Array {
  const out = map.slice();
  // Up and down: a column and the one behind it, one ring through both poles
  const ring = new Float32Array(2 * h);
  for (let x = 0; x < w / 2; x++) {
    for (let y = 0; y < h; y++) {
      ring[y] = out[y * w + x];
      ring[2 * h - 1 - y] = out[y * w + x + w / 2];
    }
    soften(ring, ((degrees / 2) * h) / 180);
    for (let y = 0; y < h; y++) {
      out[y * w + x] = ring[y];
      out[y * w + x + w / 2] = ring[2 * h - 1 - y];
    }
  }
  // Round it: a row near a pole is a small ring
  for (let y = 0; y < h; y++) soften(out.subarray(y * w, (y + 1) * w), ((degrees / 2) * w) / 360 / Math.sin((Math.PI * (y + 0.5)) / h));
  return out;
}

/** The skin's drawing lit up (RGBA bytes); `tones`: which of its three colours is cyan (c), pink (p) or unlit (skins.ts). */
export function neonMix({ mix, width: w, height: h }: SkinMix, tones: string): Uint8Array {
  const lit = ['c', 'p'].map((tone) => {
    const map = new Float32Array(w * h);
    for (let c = 0; c < 3; c++) if (tones[c] === tone) for (let i = 0; i < map.length; i++) map[i] += mix[i * 4 + c] / 255;
    return map;
  });
  // (a skin with no drawing, all lit: three rings of light round it)
  if (lit[0].every((v) => v > 0.99)) {
    for (let y = 0; y < h; y++) {
      const up = 90 - (180 * (y + 0.5)) / h;
      lit[0].fill(Math.abs(up) < 5 ? 1 : 0, y * w, (y + 1) * w);
      lit[1].fill(Math.abs(Math.abs(up) - 42) < 4 ? 1 : 0, y * w, (y + 1) * w);
    }
  }
  const near = lit.map((map) => spread(map, w, h, TUBE));
  const far = lit.map((map) => spread(map, w, h, GLOW));
  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    // (a drawing full of light burns and spills less, or from above it would come out all white)
    const full = smooth(0.35, 0.65, far[0][i] + far[1][i]);
    const burn = 0.72 * (1 - 0.7 * full);
    const spill = Math.max(0, 1 - lit[0][i] - lit[1][i]) * (1 - 0.7 * full);
    let white = 0;
    const light = [0, 0];
    for (let k = 0; k < 2; k++) {
      // Lit all over, dimmer away from its edge; along the edge the tube, burnt white; and what spills on the dark parts
      const tube = lit[k][i] ** 2 * (1 - smooth(0.68, 0.98, near[k][i]));
      white = Math.max(white, tube);
      light[k] = lit[k][i] * (0.62 + 0.38 * tube) + spill * (0.95 * near[k][i] ** 1.5 + 0.42 * far[k][i]);
    }
    for (let c = 0; c < 3; c++) {
      const v = DARK[c] + CYAN[c] * light[0] + PINK[c] * light[1];
      out[i * 4 + c] = Math.min(255, v + (255 - Math.min(255, v)) * burn * white);
    }
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** The light's run: how long until the colours are back where they were (s), and the time of a still picture. */
const LAP = 5.2;
const STILL = LAP / 4;

/** The clock every neon on screen shares (seconds). */
const clock = { value: STILL };
/** Moves the light on; `null`: a still picture's, each colour in its place. */
export const setNeonTime = (seconds: number | null): void => void (clock.value = seconds === null ? STILL : seconds % LAP);

/**
 * The run, in GLSL: `where` along the Orb (0 its middle, in laps), `edge` how gradual the change, `flash` how bright its
 * front. Cyan and pink trade places by swapping red and green.
 */
const run = (where: string, amount: string, edge: number, flash: number): string => /* glsl */ `
  float neonWave = sin(6.2831853 * (${where} - neonTime / ${LAP.toFixed(2)}));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.grb, smoothstep(-${edge.toFixed(2)}, ${edge.toFixed(2)}, neonWave) * ${amount});
  float neonLit = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
  diffuseColor.rgb += exp(-neonWave * neonWave * 28.0) * neonLit * neonLit * ${flash.toFixed(2)} * ${amount};
`;

/** An Orb's material where the light runs while `on` is 1 (0: any other finish). */
export function runsLight(material: THREE.Material, on: { value: number }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.neonTime = clock;
    shader.uniforms.neonOn = on;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vNeon;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vNeon = position;');
    // (along a slanted line through the Orb, whose radius is 0.25: from one side to the other in 0.4 of a lap)
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float neonTime;\nuniform float neonOn;\nvarying vec3 vNeon;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${run('dot(vNeon, vec3(0.34, 0.45, 0.57))', 'neonOn', 0.2, 0.75)}`);
  };
}

/** A round light, as strong as `light` says from its middle (0) to its rim (1), cyan turning pink over `pinkOver`; `seeThrough`: over a page. */
function roundLight(light: (far: number) => number, pinkOver: [number, number], seeThrough: boolean): THREE.MeshBasicMaterial {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const far = Math.min(1, Math.hypot((i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) * 2);
      const v = light(far);
      const pink = smooth(...pinkOver, far);
      const k = seeThrough ? 1 : v;
      data.set([255 * k * pink, 255 * k * (1 - 0.8 * pink), 255 * k * (1 - 0.15 * pink), seeThrough ? 255 * v : 255], (j * n + i) * 4);
    }
  }
  const map = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  map.colorSpace = THREE.NoColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, blending: seeThrough ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.neonTime = clock;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float neonTime;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>\n${run('0.0', '1.0', 0.7, 0.15)}`);
  };
  return material;
}

let floor: THREE.MeshBasicMaterial | null = null;
/** The light a neon Orb throws on the floor around it (a quad centred on it). */
export const neonFloorLight = (): THREE.MeshBasicMaterial => (floor ??= roundLight((far) => (1 - far) ** 1.6 * 0.52, [0.25, 0.75], false));

/** The light around a neon Orb in a picture (a quad behind it, `reach` times as wide as it). */
export const neonHalo = (reach: number): THREE.MeshBasicMaterial =>
  roundLight((far) => (1 - smooth(1 / reach - 0.04, 1, far)) ** 1.7 * 0.7, [1 / reach, 1], true);
