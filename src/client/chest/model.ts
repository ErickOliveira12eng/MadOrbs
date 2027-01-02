// The skins' chest (rules.ts): an armoured crate with a reactor on its lid. The energy picked up in the runs fills the
// reactor's ring; shot open, its pieces come off one by one, the light inside getting out, until it blows apart. No model
// file: boxes with cut edges, cylinders and straps, their steel, stripes, numbers, cracks and holes painted on canvases
// here, and a small room of lamps for the metal to mirror.
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const CHEST = { w: 1.34, d: 0.94, h: 0.86 };
const BODY = 0.5;
const RIM_Z = 0.57;
const SEGMENTS = 16;

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // (kept in memory: the page may lose the graphics card's, and the picture is sent again from here)
  draw(c.getContext('2d', { willReadFrequently: true })!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
};
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** A room of lights for the steel to mirror: the menu's violet night, a lamp above, orange and cyan at the sides. */
export function roomLight(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10122c);
  const lamp = (color: number, power: number, pos: [number, number, number], size: [number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  lamp(0xffffff, 7, [-3, -2, 7], [4, 2.2]);
  lamp(0xffe2b0, 4, [4, -5, 4], [2.4, 2.4]);
  lamp(0x6ea8ff, 5, [-7, 1, 2.5], [1.6, 5]);
  lamp(0xff9a3c, 4, [7, 2, 1.8], [1.4, 4]);
  lamp(0x4a57c8, 1.6, [0, 8, 3], [12, 3]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: 0x23253f }));
  floor.position.z = -2.5;
  scene.add(floor);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(scene, 0.03, 0.1, 40).texture;
  pm.dispose();
  return tex;
}

