// The graphics options (Erick, 26/11/2026, the desktop program's Settings, Graphics tab): the blood, the image's
// resolution, the particles, a frame-rate cap and an FPS counter. Kept with the rest ("madorbs." keys: the desktop
// program's save file has them). ClientGame reads them every frame (`version` says when they changed).

export type Quality = 'high' | 'medium' | 'low';
export type Effects = 'full' | 'low';

export interface Graphics {
  /** Blood on the hits and the floor (Effects.spawnBlood). */
  blood: boolean;
  /** The image drawn at this share of the screen's pixels (renderer.setPixelRatio). */
  quality: Quality;
  /** The particles of every effect, all of them or `PARTICLES.low` of them (ParticleEngine.dkpCreateParticleEx). */
  effects: Effects;
  /** Frames a second at most (0: as many as the screen shows). */
  fps: number;
  /** The frames a second in a corner of the game. */
  showFps: boolean;
}

export const QUALITY_SCALE: Record<Quality, number> = { high: 1, medium: 0.75, low: 0.5 };
export const PARTICLES: Record<Effects, number> = { full: 1, low: 0.4 };
export const FPS_CAPS = [30, 60, 120, 144, 0] as const;

const KEY = 'madorbs.graphics';
const DEFAULT: Graphics = { blood: true, quality: 'high', effects: 'full', fps: 0, showFps: false };

function load(): Graphics {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Graphics> | null;
    if (!raw) return { ...DEFAULT };
    return {
      blood: typeof raw.blood === 'boolean' ? raw.blood : DEFAULT.blood,
      quality: raw.quality && raw.quality in QUALITY_SCALE ? raw.quality : DEFAULT.quality,
      effects: raw.effects && raw.effects in PARTICLES ? raw.effects : DEFAULT.effects,
      fps: (FPS_CAPS as readonly number[]).includes(raw.fps ?? -1) ? raw.fps! : DEFAULT.fps,
      showFps: typeof raw.showFps === 'boolean' ? raw.showFps : DEFAULT.showFps,
    };
  } catch {
    return { ...DEFAULT };
  }
}

let current: Graphics = typeof localStorage === 'undefined' ? { ...DEFAULT } : load();
/** Bumped at every change: ClientGame applies the resolution again when it moved. */
export let graphicsVersion = 0;

export function graphics(): Graphics {
  return current;
}

export function setGraphics(change: Partial<Graphics>): void {
  current = { ...current, ...change };
  graphicsVersion++;
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: this visit keeps them */
  }
}

export const defaultGraphics = (): boolean => (Object.keys(DEFAULT) as (keyof Graphics)[]).every((k) => current[k] === DEFAULT[k]);

export function resetGraphics(): void {
  setGraphics({ ...DEFAULT });
}
