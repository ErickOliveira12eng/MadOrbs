// The Orb picker: every skin drawn as a real orb with the player's colours, the colours, a few
// ready-made colour sets and a big preview that rolls.
import { DEMO, DEMO_LAST_WAVE } from '../client/demo';
import * as THREE from 'three';
import { crownSway, frontFor, turning, type OrbStudio } from './orbStudio';
import { SKIN_ORDER, availableCrowns, availableSkins, randomOrb, skinInfo, wornCrown, wornType, isTester, type Settings } from './settings';
import { ORB_TYPES } from '../sim/orbTypes';
import { CROWN_TIERS, CROWN_WAVES, type CrownTier } from '../sim/crowns';
import { crownName, crownPicture } from '../client/wavesPrize';
import { MILESTONES, skinWave } from '../client/wavesProgress';
import { loadWavesRecord } from '../client/waves';
import { prizeArt, prizeName } from '../client/wavesPrize';
import { nextUi } from './nextUi';
import { icon } from './icons';
import { t } from '../i18n';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** A lock's line: the wave that opens it, or in the demo past its last wave the full game. */
const lockText = (wave: number): string => (DEMO && wave > DEMO_LAST_WAVE ? t('demo.fullGame') : t('orb.atWave', { n: wave }));

/** The crown buttons say only the metal (the section's title says crown); the full name is the tooltip. */
const CROWN_LABEL = { bronze: 'orb.crownBronze', silver: 'orb.crownSilver', gold: 'orb.crownGold', platinum: 'orb.crownPlatinum' } as const satisfies Record<CrownTier, string>;

/** Ready-made colour sets: [colour 1, colour 2, colour 3]. */
const PRESETS: [string, string, string][] = [
  ['#8080ff', '#0000ff', '#000080'],
  ['#ff8080', '#ff0000', '#800000'],
  ['#80ff80', '#00c000', '#006000'],
  ['#ffff80', '#ffd000', '#806000'],
  ['#ffc080', '#ff8000', '#804000'],
  ['#d080ff', '#8000ff', '#400080'],
  ['#ffa0d0', '#ff40a0', '#802050'],
  ['#80ffff', '#00c0ff', '#006080'],
  ['#ffffff', '#d0d0d0', '#808080'],
  ['#808080', '#202020', '#000000'],
];

const THUMB = 140;

export class OrbPicker {
  private readonly modal = $('orbModal');
  private readonly grid = $('orbGrid');
  private readonly big = $<HTMLCanvasElement>('orbBig');
  private readonly colorInputs: HTMLInputElement[] = [$<HTMLInputElement>('red'), $<HTMLInputElement>('green'), $<HTMLInputElement>('blue')];
  private readonly thumbs = new Map<string, HTMLCanvasElement>();
  private thumbsDirty = true;
  private thumbQueue: string[] = [];
  private rafId = 0;
  private spin = 0;
  private lastTime = 0;

