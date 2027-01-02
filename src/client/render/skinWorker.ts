// The page's worker for the skins' pixels (skinPaint.ts): asked by skinPainter.ts.
import { paintSkin, type PaintJob } from './skinPaint';

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: PaintJob }>) => {
  const painted = paintSkin(job);
  self.postMessage({ id, painted }, { transfer: [painted.data.buffer as ArrayBuffer] });
};
