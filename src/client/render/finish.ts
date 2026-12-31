// The finishes (src/sim/finishes.ts) as a material: gold and chrome mirror a small room of lights, the neon is lit from
// inside. All three are a matcap (what a ball of that material shows from any side, one small picture computed here) times
// the skin's drawing in the finish's tones (src/client/skins.ts), so the Orb rolls under still reflections, costs no more
// than a plain one and needs no lights or files.
import * as THREE from 'three';
import type { Finish } from '../../sim/finishes';
import '../engine/renderer'; // colour management off, like the game

const SIZE = 192;

type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// The room as the Orb sees it (z up), and the viewer in it: the start screen's three-quarter view
const EYE = unit([0, -1.9, 1.25]);
const RIGHT: V3 = [1, 0, 0];
const UP = cross(EYE, RIGHT);
/** The room's square lamps: where each hangs, half its side, and how bright. */
const LAMPS = [
  { at: [-4, -5, 7] as V3, half: 1.5, light: 9 },
  { at: [6, -2, 5] as V3, half: 0.8, light: 6 },
  { at: [1, 7, 4] as V3, half: 1.2, light: 5 },
].map((l) => {
  const out = unit(l.at);
  const side = unit(cross([0, 0, 1], out));
  return { ...l, out, side, top: cross(out, side) };
});
/** Where the sun is. */
const SUN = unit([-1, -2, 3]);

/** How the two metals mirror the room: the edges' blur (radians, about), the floor's light from the horizon down, the sun. */
const POLISH = {
  gold: { blur: 0.13, floor: [0.34, 0.62], sun: 1.1, sunSize: 0.34 },
  chrome: { blur: 0.03, floor: [0.13, 0.6], sun: 2.5, sunSize: 0.1 },
} as const;

/** What a mirror pointing along `r` reflects: a pale ceiling with the lamps on it, a horizon, a floor dark there and lighter below. */
function room(r: V3, { blur, floor }: (typeof POLISH)['gold' | 'chrome']): number {
  const sky = 0.66 + Math.max(0, r[2]) * 0.4;
  let light = floor[0] + (floor[1] - floor[0]) * smooth(0, 0.85, -r[2]);
  light += (sky - light) * smooth(-blur, blur, r[2]);
  for (const l of LAMPS) {
    const ahead = dot(r, l.out);
    if (ahead <= 0.05) continue;
    const far = Math.hypot(...l.at);
    // (a square with round corners)
    const [x, y] = [l.side, l.top].map((axis) => Math.abs(dot(r, axis)) * (far / ahead));
    const off = Math.hypot(Math.max(0, x - l.half * 0.4), Math.max(0, y - l.half * 0.4)) - l.half * 0.6;
    const soft = blur * far;
    light += l.light * (1 - smooth(-soft, soft, off));
  }
  return light;
}

/** How much light the finish gives back where the surface faces `n` (the viewer's axes: right, up, towards them). */
function shine(finish: Finish, n: V3): number {
  if (finish === 'neon') {
    // Lit from inside: even, a little darker at the rim, the dark base with a soft light from the top left
    const lit = Math.exp(-((n[0] + 0.4) ** 2 + (n[1] - 0.45) ** 2) / 0.22);
    return 0.72 + 0.3 * smooth(0, 0.45, n[2]) + 0.9 * lit;
  }
  const out: V3 = [0, 1, 2].map((i) => RIGHT[i] * n[0] + UP[i] * n[1] + EYE[i] * n[2]) as unknown as V3;
  const k = 2 * dot(out, EYE);
  const r: V3 = [out[0] * k - EYE[0], out[1] * k - EYE[1], out[2] * k - EYE[2]];
  const polish = POLISH[finish];
  return room(r, polish) + polish.sun * Math.exp(-((Math.acos(Math.min(1, dot(r, SUN))) / polish.sunSize) ** 2));
}

const matcaps = new Map<Finish, THREE.DataTexture>();

/** The finish's matcap (made the first time it is asked for; half floats: its lights go past white, so they burn out). */
function matcap(finish: Finish): THREE.DataTexture {
  let tex = matcaps.get(finish);
  if (tex) return tex;
  const data = new Uint16Array(SIZE * SIZE * 4);
  const one = THREE.DataUtils.toHalfFloat(1);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      let x = ((i + 0.5) / SIZE) * 2 - 1;
      let y = ((j + 0.5) / SIZE) * 2 - 1;
      // (past the ball's edge: the edge's own light, for the texels between)
      const far = Math.hypot(x, y);
      if (far > 0.995) {
        x *= 0.995 / far;
        y *= 0.995 / far;
      }
      const v = THREE.DataUtils.toHalfFloat(Math.min(12, shine(finish, [x, y, Math.sqrt(1 - x * x - y * y)])));
      data.set([v, v, v, one], (j * SIZE + i) * 4);
    }
  }
  tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  matcaps.set(finish, tex);
  return tex;
}

/** Puts a finish on an Orb's material: the skin's drawing (in the finish's tones) under its shine. */
export function setFinish(material: THREE.MeshMatcapMaterial, finish: Finish, map: THREE.Texture): void {
  if (material.map !== map) {
    if (!material.map) material.needsUpdate = true;
    material.map = map;
  }
  const cap = matcap(finish);
  if (material.matcap !== cap) {
    if (!material.matcap) material.needsUpdate = true;
    material.matcap = cap;
  }
}

let floorLight: THREE.MeshBasicMaterial | null = null;

/** The light a neon Orb throws on the floor around it (a quad centred on it): cyan near it, pink farther out. */
export function neonFloorLight(): THREE.MeshBasicMaterial {
  if (floorLight) return floorLight;
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const far = Math.min(1, Math.hypot((i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) * 2);
      const light = (1 - far) ** 1.6 * 150;
      const pink = smooth(0.25, 0.75, far);
      data.set([light * pink, light * (1 - 0.8 * pink), light * (1 - 0.15 * pink), 255], (j * n + i) * 4);
    }
  }
  const map = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  map.colorSpace = THREE.NoColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  floorLight = new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  return floorLight;
}
