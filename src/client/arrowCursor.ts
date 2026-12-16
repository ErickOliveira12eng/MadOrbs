// The game's mouse arrow (Erick, 15/12/2026: option 1 of the cursor page, "gold, rounded corners", 30% bigger than
// Windows' 12 x 19 px arrow): a gold arrow with the dark indigo outline and slightly rounded corners. Used by the menus
// and windows (installArrow: a CSS cursor over the whole page) and by the HUD's own arrow on the death and cards screens
// (arrowSvg). The in-game crosshair is another thing (crosshair.ts).

/** Windows' default arrow is 12 x 19 px; ours is this much bigger. */
export const ARROW_SCALE = 1.3;

const POINTS: [number, number][] = [
  [0, 0],
  [0, 16.5],
  [3.9, 12.9],
  [6.6, 19],
  [9, 18],
  [6.4, 12.1],
  [12, 12.1],
];
const CORNER = 1.3;
const INK = '#1d1240';
const OUTLINE = 1.7;
/** The outline's room around the shape, in the shape's units. */
const MARGIN = 1.2;

/** The arrow's outline with its corners rounded by a quadratic curve (SVG path, shape units). */
export function arrowPath(r = CORNER): string {
  const n = POINTS.length;
  const f = (v: number) => +v.toFixed(3);
  const corner = (i: number): [number, number, number, number] => {
    const p0 = POINTS[(i + n - 1) % n];
    const p1 = POINTS[i];
    const p2 = POINTS[(i + 1) % n];
    const l1 = Math.hypot(p0[0] - p1[0], p0[1] - p1[1]);
    const l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const d = Math.min(r, l1 / 2, l2 / 2);
    return [
      p1[0] + ((p0[0] - p1[0]) / l1) * d,
      p1[1] + ((p0[1] - p1[1]) / l1) * d,
      p1[0] + ((p2[0] - p1[0]) / l2) * d,
      p1[1] + ((p2[1] - p1[1]) / l2) * d,
    ];
  };
  let d = '';
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by] = corner(i);
    d += i === 0 ? `M${f(ax)} ${f(ay)}` : `L${f(ax)} ${f(ay)}`;
    d += `Q${POINTS[i][0]} ${POINTS[i][1]} ${f(bx)} ${f(by)}`;
  }
  return d + 'Z';
}

/** The HUD's own arrow (the death and cards screens, where the mouse is captured): same drawing as the cursor. */
export function arrowSvg(): string {
  return (
    `<svg class="h-arrow" data-r="arrow" viewBox="-1.5 -1.5 15 23" aria-hidden="true" hidden>` +
    `<defs><linearGradient id="hArrowGold" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="8" y2="19">` +
    `<stop offset="0" stop-color="#ffe066"/><stop offset="1" stop-color="#ff9f1c"/></linearGradient></defs>` +
    `<path d="${arrowPath()}" fill="url(#hArrowGold)" stroke="${INK}" stroke-width="${OUTLINE}" stroke-linejoin="round"/>` +
    `<path d="M1.9 3.6V11.6" stroke="rgba(255,255,255,.8)" stroke-width=".9" stroke-linecap="round" fill="none"/></svg>`
  );
}

type State = 'normal' | 'hover' | 'press';

/** One cursor image: 32 x 32 CSS px, drawn at `ratio` (1 or 2) canvas px per CSS px. */
function image(state: State, ratio: number): string {
  const px = 32 * ratio;
  const cv = document.createElement('canvas');
  cv.width = cv.height = px;
  const c = cv.getContext('2d', { willReadFrequently: true });
  if (!c) return '';
  const path = new Path2D(arrowPath());
  const paint = (g: CanvasRenderingContext2D, hot: boolean) => {
    g.scale(ratio * ARROW_SCALE, ratio * ARROW_SCALE);
    g.translate(MARGIN, MARGIN);
    if (state === 'press') g.scale(0.88, 0.88);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.lineWidth = OUTLINE;
    g.strokeStyle = INK;
    g.stroke(path);
    const gr = g.createLinearGradient(0, 0, 8, 19);
    gr.addColorStop(0, hot ? '#fff7b0' : '#ffe066');
    gr.addColorStop(1, hot ? '#ffb12e' : '#ff9f1c');
    g.fillStyle = gr;
    g.fill(path);
    g.beginPath();
    g.moveTo(1.9, 3.6);
    g.lineTo(1.9, 11.6);
    g.lineWidth = 0.9;
    g.strokeStyle = 'rgba(255,255,255,.8)';
    g.stroke();
  };
  if (state === 'hover') {
    const off = document.createElement('canvas');
    off.width = off.height = px;
    const o = off.getContext('2d', { willReadFrequently: true });
    if (!o) return '';
    paint(o, true);
    c.shadowColor = '#ffd24a';
    c.shadowBlur = 3 * ratio;
    c.drawImage(off, 0, 0);
  } else paint(c, false);
  return cv.toDataURL();
}

