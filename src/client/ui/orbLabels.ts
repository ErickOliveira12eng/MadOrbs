// What floats over the Orbs in a fight: the life bars of the ones hurt (and our own), the elites' marks, the damage numbers and, under them
// all, the dark waves' Darkness. Drawn over the 3D view in one call, in the HUD's pixels (a stage STAGE_H tall), with the
// looks they had as elements of its page: until 02/01/2027 they were, some seventy of them moving at once in a wave of the
// forties, and the browser sorted and painted all its layers again every frame for them.
// Every picture (the digits and their shadows, the marks, the bars' ends) is drawn once, when a match starts or the window
// changes its size: nothing is sent to the video card in a fight but where each piece goes.
import * as THREE from 'three';
import { STAGE_H } from '../view';

/** A damage number's kind, each with its look: a hit, a crit, the poison's, the fire's, and the two words. */
export type DamageKind = 'hit' | 'crit' | 'poison' | 'burn' | 'dodge' | 'immune';
type RGBA = readonly [r: number, g: number, b: number, a: number];

const rgba = (r: number, g: number, b: number, a = 1): RGBA => [r / 255, g / 255, b / 255, a];
const WHITE = rgba(255, 255, 255);

/** One font with its shadows, the one on top first: how far down, how blurred, the colour. */
interface Face {
  size: number;
  /** The HUD's variable with its family, and the weight. */
  family: '--h-display' | '--h-ui';
  weight: number;
  spacing: number;
  shadows: readonly (readonly [down: number, blur: number, color: string])[];
}
const DARK_SHADOWS = [[2, 0, 'rgba(0, 0, 0, 0.55)'], [0, 6, 'rgba(0, 0, 0, 0.6)']] as const;
const HIT: Face = { size: 19, family: '--h-display', weight: 400, spacing: 0.5, shadows: DARK_SHADOWS };
const CRIT: Face = { ...HIT, size: 27, shadows: [[2, 0, 'rgba(90, 50, 0, 0.75)'], [0, 10, 'rgba(255, 190, 60, 0.75)']] };
const LOOKS: Record<DamageKind, { face: Face; color: RGBA; word?: true }> = {
  hit: { face: HIT, color: WHITE },
  crit: { face: CRIT, color: rgba(255, 210, 74) },
  // (purple, like its ripples: green looked like life)
  poison: { face: HIT, color: rgba(201, 155, 255) },
  burn: { face: HIT, color: rgba(255, 154, 60) },
  dodge: { face: { size: 15, family: '--h-ui', weight: 900, spacing: 1, shadows: DARK_SHADOWS }, color: rgba(143, 233, 255), word: true },
  immune: { face: { size: 14, family: '--h-ui', weight: 900, spacing: 1, shadows: DARK_SHADOWS }, color: rgba(201, 207, 230), word: true },
};
/** What a number can be made of (the rest, a language's own thousands separator, is drawn the first time it shows). */
const DIGITS = '0123456789.,!';

/** The bars: an Orb's, and a big one's. */
const BARS = { orb: { w: 46, h: 6, r: 3 }, big: { w: 84, h: 8, r: 4 } } as const;
const BAR_BACK = rgba(8, 10, 24, 0.8);
const BAR_TRAIL = rgba(255, 255, 255, 0.85);
const BAR_FILL = { hi: rgba(75, 224, 122), mid: rgba(255, 210, 63), lo: rgba(255, 77, 94) } as const;
/** Its edge: a team's colour where there are teams. */
const BAR_EDGE = { t0: rgba(91, 149, 255, 0.95), t1: rgba(255, 93, 93, 0.95), '': rgba(0, 0, 0, 0.55) } as const;
type Team = keyof typeof BAR_EDGE;

/**
 * Our own Orb's: a dark frame (thin: 2px and a black ring read too heavy, Erick 06/12/2026), the life in green (red when low)
 * and, right after it, the Workshop's energy shield in grey, both lighter at the top.
 */
const OWN = { w: 74, h: 9, r: 4, frame: 1, shine: 3 } as const;
const OWN_LOOK = {
  frame: rgba(8, 10, 24, 0.6),
  empty: rgba(255, 255, 255, 0.1),
  life: BAR_FILL.hi,
  low: BAR_FILL.lo,
  lifeShine: rgba(255, 255, 255, 0.25),
  shield: rgba(195, 201, 214),
  shieldShine: rgba(255, 255, 255, 0.35),
} as const;

