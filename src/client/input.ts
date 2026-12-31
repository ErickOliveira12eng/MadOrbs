// Keyboard / mouse state (port of the dki input module usage).
//
// The original clipped the OS cursor to the game window while playing (dkwClipMouse). In the
// browser we emulate it with pointer lock and a virtual cursor clamped to the canvas; without
// pointer lock the real cursor position is used.

import { mouseSensitivity } from './mouse';
import { capitalize, t } from '../i18n';

export type KeyBinding = string; // KeyboardEvent.code, or "Mouse0" / "Mouse1" / "Mouse2"

/** Default bindings from GameVar.cpp (W A S D, Mouse1 shoot, Mouse2 grenade, Mouse3 molotov...). */
export const DEFAULT_BINDINGS = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  shoot: 'Mouse0',
  throwGrenade: 'Mouse2',
  throwMolotov: 'Mouse1',
  pickUp: 'KeyF',
  melee: 'Space',
  /** The waves' Workshop abilities: the dash (either Shift, while it is the default) and the shock wave. */
  dash: 'ShiftLeft',
  shock: 'KeyQ',
  /** The Workshop's Overload (the full game's, 13/12/2026). */
  overload: 'KeyE',
  /** The Workshop's Turret (the full game's, 18/12/2026). */
  turret: 'KeyC',
  showScore: 'Tab',
  menuAccess: 'Escape',
  /**
   * The pause and the menu, besides Escape (Erick, 22/11/2026: in a full-screen browser Escape also leaves the full
   * screen). The one the screens show.
   */
  pause: 'KeyP',
  chatAll: 'KeyT',
} as const;
export type Action = keyof typeof DEFAULT_BINDINGS;

/**
 * The actions the player may put on other keys or mouse buttons (Erick, 26/11/2026: the desktop program's Settings,
 * Controls: the arrows instead of W A S D, anything, and back to the defaults), in the order the Settings list them.
 */
export const REBINDABLE: readonly Action[] = ['moveUp', 'moveDown', 'moveLeft', 'moveRight', 'shoot', 'throwGrenade', 'throwMolotov', 'melee', 'pickUp', 'dash', 'shock', 'overload', 'turret', 'showScore', 'pause'];
const KEYS = 'madorbs.keys';

function loadKeys(): Partial<Record<Action, string>> {
  try {
    const raw = JSON.parse(typeof localStorage === 'undefined' ? 'null' : (localStorage.getItem(KEYS) ?? 'null')) as Record<string, unknown> | null;
    const out: Partial<Record<Action, string>> = {};
    for (const a of REBINDABLE) if (typeof raw?.[a] === 'string' && raw[a]) out[a] = raw[a] as string;
    return out;
  } catch {
    return {};
  }
}

/** The bindings in use: the defaults, with the player's own on top. */
export const bindings: Record<Action, string> = { ...DEFAULT_BINDINGS, ...loadKeys() };

function saveKeys(): void {
  const own: Partial<Record<Action, string>> = {};
  for (const a of REBINDABLE) if (bindings[a] !== DEFAULT_BINDINGS[a]) own[a] = bindings[a];
  try {
    if (Object.keys(own).length) localStorage.setItem(KEYS, JSON.stringify(own));
    else localStorage.removeItem(KEYS);
  } catch {
    /* storage unavailable: this visit keeps them */
  }
}

/** `action` on `code`; the action that had it takes this one's old key (never an action without one). */
export function setBinding(action: Action, code: string): void {
  const other = REBINDABLE.find((a) => a !== action && bindings[a] === code);
  if (other) bindings[other] = bindings[action];
  bindings[action] = code;
  saveKeys();
}

export function resetBindings(): void {
  for (const a of REBINDABLE) bindings[a] = DEFAULT_BINDINGS[a];
  saveKeys();
}

/** The bindings are the defaults. */
export const defaultBindings = (): boolean => REBINDABLE.every((a) => bindings[a] === DEFAULT_BINDINGS[a]);

/** A key or a mouse button as the screens write it: W, ↑, Space, Shift, Left button... */
export function keyLabel(code: string): string {
  const mouse: Record<string, string> = { Mouse0: t('settings.mouseLeft'), Mouse1: t('controls.middleButton'), Mouse2: t('controls.rightButton') };
  if (code in mouse) return capitalize(mouse[code]);
  if (/^Mouse\d$/.test(code)) return `${t('settings.mouseButton')} ${Number(code.slice(5)) + 1}`;
  const named: Record<string, string> = {
    Space: t('hud.space'),
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    ShiftLeft: 'Shift',
    ShiftRight: 'Shift',
    ControlLeft: 'Ctrl',
    ControlRight: 'Ctrl',
    AltLeft: 'Alt',
    AltRight: 'Alt',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    IntlBackslash: '\\',
  };
  if (code in named) return named[code];
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}

/** The keys go to a text box (the chat), not to the game. */
export const isTyping = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

