// The aim line (crosshair.ts, on by default): thin dashes from our Orb to the crosshair, over a faint dark line so it shows on
// the light floors. Drawn with the 3D view, over everything in it, by one shader: as a line of the HUD's page (until
// 02/01/2027) the browser laid it out and painted it again every frame. Its measures are the HUD's (a stage 900 px tall).
import * as THREE from 'three';
import { STAGE_H } from '../view';

const VERT = /* glsl */ `
uniform vec4 uLine; // its two ends, in the HUD's pixels
uniform vec2 uView; // the view's size in them
varying vec2 vAt; // how far along it and to its side
void main() {
  vec2 d = uLine.zw - uLine.xy;
  float len = length(d);
  vec2 u = d / max(len, 0.001);
  vAt = vec2(position.x > 0.0 ? len + 4.0 : -4.0, position.y * 4.0);
  vec2 p = (uLine.xy + u * vAt.x + vec2(-u.y, u.x) * vAt.y) / uView;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}
`;

// Dashes of 12 with 8 between them, round at their ends: 2 wide in the crosshair's colour over 4 wide in black
const FRAG = /* glsl */ `
uniform vec4 uLine;
uniform vec4 uColor;
uniform float uSharp; // the picture's pixels in one of the HUD's
varying vec2 vAt;
void main() {
  float len = length(uLine.zw - uLine.xy);
  float from = 20.0 * max(0.0, floor((vAt.x + 4.0) / 20.0));
  if (from > len) discard;
  float d = length(vec2(max(0.0, max(from - vAt.x, vAt.x - min(from + 12.0, len))), vAt.y));
  float top = 0.62 * clamp(0.5 + (1.0 - d) * uSharp, 0.0, 1.0);
  float under = 0.28 * clamp(0.5 + (2.0 - d) * uSharp, 0.0, 1.0) * (1.0 - top);
  if (top + under <= 0.0) discard;
  gl_FragColor = vec4(uColor.rgb * top / (top + under), (top + under) * uColor.a);
}
`;

export class AimLine {
  private readonly uniforms = {
    uLine: { value: new THREE.Vector4() },
    uView: { value: new THREE.Vector2(1, 1) },
    uColor: { value: new THREE.Vector4(1, 1, 1, 1) },
    uSharp: { value: 1 },
  };
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(scene: THREE.Object3D) {
    const material = new THREE.ShaderMaterial({ name: 'aimLine', vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    this.mesh.name = 'aimLine';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 1000;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** From `line`'s first end to the second, in the canvas's CSS pixels; null: none. `ratio`: the picture's pixels in one of them. */
  show(line: { x1: number; y1: number; x2: number; y2: number } | null, view: { x: number; y: number; w: number; h: number }, ratio: number, color: string, alpha: number): void {
    this.mesh.visible = !!line && alpha > 0.01;
    if (!line || !this.mesh.visible) return;
    const k = view.h / STAGE_H;
    const u = this.uniforms;
    u.uLine.value.set((line.x1 - view.x) / k, (line.y1 - view.y) / k, (line.x2 - view.x) / k, (line.y2 - view.y) / k);
    u.uView.value.set(view.w / k, STAGE_H);
    u.uSharp.value = k * ratio;
    const c = parseInt(color.slice(1), 16);
    u.uColor.value.set((c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, alpha);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.removeFromParent();
  }
}
