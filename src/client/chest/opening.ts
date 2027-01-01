// The chest's window: the scene (scene.ts) over the whole page, and what is written over it, the chest's life, the
// material, the names and, once an Orb is won, the buttons. Shot with the mouse, a finger, the keyboard (space or Enter;
// the arrows or 1 to 3 choose) or the controller (A, the stick). Loaded only when a chest opens (band.ts); who opens it
// (src/menu/chest.ts) draws the prizes and keeps them, here they are only shown.
import './opening.css';
import { bigNum, t } from '../../i18n';
import { icon } from '../../menu/icons';
import { touchOnly } from '../../menu/pcOnly';
import type { Finish } from '../../sim/finishes';
import type { SkinInfo } from '../../sim/player';
import { audio } from '../audio/audio';
import { CROSSHAIR_SIZES, crosshair, crosshairShapes } from '../crosshair';
import { ownLook } from '../skins';
import { orbName } from '../wavesPrize';
import { CHEST_CORES, type ChestDraw } from './rules';
import { Opening, type Loot, type Phase } from './scene';

export interface ChestOptions {
  /** The player's Orb, as worn: it shoots. */
  me: SkinInfo;
  /** The chest's number on its plate, and whether it is there to be opened (after one, the next: "open another"). */
  next(): { number: number; ready: boolean };
  /** What it gives (null: nothing left to win, its Cores). The same until it is taken. */
  draw(): ChestDraw | null;
  /** This Orb was chosen, or the Cores came out (null). False: the chest is gone (opened in another tab). */
  take(skin: string | null): boolean;
  /** Put on the Orb just won. */
  wear(skin: string, finish: Finish): void;
  /** Where the click that opened it was: the crosshair starts there. */
  at?: At;
}
export type At = { x: number; y: number };

const NAMES = { gold: 'orb.finishGold', chrome: 'orb.finishChrome', neon: 'orb.finishNeon' } as const;
const COLORS: Record<Loot, string> = { gold: '#ffc93c', chrome: '#e6eeff', neon: '#28efff', cores: '#5ff0e0' };
/** A scene slower than this on average (s a frame) is drawn with fewer pixels. */
const SLOW = 1 / 38;

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const show = (el: HTMLElement | SVGElement, on: number): void => {
  el.style.opacity = on.toFixed(3);
  el.style.visibility = on > 0.01 ? 'visible' : 'hidden';
};

/** The chest opened, and maybe another after it. Resolves when the window closes; rejects if its scene can't be made. */
export const playChest = (options: ChestOptions): Promise<void> => new Promise((done, failed) => new ChestWindow(options, done, failed));

class ChestWindow {
  private readonly root = document.createElement('div');
  private readonly canvas: HTMLCanvasElement;
  private readonly el: Record<'life' | 'bar' | 'name' | 'say' | 'big' | 'end' | 'what' | 'line' | 'wear' | 'again' | 'shut' | 'live', HTMLElement>;
  private readonly aim: SVGElement;
  private readonly names: HTMLElement[];
  private scene: Opening | null = null;
  private draw: ChestDraw | null = null;
  /** What the player holds: it decides the words, and whether the crosshair shows. */
  private by: 'mouse' | 'finger' | 'keys' | 'pad';
  private pressed = false;
  private pointer: { x: number; y: number } | null;
  /** The controller's buttons held, as last seen. */
  private held = { a: true, left: true, right: true };
  private readonly ends = new AbortController();
  private raf = 0;
  private last = 0;
  private pace = { frames: 0, time: 0 };
  private closed = false;
  private readonly before = document.activeElement as HTMLElement | null;