/** The CSS value of a cursor: the 2x image (sharp on dense screens) with the 1x one as the fallback declaration. */
function declarations(state: State): string {
  const hot = Math.round(MARGIN * ARROW_SCALE);
  const x1 = image(state, 1);
  const x2 = image(state, 2);
  const fallback = state === 'hover' ? 'pointer' : 'default';
  return (
    `cursor:url(${x1}) ${hot} ${hot},${fallback} !important;` +
    `cursor:image-set(url(${x2}) 2x) ${hot} ${hot},${fallback} !important;`
  );
}

type Wrap = { kind: string; cond: string };
interface Found {
  selectors: string[];
  value: string;
  wraps: Wrap[];
}

/** The rules of the page's own style sheets that set the cursor to the system's arrow or hand. */
function collect(rules: CSSRuleList, wraps: Wrap[], out: Found[]): void {
  for (const rule of Array.from(rules)) {
    const r = rule as CSSRule & { selectorText?: string; cssRules?: CSSRuleList; conditionText?: string; media?: MediaList };
    if (r.selectorText !== undefined) {
      const v = (rule as CSSStyleRule).style.cursor;
      if (v === 'pointer' || v === 'default' || v === 'auto') {
        out.push({ selectors: r.selectorText.split(/,(?![^(]*\))/).map((s) => s.trim()), value: v, wraps });
      }
    } else if (r.cssRules) {
      if (rule.constructor.name === 'CSSMediaRule') collect(r.cssRules, [...wraps, { kind: 'media', cond: r.media?.mediaText ?? '' }], out);
      else if (rule.constructor.name === 'CSSSupportsRule') collect(r.cssRules, [...wraps, { kind: 'supports', cond: r.conditionText ?? '' }], out);
    }
  }
}

let style: HTMLStyleElement | null = null;

function build(): void {
  const normal = declarations('normal');
  const hover = declarations('hover');
  const press = declarations('press');
  const hands = 'button,summary,select,a[href],[role=button],input[type=checkbox],input[type=radio],input[type=range],input[type=file]';
  const found: Found[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.ownerNode === style) continue;
    try {
      collect(sheet.cssRules, [], found);
    } catch {
      // A sheet from another origin (the fonts): nothing of ours in it
    }
  }
  const rules: string[] = [`html{${normal.replace(/ !important/g, '')}}`, `${hands}{${hover.replace(/ !important/g, '')}}`];
  rules.push(`html.mo-down,html.mo-down ${hands.split(',').join(',html.mo-down ')}{${press}}`);
  for (const f of found) {
    const decl = f.value === 'pointer' ? hover : normal;
    for (let text of [`${f.selectors.join(',')}{${decl}}`, `${f.selectors.map((s) => `html.mo-down ${s}`).join(',')}{${press}}`]) {
      for (const w of [...f.wraps].reverse()) text = `@${w.kind} ${w.cond}{${text}}`;
      rules.push(text);
    }
  }
  if (!style) {
    style = document.createElement('style');
    style.id = 'moArrow';
    document.head.appendChild(style);
  }
  const sheet = style.sheet;
  if (sheet) {
    while (sheet.cssRules.length) sheet.deleteRule(0);
    for (const t of rules) {
      try {
        sheet.insertRule(t, sheet.cssRules.length);
      } catch {
        // A rule the browser refuses (a selector it doesn't know): the system's cursor stays there
      }
    }
  }
}

/** The arrow over the whole page: menus, windows, buttons (hand = the glowing arrow), and a smaller one while pressed. */
export function installArrow(): void {
  const go = () => build();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
  else go();
  addEventListener('load', () => {
    go();
    setTimeout(go, 2500);
  });
  // A style sheet that arrives later (Vite in development puts the CSS in as it loads the modules): rebuild once it settles
  let wait = 0;
  new MutationObserver((muts) => {
    if (!muts.some((m) => Array.from(m.addedNodes).some((n) => n instanceof HTMLStyleElement || n instanceof HTMLLinkElement))) return;
    clearTimeout(wait);
    wait = window.setTimeout(go, 300);
  }).observe(document.head, { childList: true });
  const root = document.documentElement;
  addEventListener('pointerdown', () => root.classList.add('mo-down'), true);
  for (const e of ['pointerup', 'pointercancel', 'blur', 'dragend']) addEventListener(e, () => root.classList.remove('mo-down'), true);
}
