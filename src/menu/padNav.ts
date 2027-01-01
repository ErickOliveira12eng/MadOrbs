// The Steam start screen without a mouse (Erick, 22/11/2026: keyboard and controller, the focus always visible): the
// arrow keys and a controller's d-pad or left stick move the focus to the nearest button that way, on the start screen or
// in the window open over it; A (or Enter, Space) presses it, B (or Esc) closes the window, Start plays. The focus ring
// shows while moving this way (html.pad-nav, menu.css) and goes with the mouse. Only the menus: in a run the start screen
// is hidden and nothing here acts. A window that reads the controller itself (data-pad="own", the chest's opening while it
// is being shot: src/client/chest/opening.ts) keeps everything but B.

const FOCUSABLE = 'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** The window open over the start screen (the last one in the page when several are), or null. */
export function openModal(): HTMLElement | null {
  const open = [...document.querySelectorAll<HTMLElement>('.modal:not([hidden])')].filter((m) => m.getClientRects().length > 0);
  return open[open.length - 1] ?? null;
}

/** Where the focus may go now: the open window, else the start screen while it shows; null in a run. */
function scope(): HTMLElement | null {
  const modal = openModal();
  if (modal) return modal;
  const start = document.getElementById('start');
  return start && !start.hidden ? start : null;
}

const visible = (el: HTMLElement) => {
  if ((el as HTMLButtonElement).disabled || el.closest('[hidden], [inert]')) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const st = getComputedStyle(el);
  return st.visibility !== 'hidden' && st.display !== 'none';
};

/** Where a button is: the band it is in, for one alone in a wide band (data-pad-box, the chest's over PLAY). */
const place = (el: HTMLElement) => (el.closest('[data-pad-box]') ?? el).getBoundingClientRect();

type Dir = 'up' | 'down' | 'left' | 'right';

/** The focus to the nearest button in `dir` from the focused one (from the first one when none has it). */
function move(dir: Dir): void {
  const root = scope();
  if (!root) return;
  document.documentElement.classList.add('pad-nav');
  const all = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(visible);
  const cur = document.activeElement as HTMLElement | null;
  if (!cur || !root.contains(cur) || cur === root) {
    // (nothing chosen yet: Play on the start screen, else the window's first button)
    const first = root.querySelector<HTMLElement>('#smPlay');
    (first && visible(first) ? first : all[0])?.focus();
    return;
  }
  const a = place(cur);
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of all) {
    if (el === cur) continue;
    const b = place(el);
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    // (along the way: past the focused one's edge; across: how far off the line, weighted)
    const along = dir === 'right' ? b.left - a.right : dir === 'left' ? a.left - b.right : dir === 'down' ? b.top - a.bottom : a.top - b.bottom;
    const centre = dir === 'right' ? bx - ax : dir === 'left' ? ax - bx : dir === 'down' ? by - ay : ay - by;
    if (centre <= 0 || along < -Math.min(a.width, a.height) / 2) continue;
    const across = dir === 'left' || dir === 'right' ? Math.abs(by - ay) : Math.abs(bx - ax);
    const score = Math.max(0, along) + across * 2;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  best?.focus();
}

const typing = (el: Element | null) =>
  !!el && (el.matches('textarea, select, [contenteditable="true"]') || (el.matches('input') && !['button', 'checkbox', 'radio'].includes((el as HTMLInputElement).type)));

const KEYS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

/** A key standing for a controller's button (the windows already close on Esc). */
const press = (key: string) =>
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

const DIRS = { up: 1, down: 1, left: 1, right: 1 };
const REPEAT_AFTER = 350;
const REPEAT_EVERY = 120;

let started = false;

export function startPadNav(play: () => void): void {
  if (started) return;
  started = true;
  window.addEventListener('keydown', (e) => {
    const dir = KEYS[e.key];
    if (!dir || e.altKey || e.ctrlKey || e.metaKey || !scope() || typing(document.activeElement)) return;
    e.preventDefault();
    move(dir);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') document.documentElement.classList.add('pad-nav');
  });
  window.addEventListener('pointerdown', () => document.documentElement.classList.remove('pad-nav'));

  // The controller (the standard mapping): read while one is connected
  let held: Record<string, number> = {};
  let raf = 0;
  const poll = (now: number) => {
    raf = 0;
    const pads = [...navigator.getGamepads()].filter((p): p is Gamepad => !!p);
    if (!pads.length) return;
    raf = requestAnimationFrame(poll);
    if (!scope()) {
      held = {};
      return;
    }
    const own = openModal()?.dataset.pad === 'own';
    const pad = pads[0];
    const down = (i: number) => !!pad.buttons[i]?.pressed;
    const [x = 0, y = 0] = pad.axes;
    const want: Record<string, boolean> = {
      up: down(12) || y < -0.55,
      down: down(13) || y > 0.55,
      left: down(14) || x < -0.55,
      right: down(15) || x > 0.55,
      a: down(0),
      b: down(1),
      start: down(9),
    };
    for (const [name, on] of Object.entries(want)) {
      if (!on) {
        delete held[name];
        continue;
      }
      const since = held[name];
      const dir = name in DIRS ? (name as Dir) : null;
      if (own && name !== 'b') {
        // (held down when the window gives the controller back: not a new press)
        held[name] = now;
        continue;
      }
      if (since !== undefined) {
        // (a direction held repeats: after 0.35 s, every 0.12 s)
        if (dir && now - since >= REPEAT_AFTER) {
          held[name] = now - REPEAT_AFTER + REPEAT_EVERY;
          move(dir);
        }
        continue;
      }
      held[name] = now;
      if (dir) move(dir);
      else if (name === 'a') {
        const el = document.activeElement as HTMLElement | null;
        if (el && el !== document.body && scope()?.contains(el)) el.click();
        else if (!openModal()) play();
      } else if (name === 'b') press('Escape');
      else if (!openModal()) play();
    }
  };
  window.addEventListener('gamepadconnected', () => {
    if (!raf) raf = requestAnimationFrame(poll);
  });
}