/**
 * The elites' marks, in a pill (hud.css .h-tag, as the page measures it: their colours and sizes are read from there,
 * .h-trait): its height, taller round a boss's crown; the room at its ends and after each mark; how far from its bottom they sit.
 */
const PILL = { h: 25, tall: 27, pad: 10, gap: 3, feet: 7, tallFeet: 5 } as const;
const PILL_LOOK = {
  t0: { back: rgba(18, 38, 105, 0.72), edge: BAR_EDGE.t0 },
  t1: { back: rgba(105, 18, 18, 0.72), edge: BAR_EDGE.t1 },
  '': { back: rgba(8, 10, 24, 0.62), edge: rgba(255, 255, 255, 0.14) },
} as const;
/** It is drawn so wide, and stretched in the middle; its two ends. */
const PILL_W = 40;
const PILL_END = 16;

/** A piece of the picture: where it is there, in its pixels, and its box from the pen (the text's) or the bar's corner, in the HUD's. */
interface Piece {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Glyph {
  ink: Piece;
  shadow: Piece;
  /** The shadow without what the letter covers: for one fading away, or it would show through it. */
  around: Piece;
  advance: number;
}

const VERT = /* glsl */ `
attribute vec4 aBox; // its middle and its size, in the HUD's pixels
attribute vec4 aPiece; // its part of the picture
attribute vec4 aColor;
uniform vec2 uView;
uniform vec2 uSheet; // the picture's size
varying vec2 vUv;
varying vec4 vColor;
void main() {
  vUv = mix(aPiece.xy, aPiece.zw, position.xy + 0.5) / uSheet;
  vColor = vec4(aColor.rgb * aColor.a, aColor.a);
  vec2 p = (aBox.xy + position.xy * aBox.zw) / uView;
  gl_Position = vec4(p.x * 2.0 - 1.0, 1.0 - p.y * 2.0, 0.0, 1.0);
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec4 vColor;
void main() {
  gl_FragColor = texture2D(uMap, vUv) * vColor;
}
`;

// The Darkness: clear round our Orb, then darker and darker
const DARK_VERT = /* glsl */ `
uniform vec2 uView;
varying vec2 vAt;
void main() {
  vAt = vec2(position.x + 0.5, 0.5 - position.y) * uView;
  gl_Position = vec4(position.xy * 2.0, 0.0, 1.0);
}
`;
const DARK_FRAG = /* glsl */ `
uniform vec4 uLight; // where it is, how far it's clear, and from where all is dark
varying vec2 vAt;
void main() {
  float a = clamp((distance(vAt, uLight.xy) - uLight.z) / (uLight.w - uLight.z), 0.0, 1.0);
  gl_FragColor = vec4(vec3(2.0, 3.0, 8.0) / 255.0 * a, a);
}
`;

/** An icon's svg (paths and circles, no groups) on a canvas, in the icon's own pixels. */
function paintSvg(c: CanvasRenderingContext2D, svg: SVGSVGElement, color: string): void {
  for (const el of svg.children) {
    const of = (name: string, otherwise: string) => (el.getAttribute(name) ?? svg.getAttribute(name) ?? otherwise).replace('currentColor', color);
    const path = new Path2D(el.getAttribute('d') ?? '');
    if (el instanceof SVGCircleElement) path.arc(el.cx.baseVal.value, el.cy.baseVal.value, el.r.baseVal.value, 0, Math.PI * 2);
    c.fillStyle = of('fill', '#000');
    if (of('fill', '') !== 'none') c.fill(path);
    c.strokeStyle = of('stroke', '#000');
    c.lineWidth = Number(of('stroke-width', '1'));
    c.lineCap = of('stroke-linecap', 'butt') as CanvasLineCap;
    c.lineJoin = of('stroke-linejoin', 'miter') as CanvasLineJoin;
    if (of('stroke', 'none') !== 'none') c.stroke(path);
  }
}

const FLOATS = 12; // box 4, piece 4, colour 4
/** The picture's size, in the HUD's pixels (taller when it doesn't fit); drawn no more than so many times bigger. */
const SHEET_W = 560;
const SHEET_H = 480;
const SHARPEST = 3.5;

export class OrbLabels {
  /** The Darkness's light, in the HUD's pixels: where, how far it's clear and from where all is dark. Null: no darkness. */
  light: { x: number; y: number; clear: number; dark: number } | null = null;

  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly uView = { value: new THREE.Vector2(1, 1) };
  private readonly uLight = { value: new THREE.Vector4() };
  private readonly dark: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly labels: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly uMap: { value: THREE.Texture | null } = { value: null };
  private readonly uSheet = { value: new THREE.Vector2(1, 1) };

