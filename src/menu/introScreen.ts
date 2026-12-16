// The first time (Erick, 06/12/2026, after the Guns 'n Goblins demo), two black screens, each once:
//  - the note (the demo only), when the game opens: from whoever makes it (what the demo has, the feedback button, the
//    progress that carries over), signed with his Orb; Continue lands on the start screen;
//  - the premise, when the first run is about to begin (the prepare screen's PLAY): three short lines coming in one by
//    one, before the waves come.
// Once each (madorbs.introNote, madorbs.introPremise: mirrored to the desktop program's save file like the rest), never
// under automation (navigator.webdriver: the test browsers would find them in the way; madorbs.introTest shows them to
// tools/debug/introshots.mjs).
import { audio } from '../client/audio/audio';
import { ITCH } from '../client/itch';
import { DEMO } from '../client/demo';
import { t } from '../i18n';

type Kind = 'note' | 'premise';
const KEY: Record<Kind, string> = { note: 'madorbs.introNote', premise: 'madorbs.introPremise' };

function seen(kind: Kind): boolean {
  try {
    if (navigator.webdriver && !localStorage.getItem('madorbs.introTest')) return true;
    return !!localStorage.getItem(KEY[kind]);
  } catch {
    return true;
  }
}

function markSeen(kind: Kind): void {
  try {
    localStorage.setItem(KEY[kind], '1');
  } catch {
    /* storage unavailable: shown again next time */
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

/** The demo's note, when the game opens (once); resolves once it is closed (at once when there is none). */
export function showNoteOnce(): Promise<void> {
  // (index.html hid the start screen from the first paint when the note was coming: shown again as it closes)
  const reveal = () => document.documentElement.classList.remove('intro-pending');
  if (!DEMO || seen('note')) {
    reveal();
    return Promise.resolve();
  }
  markSeen('note');
  const note = el('div', 'intro-note');
  note.append(el('h2', 'intro-hello', t('intro.hello')));
  // (itch.io's build keeps nothing: its second line without "your progress carries over")
  for (const k of ['intro.note1', ITCH ? 'intro.note2Itch' : 'intro.note2', 'intro.note3'] as const) {
    // (the button's name, in its quotes, in bold: “O que está achando?”, «…», „…“, 「…」, "…")
    const p = el('p', 'intro-text');
    for (const part of t(k).split(/([“«„「"][^”»“」"]+[”»“」"])/)) {
      if (!part) continue;
      p.append(/^[“«„「"]/.test(part) ? el('b', 'intro-button', part) : document.createTextNode(part));
    }
    note.append(p);
  }
  note.append(el('p', 'intro-text intro-fun', t('intro.fun')));
  const sign = el('div', 'intro-sign');
  const face = el('img', 'intro-face');
  face.src = '/brand/icon.png?v=2';
  face.alt = '';
  const who = el('span', 'intro-who');
  who.append(el('b', '', 'Erick'), el('small', '', t('intro.role')));
  sign.append(face, who);
  note.append(sign);
  const go = el('button', 'intro-go', t('intro.continue'));
  go.type = 'button';
  note.append(go);
  // (only Continue, Enter, Space or Esc: a note to read, not skipped by a stray click)
  return screen(note, go, 'noting', false, undefined, reveal);
}

/**
 * The premise, when the first run is about to begin (once). The menu's music stops as it comes (Erick: the game's sound,
 * its music and the "Start", begin with the run), and once closed the black stays until the loading screen is up (else the
 * start screen showed for a moment between the two), never longer: it goes as the start screen is hidden.
 */
export function showPremiseOnce(): Promise<void> {
  if (seen('premise')) return Promise.resolve();
  markSeen('premise');
  audio.stopMusic();
  const premise = el('div', 'intro-premise');
  for (const k of ['intro.line1', 'intro.line2', 'intro.line3'] as const) premise.append(el('p', 'intro-line', t(k)));
  const hint = el('button', 'intro-hint', t('intro.hint'));
  hint.type = 'button';
  premise.append(hint);
  // (the black goes as soon as the start screen is gone: the loading screen or the run is under it. Until then it
  // waited for the loading screen, which on the desktop program can come and go between two looks: 5 s of black over a
  // run already playing, Erick)
  return screen(premise, hint, 'holding', true, () => !!document.getElementById('start')?.hidden);
}

/**
 * One black screen with `content`; any key or click closes it (not in its first half second: a key still held).
 * `until`: it resolves at the close but stays black until that is true (at most 3 s), then fades.
 */
function screen(
  content: HTMLElement,
  focus: HTMLButtonElement,
  cls?: string,
  anyKey = true,
  until?: () => boolean,
  onClose?: () => void,
): Promise<void> {
  return new Promise((done) => {
    // (a .modal: the start screen's keyboard and controller navigation, src/menu/padNav.ts, stays inside it)
    const root = el('div', 'modal intro-screen');
    if (cls) root.classList.add(cls);
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.append(content);
    let closing = false;
    const close = () => {
      if (closing) return;
      closing = true;
      window.removeEventListener('keydown', onKey, true);
      if (until) {
        // The words go, the black stays over what comes next until it is ready
        content.style.transition = 'opacity 0.3s';
        content.style.opacity = '0';
        root.style.pointerEvents = 'none';
        done();
        const since = performance.now();
        const wait = () => {
          if (until() || performance.now() - since > 3000) {
            root.classList.add('out');
            setTimeout(() => root.remove(), 250);
          } else requestAnimationFrame(wait);
        };
        requestAnimationFrame(wait);
        return;
      }
      // (the start screen comes up under the fading black)
      onClose?.();
      root.classList.add('out');
      setTimeout(() => {
        root.remove();
        done();
      }, 650);
    };
    const shownAt = performance.now();
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (!anyKey && ![' ', 'Enter', 'Escape'].includes(e.key)) return;
      if (performance.now() - shownAt > 500) close();
    };
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target === focus || (anyKey && performance.now() - shownAt > 500)) close();
    });
    document.body.append(root);
    requestAnimationFrame(() => root.classList.add('in'));
    focus.focus({ preventScroll: true });
  });
}
