// The 64x32 skins, recoloured (Player::updateSkin) at a higher resolution for the big orbs of the
// start screen. A skin is a map of how much of each decal colour goes on each texel; most are drawn
// with hard edges, a few with soft gradients. Each texel's mix is interpolated (Catmull-Rom), then,
// where the texels around are pure colours (a drawn edge), pushed back towards its strongest colour:
// edges come out as smooth, sharp curves instead of blurry blocks, gradients stay gradients.

export interface SkinPixels {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

type Rgb = readonly [number, number, number];

/**
 * How hard the strongest colour wins on an edge, for each time the skin is made bigger (higher = sharper): an edge comes
 * out about one pixel of the new picture wide, with either curve below (the B-spline's own edges are softer). The same
 * hardness at every size (10, right for 8x) left no soft pixel on the edges of the 256x128 skins, only 1x or 2x bigger
 * here: teeth along every slanted line (Erick, 31/12/2026: the Fita "com o desenho tremido").
 */
const SHARPNESS = { catmullRom: 1.25, bSpline: 2 };
/** From this many texels wide a skin's edges take the B-spline when enlarged: its drawing's thinnest lines are wide enough. */
const DETAILED = 256;

/** A skin's colour mix, `scale` times bigger: per pixel the share (0..255) of red, green, blue decal and black. */
export interface SkinMix {
  mix: Uint8Array;
  width: number;
  height: number;
}

/**
 * The skin's mix `scale` times bigger (the slow part: once per skin, whatever the colours). The
 * skin wraps around the orb horizontally; vertically it stops at the poles. `still`: for a big still picture.
 */
export function upscaleSkinMix(src: SkinPixels, scale: number, still = false): SkinMix {
  const { width: w, height: h, data } = src;
  const smooth = still || (w >= DETAILED && scale > 1);
  // Mix of each texel: red, green, blue decal and black (a texel with no colour at all)
  const mix = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const sum = r + g + b;
    if (sum === 0) mix[i * 4 + 3] = 1;
    else {
      mix[i * 4] = r / sum;
      mix[i * 4 + 1] = g / sum;
      mix[i * 4 + 2] = b / sum;
    }
  }
  const at = (x: number, y: number) => ((Math.min(h - 1, Math.max(0, y)) * w + (((x % w) + w) % w)) * 4);

