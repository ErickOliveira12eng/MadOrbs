// The sounds of the chest's opening (scene.ts): the game's own files and five made here (the build-up, the deep boom, the
// whoosh, and each material's chime), through one limiter, so its big moment is loud and never cracks. They follow the
// player's effects volume and mute, and go around the crowd's level (audio.ts), which would turn the blast down.
import { audio, type SoundHandle } from '../audio/audio';
import type { Finish } from '../../sim/finishes';

type Synth = 'riser' | 'boom' | 'whoosh' | `chime-${Finish}`;

const wav = (...names: string[]): [string, string][] => names.map((n) => [n, `/assets/sounds/${n}.wav`]);
const FILES = new Map<string, string>([
  ...wav('DualMachineGun', 'Sniper', 'PhotonStart', 'Explosion1', 'GrenadeRebond', 'douille1', 'douille2', 'douille3', 'ric1', 'ric2', 'ric3', 'ric4', 'ric5', 'Heartbeat', 'equip', 'hit', 'cheerBlueTeam'),
  ['unstoppable', '/assets/sounds/announcer/unstoppable.wav'],
  ['unlock', '/assets/sounds/ui/unlock.mp3'],
  ['buy3', '/assets/sounds/ui/buy3.mp3'],
]);

/** The end of the chain: everything through one limiter, then the player's effects volume. */
function desk(ctx: BaseAudioContext, to: AudioNode): { input: AudioNode; out: AudioNode } {
  const input = ctx.createGain();
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -9;
  lim.knee.value = 6;
  lim.ratio.value = 12;
  lim.attack.value = 0.002;
  lim.release.value = 0.18;
  const out = ctx.createGain();
  out.gain.value = 0.8;
  input.connect(lim).connect(out).connect(to);
  return { input, out };
}

let noise: AudioBuffer | null = null;
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (noise?.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}

type Out = { ctx: BaseAudioContext; to: AudioNode; t: number };
/** A volume's points (seconds, level) from `t` on. */
const env = (g: AudioParam, points: [number, number][], t: number): void => {
  g.setValueAtTime(Math.max(1e-4, points[0][1]), t + points[0][0]);
  for (const [at, v] of points.slice(1)) g.exponentialRampToValueAtTime(Math.max(1e-4, v), t + at);
};
function tone({ ctx, to, t }: Out, type: OscillatorType, from: number, till: number, len: number, points: [number, number][], detune = 0): void {
  const o = ctx.createOscillator();
  o.type = type;
  o.detune.value = detune;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(till, t + len);
  const g = ctx.createGain();
  env(g.gain, points, t);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + len + 0.05);
}
function hiss({ ctx, to, t }: Out, type: BiquadFilterType, from: number, till: number, q: number, len: number, points: [number, number][]): void {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer(ctx);
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(till, t + len);
  const g = ctx.createGain();
  env(g.gain, points, t);
  s.connect(f).connect(g).connect(to);
  s.start(t);
  s.stop(t + len + 0.05);
}
const NOTES: Record<Finish, number[]> = {
  gold: [523.25, 659.25, 783.99, 1046.5, 1318.5],
  chrome: [587.33, 739.99, 987.77, 1174.7, 1480],
  neon: [440, 554.37, 659.25, 880, 1108.7, 1318.5, 1760],
};
/** The sounds made here. `len`: how long the build-up is. */
function synth(what: Synth, out: Out, len = 1.15): void {
  if (what === 'riser') {
    hiss(out, 'bandpass', 240, 5200, 1.1, len, [[0, 0.004], [len * 0.7, 0.16], [len, 0.42]]);
    tone(out, 'sawtooth', 46, 190, len, [[0, 0.01], [len, 0.14]]);
    tone(out, 'sawtooth', 46, 190, len, [[0, 0.01], [len, 0.14]], 14);
    return;
  }
  if (what === 'boom') {
    tone(out, 'sine', 125, 27, 1.7, [[0, 0.001], [0.012, 1], [0.35, 0.7], [1.7, 0.001]]);
    hiss(out, 'lowpass', 2600, 70, 0.7, 1.9, [[0, 0.9], [0.12, 0.6], [1.9, 0.001]]);
    return;
  }
  if (what === 'whoosh') {
    hiss(out, 'bandpass', 380, 1900, 0.8, 0.42, [[0, 0.002], [0.2, 0.32], [0.42, 0.002]]);
    return;
  }
  const m = what.slice(6) as Finish;
  const step = m === 'neon' ? 0.062 : 0.078;
  NOTES[m].forEach((f, i) => {
    const o = { ...out, t: out.t + i * step };
    const long = i === NOTES[m].length - 1 ? 1.9 : 0.85;
    tone(o, m === 'neon' ? 'sawtooth' : 'triangle', f, f, long, [[0, 0.001], [0.008, m === 'neon' ? 0.085 : 0.2], [long, 0.001]]);
    tone(o, 'sine', f * (m === 'chrome' ? 2.76 : 2), f * (m === 'chrome' ? 2.76 : 2), long * 0.7, [[0, 0.001], [0.006, 0.085], [long * 0.7, 0.001]], 5);
  });
  // The chord under them
  const root = NOTES[m][0] / 2;
  for (const k of [1, 1.4983, 2]) tone(out, m === 'neon' ? 'sawtooth' : 'sine', root * k, root * k, 2.4, [[0, 0.001], [0.05, m === 'neon' ? 0.035 : 0.1], [2.4, 0.001]], k * 4);
}

