// The first PLAY (Erick, 06/12/2026, after the Guns 'n Goblins demo; on play, not on opening the game): a black screen with the game's
// premise, three short lines coming in one by one; in the demo, then a note from whoever makes it (what the demo has, the
// feedback button, the progress that carries over), signed with his Orb. Once (madorbs.intro, mirrored to the desktop
// program's save file like the rest), never under automation (navigator.webdriver: the test browsers would find it in
// the way; madorbs.introTest shows it to tools/debug/introshots.mjs).
import { DEMO } from '../client/demo';
import { t } from '../i18n';

const KEY = 'madorbs.intro';

function seen(): boolean {
  try {
    if (navigator.webdriver && !localStorage.getItem('madorbs.introTest')) return true;
    return !!localStorage.getItem(KEY);
  } catch {
    return true;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(KEY, '1');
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

/** Shows the intro if it was never seen; resolves once it is closed (at once when there is none). */
export function showIntroOnce(): Promise<void> {
  if (seen()) return Promise.resolve();
  markSeen();
  return new Promise((done) => {
    // (a .modal: the start screen's keyboard and controller navigation, src/menu/padNav.ts, stays inside it)
    const root = el('div', 'modal intro-screen');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');

    // The premise
    const premise = el('div', 'intro-premise');
    for (const k of ['intro.line1', 'intro.line2', 'intro.line3'] as const) premise.append(el('p', 'intro-line', t(k)));
    const hint = el('button', 'intro-hint', t('intro.hint'));
    hint.type = 'button';
    premise.append(hint);
    root.append(premise);

    // The demo's note
    let note: HTMLElement | null = null;
    let go: HTMLButtonElement | null = null;
    if (DEMO) {
      note = el('div', 'intro-note');
      note.append(el('h2', 'intro-hello', t('intro.hello')));
      for (const k of ['intro.note1', 'intro.note2', 'intro.note3'] as const) note.append(el('p', 'intro-text', t(k)));
      note.append(el('p', 'intro-text intro-fun', t('intro.fun')));
      const sign = el('div', 'intro-sign');
      const face = el('img', 'intro-face');
      face.src = '/brand/icon.png';
      face.alt = '';
      const who = el('span', 'intro-who');
      who.append(el('b', '', 'Erick'), el('small', '', t('intro.role')));
      sign.append(face, who);
      note.append(sign);
      go = el('button', 'intro-go', t('intro.continue'));
      go.type = 'button';
      note.append(go);
      root.append(note);
    }

    let step: 'premise' | 'note' | 'closing' = 'premise';
    const close = () => {
      step = 'closing';
      root.classList.add('out');
      window.removeEventListener('keydown', onKey, true);
      setTimeout(() => {
        root.remove();
        done();
      }, 450);
    };
    const next = () => {
      if (step === 'premise' && note) {
        step = 'note';
        root.classList.add('noting');
        go?.focus();
      } else if (step !== 'closing') close();
    };
    // Any key or click moves on (the premise can't be skipped in its first half second: a key still held from opening)
    const shownAt = performance.now();
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (performance.now() - shownAt > 500) next();
    };
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      if (performance.now() - shownAt > 500 || e.target === go) next();
    });

    document.body.append(root);
    requestAnimationFrame(() => root.classList.add('in'));
    hint.focus({ preventScroll: true });
  });
}
