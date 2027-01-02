// The neon finish (src/sim/finishes.ts): the skin's drawing as a neon sign. The first one was two bright colours on a dark
// Orb, and painting them by hand gave almost the same (Erick, 31/12/2026: "devia ter algo que ele não consegue fazer
// isso"), so it does what a paint can't: the drawing's edges are tubes of light, white inside; their light spills over the
// dark Orb and past it; and it runs: every few seconds a flash crosses the Orb and leaves the cyan pink and the pink cyan.
import * as THREE from 'three';
import { CYAN, PINK, smooth } from './neonMix';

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
