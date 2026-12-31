// The light menu ("A leve", Erick, 31/12/2026), to compare with the one everybody sees: the arena behind it, its windows in
// warm greys instead of navy, straighter corners, the Orb without its pedestal; the same logo, places and buttons. Only on
// its own address (?ui=leve: index.html marks html.look-light and holds the start screen until this is here). Nobody else
// loads any of it, and menu.css stays one for both: the navy is turned grey here, rule by rule, as the page opens.
import './look.css';

type RGB = [number, number, number];

const linear = (c: number): number => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
const gamma = (c: number): number => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)));

/** sRGB to OKLab: how light, and the two axes of the colour. */
function lab([r, g, b]: RGB): RGB {
  const [x, y, z] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z);
  const m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z);
  const s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function rgb([light, a, b]: RGB): RGB {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/**
 * The warm grey as light as this navy or lavender; null for any other colour. The menu's surfaces and texts are blues with
 * little colour in them; its accents (the gold, Steam's blue, the teal of the Cores, a rarity's violet) have more, or
 * another hue, and stay.
 */
export function warmGrey(c: RGB): RGB | null {
  const [light, a, b] = lab(c);
  const chroma = Math.hypot(a, b);
  const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  if (hue < 250 || hue > 312 || chroma < 0.008 || chroma > (light < 0.42 ? 0.15 : 0.112)) return null;
  const left = 0.0025 + 0.0105 * Math.min(1, Math.max(0, (light - 0.2) / 0.45)); // (the dark ones nearly neutral: more of it reads as olive)
  const to = (72 * Math.PI) / 180;
  return rgb([light, left * Math.cos(to), left * Math.sin(to)]);
}

const COLOUR = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(([^()]+)\)/gi;

/** A value with its navy turned grey. */
export function lighter(value: string): string {
  return value.replace(COLOUR, (whole, hex: string | undefined, list: string | undefined) => {
    let c: number[];
    if (hex) {
      const h = hex.length < 6 ? [...hex].map((x) => x + x).join('') : hex;
      c = [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) / (i === 6 ? 255 : 1) : 1));
    } else {
      c = list!.split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? parseFloat(x) / 100 : Number(x)));
    }
    if (c.length < 3 || c.some(Number.isNaN)) return whole;
    const to = warmGrey([c[0], c[1], c[2]]);
    return to ? `rgba(${to.join(', ')}, ${Math.round((c[3] ?? 1) * 1000) / 1000})` : whole;
  });
}

/** Big round corners straighter; circles, pills and the small ones stay. */
const straighter = (value: string): string =>
  value.replace(/(\d+(?:\.\d+)?)px/g, (px: string, n: string) => (+n >= 100 || +n < 9 ? px : +n >= 18 ? '8px' : '6px'));

// (a shorthand written with a variable has no longhands to read: the shorthand itself is changed)
const SHORTHANDS = ['background', 'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-color', 'outline', 'border-radius'];

/** Only the properties that change are written: a rule's whole text, written back, loses the ones set through a variable. */
function restyle(style: CSSStyleDeclaration): void {
  for (const name of [...style, ...SHORTHANDS.filter((x) => style.getPropertyValue(x).includes('var('))]) {
    const now = style.getPropertyValue(name);
    if (!now) continue;
    const next = name.endsWith('radius') ? straighter(now) : lighter(now);
    if (next !== now) style.setProperty(name, next, style.getPropertyPriority(name));
  }
}

const done = new WeakSet<CSSStyleSheet>();

function repaint(rules: CSSRuleList): void {
  for (const rule of rules) {
    const { style, cssRules, selectorText } = rule as CSSStyleRule;
    if (selectorText?.startsWith('html.look-light')) continue; // (its own, look.css: already the colours it wants)
    if (style) restyle(style);
    if (cssRules) repaint(cssRules);
  }
}

/** Every stylesheet of the page not done yet, in place: the order of the rules, and who wins, stay as they are. */
function repaintAll(): void {
  for (const sheet of document.styleSheets) {
    if (done.has(sheet)) continue;
    try {
      repaint(sheet.cssRules);
      done.add(sheet);
    } catch {
      // (another site's stylesheet can't be read: none today)
    }
  }
}

repaintAll();
// (the run's own stylesheet and any other that comes later)
new MutationObserver((changes) => {
  for (const node of changes.flatMap((c) => [...c.addedNodes])) {
    if (node instanceof HTMLStyleElement) repaintAll();
    else if (node instanceof HTMLLinkElement && node.rel === 'stylesheet') node.addEventListener('load', repaintAll, { once: true });
  }
}).observe(document.head, { childList: true });