export class Input {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private released = new Set<string>();
  /** Cursor in canvas pixels (top-left origin). */
  mouseX = 0;
  mouseY = 0;
  wheel = 0;
  locked = false;
  /** The recent size of a mouse move with the pointer locked (an average), when it was, and the false jumps dropped. */
  private pace = 0;
  private paceAt = 0;
  dropped = 0;
  /** When true, game keys are ignored (chat box focused, menus...). */
  enabled = true;
  private el: HTMLElement;
  onPointerLockChange?: (locked: boolean) => void;
  private readonly gone = new AbortController();
  /** Ends the listeners of this game: the ones here and the ones the game puts on its canvas. */
  readonly signal = this.gone.signal;

  constructor(el: HTMLElement) {
    this.el = el;
    const on = { signal: this.signal };
    this.mouseX = el.clientWidth / 2;
    this.mouseY = el.clientHeight / 2;

    window.addEventListener('keydown', (e) => {
      if (this.isGameKey(e.code) && !isTyping(e.target)) e.preventDefault();
      // Ctrl (or Cmd) with a letter or a digit while playing: not the browser's shortcut (Erick, 26/10/2026: Ctrl
      // pressed by mistake and S to move opened "Save page"). Not while typing (the chat's copy and paste), and not
      // Ctrl+Shift (the developer tools). Ctrl+W, T and N the browser keeps for itself.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && /^(Key[A-Z]|Digit\d)$/.test(e.code) && this.el.isConnected && !isTyping(e.target)) e.preventDefault();
      if (!e.repeat && !isTyping(e.target)) this.press(e.code);
    }, on);
    window.addEventListener('keyup', (e) => this.release(e.code), on);
    window.addEventListener('blur', () => {
      for (const k of this.down) this.released.add(k);
      this.down.clear();
    }, on);

    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.press(`Mouse${e.button}`);
    }, on);
    window.addEventListener('mouseup', (e) => this.release(`Mouse${e.button}`), on);
    el.addEventListener('contextmenu', (e) => e.preventDefault(), on);
    el.addEventListener('auxclick', (e) => e.preventDefault(), on);
    el.addEventListener(
      'wheel',
      (e) => {
        this.wheel += e.deltaY;
        e.preventDefault();
      },
      { passive: false, ...on },
    );

    window.addEventListener('mousemove', (e) => {
      const rect = this.el.getBoundingClientRect();
      if (this.locked) {
        // Chrome on Windows now and then reports a huge false move with the pointer locked, and the cursor jumped to the
        // edge of the screen (Erick, 26/10/2026): a move past half the screen in one event is dropped
        if (Math.abs(e.movementX) > rect.width / 2 || Math.abs(e.movementY) > rect.height / 2) return;
        // And the smaller false ones (Erick, 06/12/2026: moving slowly up, the cursor leapt to a corner): a move many times
        // the recent pace, out of a slow hand, is dropped. A real flick builds up over a few events and the pace follows it.
        const step = Math.hypot(e.movementX, e.movementY);
        const now = e.timeStamp;
        if (now - this.paceAt > 120) this.pace = 0;
        this.paceAt = now;
        if (step > Math.max(90, rect.width * 0.08) && step > 7 * Math.max(6, this.pace)) {
          this.dropped++;
          return;
        }
        this.pace += (step - this.pace) * 0.35;
        // (the sensitivity chosen in the desktop program's Settings, 1 elsewhere unless chosen there: src/client/mouse.ts)
        const k = mouseSensitivity();
        this.mouseX = Math.max(0, Math.min(rect.width - 1, this.mouseX + e.movementX * k));
        this.mouseY = Math.max(0, Math.min(rect.height - 1, this.mouseY + e.movementY * k));
      } else {
        this.mouseX = e.clientX - rect.left;
        this.mouseY = e.clientY - rect.top;
      }
    }, on);

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.el;
      this.onPointerLockChange?.(this.locked);
    }, on);
  }

  /**
   * The game is over: every listener goes. They held the canvas, and with it the whole run and its WebGL context: after
   * some 15 runs in one session the browser drops the oldest context, the start screen's, and the player's Orb vanished
   * from it; and the menu's Tab, Space and arrows were still taken as game keys.
   */
  dispose(): void {
    this.gone.abort();
  }

  requestPointerLock(): void {
    if (document.pointerLockElement === this.el) return;
    try {
      const r = this.el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch {
      /* not supported */
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement === this.el) document.exitPointerLock();
  }

  private isGameKey(code: string): boolean {
    return code === 'Tab' || code === 'Space' || code.startsWith('Arrow');
  }

  private press(code: string): void {
    if (!this.down.has(code)) this.pressed.add(code);
    this.down.add(code);
  }

  private release(code: string): void {
    if (this.down.has(code)) this.released.add(code);
    this.down.delete(code);
  }

  isDown(code: string): boolean {
    return this.enabled && this.down.has(code);
  }

  /** Edge-triggered press since the last `endTick()` (DKI_DOWN). */
  wasPressed(code: string): boolean {
    return this.enabled && this.pressed.has(code);
  }

  wasReleased(code: string): boolean {
    return this.released.has(code);
  }

  /** Raw access ignoring `enabled` (for menus/chat). */
  rawPressed(code: string): boolean {
    return this.pressed.has(code);
  }

  /** Clears edge states; call once per simulation tick after reading them. */
  endTick(): void {
    this.pressed.clear();
    this.released.clear();
    this.wheel = 0;
  }
}
