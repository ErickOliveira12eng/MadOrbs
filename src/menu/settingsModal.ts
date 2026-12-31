// Settings, the desktop program's (src/client/desktop.ts; Erick, 22/11/2026: on the Steam build the top right's sound,
// language and full-screen buttons go into a Settings window in the menu; 26/11/2026: a game's options menu, tabs on the
// left, the crosshair's choice back and better than the site's, and the mouse's sensitivity): the display (full screen
// or a window, and its size), the sound (the start screen's own panel, docked), the controls (the mouse's sensitivity,
// with a pad to try it), the crosshair (a big preview over two real scenes of the game, shapes, colours, sizes) and the
// language.
import { desktopApi } from '../client/desktop';
import {
  CROSSHAIR_COLORS,
  CROSSHAIR_SHAPES,
  CROSSHAIR_SIZES,
  DEFAULT_CROSSHAIR,
  aimLinePreview,
  crosshair,
  crosshairShapes,
  setCrosshair,
  type Crosshair,
  type CrosshairColor,
  type CrosshairShape,
  type CrosshairSize,
} from '../client/crosshair';
import { SENSITIVITY, mouseSensitivity, setMouseSensitivity } from '../client/mouse';
import { FPS_CAPS, defaultGraphics, graphics, resetGraphics, setGraphics, type Graphics } from '../client/graphics';
import { REBINDABLE, bindings, defaultBindings, keyLabel, resetBindings, setBinding, type Action } from '../client/input';
import { LANGS, lang, num, switchLang, t, type Lang } from '../i18n';
import type { Key } from '../i18n/en';
import { versioned } from '../sim/assetVersion';
import type { AudioPanel } from './audioPanel';
import { icon } from './icons';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Tab = 'screen' | 'graphics' | 'sound' | 'controls' | 'crosshair' | 'language' | 'credits';

/** The crosshair's preview: a light scene (the sand of the Giant Eye's) and a dark one (the Vesuvius's lava). */
const SCENES = ['/menu/card-waves-eye.webp', '/menu/card-vesuvius.webp'];

const xhSvg = (c: Crosshair, px: number) => `<svg viewBox="-28 -28 56 56" width="${px}" height="${px}" aria-hidden="true">${crosshairShapes(c)}</svg>`;

export class SettingsModal {
  private readonly root = $('settingsModal');
  private tab: Tab = 'screen';
  /** The try pad's crosshair, in px from its top left. */
  private pad = { x: 0, y: 0 };
  /** The action waiting for its new key or mouse button. */
  private waiting: Action | null = null;