export interface SoundLook {
  rate?: number;
  /** -1 (left) to 1. */
  pan?: number;
  /** Cut above this (Hz). */
  low?: number;
  /** For how long at most (s), faded out at the end. */
  len?: number;
  /** The speed moved by up to this share, for a sound that repeats. */
  vary?: number;
  /** Left out when the last one of it started less than this ago (s). */
  gap?: number;
}

export class ChestSounds {
  /** The scene's clock (s). */
  now = 0;
  private mix: ReturnType<typeof desk> | null = null;
  private readonly files = new Map<string, SoundHandle>();
  private readonly last = new Map<string, number>();

  /** From a click or a tap (browsers play nothing before one): the files asked for, the mix on. Resolves with them in. */
  async wake(): Promise<void> {
    audio.unlock();
    const [ctx, to] = [audio.context, audio.sceneInput];
    if (ctx && to && !this.mix) this.mix = desk(ctx, to);
    for (const [name, url] of FILES) if (!this.files.has(name)) this.files.set(name, audio.load(url));
    await Promise.all([...FILES.values()].map((url) => audio.loadAsync(url)));
  }

  play(what: string, vol = 1, { rate = 1, pan = 0, low, len, vary = 0, gap = 0 }: SoundLook = {}): void {
    if (gap && this.now - (this.last.get(what) ?? -9) < gap) return;
    this.last.set(what, this.now);
    const ctx = audio.context;
    if (!ctx || !this.mix || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const side = ctx.createStereoPanner();
    side.pan.value = Math.max(-1, Math.min(1, pan));
    const g = ctx.createGain();
    g.gain.value = vol;
    g.connect(side).connect(this.mix.input);
    if (!FILES.has(what)) return synth(what as Synth, { ctx, to: g, t }, len);
    const buffer = this.files.get(what)?.buffer;
    if (!buffer) return;
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    if (low) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = low;
      s.connect(f).connect(g);
    } else s.connect(g);
    s.start(t);
    if (!len) return;
    g.gain.setValueAtTime(vol, t + len * 0.6);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    s.stop(t + len + 0.02);
  }

  /** A sound of the game's effects (fx/effects.ts): mixed in here; their blasts have the scene's own, timed with the slow motion. */
  effect(url: string, x: number, volume: number): void {
    const name = url.slice(url.lastIndexOf('/') + 1).replace(/\.\w+$/, '');
    if (name !== 'Explosion1') this.play(name, (volume / 255) * (name.startsWith('ric') ? 0.42 : 0.5), { pan: x * 0.22, vary: 0.05 });
  }

  /** The window closed: what still rings fades out. */
  close(): void {
    const { mix } = this;
    const ctx = audio.context;
    this.mix = null;
    if (!mix || !ctx) return;
    (mix.out as GainNode).gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    setTimeout(() => mix.out.disconnect(), 900);
  }
}