  private buf = new Float32Array(0);
  private data: THREE.InstancedInterleavedBuffer | null = null;
  private count = 0;

  /** The picture, and how many of its pixels one of the HUD's takes. */
  private readonly canvas = document.createElement('canvas');
  private readonly ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  private scale = 0;
  /** The next free place in it, and its row's height. */
  private pen = { x: 0, y: 0, row: 0 };
  private readonly fonts = new Map<Face, string>();
  private waited = false;
  private readonly glyphs = new Map<Face, Map<string, Glyph>>();
  private bars!: Record<keyof typeof BARS, { ring: Piece; inside: Piece }>;
  private ownBar!: { frame: Piece; inside: Piece; shine: Piece };
  private pills!: Record<'h' | 'tall', { ring: Piece; inside: Piece }>;
  private readonly marks = new Map<string, { piece: Piece; size: number }>();

  /** `host`: the HUD's element, for its styles; `icons`: each mark's picture (an svg of paths and circles). */
  constructor(private readonly host: HTMLElement, private readonly icons: Readonly<Record<string, string>>) {
    const blend = { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, forceSinglePass: true } as const;
    this.dark = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ name: 'darkness', vertexShader: DARK_VERT, fragmentShader: DARK_FRAG, uniforms: { uView: this.uView, uLight: this.uLight }, ...blend }));
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.labels = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'orbLabels', vertexShader: VERT, fragmentShader: FRAG, uniforms: { uView: this.uView, uMap: this.uMap, uSheet: this.uSheet }, ...blend }));
    for (const [i, m] of [this.dark, this.labels].entries()) {
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.renderOrder = i;
      this.scene.add(m);
    }
    this.scene.matrixWorldAutoUpdate = false;
  }

  /** A frame starts: `sharp`, the view's real pixels in one of the HUD's. */
  begin(sharp: number): void {
    this.count = 0;
    const scale = Math.min(SHARPEST, Math.max(0.5, sharp));
    if (Math.abs(scale - this.scale) > 0.01) this.draw(scale);
  }

  /** A life bar: its middle and its top; the life left and the white of the last hits (shares of it). */
  bar(x: number, top: number, big: boolean, life: number, trail: number, tone: keyof typeof BAR_FILL, edge: Team): void {
    const { w } = big ? BARS.big : BARS.orb;
    const { ring, inside } = this.bars[big ? 'big' : 'orb'];
    const left = x - w / 2;
    this.piece(ring, left, top, BAR_EDGE[edge], 1);
    this.piece(inside, left, top, BAR_BACK, 1);
    if (trail > life) this.piece(inside, left, top, BAR_TRAIL, 1, trail);
    if (life > 0) this.piece(inside, left, top, BAR_FILL[tone], 1, life);
  }

  /** Our own bar, its middle and its bottom: the shares of it in green (`low`: red) and, after them, in grey. */
  own(x: number, bottom: number, green: number, grey: number, low: boolean, alpha: number): void {
    const { frame, inside, shine } = this.ownBar;
    const L = OWN_LOOK;
    const [left, top] = [x - OWN.w / 2, bottom - OWN.h - OWN.frame];
    this.piece(frame, left, top, L.frame, alpha);
    this.piece(inside, left, top, L.empty, alpha);
    const end = Math.min(1, green + grey);
    this.piece(inside, left, top, low ? L.low : L.life, alpha, green);
    this.piece(shine, left, top, L.lifeShine, alpha, green);
    if (end <= green) return;
    this.piece(inside, left, top, L.shield, alpha, end, green);
    this.piece(shine, left, top, L.shieldShine, alpha, end, green);
  }

  /** An elite's marks in their pill: its middle and its bottom. */
  pill(x: number, bottom: number, names: readonly string[], team: Team): void {
    let width = PILL.pad * 2;
    let tall = false;
    for (const name of names) {
      const m = this.marks.get(name);
      if (!m) continue;
      width += m.size + PILL.gap;
      tall ||= m.size > 15;
    }
    const kind = tall ? 'tall' : 'h';
    const [left, top] = [x - width / 2, bottom - PILL[kind]];
    this.stretch(this.pills[kind].inside, left, top, width, PILL_LOOK[team].back);
    this.stretch(this.pills[kind].ring, left, top, width, PILL_LOOK[team].edge);
    let at = left + PILL.pad;
    for (const name of names) {
      const m = this.marks.get(name);
      if (!m) continue;
      this.piece(m.piece, at, bottom - (m.size > 15 ? PILL.tallFeet : PILL.feet) - m.size, WHITE, 1);
      at += m.size + PILL.gap;
    }
  }

  /** A damage number (or a word), its middle and its bottom; `grow`: how big, from its middle. */
  text(x: number, bottom: number, text: string, look: DamageKind, alpha: number, grow: number): void {
    const { face, color, word } = LOOKS[look];
    const parts = word ? [text] : text;
    let width = 0;
    for (const ch of parts) width += this.glyph(face, ch).advance;
    const [left, top, mid] = [x - width / 2, bottom - face.size, bottom - face.size / 2];
    // (all the shadows first: none over the next digit)
    for (const which of [alpha < 1 ? 'around' : 'shadow', 'ink'] as const) {
      let at = left;
      for (const ch of parts) {
        const g = this.glyph(face, ch);
        const p = g[which];
        if (p.w > 0) this.push(x + (at + p.x + p.w / 2 - x) * grow, mid + (top + p.y + p.h / 2 - mid) * grow, p.w * grow, p.h * grow, p.u0, p.v0, p.u1, p.v1, which === 'ink' ? color : WHITE, alpha);
        at += g.advance;
      }
    }
  }

  /** Draws it all over what the view already has (`w` x `h`: the whole canvas). */
  render(renderer: THREE.WebGLRenderer, view: { x: number; y: number; w: number; h: number }, w: number, h: number): void {
    this.dark.visible = !!this.light;
    this.labels.visible = this.count > 0;
    if (!this.light && !this.count) return;
    this.uView.value.set((view.w / view.h) * STAGE_H, STAGE_H);
    if (this.light) this.uLight.value.set(this.light.x, this.light.y, this.light.clear, this.light.dark);
    if (this.count) {
      const d = this.data!;
      d.clearUpdateRanges();
      d.addUpdateRange(0, this.count * FLOATS);
      d.needsUpdate = true;
      this.labels.geometry.instanceCount = this.count;
    }
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setViewport(view.x, h - view.y - view.h, view.w, view.h);
    renderer.render(this.scene, this.camera);
    renderer.setViewport(0, 0, w, h);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const m of [this.dark, this.labels]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.uMap.value?.dispose();
    this.canvas.width = this.canvas.height = 0;
  }

  // ---------------------------------------------------------------- the pieces on the screen

  /** A bar's piece at its place; `to` and `from`: only that much of it, from its left. */
  private piece(p: Piece, left: number, top: number, color: RGBA, alpha: number, to = 1, from = 0): void {
    const u = p.u1 - p.u0;
    this.push(left + p.x + (p.w * (from + to)) / 2, top + p.y + p.h / 2, p.w * (to - from), p.h, p.u0 + u * from, p.v0, p.u0 + u * to, p.v1, color, alpha);
  }

  /** A pill's piece as wide as it has to be: its two ends, and its middle column stretched between them. */
  private stretch(p: Piece, left: number, top: number, width: number, color: RGBA): void {
    const s = (p.u1 - p.u0) / p.w;
    const end = PILL_END - p.x;
    const y = top + p.y + p.h / 2;
    const middle = (p.u0 + p.u1) / 2;
    this.push(left + p.x + end / 2, y, end, p.h, p.u0, p.v0, p.u0 + end * s, p.v1, color, 1);
    this.push(left + width / 2, y, width - PILL_END * 2, p.h, middle, p.v0, middle, p.v1, color, 1);
    this.push(left + width - p.x - end / 2, y, end, p.h, p.u1 - end * s, p.v0, p.u1, p.v1, color, 1);
  }

  private push(x: number, y: number, w: number, h: number, u0: number, v0: number, u1: number, v1: number, c: RGBA, alpha: number): void {
    const at = this.count * FLOATS;
    if (at + FLOATS > this.buf.length) this.grow();
    const b = this.buf;
    b[at] = x;
    b[at + 1] = y;
    b[at + 2] = w;
    b[at + 3] = h;
    b[at + 4] = u0;
    b[at + 5] = v0;
    b[at + 6] = u1;
    b[at + 7] = v1;
    b[at + 8] = c[0];
    b[at + 9] = c[1];
    b[at + 10] = c[2];
    b[at + 11] = c[3] * alpha;
    this.count++;
  }

  private grow(): void {
    const old = this.buf;
    this.buf = new Float32Array(Math.max(512 * FLOATS, old.length * 2));
    this.buf.set(old);
    const g = this.labels.geometry;
    // (the card's old buffer goes with the geometry's)
    g.dispose();
    this.data = new THREE.InstancedInterleavedBuffer(this.buf, FLOATS).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    for (const [i, name] of ['aBox', 'aPiece', 'aColor'].entries()) g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4));
  }

  // ---------------------------------------------------------------- the picture

  /** All of it again, `scale` of its pixels in one of the HUD's. */
  private draw(scale: number): void {
    this.scale = scale;
    this.canvas.width = Math.ceil(SHEET_W * scale);
    this.canvas.height = Math.ceil(SHEET_H * scale);
    this.pen = { x: 0, y: 0, row: 0 };
    this.glyphs.clear();
    const css = getComputedStyle(this.host);
    for (const { face: f } of Object.values(LOOKS)) this.fonts.set(f, `${f.weight} ${f.size}px ${css.getPropertyValue(f.family).trim() || 'sans-serif'}`);
    // A round-cornered box, `out` of it more on each side; `line`: only its edge, that thick
    const box = (w: number, h: number, r: number, out = 0, line = 0, tall = h + out * 2) =>
      this.place(-out, -out, w + out * 2, tall, (c) => {
        c.beginPath();
        c.roundRect(-out, -out, w + out * 2, h + out * 2, r + out);
        if (line) c.roundRect(line - out, line - out, w + (out - line) * 2, h + (out - line) * 2, r + out - line);
        c.fill('evenodd');
      });
    const bar = ({ w, h, r }: (typeof BARS)[keyof typeof BARS]) => ({ ring: box(w, h, r, 1, 1), inside: box(w, h, r) });
    this.bars = { orb: bar(BARS.orb), big: bar(BARS.big) };
    this.ownBar = { frame: box(OWN.w, OWN.h, OWN.r, OWN.frame), inside: box(OWN.w, OWN.h, OWN.r), shine: box(OWN.w, OWN.h, OWN.r, 0, 0, OWN.shine) };
    const pill = (h: number) => ({ ring: box(PILL_W, h, h / 2, 0, 1), inside: box(PILL_W, h, h / 2) });
    this.pills = { h: pill(PILL.h), tall: pill(PILL.tall) };
    this.drawMarks();
    for (const ch of DIGITS) for (const face of [HIT, CRIT]) this.glyph(face, ch);
    // (a font still on its way: once more when it's here)
    const late = [...this.fonts.values()].filter((f) => !document.fonts.check(f, DIGITS));
    if (late.length && !this.waited) {
      this.waited = true;
      void Promise.allSettled(late.map((f) => document.fonts.load(f, DIGITS))).then(() => (this.scale = 0));
    }
    this.send();
  }

  /** The elites' marks, in the sizes and the colours of the page's styles, with their shadows (.h-trait). */
  private drawMarks(): void {
    const probe = document.createElement('span');
    probe.className = 'h-tag';
    this.host.append(probe);
    for (const [name, svg] of Object.entries(this.icons)) {
      probe.innerHTML = svg;
      const el = probe.firstElementChild as SVGSVGElement;
      const { color, width } = getComputedStyle(el);
      const size = parseFloat(width);
      const own = document.createElement('canvas');
      own.width = own.height = Math.ceil(size * this.scale);
      const o = own.getContext('2d', { willReadFrequently: true })!;
      o.scale(own.width / el.viewBox.baseVal.width, own.height / el.viewBox.baseVal.height);
      paintSvg(o, el, color);
      const piece = this.place(-3, -3, size + 6, size + 7, (c) => {
        c.shadowColor = 'rgba(0, 0, 0, 0.7)';
        c.shadowBlur = 2 * this.scale;
        c.shadowOffsetY = this.scale;
        c.drawImage(own, 0, 0, size, size);
      });
      this.marks.set(name, { piece, size });
    }
    probe.remove();
  }

  private glyph(face: Face, ch: string): Glyph {
    let of = this.glyphs.get(face);
    if (!of) this.glyphs.set(face, (of = new Map()));
    let g = of.get(ch);
    if (!g) {
      of.set(ch, (g = this.drawGlyph(face, ch)));
      if (this.uMap.value) this.uMap.value.needsUpdate = true;
    }
    return g;
  }

  /** A digit (or a whole word), white, and its shadows apart. */
  private drawGlyph(face: Face, ch: string): Glyph {
    const c = this.ctx;
    const pick = (c: CanvasRenderingContext2D) => {
      c.font = this.fonts.get(face)!;
      c.letterSpacing = `${face.spacing}px`;
    };
    pick(c);
    const m = c.measureText(ch);
    const none: Piece = { u0: 0, v0: 0, u1: 0, v1: 0, x: 0, y: 0, w: 0, h: 0 };
    if (!ch.trim()) return { ink: none, shadow: none, around: none, advance: m.width };
    // Where its feet go in a line as tall as the font (the page's line-height: 1)
    const [up, down] = [m.fontBoundingBoxAscent, m.fontBoundingBoxDescent];
    const feet = (face.size - up - down) / 2 + up;
    const room = Math.max(...face.shadows.map(([d, blur]) => d + blur)) + 1;
    const [top, tall] = [feet - m.actualBoundingBoxAscent, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent];
    const write = (pad: number, paint: (c: CanvasRenderingContext2D) => void) => this.place(-m.actualBoundingBoxLeft - pad, top - pad, m.actualBoundingBoxLeft + m.actualBoundingBoxRight + pad * 2, tall + pad * 2, (c) => {
      pick(c);
      paint(c);
    });
    const letter = (c: CanvasRenderingContext2D) => c.fillText(ch, 0, feet);
    const shadows = (c: CanvasRenderingContext2D) => {
      // (only them: the letter itself is far off the picture; the last one of the list goes under the others)
      const far = this.canvas.width * 2;
      c.save();
      for (const [d, blur, color] of [...face.shadows].reverse()) {
        c.shadowColor = color;
        c.shadowBlur = blur * this.scale;
        c.shadowOffsetX = far;
        c.shadowOffsetY = d * this.scale;
        c.fillText(ch, -far / this.scale, feet);
      }
      c.restore();
    };
    return {
      advance: m.width,
      ink: write(1, letter),
      shadow: write(room, shadows),
      around: write(room, (c) => {
        shadows(c);
        c.globalCompositeOperation = 'destination-out';
        letter(c);
      }),
    };
  }

  /** Room for a piece in the picture, and `paint` with the HUD's pixels and its own corner. */
  private place(x: number, y: number, w: number, h: number, paint: (c: CanvasRenderingContext2D) => void): Piece {
    const s = this.scale;
    const [pw, ph] = [Math.ceil(w * s) + 2, Math.ceil(h * s) + 2];
    const pen = this.pen;
    if (pen.x + pw > this.canvas.width) {
      pen.y += pen.row;
      pen.x = pen.row = 0;
    }
    if (pen.y + ph > this.canvas.height) this.taller(pen.y + ph);
    const [left, top] = [pen.x + 1, pen.y + 1];
    pen.x += pw;
    pen.row = Math.max(pen.row, ph);
    const c = this.ctx;
    c.save();
    c.beginPath();
    c.rect(left - 1, top - 1, pw, ph);
    c.clip();
    c.translate(left, top);
    c.scale(s, s);
    c.translate(-x, -y);
    c.fillStyle = '#fff';
    c.textBaseline = 'alphabetic';
    paint(c);
    c.restore();
    return { u0: left, v0: top, u1: left + w * s, v1: top + h * s, x, y, w, h };
  }

  /** The picture grown to hold `h` rows, with what it has. */
  private taller(h: number): void {
    const { width, height } = this.canvas;
    const kept = this.ctx.getImageData(0, 0, width, height);
    this.canvas.height = Math.ceil(h * 1.5);
    this.ctx.putImageData(kept, 0, 0);
    if (this.uMap.value) this.send();
  }

  /** The picture to the video card: a new one (its size may have changed). */
  private send(): void {
    this.uMap.value?.dispose();
    const t = new THREE.CanvasTexture(this.canvas);
    t.flipY = false;
    t.premultiplyAlpha = true;
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    this.uMap.value = t;
    this.uSheet.value.set(this.canvas.width, this.canvas.height);
  }
}