  // A drawn edge goes from one pure colour to another in a single texel (at most one mixed texel
  // in between: the drawing's own antialiasing); a gradient has several mixed texels in a row.
  // Only the pure texels, and the mixed ones between two different pure colours, are sharpened
  const purity = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) purity[i] = smoothstep(0.8, 0.97, Math.max(mix[i * 4], mix[i * 4 + 1], mix[i * 4 + 2], mix[i * 4 + 3]));
  const purityAt = (x: number, y: number) => purity[at(x, y) / 4];
  const diff = (a: number, b: number) =>
    (Math.abs(mix[a] - mix[b]) + Math.abs(mix[a + 1] - mix[b + 1]) + Math.abs(mix[a + 2] - mix[b + 2]) + Math.abs(mix[a + 3] - mix[b + 3])) / 2;
  const pure = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let p = purityAt(x, y);
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const a = at(x - dx, y - dy);
        const b = at(x + dx, y + dy);
        p = Math.max(p, Math.min(purity[a / 4], purity[b / 4]) * smoothstep(0.5, 0.9, diff(a, b)));
      }
      pure[y * w + x] = p;
    }
  }
  const pureAt = (x: number, y: number) => pure[at(x, y) / 4];

  // The texels whose 4x4 around (the ones the curve below takes) are all of one pure colour, most of a drawn skin: that
  // colour, nothing to work out
  const flat = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = at(x, y);
      let same = Math.max(mix[p], mix[p + 1], mix[p + 2], mix[p + 3]) === 1 ? 1 : 0;
      for (let j = -1; j < 3 && same; j++) {
        for (let i = -1; i < 3 && same; i++) {
          const q = at(x + i, y + j);
          if (mix[q] !== mix[p] || mix[q + 1] !== mix[p + 1] || mix[q + 2] !== mix[p + 2] || mix[q + 3] !== mix[p + 3]) same = 0;
        }
      }
      flat[y * w + x] = same;
    }
  }

  // Catmull-Rom weights of the 4 texels around each sub-position (the scale is a whole number)
  const kernels: number[][] = [];
  const offsets: number[] = [];
  // (`smooth`, a big still picture or a detailed skin: the edges' colour from a cubic B-spline, which rounds the drawing's
  // one-texel steps where Catmull-Rom passes through them; Erick, 06/12/2026: the share picture's yin-yang came out stepped)
  const edgeKernels: number[][] = [];
  for (let s = 0; s < scale; s++) {
    const u = (s + 0.5) / scale - 0.5;
    const i0 = Math.floor(u);
    offsets.push(i0);
    kernels.push(catmullRom(u - i0));
    edgeKernels.push(smooth ? bSpline(u - i0) : catmullRom(u - i0));
  }

  const sharpness = (smooth ? SHARPNESS.bSpline : SHARPNESS.catmullRom) * scale;
  const W = w * scale;
  const H = h * scale;
  // The curve across, each row of the skin made `scale` times wider; the loop below takes it down
  const across = (k: number[][]) => {
    const rows = new Float32Array(W * h * 4);
    for (let y = 0; y < h; y++) {
      for (let X = 0; X < W; X++) {
        const x0 = Math.floor(X / scale) + offsets[X % scale];
        const o = (y * W + X) * 4;
        for (let i = 0; i < 4; i++) {
          const p = at(x0 - 1 + i, y);
          const by = k[X % scale][i];
          for (let c = 0; c < 4; c++) rows[o + c] += by * mix[p + c];
        }
      }
    }
    return rows;
  };
  const wide = across(kernels);
  const wideEdges = smooth ? across(edgeKernels) : wide;
  const out = new Uint8Array(W * H * 4);
  // How drawn (hard-edged) each pixel is: the pole's smoothing leaves those alone
  const drawn = new Float32Array(W * H);
  const m = [0, 0, 0, 0];
  const e = [0, 0, 0, 0];
  const sharp = [0, 0, 0, 0];
  for (let Y = 0; Y < H; Y++) {
    const ty = Math.floor(Y / scale);
    const y0 = ty + offsets[Y % scale];
    const ky = kernels[Y % scale];
    const ey = edgeKernels[Y % scale];
    const fy = (Y + 0.5) / scale - 0.5 - y0;
    for (let X = 0; X < W; X++) {
      const tx = Math.floor(X / scale);
      const x0 = tx + offsets[X % scale];
      const fx = (X + 0.5) / scale - 0.5 - x0;
      const p0 = at(x0, y0);
      if (flat[p0 / 4]) {
        const o = (Y * W + X) * 4;
        for (let c = 0; c < 4; c++) out[o + c] = mix[p0 + c] * 255;
        drawn[Y * W + X] = 1;
        continue;
      }
      m[0] = m[1] = m[2] = m[3] = 0;
      e[0] = e[1] = e[2] = e[3] = 0;
      for (let j = 0; j < 4; j++) {
        const q = (Math.min(h - 1, Math.max(0, y0 - 1 + j)) * W + X) * 4;
        for (let c = 0; c < 4; c++) {
          m[c] += ky[j] * wide[q + c];
          if (smooth) e[c] += ey[j] * wideEdges[q + c];
        }
      }
      // The curve overshoots a little next to edges
      let sum = 0;
      for (let c = 0; c < 4; c++) sum += m[c] = Math.max(0, m[c]);
      if (sum <= 0) {
        m[3] = sum = 1;
      }
      // How pure the texels around are (bilinear, so the sharpening fades in without seams)
      const s =
        (pureAt(x0, y0) * (1 - fx) + pureAt(x0 + 1, y0) * fx) * (1 - fy) + (pureAt(x0, y0 + 1) * (1 - fx) + pureAt(x0 + 1, y0 + 1) * fx) * fy;
      let sharpSum = 0;
      if (s > 0) {
        // (the B-spline's weights are never negative: no overshoot to clip)
        const src2 = smooth ? e : m;
        const sum2 = smooth ? e[0] + e[1] + e[2] + e[3] || 1 : sum;
        for (let c = 0; c < 4; c++) sharpSum += sharp[c] = (src2[c] / sum2) ** sharpness;
      }
      drawn[Y * W + X] = s;
      const o = (Y * W + X) * 4;
      for (let c = 0; c < 4; c++) {
        const weight = (m[c] / sum) * (1 - s) + (sharpSum > 0 ? (sharp[c] / sharpSum) * s : (m[c] / sum) * s);
        out[o + c] = Math.round(weight * 255);
      }
    }
  }
  polarSmooth(out, drawn, softness(src), W, H, scale);
  return { mix: out, width: W, height: H };
}