/** A box with its edges cut (`b` wide), z up, resting on z = 0. */
export function cutBox(w: number, d: number, h: number, b: number, r = b, top = b): THREE.BufferGeometry {
  const x = w / 2 - top;
  const y = d / 2 - top;
  const k = Math.min(r, x, y);
  const s = new THREE.Shape();
  s.moveTo(-x + k, -y);
  s.lineTo(x - k, -y);
  s.quadraticCurveTo(x, -y, x, -y + k);
  s.lineTo(x, y - k);
  s.quadraticCurveTo(x, y, x - k, y);
  s.lineTo(-x + k, y);
  s.quadraticCurveTo(-x, y, -x, y - k);
  s.lineTo(-x, -y + k);
  s.quadraticCurveTo(-x, -y, -x + k, -y);
  const t = Math.min(top, h / 2 - 0.001);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * t, bevelEnabled: true, bevelThickness: t, bevelSize: top, bevelSegments: 2, curveSegments: 3 });
  g.translate(0, 0, t);
  const out = toCreasedNormals(g, 0.5);
  boxUV(out);
  return out;
}
/** The texture laid flat on each side, one repeat per unit. */
function boxUV(g: THREE.BufferGeometry): void {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const [u, v] = az >= ax && az >= ay ? [p.getX(i), p.getY(i)] : ax >= ay ? [p.getY(i), p.getZ(i)] : [p.getX(i), p.getZ(i)];
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** A band `width` wide over a lid `half` deep each side and `top` high, its upper edges rounded by `r`, `thick` off it. */
function strapOver(half: number, top: number, r: number, thick: number, width: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const [y, z] = [half + thick, top + thick];
  s.moveTo(-y, 0);
  s.lineTo(y, 0);
  s.lineTo(y, z - r);
  s.quadraticCurveTo(y, z, y - r, z);
  s.lineTo(-y + r, z);
  s.quadraticCurveTo(-y, z, -y, z - r);
  const g = new THREE.ExtrudeGeometry(s, { depth: width - 0.02, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1, curveSegments: 4 });
  // (drawn in y and z, pulled along x)
  g.translate(0, 0, -(width - 0.02) / 2);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
  const out = toCreasedNormals(g, 0.5);
  boxUV(out);
  return out;
}

/** The logo's aim (tools/brand/logo.svg: its O), `r` its radius: a thick ring and four marks grown out of it both ways. */
function aimRing(r: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hole = new THREE.Path();
  // (half a mark's width; the ring's inside; how far the marks go, out and in)
  const [m, inner, far, near] = [r * 0.115, r * 0.583, r * 1.2, r * 0.414];
  for (const [path, edge, tip, first] of [[s, r, far, 1], [hole, inner, near, -1]] as const) {
    const a = Math.asin(m / edge);
    for (let i = 0; i < 4; i++) {
      // (the outline goes round one way and the hole the other)
      const at = (i * first * Math.PI) / 2;
      const [x, y] = [Math.cos(at), Math.sin(at)];
      const [tx, ty] = [-y * m * first, x * m * first];
      if (i === 0) path.moveTo(x * tip - tx, y * tip - ty);
      else path.lineTo(x * tip - tx, y * tip - ty);
      path.lineTo(x * tip + tx, y * tip + ty);
      path.absarc(0, 0, edge, at + a * first, at + (Math.PI / 2 - a) * first, first < 0);
    }
    path.closePath();
  }
  s.holes.push(hole);
  const t = Math.min(depth * 0.4, r * 0.05);
  const g = new THREE.ExtrudeGeometry(s, { depth: depth - t, bevelEnabled: true, bevelThickness: t, bevelSize: t, bevelOffset: -t, bevelSegments: 2, curveSegments: 20 });
  const out = toCreasedNormals(g.rotateX(Math.PI / 2), 0.5);
  boxUV(out);
  return out;
}

let steelTex: THREE.CanvasTexture | null = null;
/** Worn steel: brushed, scratched, stained; grey, the paint is each material's colour. */
function steel(): THREE.CanvasTexture {
  if (steelTex) return steelTex;
  steelTex = canvas(512, 512, (g) => {
    g.fillStyle = '#c9ccd6';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${rand(0.02, 0.09)})` : `rgba(20,24,40,${rand(0.02, 0.1)})`;
      g.fillRect(rand(-100, 512), rand(0, 512), rand(60, 420), rand(0.5, 1.6));
    }
    for (let i = 0; i < 26; i++) {
      const r = rand(14, 70);
      const [x, y] = [rand(0, 512), rand(0, 512)];
      const s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, `rgba(30,32,52,${rand(0.05, 0.16)})`);
      s.addColorStop(1, 'rgba(30,32,52,0)');
      g.fillStyle = s;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const [x, y, a, l] = [rand(0, 512), rand(0, 512), rand(-0.7, 0.7), rand(10, 70)];
      g.lineWidth = rand(0.6, 1.8);
      for (const [o, c] of [[0, 'rgba(255,255,255,0.4)'], [1.3, 'rgba(15,17,30,0.35)']] as const) {
        g.strokeStyle = c;
        g.beginPath();
        g.moveTo(x, y + o);
        g.lineTo(x + Math.cos(a) * l, y + o + Math.sin(a) * l);
        g.stroke();
      }
    }
  });
  steelTex.wrapS = steelTex.wrapT = THREE.RepeatWrapping;
  return steelTex;
}

/** Yellow and black stripes, worn. */
const hazard = (): THREE.CanvasTexture =>
  canvas(512, 64, (g) => {
    g.fillStyle = '#ffb41f';
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#17161f';
    for (let x = -64; x < 576; x += 64) {
      g.beginPath();
      g.moveTo(x, 64);
      g.lineTo(x + 32, 64);
      g.lineTo(x + 72, 0);
      g.lineTo(x + 40, 0);
      g.fill();
    }
    for (let i = 0; i < 160; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.6 ? '60,62,80' : '210,214,230'},${rand(0.15, 0.7)})`;
      g.fillRect(rand(0, 512), rand(0, 64), rand(1, 14), rand(0.6, 2.2));
    }
  });