  constructor(private readonly options: ChestOptions, private readonly done: () => void, private readonly failed: (why: unknown) => void) {
    const keys = document.documentElement.classList.contains('pad-nav');
    this.by = touchOnly() ? 'finger' : !keys ? 'mouse' : this.pad ? 'pad' : 'keys';
    this.pointer = (this.by === 'mouse' && options.at) || null;
    const look = crosshair();
    const size = Math.round(56 * CROSSHAIR_SIZES[look.size]);
    this.root.className = 'modal chest-open';
    this.root.dataset.pad = 'own';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.innerHTML =
      `<canvas tabindex="0"></canvas>` +
      `<div class="co-hud" aria-hidden="true"><div class="co-life" data-el="life"><b data-el="name"></b><i><em data-el="bar"></em></i></div>` +
      `<p class="co-say" data-el="say"></p><p class="co-big" data-el="big"></p>${'<span class="co-nm"></span>'.repeat(3)}` +
      `<svg class="co-aim" viewBox="-28 -28 56 56" width="${size}" height="${size}" style="margin:${-size / 2}px">${crosshairShapes(look)}</svg></div>` +
      `<div class="co-end" data-el="end" hidden><p><b data-el="what"></b><span data-el="line"></span></p><div>` +
      `<button type="button" class="go" data-el="wear">${t('chest.wear')}</button><button type="button" data-el="again">${t('chest.again')}</button>` +
      `<button type="button" data-el="shut">${t('controls.close')}</button></div></div>` +
      `<button type="button" class="icon-btn modal-close" aria-label="${t('controls.close')}">${icon('x', 22)}</button>` +
      `<p class="co-wait">${t('menu.loading')}</p><p class="co-live" data-el="live" aria-live="polite"></p>`;
    this.el = Object.fromEntries([...this.root.querySelectorAll<HTMLElement>('[data-el]')].map((e) => [e.dataset.el, e])) as typeof this.el;
    this.canvas = this.root.querySelector('canvas')!;
    this.aim = this.root.querySelector('.co-aim')!;
    this.names = [...this.root.querySelectorAll<HTMLElement>('.co-nm')];
    for (const e of [this.el.life, this.el.say, this.el.big, this.aim, ...this.names]) show(e, 0);
    document.body.append(this.root);
    this.canvas.focus({ preventScroll: true });
    audio.setAside(true);

    const on = { signal: this.ends.signal };
    this.root.querySelector('.modal-close')!.addEventListener('click', () => this.close(), on);
    this.el.shut.addEventListener('click', () => this.close(), on);
    this.el.wear.addEventListener('click', () => this.wear(), on);
    this.el.again.addEventListener('click', () => void this.another(), on);
    // (before anything under the window: a run's end and the game have keys of their own)
    window.addEventListener('keydown', (e) => this.key(e), { ...on, capture: true });
    window.addEventListener('keyup', (e) => {
      e.stopImmediatePropagation();
      if (e.key === ' ' || e.key === 'Enter') this.release();
    }, { ...on, capture: true });
    window.addEventListener('blur', () => this.release(), on);
    this.pointing(on);
    void this.start();
  }

  private async start(): Promise<void> {
    try {
      const { number } = this.options.next();
      this.call(number);
      const sounds = (scene: Opening) => Promise.race([scene.sounds.wake().catch(() => undefined), new Promise((r) => setTimeout(r, 4000))]);
      const [scene] = await Promise.all([Opening.make(this.canvas, number, this.options.me), document.fonts.load('40px "Lilita One"').catch(() => undefined)]);
      if (this.closed) return scene.dispose();
      this.scene = scene;
      scene.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      scene.onPhase = (phase) => this.phase(phase);
      await Promise.all([this.fill(), sounds(scene)]);
      if (this.closed) return;
      scene.warm();
      this.root.querySelector('.co-wait')!.remove();
      this.root.classList.add('on');
      if (this.pointer) scene.point(this.pointer.x, this.pointer.y);
      new ResizeObserver(() => {
        if (this.closed) return;
        scene.resize();
        scene.frame(0);
      }).observe(this.canvas);
      this.last = performance.now();
      this.raf = requestAnimationFrame((now) => this.frame(now));
    } catch (e) {
      this.end();
      this.failed(e);
    }
  }

  /** The next chest's prizes, on their Orbs. */
  private async fill(): Promise<void> {
    this.draw = this.options.draw();
    await this.scene!.load(this.draw?.finish ?? 'cores', this.draw?.skins.map((skin) => ownLook(skin, this.draw!.finish)));
  }

  private call(number: number): void {
    this.root.setAttribute('aria-label', (this.el.name.textContent = t('chest.name', { n: number })));
    this.canvas.setAttribute('aria-label', `${t('chest.name', { n: number })}. ${this.hint}`);
  }

  /** How to shoot, in the words of what the player holds. */
  private get hint(): string {
    if (this.by === 'finger') return t('chest.holdFinger');
    return this.by === 'mouse' ? t('chest.holdMouse') : t('chest.holdKey', { key: this.by === 'pad' ? 'A' : t('hud.space') });
  }

  // ---------------------------------------------------------------- what the player does

