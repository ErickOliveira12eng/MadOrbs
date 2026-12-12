// "O que está achando?" (Erick, 28/11/2026: the demo's feedback box, an easier way than the store's comments): a mark
// from 1 to 5 (required since 29/11/2026: sent without one, the stars shake) and a text up to 1,000 characters if the player wants, with the wave, the version, the language and his
// SteamID (the desktop program) or the browser's identifier (the site) going along by themselves; POST /api/feedback
// (src/server/feedback.ts), read on the admin page's "Feedback" screen. The same box in the demo's menu (a window), its
// pause (a window over it) and inside its end summary (HudLayer.showDemoEnd).
import { lang, t } from '../i18n';
import { DEMO } from './demo';
import { desktop, desktopApi } from './desktop';
import { API, SOURCE } from './itch';
import { steamStatus } from './steam';
import { visitor } from './wavesReport';

export type FeedbackPlace = 'menu' | 'pause' | 'end';

const MAX = 1000;

async function send(text: string, rating: number, place: FeedbackPlace, wave: number): Promise<'ok' | 'short' | 'busy' | 'error'> {
  const steam = await steamStatus().catch(() => null);
  try {
    const r = await fetch(`${API}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        rating,
        place,
        wave,
        version: desktopApi?.version ?? SOURCE,
        lang: lang(),
        steamId: steam?.ready ? steam.steamId : undefined,
        visitor: desktop ? undefined : visitor(),
        demo: DEMO,
        source: SOURCE,
      }),
    });
    if (r.ok) return 'ok';
    if (r.status === 400) return 'short';
    if (r.status === 429) return 'busy';
    return 'error';
  } catch {
    return 'error';
  }
}

const escHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * The box itself: the question, the marks, the text, the button; `wave` the run's (0 in the menu). `onSent` after the
 * thanks (a window closes itself then).
 */
export function feedbackForm(place: FeedbackPlace, wave: number, onSent?: () => void): HTMLElement {
  const form = document.createElement('form');
  form.className = 'fb-form';
  form.innerHTML =
    `<label class="fb-q" for="fbText-${place}">${escHtml(t('feedback.title'))}</label>` +
    `<div class="fb-rate" role="radiogroup" aria-label="${escHtml(t('feedback.rating'))}"><small>${escHtml(t('feedback.rating'))}</small>` +
    [1, 2, 3, 4, 5].map((n) => `<button type="button" class="fb-star" data-n="${n}" role="radio" aria-checked="false" aria-label="${n}">★</button>`).join('') +
    `</div>` +
    `<textarea id="fbText-${place}" class="fb-text" maxlength="${MAX}" rows="4" placeholder="${escHtml(t('feedback.placeholder'))}"></textarea>` +
    `<div class="fb-foot"><small class="fb-note" aria-live="polite"></small><span class="fb-count">0/${MAX}</span>` +
    `<button type="submit" class="fb-send">${escHtml(t('feedback.send'))}</button></div>`;
  const text = form.querySelector<HTMLTextAreaElement>('.fb-text')!;
  const note = form.querySelector<HTMLElement>('.fb-note')!;
  const count = form.querySelector<HTMLElement>('.fb-count')!;
  const sendBtn = form.querySelector<HTMLButtonElement>('.fb-send')!;
  let rating: number | null = null;
  const stars = [...form.querySelectorAll<HTMLButtonElement>('.fb-star')];
  const paint = () => stars.forEach((s, i) => {
    const on = rating !== null && i < rating;
    s.classList.toggle('on', on);
    s.setAttribute('aria-checked', String(rating === i + 1));
  });
  for (const s of stars) {
    s.addEventListener('click', () => {
      const n = Number(s.dataset.n);
      rating = rating === n ? null : n;
      paint();
    });
  }
  // The keys typed here are the box's, never the game's (WASD, P, Esc, the end summary's R and Enter)
  for (const type of ['keydown', 'keyup', 'keypress'] as const) text.addEventListener(type, (e) => e.stopPropagation());
  text.addEventListener('input', () => {
    count.textContent = `${text.value.length}/${MAX}`;
    note.textContent = '';
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = text.value.trim();
    // (the mark is required, the text isn't: no mark, the stars shake)
    if (rating === null) {
      const rate = form.querySelector<HTMLElement>('.fb-rate')!;
      rate.classList.remove('shake');
      void rate.offsetWidth;
      rate.classList.add('shake');
      return;
    }
    sendBtn.disabled = true;
    note.textContent = t('feedback.sending');
    void send(value, rating, place, wave).then((r) => {
      if (r === 'ok') {
        form.classList.add('sent');
        form.innerHTML = `<p class="fb-thanks">${escHtml(t('feedback.thanks'))}</p>`;
        if (onSent) setTimeout(onSent, 1600);
        return;
      }
      sendBtn.disabled = false;
      note.textContent = t(r === 'short' ? 'feedback.short' : r === 'busy' ? 'feedback.busy' : 'feedback.error');
    });
  });
  return form;
}

/** The box in a window of its own, over the menu or the game's pause. */
export function openFeedback(place: FeedbackPlace, wave = 0): void {
  document.querySelector('.fb-modal')?.remove();
  const modal = document.createElement('div');
  modal.className = 'fb-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  const card = document.createElement('div');
  card.className = 'fb-card';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'fb-close';
  close.setAttribute('aria-label', t('feedback.close'));
  close.textContent = '×';
  const done = () => {
    modal.remove();
    window.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    done();
  };
  close.addEventListener('click', done);
  modal.addEventListener('pointerdown', (e) => {
    if (e.target === modal) done();
  });
  window.addEventListener('keydown', onKey, true);
  card.append(close, feedbackForm(place, wave, done));
  modal.append(card);
  document.body.append(modal);
  card.querySelector<HTMLTextAreaElement>('.fb-text')?.focus();
}