/** The chest's number, stencilled. */
const stencil = (text: string): THREE.CanvasTexture =>
  canvas(256, 128, (g) => {
    g.clearRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.font = '400 108px "Lilita One", "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 128, 70);
    g.globalCompositeOperation = 'destination-out';
    for (const x of [70, 186]) g.fillRect(x, 0, 6, 128);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(0,0,0,${rand(0.3, 0.9)})`;
      g.fillRect(rand(0, 256), rand(0, 128), rand(1, 9), rand(0.6, 2.4));
    }
  });

/** Jagged cracks running out of the middle: white, coloured by the light behind. */
const cracks = (): THREE.CanvasTexture =>
  canvas(512, 512, (g) => {
    g.lineCap = g.lineJoin = 'round';
    const branch = (x: number, y: number, a: number, len: number, w: number, deep: number): void => {
      const pts: [number, number][] = [[x, y]];
      for (let l = 0; l < len; ) {
        const s = rand(14, 34);
        a += rand(-0.75, 0.75);
        x += Math.cos(a) * s;
        y += Math.sin(a) * s;
        l += s;
        pts.push([x, y]);
        if (deep > 0 && Math.random() < 0.3) branch(x, y, a + rand(0.6, 1.2) * (Math.random() < 0.5 ? -1 : 1), len * 0.4, w * 0.6, deep - 1);
      }
      for (const [k, c, b] of [[3.4, 'rgba(255,255,255,0.16)', 14], [1, 'rgba(255,255,255,1)', 6]] as const) {
        g.strokeStyle = c;
        g.shadowColor = '#fff';
        g.shadowBlur = b;
        g.lineWidth = w * k;
        g.beginPath();
        g.moveTo(...pts[0]);
        for (const p of pts.slice(1)) g.lineTo(...p);
        g.stroke();
      }
    };
    for (let i = 0; i < 7; i++) branch(256, 256, (i / 7) * Math.PI * 2 + rand(-0.3, 0.3), rand(170, 250), rand(3, 5), 2);
  });

/** A bullet's hole: the dark of it, the bare metal bent around. */
const holeTexture = (): THREE.CanvasTexture =>
  canvas(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    r.addColorStop(0, 'rgba(4,4,10,1)');
    r.addColorStop(0.32, 'rgba(8,8,16,1)');
    r.addColorStop(0.42, 'rgba(236,240,255,0.95)');
    r.addColorStop(0.6, 'rgba(120,126,150,0.6)');
    r.addColorStop(1, 'rgba(20,20,36,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });

/** A round soft light. */
export const glowTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () =>
    (t ??= canvas(128, 128, (g) => {
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.25, 'rgba(255,255,255,0.5)');
      r.addColorStop(0.6, 'rgba(255,255,255,0.12)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
    }));
})();

/** A ray of light, strong at its foot (v = 0) and gone at its tip. */
export const rayTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () =>
    (t ??= canvas(64, 256, (g) => {
      const img = g.createImageData(64, 256);
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 64; x++) {
          const v = 1 - y / 255; // 0 at the foot (the bottom row)
          const side = Math.abs((x - 31.5) / 32);
          const a = Math.max(0, 1 - side * side) ** 2 * (1 - v) ** 1.6;
          img.data.set([255, 255, 255, 255 * a], (y * 64 + x) * 4);
        }
      // (the rows go down the picture: the foot at the bottom)
      const flipped = g.createImageData(64, 256);
      for (let y = 0; y < 256; y++) flipped.data.set(img.data.subarray(y * 256, (y + 1) * 256), y * 256);
      g.putImageData(flipped, 0, 0);
    }));
})();

/** A column of light: soft at its sides, rising out of nothing and gone at its top. */
export const beamTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () =>
    (t ??= canvas(128, 256, (g) => {
      const img = g.createImageData(128, 256);
      for (let y = 0; y < 256; y++)
        for (let x = 0; x < 128; x++) {
          const v = 1 - y / 255;
          const s = Math.abs((x - 63.5) / 64);
          const side = Math.max(0, Math.exp(-((s * 2.5) ** 2)) - 0.002);
          const core = Math.exp(-((s * 7) ** 2)) * 0.5;
          const up = Math.min(1, v / 0.09) ** 1.5 * (1 - v) ** 1.25;
          img.data.set([255, 255, 255, 255 * Math.min(1, (side * 0.75 + core) * up)], (y * 128 + x) * 4);
        }
      g.putImageData(img, 0, 0);
    }));
})();

/** A shock wave seen from above: a bright edge, soft behind it. */
export const waveTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return () =>
    (t ??= canvas(256, 256, (g) => {
      const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      r.addColorStop(0, 'rgba(255,255,255,0)');
      r.addColorStop(0.5, 'rgba(255,255,255,0.02)');
      r.addColorStop(0.8, 'rgba(255,255,255,0.14)');
      r.addColorStop(0.93, 'rgba(255,255,255,0.7)');
      r.addColorStop(0.965, 'rgba(255,255,255,1)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 256, 256);
    }));
})();

/** A Core (the Waves' currency: src/menu/icons.ts), as an Orb's drawing: its teal, deeper below, a lighter band and a shine. */
export const coreTexture = (() => {
  let t: THREE.CanvasTexture | null = null;
  return (): THREE.CanvasTexture =>
    (t ??= canvas(256, 128, (g) => {
      const v = g.createLinearGradient(0, 0, 0, 128);
      v.addColorStop(0, '#b6fff6');
      v.addColorStop(0.35, '#5ff0e0');
      v.addColorStop(1, '#1b8f86');
      g.fillStyle = v;
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.fillRect(0, 59, 256, 10);
      g.fillStyle = 'rgba(4,60,56,0.5)';
      g.fillRect(0, 54, 256, 4);
      g.fillRect(0, 70, 256, 4);
    }));
})();

export interface Piece {
  object: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  /** Half its size, about: how high it rests. */
  rest: number;
  bounces: number;
  age: number;
}

/** A part to be thrown: how it lies (`flat`, its thinnest side's axis), half its thickness (`rest`) and its length (`half`). */
export interface Part {
  object: THREE.Object3D;
  push: THREE.Vector3;
  rest: number;
  half: number;
  flat: THREE.Vector3;
  lid?: boolean;
}
/** A part that comes off when this much of the chest's life is gone. */
interface Loose extends Part {
  at: number;
  off: boolean;
}
const [AX, AY, AZ] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

export class Chest {
  readonly root = new THREE.Group();
  /** What shakes: everything but its shadow. */
  readonly body = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly base = new THREE.Group();
  /** The four walls and posts, for when it blows apart (hidden until then). */
  private readonly walls: Part[] = [];
  private readonly loose: Loose[] = [];
  private readonly segments: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly light = new THREE.Color(0x35d9ff);
  private readonly seam: THREE.MeshBasicMaterial;
  private readonly crackMats: THREE.MeshBasicMaterial[] = [];
  private readonly inner: THREE.MeshBasicMaterial;
  private readonly rays: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly crystal: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly holes: THREE.Mesh[] = [];
  private readonly holeMat = new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
  private readonly leds: THREE.MeshBasicMaterial[] = [];
  private readonly shadow: THREE.Mesh;
  /** The knock of the last shots: a spring. */
  private readonly knock = { x: 0, y: 0, tilt: 0, roll: 0, vx: 0, vy: 0, vt: 0, vr: 0 };
  /** How much light gets out (0 to 1.5). */
  leak = 0;
  /** How full the reactor is (0 to 1). */
  fill = 1;

  /** `number`: on its plate (0: the game's name instead, for its pictures). */
  constructor(number: number) {
    const paint = (color: number, metalness: number, roughness: number): THREE.MeshStandardMaterial =>
      new THREE.MeshStandardMaterial({ color, map: steel(), metalness, roughness, roughnessMap: steel() });
    const navy = paint(0x4a5596, 0.72, 0.62);
    const deep = paint(0x272c55, 0.6, 0.7);
    const bare = paint(0xc4ccea, 0.95, 0.5);
    const orange = paint(0xffa51c, 0.32, 0.62);
    const dark = paint(0x1b1d33, 0.7, 0.6);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      return o;
    };
    const { w, d } = CHEST;
    const front = -d / 2;
    const bolt = new THREE.CylinderGeometry(0.02, 0.024, 0.02, 10).rotateX(Math.PI / 2);
    const bolts = (to: THREE.Object3D, at: [number, number, number][], turn?: 'front' | 'side'): void => {
      const im = new THREE.InstancedMesh(bolt, bare, at.length);
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(turn === 'front' ? new THREE.Euler(Math.PI / 2, 0, 0) : turn === 'side' ? new THREE.Euler(0, Math.PI / 2, 0) : new THREE.Euler());
      at.forEach((p, i) => im.setMatrixAt(i, m.compose(new THREE.Vector3(...p), q, new THREE.Vector3(1, 1, 1))));
      to.add(im);
    };

    // ---- the box
    const box = mesh(cutBox(w - 0.06, d - 0.06, BODY, 0.03), navy, 0, 0, 0.05);
    this.base.add(box);
    for (const x of [-1, 1]) for (const y of [-1, 1]) this.base.add(mesh(cutBox(0.24, 0.2, 0.07, 0.02), dark, x * (w / 2 - 0.13), y * (d / 2 - 0.11), 0));
    // Its posts, painted orange
    const post = cutBox(0.17, 0.17, BODY + 0.02, 0.028);
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const p = new THREE.Group();
        p.position.set(x * (w / 2 - 0.075), y * (d / 2 - 0.075), 0.045);
        p.add(mesh(post, orange));
        bolts(p, [[0, y * 0.088, 0.09], [0, y * 0.088, 0.43]], 'front');
        bolts(p, [[x * 0.088, 0, 0.09], [x * 0.088, 0, 0.43]], 'side');
        this.base.add(p);
        this.walls.push({ object: p, push: new THREE.Vector3(x * 3.2, y * 2.8, rand(3.2, 5)), rest: 0.085, half: 0.26, flat: AX });
      }
    // The front: what's inside shows through a grille once its plate is shot off
    this.inner = new THREE.MeshBasicMaterial({ color: 0x35d9ff });
    this.base.add(mesh(new THREE.PlaneGeometry(0.86, 0.3).rotateX(Math.PI / 2), this.inner, 0, front + 0.024, 0.31));
    for (let i = -3; i <= 3; i++) this.base.add(mesh(cutBox(0.036, 0.03, 0.34, 0.008), dark, i * 0.125, front + 0.014, 0.14));
    const plate = new THREE.Group();
    plate.position.set(0, front, 0.31);
    plate.add(mesh(cutBox(0.98, 0.05, 0.37, 0.02), deep, 0, 0, -0.185));
    const trim = (z: number) => mesh(cutBox(0.98, 0.062, 0.03, 0.008), bare, 0, 0, z);
    plate.add(trim(0.155), trim(-0.185));
    const stripes = mesh(new THREE.PlaneGeometry(0.94, 0.07).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: hazard(), metalness: 0.25, roughness: 0.6 }), 0, -0.0265, -0.112);
    plate.add(stripes);
    // The emblem: the logo's golden aim, its white dot in the middle. With the letters beside it, it's the O: MAD O RBS
    // (on a dark disc of its own: gold on the yellow stripes would be lost)
    plate.add(mesh(new THREE.CylinderGeometry(0.158, 0.164, 0.014, 48), dark, 0, -0.03, 0.022));
    plate.add(mesh(aimRing(0.126, 0.03), paint(0xffb927, 0.12, 0.5), 0, -0.034, 0.022));
    plate.add(mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.03, 24), paint(0xffffff, 0.1, 0.5), 0, -0.048, 0.022));
    for (const [x, t] of [[-0.3, number ? 'MO' : 'MAD'], [0.3, number ? String(number).padStart(2, '0') : 'RBS']] as const) {
      const s = mesh(new THREE.PlaneGeometry(0.27, 0.135).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: stencil(t), transparent: true, depthWrite: false, color: 0xcfd6ff }), x, -0.0268, 0.035);
      plate.add(s);
    }
    bolts(plate, [[-0.45, -0.03, 0.115], [0.45, -0.03, 0.115], [-0.45, -0.03, -0.045], [0.45, -0.03, -0.045]], 'front');
    this.base.add(plate);
    this.loose.push({ at: 0.62, object: plate, push: new THREE.Vector3(0.95, -1.7, 2.2), rest: 0.03, half: 0.3, flat: AY, off: false });
    // Its sides, two panels
    for (const x of [-1, 1]) {
      this.base.add(mesh(cutBox(0.04, 0.58, 0.32, 0.015), deep, x * (w / 2 - 0.02), 0, 0.15));
      bolts(this.base, [[x * (w / 2 + 0.002), -0.24, 0.42], [x * (w / 2 + 0.002), 0.24, 0.42], [x * (w / 2 + 0.002), -0.24, 0.2], [x * (w / 2 + 0.002), 0.24, 0.2]], 'side');
    }

    // ---- the line of light between box and lid
    this.seam = new THREE.MeshBasicMaterial({ color: 0x35d9ff });
    this.base.add(mesh(cutBox(w - 0.035, d - 0.035, 0.05, 0.012, 0.03), this.seam, 0, 0, BODY + 0.035));

    // ---- the lid
    this.lid.position.z = RIM_Z;
    this.lid.add(mesh(cutBox(w + 0.05, d + 0.05, 0.07, 0.018, 0.04), bare));
    this.lid.add(mesh(cutBox(w - 0.02, d - 0.02, 0.36, 0.13, 0.05, 0.12), navy, 0, 0, -0.14 + 0.05));
    for (const x of [-1, 1]) {
      const strap = new THREE.Group();
      strap.position.x = x * 0.47;
      strap.add(mesh(strapOver(d / 2 - 0.01, 0.27, 0.12, 0.022, 0.15), orange));
      bolts(strap, [[0, -0.27, 0.296], [0, 0.27, 0.296], [0, 0, 0.296]]);
      this.lid.add(strap);
    }
    // Its latches, each with a lamp
    for (const [x, at] of [[-0.47, 0.22], [0.47, 0.42]] as const) {
      const l = new THREE.Group();
      l.position.set(x, front - 0.035, RIM_Z - 0.115);
      l.add(mesh(cutBox(0.17, 0.09, 0.21, 0.022), bare));
      l.add(mesh(cutBox(0.1, 0.03, 0.12, 0.012), dark, 0, -0.045, 0.045));
      const led = new THREE.MeshBasicMaterial({ color: 0x3cf08a });
      this.leds.push(led);
      l.add(mesh(new THREE.PlaneGeometry(0.05, 0.05).rotateX(Math.PI / 2), led, 0, -0.0615, 0.105));
      this.base.add(l);
      this.loose.push({ at, object: l, push: new THREE.Vector3(x * 3.4, -2.6, 2.8), rest: 0.05, half: 0.1, flat: AY, off: false });
    }
    // The reactor: a ring of lamps, one more lit for each sixteenth of the energy, a crystal under glass
    const top = 0.27;
    const well = new THREE.Group();
    well.position.z = top;
    well.add(mesh(new THREE.CylinderGeometry(0.3, 0.325, 0.07, 48).rotateX(Math.PI / 2), bare, 0, 0, 0.02));
    well.add(mesh(new THREE.CylinderGeometry(0.278, 0.278, 0.074, 48).rotateX(Math.PI / 2), dark, 0, 0, 0.0205));
    for (let i = 0; i < SEGMENTS; i++) {
      const span = (Math.PI * 2) / SEGMENTS;
      const g = new THREE.RingGeometry(0.2, 0.262, 6, 1, Math.PI / 2 - (i + 1) * span + 0.035, span - 0.07);
      const s = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x35d9ff }));
      s.position.z = 0.0595;
      this.segments.push(s);
      well.add(s);
    }
    well.add(mesh(new THREE.CylinderGeometry(0.175, 0.185, 0.03, 40).rotateX(Math.PI / 2), bare, 0, 0, 0.066));
    well.add(mesh(new THREE.CircleGeometry(0.15, 32), new THREE.MeshBasicMaterial({ color: 0x0a1230 }), 0, 0, 0.0825));
    const gem = new THREE.OctahedronGeometry(0.075, 0);
    gem.scale(0.8, 0.8, 1.3);
    this.crystal = new THREE.Mesh(gem, new THREE.MeshBasicMaterial({ color: 0x35d9ff }));
    this.crystal.position.z = 0.15;
    well.add(this.crystal);
    const glass = mesh(
      new THREE.SphereGeometry(0.155, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x9fd8ff, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false }),
      0, 0, 0.08,
    );
    glass.scale.z = 0.95;
    well.add(glass);
    this.lid.add(well);
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, color: 0x35d9ff }));
    this.halo.position.z = top + 0.17;
    this.halo.renderOrder = 22;
    this.lid.add(this.halo);

    // ---- the cracks, on the lid and on the front
    const crack = cracks();
    const crackOn = (g: THREE.PlaneGeometry, x: number, y: number, z: number, to: THREE.Object3D): void => {
      const m = new THREE.MeshBasicMaterial({ map: crack, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 });
      this.crackMats.push(m);
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.renderOrder = 12;
      to.add(o);
    };
    crackOn(new THREE.PlaneGeometry(1.08, 0.68), 0, 0, 0.2715, this.lid);
    crackOn(new THREE.PlaneGeometry(0.95, 0.36).rotateX(Math.PI / 2) as THREE.PlaneGeometry, 0, -0.03, 0, plate);

    // ---- the light getting out of the seam, all around
    const ray = new THREE.PlaneGeometry(0.3, 1);
    ray.translate(0, 0.5, 0);
    for (let i = 0; i < 22; i++) {
      const m = new THREE.MeshBasicMaterial({ map: rayTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const o = new THREE.Mesh(ray, m);
      o.renderOrder = 23;
      const a = (i / 22) * Math.PI * 2;
      // (from the box's edge outwards, a little up)
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const k = Math.min(w / 2 / Math.max(1e-3, Math.abs(cx)), d / 2 / Math.max(1e-3, Math.abs(cy)));
      o.position.set(cx * k * 0.96, cy * k * 0.96, RIM_Z);
      o.userData = { a, seed: Math.random() * 10, up: rand(0.15, 0.75) };
      this.rays.push(o);
      this.body.add(o);
    }

    // The walls that fly apart: a plate for each side, dark inside
    const wall = (g: THREE.BufferGeometry, x: number, y: number, push: THREE.Vector3, flat: THREE.Vector3) => {
      const o = mesh(g, navy, x, y, 0.05);
      o.visible = false;
      this.base.add(o);
      // (its middle, not its foot, is what flies)
      g.translate(0, 0, -BODY / 2);
      o.position.z += BODY / 2;
      this.walls.push({ object: o, push, rest: 0.025, half: 0.3, flat });
    };
    wall(cutBox(w - 0.1, 0.05, BODY, 0.015), 0, d / 2 - 0.04, new THREE.Vector3(0.6, 3.4, 3.6), AY);
    wall(cutBox(w - 0.1, 0.05, BODY * 0.8, 0.015), 0, front + 0.04, new THREE.Vector3(-2.7, -2.5, 2.9), AY);
    wall(cutBox(0.05, d - 0.1, BODY, 0.015), -w / 2 + 0.04, 0, new THREE.Vector3(-3.6, 0.6, 3.2), AX);
    wall(cutBox(0.05, d - 0.1, BODY, 0.015), w / 2 - 0.04, 0, new THREE.Vector3(3.6, 0.4, 3.4), AX);

    const s = canvas(128, 128, (g) => {
      g.filter = 'blur(9px)';
      g.fillStyle = 'rgba(0,0,0,0.9)';
      g.fillRect(24, 30, 80, 68);
    });
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.66), new THREE.MeshBasicMaterial({ map: s, transparent: true, depthWrite: false, opacity: 0.85 }));
    this.shadow.position.set(0.06, -0.05, 0.012);
    this.shadow.renderOrder = -5;
    this.body.add(this.base, this.lid);
    this.root.add(this.shadow, this.body);
  }

  /** The colour of what's inside: the energy's cyan, then the prize's. */
  setLight(color: THREE.Color): void {
    this.light.copy(color);
  }

  /** A shot landed there (the world's axes): a hole, a knock, a crack more. */
  hit(at: THREE.Vector3, power = 1): void {
    const k = this.knock;
    k.vx += rand(-0.6, 0.6) * power;
    k.vy += rand(0.5, 1.1) * power;
    k.vt += rand(0.8, 1.7) * power;
    k.vr += rand(-1.6, 1.6) * power;
    // (a hole in the front plate or in the lid's edge; in the grille behind the plate, none)
    const plate = this.loose[0];
    const low = at.z < 0.5;
    if ((low && plate.off) || (low && Math.abs(at.x) > 0.47)) return;
    const host = low ? plate.object : this.lid;
    const h = this.holes.length < 44 ? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.holeMat) : this.holes.shift()!;
    h.scale.setScalar(rand(0.07, 0.105));
    this.holes.push(h);
    host.add(h);
    const p = host.worldToLocal(at.clone());
    h.rotation.set(0, 0, 0);
    h.rotation.set(Math.PI / 2, 0, 0);
    if (low) p.y = -0.034;
    else {
      p.y = -CHEST.d / 2 + 0.006;
      p.z = Math.min(0.13, Math.max(0.085, p.z));
    }
    h.position.copy(p);
    h.renderOrder = 11;
  }

  /** The parts whose time to come off has come, off (`gone`: how much of its life is). */
  shed(gone: number): Part[] {
    const out: Part[] = [];
    for (const l of this.loose)
      if (!l.off && gone >= l.at) {
        l.off = true;
        out.push(l);
      }
    return out;
  }

  /** Blown apart: every piece, to be thrown. */
  burst(): Part[] {
    const out = this.shed(2);
    this.halo.visible = false;
    for (const m of this.crackMats) m.opacity = 0;
    for (const w of this.walls) {
      w.object.visible = true;
      out.push(w);
    }
    // (the lid past the camera, over our right shoulder)
    out.push({ object: this.lid, push: new THREE.Vector3(1.9, -6.2, 8.6), rest: 0.12, half: 0.5, flat: AZ, lid: true });
    return out;
  }
  /** After the burst: nothing left of it. */
  gone(): void {
    this.body.visible = false;
    this.shadow.visible = false;
  }

  /** `t`: the clock; `shake`: how hard it trembles; `lift`: off the floor. */
  frame(t: number, dt: number, shake: number, lift: number): void {
    const k = this.knock;
    for (const [p, v, stiff] of [['x', 'vx', 190], ['y', 'vy', 190], ['tilt', 'vt', 150], ['roll', 'vr', 150]] as const) {
      k[v] += (-stiff * k[p] - 13 * k[v]) * dt;
      k[p] += k[v] * dt;
    }
    const j = (a: number, b: number) => (Math.sin(t * a) + Math.sin(t * b + 1.7)) * 0.5 * shake;
    this.body.position.set(k.x * 0.5 + j(71, 53) * 0.028, k.y * 0.5 + j(61, 83) * 0.022, lift + Math.abs(j(67, 47)) * 0.03);
    this.body.rotation.set(-k.tilt * 0.35 + j(59, 73) * 0.05, k.roll * 0.22 + j(79, 43) * 0.055, j(37, 29) * 0.05);
    this.lid.position.z = RIM_Z + Math.max(0, this.leak - 0.5) * 0.05 + Math.abs(j(89, 97)) * 0.035;
    this.lid.rotation.y = j(97, 71) * 0.03;
    const s = 1 - Math.min(0.5, lift);
    this.shadow.scale.setScalar(s);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - Math.min(0.7, lift * 1.4));

    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
    const full = this.fill >= 1;
    // The reactor's lamps
    const lit = this.fill * SEGMENTS;
    this.segments.forEach((seg, i) => {
      const on = i < Math.floor(lit) ? 1 : i < lit ? lit - i : 0;
      const wave = full ? 0.72 + 0.28 * Math.sin(t * 5 - (i / SEGMENTS) * Math.PI * 4) : 0.9;
      seg.material.color.copy(this.light).multiplyScalar(on * wave).lerp(DIM, 1 - on);
      if (on) seg.material.color.lerp(WHITE, 0.12);
    });
    this.crystal.material.color.copy(this.light).lerp(WHITE, 0.25).multiplyScalar(0.35 + 0.65 * Math.min(1, this.fill + 0.1));
    this.crystal.rotation.z = t * (full ? 3.4 : 1.2);
    this.crystal.position.z = 0.15 + Math.sin(t * 2.4) * 0.012;
    this.halo.material.color.copy(this.light);
    this.halo.material.opacity = (full ? 0.3 + 0.14 * pulse : 0.1 + 0.16 * this.fill) + this.leak * 0.12;
    this.halo.scale.setScalar(1 + this.leak * 0.35);
    // The light getting out
    this.seam.color.copy(this.light).multiplyScalar(full ? 0.55 + 0.3 * pulse + this.leak : 0.16 + 0.2 * this.fill).lerp(WHITE, Math.min(0.75, this.leak * 0.5));
    this.inner.color.copy(this.light).lerp(WHITE, Math.min(0.6, Math.max(0, this.leak - 0.6) * 0.55));
    for (const m of this.crackMats) {
      m.color.copy(this.light).lerp(WHITE, 0.3);
      m.opacity = Math.min(1, Math.max(0, this.leak * 1.5 - 0.12)) * (0.75 + 0.25 * Math.sin(t * 31));
    }
    for (const l of this.leds) l.color.set(this.leak > 0.05 ? (Math.sin(t * 22) > 0 ? 0xff3b30 : 0x3a0a08) : full ? 0x3cf08a : 0x5a3a12);
    for (const r of this.rays) {
      const { a, seed, up } = r.userData as { a: number; seed: number; up: number };
      const life = 0.5 + 0.5 * Math.sin(t * (2.1 + (seed % 1.7)) + seed * 7);
      const out = Math.max(0, this.leak - 0.22);
      r.visible = out > 0.01;
      if (!r.visible) continue;
      r.material.color.copy(this.light).lerp(WHITE, 0.2);
      r.material.opacity = Math.min(0.85, out * (0.25 + 0.75 * life));
      const len = (0.5 + 1.5 * out) * (0.55 + 0.75 * life);
      r.scale.set(0.5 + out * 0.8, len, 1);
      // (its foot at the seam, pointing out and up, turned to be seen from the front)
      const turn = a + Math.sin(t * 0.9 + seed) * 0.14;
      const dir = new THREE.Vector3(Math.cos(turn), Math.sin(turn), up).normalize();
      const eye = new THREE.Vector3(0, -0.8, 0.62);
      const side = new THREE.Vector3().crossVectors(dir, eye).normalize();
      const nor = new THREE.Vector3().crossVectors(side, dir);
      r.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, dir, nor));
    }
  }
}
const WHITE = new THREE.Color(0xffffff);
const DIM = new THREE.Color(0x101a36);
