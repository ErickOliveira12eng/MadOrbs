// The crosshair's look (Erick, 02/11/2026: players found it hard to see), chosen in the Esc menu (WeaponPicker's
// crosshair view, also on the waves' pause), in the account window and in the desktop program's Settings
// (crosshairPicker.ts): its shape, colour and size, kept in this browser. HudLayer draws it, and the aim line (Erick,
// 31/12/2026, a player's idea): from our Orb to the crosshair, in its colour, on by default.

export type CrosshairShape = 'circle' | 'circleDot' | 'cross' | 'dot';
export type CrosshairColor = 'white' | 'green' | 'yellow' | 'cyan' | 'blue' | 'pink';
export type CrosshairSize = 's' | 'm' | 'l';

export interface Crosshair {
  shape: CrosshairShape;
  color: CrosshairColor;
  size: CrosshairSize;
  /** The aim line, from our Orb to the crosshair (ClientGame.aimLine). */
  line: boolean;
}

export const CROSSHAIR_SHAPES: CrosshairShape[] = ['circle', 'circleDot', 'cross', 'dot'];
export const CROSSHAIR_COLORS: Record<CrosshairColor, string> = {
  white: '#ffffff',
  green: '#5dff7a',
  yellow: '#ffe14d',
  cyan: '#4df2ff',
  blue: '#9fd8ff',
  pink: '#ff6bd6',
};
/** How big each size draws it (the HUD's 56 px crosshair, its reload ring with it). */
export const CROSSHAIR_SIZES: Record<CrosshairSize, number> = { s: 0.75, m: 1, l: 1.3 };

/** The game's crosshair until 02/11/2026: the white ring with four ticks. */
// (green by default since 05/11/2026, Erick; it was white)
export const DEFAULT_CROSSHAIR: Readonly<Crosshair> = { shape: 'circle', color: 'green', size: 'm', line: true };
const KEY = 'madorbs.crosshair';

function load(): Crosshair {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Crosshair> | null;
    if (!raw) return { ...DEFAULT_CROSSHAIR };
    return {
      shape: CROSSHAIR_SHAPES.includes(raw.shape as CrosshairShape) ? (raw.shape as CrosshairShape) : DEFAULT_CROSSHAIR.shape,
      color: raw.color && raw.color in CROSSHAIR_COLORS ? raw.color : DEFAULT_CROSSHAIR.color,
      size: raw.size && raw.size in CROSSHAIR_SIZES ? raw.size : DEFAULT_CROSSHAIR.size,
      // (a choice kept from before the line: on, as for everyone)
      line: typeof raw.line === 'boolean' ? raw.line : DEFAULT_CROSSHAIR.line,
    };
  } catch {
    return { ...DEFAULT_CROSSHAIR };
  }
}

let current = load();

/** The crosshair chosen (a new object at every change: HudLayer redraws when it isn't the one it drew). */
export function crosshair(): Crosshair {
  return current;
}

/** Is it the one everybody starts with? */
export function defaultCrosshair(): boolean {
  return (Object.keys(DEFAULT_CROSSHAIR) as (keyof Crosshair)[]).every((k) => current[k] === DEFAULT_CROSSHAIR[k]);
}

export function setCrosshair(change: Partial<Crosshair>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: this visit keeps it */
  }
}

/** A shape's lines (viewBox -28 -28 56 56, stroked; `fill="@"`: filled with the stroke's colour, the dot). */
const SHAPE_PATHS: Record<CrosshairShape, string> = {
  circle: '<circle r="8"/><path d="M0 -17V-12M0 12V17M-17 0H-12M12 0H17"/>',
  circleDot: '<circle r="8"/><path d="M0 -17V-12M0 12V17M-17 0H-12M12 0H17"/><circle r="1.1"/>',
  cross: '<path d="M0 -15V-5M0 5V15M-15 0H-5M5 0H15"/>',
  // (filled since 02/01/2027: a ring with a dark middle until then)
  dot: '<circle r="2.6" fill="@"/>',
};

/** The shape drawn twice: a dark outline under it (it shows on light floors), the colour on top. */
export function crosshairShapes(c: Crosshair, colour = CROSSHAIR_COLORS[c.color]): string {
  const lines = (fill: string) => SHAPE_PATHS[c.shape].replace('@', fill);
  return (
    `<g stroke="#000" stroke-opacity=".55" stroke-width="4.5" stroke-linecap="round" fill="none">${lines('none')}</g>` +
    `<g stroke="${colour}" stroke-width="2" stroke-linecap="round" fill="none">${lines(colour)}</g>`
  );
}
