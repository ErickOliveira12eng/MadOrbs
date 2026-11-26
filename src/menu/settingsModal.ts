// Settings, the desktop program's (src/client/desktop.ts; Erick, 22/11/2026: on the Steam build the top right's sound,
// language and full-screen buttons go into a Settings window in the menu): the screen (full screen or a window, and its
// size), the sound (the same panel as the start screen's speaker, docked here) and the language.
import { desktopApi } from '../client/desktop';
import { LANGS, lang, switchLang, type Lang } from '../i18n';
import { t } from '../i18n';
import type { AudioPanel } from './audioPanel';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class SettingsModal {
  private readonly root = $('settingsModal');

  constructor(audio: AudioPanel) {
    audio.dock($('setSound'));
    // The languages, named as the language button's menu names them
    const select = $<HTMLSelectElement>('setLang');
    for (const a of document.querySelectorAll<HTMLAnchorElement>('#langMenu a[data-lang]')) {
      const l = a.dataset.lang as Lang;
      if (!LANGS.includes(l)) continue;
      const o = document.createElement('option');
      o.value = l;
      o.textContent = a.textContent?.trim() || l;
      o.selected = l === lang();
      select.append(o);
    }
    select.addEventListener('change', () => {
      desktopApi?.save();
      switchLang(select.value as Lang);
    });
    $('setScreen').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-screen]');
      if (!b) return;
      desktopApi?.setFullscreen(b.dataset.screen === 'full');
      // (the window answers a moment later)
      setTimeout(() => this.render(), 350);
    });
    $('setSizes').addEventListener('click', (e) => {
      const b = (e.target as HTMLButtonElement).closest<HTMLButtonElement>('[data-size]');
      if (!b || b.disabled) return;
      const [w, h] = b.dataset.size!.split('x').map(Number);
      desktopApi?.setSize(w, h);
      setTimeout(() => this.render(), 350);
    });
    for (const el of this.root.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.root.hidden) this.close();
    });
    // F11 or Alt+Enter changes it behind the window's back
    window.addEventListener('resize', () => {
      if (!this.root.hidden) this.render();
    });
  }

  open(): void {
    this.render();
    this.root.hidden = false;
  }

  close(): void {
    this.root.hidden = true;
  }

  private render(): void {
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
        return `<button type="button" class="set-opt${on ? ' on' : ''}" data-size="${sw}x${sh}" aria-pressed="${on}"${w.fullscreen ? ' disabled' : ''}>${sw} × ${sh}</button>`;
      })
      .join('');
    $('setSizesNote').textContent = w.fullscreen ? t('settings.sizeNote') : '';
  }
}
