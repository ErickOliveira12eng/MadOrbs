// What a fight brings in, drawn once under the loading screen (Erick, 02/01/2027, in the browser: "na onda 40 já começou a dar uns
// drops de FPS"). The video card builds a program the first time it is handed a kind of material, and gets a shape or a picture
// the first time it is drawn: each was a stutter in the middle of a wave (the first case ejected, the first knife, the first mine).
// `node tools/debug/latebuilds.mjs` lists what is still built once the fight is on.
import * as THREE from 'three';
import { heldSamples } from './render/baboRenderer';
import { gearSamples } from './render/gear';
import { gunSamples } from './render/guns';
import { propSamples } from './render/props';

/** The plain materials of the waves' marks, rings, bars and cards (wavesRenderer.ts, hordeArmsRenderer.ts, cardProps.ts): a program each. */
function plainSamples(): THREE.Object3D[] {
  const dot = new THREE.BufferGeometry();
  const corners = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const name of ['position', 'normal', 'color']) dot.setAttribute(name, new THREE.Float32BufferAttribute(corners, 3));
  dot.setAttribute('uv', new THREE.Float32BufferAttribute(corners.slice(0, 6), 2));
  const map = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  map.needsUpdate = true;
  const clear = { transparent: true, forceSinglePass: true } as const;
  const both = { side: THREE.DoubleSide } as const;
  return [
    ...[{}, both, clear, { ...clear, ...both }, { ...clear, side: THREE.BackSide }, { ...clear, ...both, vertexColors: true }, { ...clear, map }, { ...clear, ...both, map }].map((m) => new THREE.Mesh(dot, new THREE.MeshBasicMaterial(m))),
    ...[{}, { map }].map((m) => new THREE.Mesh(dot, new THREE.MeshLambertMaterial(m))),
    new THREE.Sprite(new THREE.SpriteMaterial({ map })),
  ];
}

/**
 * Draws what is in `scene` and a sample of everything else, hidden things too. The samples come back: while they are kept, so are
 * the programs (three.js throws one away with the last material that used it).
 */
export function rehearse(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): THREE.Object3D {
  const stage = new THREE.Group();
  stage.add(...plainSamples(), ...heldSamples(), ...gunSamples(), ...propSamples(), ...gearSamples());
  stage.traverse((o) => void (o.frustumCulled = false));
  scene.add(stage);
  const hidden: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
    o.visible = true;
  });
  // (all asked for first: the browser builds them side by side; and really drawn, which is when some cards finish them)
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  for (const o of hidden) o.visible = false;
  stage.removeFromParent();
  return stage;
}