  constructor(audio: AudioPanel) {
    // (the pause's button, a gear, opens this window on its first tab: the sound panel lives here now, 26/11/2026, Erick)
    audio.dock($('setSound'), () => this.open('screen'));
    // (the program's version, for a player who writes in)
    $('setVersion').textContent = desktopApi ? `Mad Orbs ${desktopApi.version}` : '';
    $('setTabs').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      if (b) this.show(b.dataset.tab as Tab);
    });
    // The credits and the license (GPL v3 section 5d): a faint link under the version, no tab of their own
    $('setCredits').addEventListener('click', (e) => {
      e.preventDefault();
      this.show('credits');
    });
    // (and the privacy policy in the player's language, 10/12/2026: what the program and the demo send to the server)
    const privacy = `https://madorbs.com${t('link.privacy')}`;
    $('setPrivacy').setAttribute('href', privacy);
    $('setPrivacy').textContent = privacy.slice(8);
    this.setupScreen();
    this.setupGraphics();
    this.setupControls();
    this.setupKeys();
    this.setupCrosshair();
    this.setupLanguages();
    for (const el of this.root.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    // Escape closes this window and nothing else (in a run, the pause under it stays)
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || this.root.hidden || this.waiting) return;
        e.stopImmediatePropagation();
        this.close();
      },
      true,
    );
    // F11 or Alt+Enter changes it behind the window's back
    window.addEventListener('resize', () => {
      if (!this.root.hidden) this.renderScreen();
    });
  }

  open(tab: Tab = this.tab): void {
    this.show(tab);
    this.root.hidden = false;
  }

  close(): void {
    this.waiting = null;
    this.root.hidden = true;
  }

  private show(tab: Tab): void {
    this.tab = tab;
    for (const b of $('setTabs').querySelectorAll<HTMLElement>('[data-tab]')) {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
    for (const p of this.root.querySelectorAll<HTMLElement>('[data-panel]')) p.hidden = p.dataset.panel !== tab;
    if (tab === 'screen') this.renderScreen();
    if (tab === 'graphics') this.renderGraphics();
    if (tab !== 'controls') this.waiting = null;
    if (tab === 'controls') {
      this.renderControls();
      this.renderKeys();
    }
    if (tab === 'crosshair') this.renderCrosshair();
  }

  // ---------------------------------------------------------------- display

  private setupScreen(): void {
    $('setScreen').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-screen]');
      if (!b) return;
      desktopApi?.setFullscreen(b.dataset.screen === 'full');
      // (the window answers a moment later)
      setTimeout(() => this.renderScreen(), 350);
    });
    $('setSizes').addEventListener('click', (e) => {
      const b = (e.target as HTMLButtonElement).closest<HTMLButtonElement>('[data-size]');
      if (!b || b.disabled) return;
      const [w, h] = b.dataset.size!.split('x').map(Number);
      desktopApi?.setSize(w, h);
      setTimeout(() => this.renderScreen(), 350);
    });
  }

  private renderScreen(): void {
    const w = desktopApi?.window();
    if (!w) return;
    for (const b of $('setScreen').querySelectorAll<HTMLElement>('[data-screen]')) {
      const on = (b.dataset.screen === 'full') === w.fullscreen;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    $('setSizes').innerHTML = w.sizes
      .map(([sw, sh]) => {
        const on = !w.fullscreen && w.size[0] === sw && w.size[1] === sh;
        return `<button type="button" class="${on ? 'on' : ''}" data-size="${sw}x${sh}" aria-pressed="${on}"${w.fullscreen ? ' disabled' : ''}>${sw} × ${sh}</button>`;
      })
      .join('');
    $('setSizesNote').textContent = w.fullscreen ? t('settings.sizeNote') : '';
  }

  // ---------------------------------------------------------------- graphics (src/client/graphics.ts)

  private setupGraphics(): void {
    const panel = this.root.querySelector<HTMLElement>('[data-panel="graphics"]')!;
    panel.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-gfx]');
      if (!b) return;
      const k = b.dataset.gfx as keyof Graphics;
      const v = b.dataset.v!;
      setGraphics({ [k]: k === 'fps' ? Number(v) : k === 'blood' || k === 'showFps' ? v === '1' : v } as Partial<Graphics>);
      this.renderGraphics();
    });
    $('setGfxReset').addEventListener('click', () => {
      resetGraphics();
      this.renderGraphics();
    });
  }

  private renderGraphics(): void {
    const g = graphics();
    const seg = (key: keyof Graphics, options: [string, string][]) =>
      options
        .map(([v, label]) => {
          const on = String(key === 'blood' || key === 'showFps' ? (g[key] ? '1' : '0') : g[key]) === v;
          return `<button type="button" class="${on ? 'on' : ''}" data-gfx="${key}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
        })
        .join('');
    const onOff: [string, string][] = [
      ['1', t('settings.on')],
      ['0', t('settings.off')],
    ];
    $('setBlood').innerHTML = seg('blood', onOff);
    $('setQuality').innerHTML = seg('quality', [
      ['high', t('settings.q.high')],
      ['medium', t('settings.q.medium')],
      ['low', t('settings.q.low')],
    ]);
    $('setEffects').innerHTML = seg('effects', [
      ['full', t('settings.fx.full')],
      ['low', t('settings.fx.low')],
    ]);
    $('setFps').innerHTML = seg(
      'fps',
      FPS_CAPS.map((c) => [String(c), c ? String(c) : t('settings.fpsNone')]),
    );
    $('setShowFps').innerHTML = seg('showFps', onOff);
    $('setGfxReset').hidden = defaultGraphics();
  }

  // ---------------------------------------------------------------- controls: the mouse's sensitivity

  private setupControls(): void {
    const slider = $<HTMLInputElement>('setSens');
    slider.min = String(SENSITIVITY.min);
    slider.max = String(SENSITIVITY.max);
    slider.step = String(SENSITIVITY.step);
    slider.addEventListener('input', () => {
      setMouseSensitivity(+slider.value);
      this.renderControls();
    });
    $('setSensReset').addEventListener('click', () => {
      setMouseSensitivity(SENSITIVITY.default);
      this.renderControls();
    });
    // The try pad: the crosshair goes as far as in the game, each move times the sensitivity
    const pad = $('setSensPad');
    const dot = $('setSensDot');
    // (a scene of the game behind it: the Giant Eye's sand)
    pad.style.setProperty('--scene', `url('${versioned(SCENES[0])}')`);
    const place = () => {
      dot.style.transform = `translate(${this.pad.x}px, ${this.pad.y}px)`;
    };
    pad.addEventListener('pointerenter', (e) => {
      const r = pad.getBoundingClientRect();
      this.pad = { x: e.clientX - r.left, y: e.clientY - r.top };
      pad.classList.add('live');
      place();
    });
    pad.addEventListener('pointerleave', () => pad.classList.remove('live'));
    pad.addEventListener('pointermove', (e) => {
      const r = pad.getBoundingClientRect();
      const k = mouseSensitivity();
      // (round and round inside the pad: a fast hand goes in and out again)
      this.pad.x = (((this.pad.x + e.movementX * k) % r.width) + r.width) % r.width;
      this.pad.y = (((this.pad.y + e.movementY * k) % r.height) + r.height) % r.height;
      place();
    });
  }

  private renderControls(): void {
    const v = mouseSensitivity();
    const slider = $<HTMLInputElement>('setSens');
    slider.value = String(v);
    slider.style.setProperty('--fill', `${((v - SENSITIVITY.min) / (SENSITIVITY.max - SENSITIVITY.min)) * 100}%`);
    $('setSensValue').textContent = `${num(v, 2)}×`;
    $('setSensReset').hidden = v === SENSITIVITY.default;
    $('setSensDot').innerHTML = xhSvg(crosshair(), 44);
  }

  // ---------------------------------------------------------------- controls: the keys (src/client/input.ts)

  private setupKeys(): void {
    $('setKeys').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-bind]');
      if (!b) return;
      const a = b.dataset.bind as Action;
      this.waiting = this.waiting === a ? null : a;
      this.renderKeys();
    });
    $('setKeysReset').addEventListener('click', () => {
      this.waiting = null;
      resetBindings();
      this.renderKeys();
    });
    // The next key or mouse button goes to the action waiting (Escape gives up); nothing else hears it
    const take = (code: string) => {
      const a = this.waiting;
      if (!a) return;
      this.waiting = null;
      setBinding(a, code);
      this.renderKeys();
    };
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.waiting || this.root.hidden) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.code === 'Escape') {
          this.waiting = null;
          this.renderKeys();
        } else if (e.code) take(e.code);
      },
      true,
    );
    window.addEventListener(
      'mousedown',
      (e) => {
        if (!this.waiting || this.root.hidden) return;
        // (a click on another action's button or the tabs moves on instead of taking the left button: only on the list's
        // waiting button, or anywhere for the other buttons)
        const own = (e.target as HTMLElement).closest('[data-bind]');
        if (e.button === 0 && own && (own as HTMLElement).dataset.bind !== this.waiting) return;
        if (e.button === 0 && !own) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        take(`Mouse${e.button}`);
      },
      true,
    );
    // (the right button over the list: no context menu while it is taken)
    $('setKeys').addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private renderKeys(): void {
    $('setKeys').innerHTML = REBINDABLE.map((a) => {
      const wait = this.waiting === a;
      const own = bindings[a] !== undefined && keyLabel(bindings[a]);
      return (
        `<div class="set-key${wait ? ' wait' : ''}"><span>${t(`settings.k.${a}` as Key)}</span>` +
        `<button type="button" data-bind="${a}" aria-pressed="${wait}">${wait ? t('settings.press') : own}</button></div>`
      );
    }).join('');
    $('setKeysReset').hidden = defaultBindings();
  }

  // ---------------------------------------------------------------- the crosshair

  private setupCrosshair(): void {
    const pick = (e: Event) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-xh]');
      if (!b) return;
      const v = b.dataset.v!;
      if (b.dataset.xh === 'shape') setCrosshair({ shape: v as CrosshairShape });
      else if (b.dataset.xh === 'color') setCrosshair({ color: v as CrosshairColor });
      else if (b.dataset.xh === 'size') setCrosshair({ size: v as CrosshairSize });
      else if (b.dataset.xh === 'line') setCrosshair({ line: v === 'on' });
      this.renderCrosshair();
    };
    for (const id of ['setXhShapes', 'setXhColors', 'setXhSizes', 'setXhLine']) $(id).addEventListener('click', pick);
    $('setXhReset').addEventListener('click', () => {
      setCrosshair(DEFAULT_CROSSHAIR);
      this.renderCrosshair();
    });
  }

  private renderCrosshair(): void {
    const c = crosshair();
    const px = Math.round(56 * 1.6 * CROSSHAIR_SIZES[c.size]);
    $('setXhPrev').innerHTML = SCENES.map((src) => `<span class="set-xh-scene" style="background-image:url('${versioned(src)}')">${aimLinePreview(c)}${xhSvg(c, px)}</span>`).join('');
    $('setXhShapes').innerHTML = CROSSHAIR_SHAPES.map((shape) => {
      const on = shape === c.shape;
      return `<button type="button" class="${on ? 'on' : ''}" data-xh="shape" data-v="${shape}" aria-pressed="${on}">${xhSvg({ ...c, shape, size: 'm' }, 46)}<span>${t(`xhair.s.${shape}`)}</span></button>`;
    }).join('');
    $('setXhColors').innerHTML = (Object.keys(CROSSHAIR_COLORS) as CrosshairColor[])
      .map((color) => {
        const on = color === c.color;
        return `<button type="button" class="${on ? 'on' : ''}" data-xh="color" data-v="${color}" aria-pressed="${on}" title="${t(`xhair.c.${color}`)}" aria-label="${t(`xhair.c.${color}`)}" style="--c:${CROSSHAIR_COLORS[color]}">${on ? icon('check', 18) : ''}</button>`;
      })
      .join('');
    $('setXhSizes').innerHTML = (Object.keys(CROSSHAIR_SIZES) as CrosshairSize[])
      .map((size) => {
        const on = size === c.size;
        return `<button type="button" class="${on ? 'on' : ''}" data-xh="size" data-v="${size}" aria-pressed="${on}">${t(`xhair.z.${size}`)}</button>`;
      })
      .join('');
    $('setXhLine').innerHTML = [true, false]
      .map((v) => `<button type="button" class="${v === c.line ? 'on' : ''}" data-xh="line" data-v="${v ? 'on' : 'off'}" aria-pressed="${v === c.line}">${t(v ? 'xhair.l.on' : 'xhair.l.off')}</button>`)
      .join('');
    const D = DEFAULT_CROSSHAIR;
    $('setXhReset').hidden = c.shape === D.shape && c.color === D.color && c.size === D.size && c.line === D.line;
  }

  // ---------------------------------------------------------------- the language

  private setupLanguages(): void {
    // The languages, named as the language button's menu names them
    const names = new Map<string, string>();
    for (const a of document.querySelectorAll<HTMLAnchorElement>('#langMenu a[data-lang]')) names.set(a.dataset.lang!, a.textContent?.trim() || a.dataset.lang!);
    const box = $('setLangs');
    box.innerHTML = LANGS.map((l) => {
      const on = l === lang();
      return `<button type="button" class="${on ? 'on' : ''}" data-lang="${l}" aria-pressed="${on}">${on ? icon('check', 16) : ''}<span>${names.get(l) ?? l}</span></button>`;
    }).join('');
    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lang]');
      if (!b || b.dataset.lang === lang()) return;
      desktopApi?.save();
      switchLang(b.dataset.lang as Lang);
    });
  }
}
