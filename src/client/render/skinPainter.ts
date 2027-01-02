// The menu's skins worked out away from the page (Erick, 02/01/2027, on a weak notebook: "quando clico para trocar de skin,
// demora mais de 1seg"): the big Orb's skin takes 0.1 s on a good computer and ten times that on a weak one, and the page stood
// still meanwhile. A worker does it (skinWorker.ts) while the page goes on; where there is none, the page does it as before.
import { paintSkin, type Painted, type PaintJob } from './skinPaint';

const waiting = new Map<number, { job: PaintJob; done: (p: Painted) => void }>();
let asked = 0;
/** undefined: not started yet; null: none here (an old browser, or it failed). */
let worker: Worker | null | undefined;

function start(): Worker | null {
  try {
    const w = new Worker(new URL('./skinWorker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data: { id, painted } }: MessageEvent<{ id: number; painted: Painted }>) => {
      waiting.get(id)?.done(painted);
      waiting.delete(id);
    };
    // (its file didn't come, or it broke: what it was asked for is done here, and so is the rest)
    w.onerror = (e) => {
      e.preventDefault();
      w.terminate();
      worker = null;
      for (const { job, done } of waiting.values()) done(paintSkin(job));
      waiting.clear();
    };
    return w;
  } catch {
    return null;
  }
}

/** The same as paintSkin, later, without the page standing still for it. */
export function paintLater(job: PaintJob): Promise<Painted> {
  const w = (worker ??= worker === undefined ? start() : null);
  if (!w) return Promise.resolve(paintSkin(job));
  const id = ++asked;
  return new Promise((done) => {
    waiting.set(id, { job, done });
    w.postMessage({ id, job });
  });
}
