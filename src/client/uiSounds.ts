// The menu's sounds (13/12/2026, Erick: no sound clicking the start screen nor buying in the Workshop; he chose each one
// in the admin's Sons screen, tools/install-ui-sounds.py): a click opening things, on tabs and arrows, another closing
// them, one choosing a weapon or an Orb, the purchase climbing through three sounds with the upgrade's level, a denied
// purchase, and an unlock. No sound opening or closing a window itself (Erick), none hovering. On the effects' volume.
// Loaded on the first touch of the page (a few KB), never before: the start page downloads no game sound.
import { audio, type SoundHandle } from './audio/audio';

type UiSound = 'click' | 'close' | 'select' | 'deny' | 'unlock';
const FILES = ['click', 'close', 'select', 'buy1', 'buy2', 'buy3', 'deny', 'unlock'] as const;
type File = (typeof FILES)[number];

/** Each one's volume (0..255; the files are already brought to one loudness). */
const VOLUME: Record<File, number> = { click: 200, close: 200, select: 200, buy1: 220, buy2: 220, buy3: 220, deny: 200, unlock: 230 };

/** The buttons that choose (a weapon, an Orb, its type or crown): the select sound. */
const CHOOSERS = '.prep-type, .prep-gun, [data-weapon], #orbGrid button, #orbPresets button, #orbTypes button, #orbCrowns button';
/** The buttons that close something. */
const CLOSERS = '[data-close], .modal-close, .prep-x';
/** Where the menu is: never in a match (its HUD has its own). */
const MENU = '#start, .modal';

const handles = new Map<File, SoundHandle>();
function load(): void {
  if (handles.size) return;
  for (const f of FILES) handles.set(f, audio.load(`/assets/sounds/ui/${f}.mp3`));
}

/** When a sound was played by hand (a purchase): the click the same press makes then stays quiet. */
let byHand = 0;

function play(f: File): void {
  load();
  audio.play(handles.get(f), VOLUME[f]);
}

/** One of the menu's sounds, played by the code (the purchase's result, an unlock). */
export function uiSound(kind: UiSound): void {
  byHand = performance.now();
  play(kind);
}

/**
 * A purchase: the first third of the upgrade's levels the first sound, the middle the second, the last third and the
 * Mastery the third (Erick: a climb from the first to the third). `level` is the one just bought, `top` the last.
 */
export function uiBuy(level: number, top: number): void {
  byHand = performance.now();
  const step = top > 0 ? Math.min(3, Math.max(1, Math.ceil((3 * level) / top))) : 3;
  play(`buy${step}` as File);
}

/** Wires the menu's clicks (once, at start). */
export function initUiSounds(): void {
  // (the first touch of the page loads them: decoded by the time the click lands, or by the next one)
  document.addEventListener('pointerdown', () => load(), { capture: true, once: true });
  // (read on the way down, before the click's handler redraws the button away; played once it has run, unless it
  // played a sound of its own: a purchase, a denied one)
  document.addEventListener(
    'click',
    (e) => {
      const el = e.target instanceof Element ? e.target : null;
      if (!el?.closest(MENU)) return;
      const b = el.closest<HTMLElement>('button, [role="tab"], [data-pick], select, a[href="#"], summary');
      if (!b || b.matches(':disabled, [aria-disabled="true"]') || b.closest('.locked:not(.prep-type)')) return;
      const kind: UiSound = b.matches(CLOSERS) ? 'close' : b.matches(CHOOSERS) ? 'select' : 'click';
      const at = performance.now();
      setTimeout(() => {
        if (byHand < at) play(kind);
      }, 0);
    },
    { capture: true },
  );
}
