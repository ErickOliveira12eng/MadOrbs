// The Orb skins' own looks (Erick, 31/12/2026: "deixar cores como default"): each skin has three colours made for its
// drawing, worn when the skin is chosen; the player may paint it over (until then every skin came in three shades of one
// colour, and a tennis ball, a skull and a world map looked the same). And how each one takes a finish.
import type { Finish } from '../sim/finishes';
import type { SkinInfo } from '../sim/player';

export type SkinColors = readonly [string, string, string];

/**
 * Colours 1, 2 and 3 of each skin (the red, green and blue areas of its texture), and which of a metal's tones (METALS)
 * and of the neon's (NEONS) each of the three takes: the widest area the metal itself, the drawing lighter or darker.
 */
interface SkinLook {
  colors: SkinColors;
  /** m the metal, l light, s shaded, d dark; - a colour this drawing doesn't have. */
  metal: string;
  /** b the dark base, c cyan, p pink, o nearly off; - as above. */
  neon: string;
}

const LOOKS: Readonly<Record<string, SkinLook>> = {
  // The tennis ball: felt, seam, felt
  skin01: { colors: ['#dcf23c', '#ffffff', '#c3dc28'], metal: 'mlm', neon: 'bcb' },
  // Stripes
  skin02: { colors: ['#ffffff', '#e5343f', '#8c1420'], metal: 'md-', neon: 'bc-' },
  // The lightning bolt: bolt, sky, edge
  skin03: { colors: ['#ffe14d', '#2b3152', '#ff8a00'], metal: 'lmd', neon: 'cbp' },
  // The star: star, ball, toothed disc
  skin04: { colors: ['#ffe066', '#7a3ff0', '#2c0f66'], metal: 'lmd', neon: 'cbp' },
  // Segments
  skin05: { colors: ['#ffffff', '#17b3a3', '#0d4a5c'], metal: 'lmd', neon: 'cbp' },
  // The Earth: land, sea, ice
  skin06: { colors: ['#4caf50', '#1976d2', '#ffffff'], metal: 'lms', neon: 'cbp' },
  // The belt: edge, ball, strap
  skin07: { colors: ['#d5ecff', '#2f7de0', '#0e2350'], metal: 'lmd', neon: 'cbo' },
  // The grille: band, ball, bars
  skin08: { colors: ['#e3e9f1', '#8291a8', '#1c2534'], metal: 'lmd', neon: 'cbp' },
  // Plain
  skin09: { colors: ['#7df0dd', '#17c3ae', '#0b6d62'], metal: '-m-', neon: '-c-' },
  // The globe: lines, ball
  skin10: { colors: ['#4fdcff', '#16357e', '#0b1c47'], metal: 'lm-', neon: 'cb-' },
  // The basketball: ball, caps, seams
  skin11: { colors: ['#ea7d2c', '#dc6c20', '#23140c'], metal: 'mmd', neon: 'bbc' },
  // The beach ball
  skin12: { colors: ['#ffffff', '#f0453a', '#1f8df0'], metal: 'lmd', neon: 'bpc' },
  // Bricks: brick, mortar, brick
  skin13: { colors: ['#c2553a', '#e3d7c8', '#a33f29'], metal: 'mds', neon: 'bcb' },
  // The eye: white, veins, iris
  skin14: { colors: ['#ffffff', '#e57373', '#2e9e46'], metal: 'msd', neon: 'bpc' },
  // Nuclear: ball, sign, ring
  skin15: { colors: ['#ffd400', '#141414', '#141414'], metal: 'mdd', neon: 'bcp' },
  // Mad Orbs: ball, rings, letters
  skin16: { colors: ['#18214d', '#ff7a1a', '#ffd84a'], metal: 'mdl', neon: 'bpc' },
  // Checkers
  skin17: { colors: ['#ffffff', '#17181d', '#e0303a'], metal: 'lmd', neon: 'cbp' },
  // The faces: face, back, features
  skin18: { colors: ['#ffe14d', '#ffb400', '#241600'], metal: 'lmd', neon: 'bbc' },
  // Dots: cells, dots, lines
  skin20: { colors: ['#ff9ad5', '#ffffff', '#6b1f8f'], metal: 'mld', neon: 'bpc' },
  // Bars: rings, ball, bars
  skin21: { colors: ['#d4f77a', '#35b352', '#0e3d22'], metal: 'lmd', neon: 'cbp' },
  // Waves
  skin22: { colors: ['#ffffff', '#1e88e5', '#0d47a1'], metal: 'lmd', neon: 'bcp' },
  // Yin-yang
  skin23: { colors: ['#ffffff', '#8a8a8a', '#111111'], metal: 'm-d', neon: 'c-b' },
  // The honeycomb: walls, honey, light
  skin24: { colors: ['#6b3a00', '#ffb300', '#ffe48a'], metal: 'sml', neon: 'cbp' },
  // Flames: ball, fire, its heart
  skin25: { colors: ['#1a0f14', '#ff6d00', '#ffd54f'], metal: 'mdl', neon: 'bpc' },
  // The 8 ball: ball, spot, digit
  skin27: { colors: ['#141518', '#ffffff', '#141518'], metal: 'mld', neon: 'bcb' },
  // The camo
  skin28: { colors: ['#8a8f55', '#3c4a2a', '#1f2418'], metal: 'msd', neon: 'bcp' },
  // The skull: ball, skull, edge and holes
  skin29: { colors: ['#15171f', '#f1efe6', '#050506'], metal: 'mld', neon: 'bco' },
  // The football: hexagons, pentagons, seams
  skin30: { colors: ['#ffffff', '#15161a', '#8d929c'], metal: 'mds', neon: 'bpc' },
  // Lava: crust, glow, melt
  skin31: { colors: ['#241a1c', '#ff4a00', '#ffd84a'], metal: 'mdl', neon: 'bpc' },
  // The crystal: facets, facets, cuts and glints
  skin32: { colors: ['#8fe3ff', '#2f8fe0', '#ffffff'], metal: 'msl', neon: 'bpc' },
  // The galaxy: space, clouds, stars
  skin33: { colors: ['#120a34', '#7a2fd0', '#ffffff'], metal: 'mdl', neon: 'bpc' },
  // The leopard: coat, spots, rings
  skin34: { colors: ['#f2ab2c', '#b8671a', '#1d1207'], metal: 'msd', neon: 'bpc' },
  // The tiger: coat, belly, stripes
  skin35: { colors: ['#ff8a1c', '#fff3e0', '#160c06'], metal: 'mld', neon: 'bbc' },
  // The watermelon: light stripes, dark ones, thread
  skin36: { colors: ['#7cc94a', '#1f6b2a', '#f4f0b8'], metal: 'mdl', neon: 'cbp' },
  // Jupiter: light bands, dark ones, the spot
  skin37: { colors: ['#f1dcb8', '#b5703c', '#a8381c'], metal: 'msd', neon: 'bcp' },
  // The scales: scale, its light, between them
  skin38: { colors: ['#2f9e4f', '#a6ee4e', '#0b3319'], metal: 'mld', neon: 'bpc' },
  // The volleyball: outer strips, middle ones, seams
  skin39: { colors: ['#ffd23c', '#1f5fd0', '#0d2350'], metal: 'msd', neon: 'bpc' },
};
/** Any other (the retired ones, src/sim/constants.ts, never picked). */
const PLAIN: SkinLook = { colors: ['#8080ff', '#0000ff', '#000080'], metal: 'lmd', neon: 'cbp' };