/**
 * Near the poles a row of the skin wraps a smaller and smaller circle, and each texel of it ends as a thin slice
 * meeting the others in a star (Erick, 29/10/2026: the big orbs' "low quality"). Each row is smoothed around the orb
 * by as much as its circle shrinks: a texel's width there becomes about its height, so the pole comes out as a soft
 * disc; the rows near the middle are untouched. In a skin drawn with hard edges (`soft` near 0) the drawn parts,
 * `drawn` (1: drawn), stay as they are: their slices are the drawing's own (skin13's cells); in a painted one (soft
 * near 1: skin04, 11, 22, 23) its stripes are smoothed too, or the star stays.
 */
/**
 * How painted a skin is (0: drawn with hard edges, 1: painted, all gradients): the share of gradual steps (less than
 * 0.35 of a colour) among the colour changes between neighbouring texels; 0 for skin02, 10, 13, 0.93 for skin04.
 */
function softness(src: SkinPixels): number {
  const { width: w, height: h, data } = src;
  let soft = 0;
  let changed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = (y * w + x) * 4;
      for (const b of [(y * w + ((x + 1) % w)) * 4, y + 1 < h ? ((y + 1) * w + x) * 4 : -1]) {
        if (b < 0) continue;
        const d = (Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2])) / 510;
        if (d <= 0.04) continue;
        changed++;
        if (d < 0.35) soft++;
      }
    }
  }
  return smoothstep(0.3, 0.8, soft / Math.max(1, changed));
}

/** polarSmooth's strength: 1 makes a texel about as wide as it is high there; more, softer poles. */
const POLAR_SMOOTH = 2.5;

function polarSmooth(out: Uint8Array, drawn: Float32Array, soft: number, W: number, H: number, scale: number): void {
  const row = new Float32Array(W * 4);
  const acc = new Float32Array(W * 4);
  for (let Y = 0; Y < H; Y++) {
    const shrink = Math.sin((Math.PI * (Y + 0.5)) / H);
    // The box's width in pixels: a texel's height over its width there, less the texel itself
    const box = Math.min(W, Math.round(POLAR_SMOOTH * scale * (1 / Math.max(shrink, 1e-3) - 1)));
    if (box < 2) continue;
    const half = box >> 1;
    for (let i = 0; i < W * 4; i++) row[i] = out[Y * W * 4 + i];
    // Twice a box (near a Gaussian), wrapping around the orb
    for (let pass = 0; pass < 2; pass++) {
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let k = -half; k <= half; k++) sum += row[(((k % W) + W) % W) * 4 + c];
        for (let X = 0; X < W; X++) {
          acc[X * 4 + c] = sum / (2 * half + 1);
          sum += row[(((X + half + 1) % W) * 4) + c] - row[(((X - half) % W + W) % W) * 4 + c];
        }
      }
      row.set(acc);
    }
    for (let i = 0; i < W * 4; i++) {
      const keep = drawn[Y * W + (i >> 2)] * (1 - soft);
      out[Y * W * 4 + i] = Math.round(row[i] * (1 - keep) + out[Y * W * 4 + i] * keep);
    }
  }
}

/** Player::updateSkin on a mix: finalColor = redDecal * r + greenDecal * g + blueDecal * b (RGBA bytes). */
export function recolorMix(src: SkinMix, decals: readonly [Rgb, Rgb, Rgb]): Uint8Array {
  const { mix } = src;
  const out = new Uint8Array(mix.length);
  const [[rr, rg, rb], [gr, gg, gb], [br, bg, bb]] = decals;
  for (let o = 0; o < mix.length; o += 4) {
    const r = mix[o];
    const g = mix[o + 1];
    const b = mix[o + 2];
    out[o] = Math.min(255, rr * r + gr * g + br * b);
    out[o + 1] = Math.min(255, rg * r + gg * g + bg * b);
    out[o + 2] = Math.min(255, rb * r + gb * g + bb * b);
    out[o + 3] = 255;
  }
  return out;
}

function bSpline(t: number): number[] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [(1 - t) ** 3 / 6, (3 * t3 - 6 * t2 + 4) / 6, (-3 * t3 + 3 * t2 + 3 * t + 1) / 6, t3 / 6];
}

function catmullRom(t: number): number[] {
  const t2 = t * t;
  const t3 = t2 * t;
  return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2];
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