  private pointing(on: AddEventListenerOptions): void {
    const { canvas } = this;
    const at = (e: PointerEvent): void => {
      this.by = e.pointerType === 'touch' ? 'finger' : 'mouse';
      this.pointer = { x: e.clientX, y: e.clientY };
      this.scene?.point(e.clientX, e.clientY);
    };
    canvas.addEventListener('pointermove', at, on);
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      at(e);
      const { scene } = this;
      if (scene?.phase === 'pick') this.choose(scene.over(e.clientX, e.clientY));
      else this.press();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* gone already */
      }
    }, on);
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, () => this.release(), on);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), on);
  }

  private press(): void {
    const { scene } = this;
    if (!scene || !this.root.classList.contains('on')) return;
    // (a finger lets the sound play only once it lifts: asked again at every touch)
    audio.unlock();
    this.pressed = true;
    if (scene.phase === 'idle') scene.trigger(true);
    else if (scene.phase === 'pick') this.choose(scene.hover);
  }
  private release(): void {
    this.pressed = false;
    this.scene?.trigger(false);
  }

  /** Shoot at prize `i`. */
  private choose(i: number): void {
    const { scene, draw } = this;
    if (!scene || !draw || scene.phase !== 'pick' || !draw.skins[i]) return;
    scene.pick(i);
    // (won the moment it is shot at: whatever happens to the page from here on, it is his)
    if (scene.phase === 'pick' || this.options.take(draw.skins[i])) return;
    this.close();
  }

  /** The prize to the left (-1) or right of the one aimed at. */
  private step(d: number): void {
    const { scene } = this;
    if (!scene || scene.phase !== 'pick') return;
    const n = scene.looks.length;
    scene.aimAt(scene.hover < 0 ? Math.floor((n - 1) / 2) : Math.min(n - 1, Math.max(0, scene.hover + d)));
  }

  private key(e: KeyboardEvent): void {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (!e.repeat) this.close();
      return;
    }
    const buttons = [...this.root.querySelectorAll<HTMLElement>('button')].filter((b) => b.getClientRects().length);
    const d = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 0;
    const playing = !this.ended;
    if (e.key === 'Tab' || (d && !playing)) {
      // The focus goes round the window's own buttons
      e.preventDefault();
      document.documentElement.classList.add('pad-nav');
      const stops = playing ? [this.canvas, ...buttons] : buttons;
      const at = stops.indexOf(document.activeElement as HTMLElement);
      stops[(at + (d || (e.shiftKey ? -1 : 1)) + stops.length) % stops.length]?.focus();
      return;
    }
    if (!playing || document.activeElement?.tagName === 'BUTTON') return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      this.by = 'keys';
      this.press();
    } else if (d) {
      e.preventDefault();
      this.by = 'keys';
      this.step(d);
    } else if (e.key >= '1' && e.key <= '3') this.choose(Number(e.key) - 1);
  }

  private get pad(): Gamepad | null {
    return navigator.getGamepads?.().find((p) => p) ?? null;
  }
  /** The controller while the chest is being shot (the buttons at the end are src/menu/padNav.ts's, and B always). */
  private readPad(): void {
    const { pad } = this;
    if (!pad || this.ended) return;
    const [x = 0, y = 0] = pad.axes;
    const now = { a: !!pad.buttons[0]?.pressed || !!pad.buttons[7]?.pressed, left: !!pad.buttons[14]?.pressed || x < -0.55, right: !!pad.buttons[15]?.pressed || x > 0.55 };
    const was = this.held;
    this.held = now;
    if (now.a || now.left || now.right) this.by = 'pad';
    if (this.by !== 'pad') return;
    if (this.scene?.phase === 'idle' && Math.hypot(x, y) > 0.15) this.scene.point(this.canvas.clientWidth * (0.5 + x * 0.1), this.canvas.clientHeight * (0.44 + y * 0.1));
    if (now.a && !was.a) this.press();
    else if (!now.a && was.a) this.release();
    if (now.left && !was.left) this.step(-1);
    if (now.right && !was.right) this.step(1);
  }

  private wear(): void {
    const { scene, draw } = this;
    if (!scene || !draw || scene.phase !== 'prize') return;
    this.options.wear(draw.skins[scene.picked], draw.finish);
    scene.wear();
  }

  private async another(): Promise<void> {
    const { scene } = this;
    const { number, ready } = this.options.next();
    if (!scene || !ready) return this.close();
    this.el.end.hidden = true;
    this.root.dataset.pad = 'own';
    this.held = { a: true, left: true, right: true };
    await this.fill();
    if (this.closed) return;
    scene.reset(number);
    this.call(number);
    this.canvas.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- what the scene does

  /** An Orb won, or the Cores: the buttons. */
  private get ended(): boolean {
    return this.scene?.phase === 'prize' || this.scene?.phase === 'worn';
  }

  private phase(phase: Phase): void {
    const { scene, draw, el } = this;
    if (!scene) return;
    if (phase === 'pick' && draw) {
      el.live.textContent = `${t(NAMES[draw.finish])}. ${t('chest.pick')}: ${draw.skins.map((s, i) => `${i + 1}, ${orbName(s)}`).join('; ')}.`;
      if (this.by === 'keys' || this.by === 'pad') this.step(0);
    }
    if (phase === 'prize') {
      // (the Cores are kept as they come out: there is nothing to choose)
      if (!draw && !this.options.take(null)) return this.close();
      el.what.textContent = draw ? orbName(draw.skins[scene.picked]) : `+${bigNum(CHEST_CORES)} ${t('workshop.cores')}`;
      el.line.textContent = draw ? t('chest.yours', { what: t(NAMES[draw.finish]) }) : t('chest.coresGot', { n: bigNum(CHEST_CORES) });
      el.live.textContent = `${el.what.textContent}. ${el.line.textContent}`;
      el.wear.hidden = !draw;
      el.again.hidden = !this.options.next().ready;
    }
    if (phase === 'worn') {
      el.live.textContent = el.line.textContent = t('chest.worn');
      el.wear.hidden = true;
    }
    if (this.ended) delete this.root.dataset.pad;
  }

  private frame(now: number): void {
    if (this.closed || !this.scene) return;
    this.raf = requestAnimationFrame((n) => this.frame(n));
    const dt = (now - this.last) / 1000;
    this.last = now;
    this.readPad();
    if (this.closed) return;
    this.scene.frame(dt);
    this.write(this.scene);
    // A weak graphics card: fewer pixels, measured while it is being shot and never in the middle of the blast
    if (dt > 0.2 || this.scene.phase !== 'idle') return;
    this.pace.time += dt;
    if (++this.pace.frames < 40) return;
    if (this.pace.time / this.pace.frames > SLOW) this.scene.lighten();
    this.pace = { frames: 0, time: 0 };
  }

  /** What is written over the scene, moved by its clock. */
  private write(o: Opening): void {
    const { el, by } = this;
    const { time, phase } = o;
    const idle = phase === 'idle';
    const pick = phase === 'pick';
    show(el.life, idle ? 1 : phase === 'charge' ? clamp(1 - time * 4) : 0);
    el.bar.style.transform = `scaleX(${o.life})`;
    const say = pick ? t('chest.pick') : this.hint;
    if (el.say.textContent !== say) el.say.textContent = say;
    const beat = 0.5 + 0.5 * Math.sin(time * 5);
    show(el.say, idle && o.life === 1 ? 0.72 + 0.28 * beat : pick ? clamp((time - 1) * 4) * (0.72 + 0.28 * beat) : 0);
    // (to choose: between the prizes' names and the player's Orb)
    const mid = pick ? (o.spot(0).y + o.spot(0).r + 40 + o.meSpot.y - o.meRadius) / 2 : 0;
    el.say.style.top = pick ? `${mid.toFixed(1)}px` : 'auto';
    el.say.style.bottom = pick ? 'auto' : '';
    el.say.style.transform = `${pick ? 'translateY(-50%) ' : ''}scale(${1 + 0.03 * beat})`;
    // The material's name slams in
    const on = pick ? clamp((time - 0.42) / 0.14) : phase === 'shot' ? clamp(1 - time * 5) : 0;
    show(el.big, on);
    if (this.draw) el.big.textContent = `${t(NAMES[this.draw.finish])}!`;
    el.big.style.color = COLORS[o.loot];
    el.big.style.transform = pick ? `scale(${1 + 1.5 * (1 - on) ** 2 + (on >= 1 ? 0.08 * Math.exp(-(time - 0.56) * 7) * Math.cos((time - 0.56) * 22) : 0)})` : '';
    this.names.forEach((n, i) => {
      const skin = this.draw?.skins[i];
      show(n, pick && skin ? clamp((time - 0.95 - i * 0.08) * 5) : 0);
      if (!skin || !pick) return;
      const s = o.spot(i);
      n.textContent = orbName(skin);
      n.style.transform = `translate(${s.x.toFixed(1)}px, ${(s.y + s.r + 9).toFixed(1)}px) scale(${o.hover === i ? 1.12 : 1})`;
      n.style.color = o.hover === i ? COLORS[o.loot] : '#fff';
    });
    const p = this.pointer;
    show(this.aim, p && (idle || pick) && (by === 'mouse' || (by === 'finger' && this.pressed)) ? 1 : 0);
    if (p) this.aim.style.transform = `translate(${p.x}px, ${p.y}px) scale(${this.pressed && idle ? 0.86 : 1})`;
    this.canvas.style.cursor = (idle || pick) && by === 'mouse' ? 'none' : 'default';
    const last = phase === 'prize' ? clamp((time - 0.55) * 4) : phase === 'worn' ? (time < 0.5 ? clamp(1 - time * 6) : clamp((time - 0.7) * 4)) : 0;
    const hidden = last < 0.01;
    el.end.style.opacity = last.toFixed(3);
    if (el.end.hidden === hidden) return;
    el.end.hidden = hidden;
    if (!hidden) [el.wear, el.again, el.shut].find((b) => !b.hidden)?.focus({ preventScroll: true });
  }

  private close(): void {
    if (this.closed) return;
    this.end();
    this.done();
  }
  private end(): void {
    this.closed = true;
    this.ends.abort();
    cancelAnimationFrame(this.raf);
    this.scene?.dispose();
    this.root.remove();
    audio.setAside(false);
    if (this.before?.isConnected) this.before.focus({ preventScroll: true });
  }
}