  constructor(
    private readonly studio: OrbStudio,
    private readonly settings: Settings,
    /** The skin or its colours changed. */
    private readonly onChange: () => void,
  ) {
    for (const skin of SKIN_ORDER) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'option');
      const wave = skinWave(skin);
      b.title = wave ? t(`orb.${skin}` as 'orb.skin24') : t('orb.styleN', { n: +skin.slice(4) });
      const c = document.createElement('canvas');
      c.width = c.height = THUMB;
      b.appendChild(c);
      // The waves' exclusive Orbs: a badge, and a lock until their milestone
      if (wave) {
        b.classList.add('exclusive');
        // (in the demo, past its last wave: the full game's)
        b.insertAdjacentHTML('beforeend', `<span class="orb-lock">${icon('lock', 14)}${lockText(wave)}</span>`);
      }
      b.addEventListener('click', () => {
        if (b.classList.contains('locked')) return;
        this.settings.skin = skin;
        this.changed(false);
      });
      this.grid.appendChild(b);
      this.thumbs.set(skin, c);
    }
    const presets = $('orbPresets');
    for (const [c1, c2, c3] of PRESETS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.title = t('orb.useColors');
      b.style.background = `linear-gradient(135deg, ${c1} 0 34%, ${c2} 34% 67%, ${c3} 67%)`;
      b.addEventListener('click', () => this.setColors(c1, c2, c3));
      presets.appendChild(b);
    }
    const keys = ['red', 'green', 'blue'] as const;
    this.colorInputs.forEach((input, i) =>
      input.addEventListener('input', () => {
        this.settings[keys[i]] = input.value;
        this.changed(true);
      }),
    );
    // The crowns (src/sim/crowns.ts): none, or one won in the waves
    const crowns = $('orbCrowns');
    for (const tier of ['none', ...CROWN_TIERS] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.crown = tier;
      b.innerHTML =
        tier === 'none'
          ? `<span class="none">${icon('x', 20)}</span><b>${t('orb.crownNone')}</b>`
          : `<img src="${crownPicture(tier)}" alt="" /><b>${t(CROWN_LABEL[tier])}</b><span class="orb-lock">${icon('lock', 12)}${lockText(CROWN_WAVES[tier])}</span>`;
      if (tier !== 'none') b.title = crownName(tier);
      b.addEventListener('click', () => {
        if (b.classList.contains('locked')) return;
        this.settings.crown = tier;
        this.changed(false);
      });
      crowns.appendChild(b);
    }
    // The Orb types (testers only for now)
    const types = $('orbTypes');
    for (const type of ORB_TYPES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.dataset.type = type;
      b.textContent = t(`orb.type.${type}`);
      b.addEventListener('click', () => {
        this.settings.orbType = type;
        this.changed(false);
      });
      types.appendChild(b);
    }
    // The next screens (src/menu/nextUi.ts): the milestones in the Collection, a tab beside the Orbs
    this.tabs.className = 'orb-tabs';
    this.tabs.hidden = true;
    this.tabs.setAttribute('role', 'tablist');
    this.tabs.innerHTML = `<button type="button" role="tab" data-tab="orbs">${t('orb.tabOrbs')}</button><button type="button" role="tab" data-tab="marks">${t('orb.tabMarks')}</button>`;
    this.modal.querySelector('.modal-head h2')!.after(this.tabs);
    this.marks.className = 'orb-marks';
    this.marks.hidden = true;
    this.modal.querySelector('.orb-picker')!.after(this.marks);
    this.tabs.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]')?.dataset.tab;
      if (tab) this.showTab(tab === 'marks');
    });
    $('orbRandom').addEventListener('click', () => this.randomize());
    for (const el of this.modal.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.modal.addEventListener('pointerdown', (e) => {
      if (e.target === this.modal) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.modal.hidden) this.close();
    });
  }

  private readonly tabs = document.createElement('div');
  private readonly marks = document.createElement('div');

  /** The Collection's tab: the Orbs (style, colours, crown) or the milestones. */
  private showTab(marks: boolean): void {
    this.modal.querySelector<HTMLElement>('.orb-picker')!.hidden = marks;
    this.marks.hidden = !marks;
    for (const b of this.tabs.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-selected', String((b.dataset.tab === 'marks') === marks));
    if (marks) this.renderMarks();
  }

  /** The milestones of the record: the next one big, then every one as won, next or locked. */
  private renderMarks(): void {
    const best = loadWavesRecord()?.wave ?? 0;
    const next = MILESTONES.find((m) => m.wave > best);
    const card = (m: (typeof MILESTONES)[number]) => {
      const state = m.wave <= best ? 'won' : m === next ? 'next' : 'locked';
      return (
        `<div class="orb-mark ${state}"><span class="orb-mark-wave">${m.wave}</span>${prizeArt(m)}<b>${prizeName(m)}</b>` +
        `<small>${state === 'won' ? t('marks.won') : state === 'next' ? t('marks.next') : lockText(m.wave)}</small></div>`
      );
    };
    const head = next
      ? `<div class="orb-mark-head">${prizeArt(next)}<div><small>${t('marks.next')}</small><b>${prizeName(next)}</b><span>${t('workshop.nextIn', { n: next.wave, left: next.wave - best })}</span></div>` +
        `<span class="orb-mark-bar"><i style="width:${Math.min(100, (100 * best) / next.wave).toFixed(1)}%"></i></span></div>`
      : '';
    this.marks.innerHTML = head + `<div class="orb-mark-grid">${MILESTONES.map(card).join('')}</div>`;
    // (the Orbs drawn in the player's colours)
    const info = skinInfo(this.settings);
    for (const img of this.marks.querySelectorAll<HTMLImageElement>('img[data-orb]')) void this.studio.picture({ ...info, skin: img.dataset.orb! }, 96).then((src) => (img.src = src));
  }

  get isOpen(): boolean {
    return !this.modal.hidden;
  }

  /** Called once when the picker closes (the prepare screen comes back). */
  private after: (() => void) | null = null;

  open(after: (() => void) | null = null): void {
    this.after = after;
    const s = this.settings;
    this.colorInputs[0].value = s.red;
    this.colorInputs[1].value = s.green;
    this.colorInputs[2].value = s.blue;
    this.modal.hidden = false;
    // (on the next screens the type is chosen on the prepare screen, and the milestones get their tab)
    const next = nextUi();
    $('orbTypeBox').hidden = !isTester() || next;
    this.tabs.hidden = !next;
    this.showTab(false);
    this.thumbsDirty = true;
    // The exclusive Orbs won so far
    const open = availableSkins();
    for (const [skin, canvas] of this.thumbs) {
      const b = canvas.parentElement!;
      const locked = !open.includes(skin);
      b.classList.toggle('locked', locked);
      const wave = skinWave(skin);
      const name = t(`orb.${skin}` as 'orb.skin24');
      if (wave) b.title = !locked ? name : DEMO && wave > DEMO_LAST_WAVE ? `${name} · ${t('demo.fullGame')}` : t('orb.lockedTitle', { name, n: wave });
    }
    this.markSelected();
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this.frame(t));
  }

  close(): void {
    if (this.modal.hidden) return;
    this.modal.hidden = true;
    cancelAnimationFrame(this.rafId);
    const after = this.after;
    this.after = null;
    // (after this key's other listeners: the prepare screen's own Esc would close it again at once)
    if (after) setTimeout(after, 0);
  }

  private setColors(c1: string, c2: string, c3: string): void {
    this.settings.red = this.colorInputs[0].value = c1;
    this.settings.green = this.colorInputs[1].value = c2;
    this.settings.blue = this.colorInputs[2].value = c3;
    this.changed(true);
  }

  /** A random style in one vivid colour (settings.randomOrb, like a first visit). */
  private randomize(): void {
    const orb = randomOrb();
    this.settings.skin = orb.skin;
    this.setColors(orb.red, orb.green, orb.blue);
  }

  private changed(colours: boolean): void {
    if (colours) this.thumbsDirty = true;
    this.markSelected();
    this.onChange();
  }

  private markSelected(): void {
    for (const [skin, canvas] of this.thumbs) canvas.parentElement!.setAttribute('aria-selected', String(skin === this.settings.skin));
    for (const b of $('orbTypes').querySelectorAll<HTMLButtonElement>('[data-type]')) b.setAttribute('aria-checked', String(b.dataset.type === this.settings.orbType));
    const type = this.settings.orbType;
    $('orbTypeHint').textContent = t(type === 'default' || type === 'soldier' ? `orb.type.${type}.hint` : 'orb.type.soon');
    const worn = wornCrown(this.settings);
    const open = availableCrowns();
    for (const b of $('orbCrowns').querySelectorAll<HTMLButtonElement>('[data-crown]')) {
      const tier = b.dataset.crown as CrownTier | 'none';
      b.classList.toggle('locked', tier !== 'none' && !open.includes(tier));
      b.setAttribute('aria-checked', String(tier === (worn ?? 'none')));
    }
  }

  private frame(now: number): void {
    if (this.modal.hidden) return;
    this.rafId = requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.spin += dt;
    void this.drawAll();
  }

  private drawing = false;

  private async drawAll(): Promise<void> {
    if (this.drawing) return;
    this.drawing = true;
    try {
      const s = this.settings;
      // Rolls slowly towards the viewer, like on the ground (the eye looks at us)
      this.studio.draw(this.big, await this.studio.texture(skinInfo(s), true), turning(s.skin, this.spin, 1.4), wornCrown(s), crownSway(this.spin), wornType(s));
      // The gallery is redrawn a few orbs per frame, so the page stays responsive
      if (this.thumbsDirty) {
        this.thumbsDirty = false;
        this.thumbQueue = [...this.thumbs.keys()];
      }
      for (const skin of this.thumbQueue.splice(0, 6)) {
        this.studio.draw(this.thumbs.get(skin)!, await this.studio.texture(skinInfo({ ...s, skin })), frontFor(skin));
      }
    } finally {
      this.drawing = false;
    }
  }
}