/** The metals' tones. */
const METALS: Record<'gold' | 'chrome', Record<string, string>> = {
  gold: { m: '#ffbb38', l: '#fff0b0', s: '#a86a14', d: '#5a3200' },
  chrome: { m: '#cfd7e4', l: '#ffffff', s: '#77818f', d: '#23272f' },
};
/** The neon's: lit lines and areas on a dark Orb. */
const NEONS: Record<string, string> = { b: '#0c1430', c: '#00f0ff', p: '#ff2bd6', o: '#050812' };

/** The skin's own colours. */
export const ownColors = (skin: string): SkinColors => (LOOKS[skin] ?? PLAIN).colors;

/** Whether the skin's drawing has its colour `i` (0 to 2) at all. */
export const usesColor = (skin: string, i: number): boolean => (LOOKS[skin] ?? PLAIN).metal[i] !== '-';

export const sameColors = (a: SkinColors, b: SkinColors): boolean => a.every((c, i) => c.toLowerCase() === b[i].toLowerCase());

/** Ready-made sets to paint any skin with (until 31/12/2026, ten shades of one colour each). */
export const PRESETS: SkinColors[] = [
  ['#ffffff', '#e5343f', '#1a1b22'],
  ['#ffffff', '#1a1b22', '#9aa1ad'],
  ['#ffd84a', '#1f5fd0', '#0d2350'],
  ['#ffdf3a', '#12a04a', '#123f9c'],
  ['#ffe14d', '#ff6a1a', '#7a1708'],
  ['#b8f36b', '#2fae4e', '#0d3b1f'],
  ['#7df0dd', '#ff5a8a', '#2b1646'],
  ['#8fe3ff', '#2f8fe0', '#0b2a5c'],
  ['#ff9ad5', '#8a2fe0', '#2a0f5e'],
  ['#ffe9c4', '#c2553a', '#3a1a12'],
];

/** Three colours that go together: a light one, a vivid one and a dark one, of the same hue or of three near or facing ones. */
export function randomColors(): SkinColors {
  const hue = Math.random() * 360;
  const step = [0, 40, 180][Math.floor(Math.random() * 3)];
  return [hslHex((hue + step) % 360, 0.95, 0.72), hslHex(hue, 0.85, 0.5), hslHex((hue + 360 - step / 4) % 360, 0.8, 0.18)];
}

function hslHex(h: number, s: number, l: number): string {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** The skin as it is when nobody painted it, in a finish or none (the gallery, the waves' prizes). */
export function ownLook(skin: string, finish?: Finish): SkinInfo {
  const [red, green, blue] = ownColors(skin);
  return { skin, redDecal: hexToRgb(red), greenDecal: hexToRgb(green), blueDecal: hexToRgb(blue), ...(finish ? { finish } : {}) };
}

/** The three colours a skin's drawing takes: the ones it wears, or with a finish the metal's tones or the neon's. */
export function drawnColors(info: SkinInfo): [SkinInfo['redDecal'], SkinInfo['greenDecal'], SkinInfo['blueDecal']] {
  if (!info.finish) return [info.redDecal, info.greenDecal, info.blueDecal];
  const look = LOOKS[info.skin] ?? PLAIN;
  const tones = info.finish === 'neon' ? NEONS : METALS[info.finish];
  const tone = (i: number) => hexToRgb(tones[(info.finish === 'neon' ? look.neon : look.metal)[i]] ?? '#808080');
  return [tone(0), tone(1), tone(2)];
}
