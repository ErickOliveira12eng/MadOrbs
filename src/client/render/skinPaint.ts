// A skin's pixels for an Orb: its drawing made bigger (skinUpscale.ts, the slow part, kept: the same whatever the colours),
// painted in the Orb's colours or lit as a neon sign (neonMix.ts). Neither three.js nor the page here: it runs in the page's
// worker too (skinWorker.ts, skinPainter.ts).
import { neonMix } from './neonMix';
import { recolorMix, upscaleSkinMix, type SkinMix, type SkinPixels } from './skinUpscale';

type Rgb = readonly [number, number, number];

export interface PaintJob {
  /** The skin's name and its picture. */
  skin: string;
  base: SkinPixels;
  /** How many times bigger than that picture. */
  scale: number;
  /** For a big still picture: its edges rounded (upscaleSkinMix). */
  still: boolean;
  /** The three colours, or the neon's tones (neonTones). */
  paint: readonly [Rgb, Rgb, Rgb] | string;
}

/** The drawings made bigger, per skin and scale, the least recently used first. */
const mixes = new Map<string, SkinMix>();
/** The most they take: 12 of the menu's big ones. */
const MIX_BYTES = 12 * 1024 * 512 * 4;

function mixOf({ skin, base, scale, still }: PaintJob): SkinMix {
  const key = `${skin}|${scale}|${still}`;
  let mix = mixes.get(key);
  if (mix) mixes.delete(key);
  else mix = upscaleSkinMix(base, scale, still);
  mixes.set(key, mix);
  // (a match's skin is 128 KB, the start screen's big Orb 2 MB)
  let bytes = 0;
  for (const m of mixes.values()) bytes += m.mix.length;
  for (const [k, m] of mixes) {
    if (mixes.size <= 32 && bytes <= MIX_BYTES) break;
    bytes -= m.mix.length;
    mixes.delete(k);
  }
  return mix;
}

export interface Painted {
  data: Uint8Array;
  width: number;
  height: number;
}

export function paintSkin(job: PaintJob): Painted {
  const mix = mixOf(job);
  const data = typeof job.paint === 'string' ? neonMix(mix, job.paint) : recolorMix(mix, job.paint);
  return { data, width: mix.width, height: mix.height };
}
