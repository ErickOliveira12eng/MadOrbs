// The Collection (the Orb picker): the skins, each in its own colours until the player paints it, the finishes (a chest's for
// one Orb, the waves' for all of them) and the crowns, and a big Orb that rolls. A prize not won yet can be looked at on that
// Orb, with the wave that gives it; what is worn stays as it was.
import { DEMO, DEMO_LAST_WAVE } from '../client/demo';
import { PRESETS, ownColors, randomColors, sameColors, usesColor, type SkinColors } from '../client/skins';
import { skinKey } from '../client/render/baboRenderer';
import { crownSway, frontFor, turning, type OrbStudio } from './orbStudio';
import { SKIN_ORDER, availableCrowns, availableSkins, chooseFinish, chooseSkin, colorsOf, finishOf, finishOpen, isTester, paintSkin, skinInfo, wornCrown, wornFinish, wornLook, wornType, type Settings } from './settings';
import { chestWon } from '../client/chest/rules';
import { ORB_TYPES } from '../sim/orbTypes';
import { CROWN_TIERS, CROWN_WAVES, type CrownTier } from '../sim/crowns';
import { FINISHES, FINISH_WAVES, type Finish } from '../sim/finishes';
import type { SkinInfo } from '../sim/player';
import { crownName, crownPicture, finishName, orbName, prizeArt, prizeLook, prizeName } from '../client/wavesPrize';
import { MILESTONES, demoGives, nextMilestone, prizeOwned, skinWave } from '../client/wavesProgress';
import { loadWavesRecord } from '../client/waves';
import { nextUi } from './nextUi';
import { icon } from './icons';
import { t, type Key } from '../i18n';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** The full game's prize, in the demo. */
const fullOnly = (wave: number): boolean => DEMO && wave > DEMO_LAST_WAVE;
/** The tag on a locked button: the lock and the wave (the full game's prizes in the demo: the lock alone). */
const lockTag = (wave: number): string => `<span class="orb-lock">${icon('lock', 12)}${fullOnly(wave) ? '' : wave}</span>`;

/** The crowns' and the finishes' buttons say only the metal (the section's title says the rest); the full name is the tooltip. */
const CROWN_LABEL = { bronze: 'orb.crownBronze', silver: 'orb.crownSilver', gold: 'orb.crownGold', platinum: 'orb.crownPlatinum' } as const satisfies Record<CrownTier, string>;
const FINISH_LABEL = { none: 'orb.finishNone', gold: 'orb.finishGold', chrome: 'orb.finishChrome', neon: 'orb.finishNeon' } as const satisfies Record<Finish | 'none', string>;

/** The small pictures' size, in pixels of their canvas. */
const THUMB = 160;

export class OrbPicker {
  private readonly modal = $('orbModal');
  private readonly big = $<HTMLCanvasElement>('orbBig');
  private readonly colorInputs = (['red', 'green', 'blue'] as const).map((id) => $<HTMLInputElement>(id));
  private readonly skinButtons = new Map<string, HTMLButtonElement>();
  private readonly finishButtons = new Map<Finish | 'none', HTMLButtonElement>();
  private readonly crownButtons = new Map<CrownTier | 'none', HTMLButtonElement>();
  private readonly mineButton: HTMLButtonElement;
  /** What each small picture shows (skinKey), and the ones to draw again. */
  private readonly drawn = new Map<HTMLCanvasElement, string>();
  private queue: [HTMLCanvasElement, SkinInfo][] = [];
  /** The prize looked at on the big Orb, not won yet. */
  private peek: { skin?: string; finish?: Finish; crown?: CrownTier } = {};
  private rafId = 0;
  private spin = 0;
  private lastTime = 0;

  constructor(
    private readonly studio: OrbStudio,
    private readonly settings: Settings,
    /** The Orb worn changed. */
    private readonly onChange: () => void,
  ) {
    for (const skin of SKIN_ORDER) {
      const wave = skinWave(skin);
      const b = this.button($('orbGrid'), 'option', `<canvas width="${THUMB}" height="${THUMB}"></canvas><span class="orb-mats"></span>${wave ? lockTag(wave) : ''}`, () => {
        if (b.classList.contains('locked')) this.look({ skin });
        else this.wear(skin);
      });
      b.title = orbName(skin);
      // (the waves' prizes: an edge of their own)
      b.classList.toggle('exclusive', !!wave);
      this.skinButtons.set(skin, b);
    }

    const presets = $('orbPresets');
    const stripes = ([a, b, c]: SkinColors) => `linear-gradient(135deg, ${a} 0 34%, ${b} 34% 67%, ${c} 67%)`;
    for (const colors of PRESETS) {
      const b = this.button(presets, null, '', () => this.paint(colors));
      b.title = t('orb.useColors');
      b.style.background = stripes(colors);
    }
    const dice = this.button(presets, null, icon('dices', 17), () => this.paint(randomColors()));
    dice.title = t('orb.randomColors');
    dice.className = 'dice';
    // (the last colours made by hand, for any other skin)
    this.mineButton = this.button(presets, null, `<i></i>${t('orb.myColors')}`, () => this.settings.mine && this.paint(this.settings.mine));
    this.mineButton.className = 'mine';
    for (const input of this.colorInputs) input.addEventListener('input', () => this.paint(this.colorInputs.map((c) => c.value) as unknown as SkinColors, true));
    $('orbOwn').addEventListener('click', () => this.paint(ownColors(this.settings.skin)));

    for (const finish of ['none', ...FINISHES] as const) {
      const b = this.button($('orbFinishes'), 'radio', `<canvas width="${THUMB}" height="${THUMB}"></canvas><b>${t(FINISH_LABEL[finish])}</b>${finish === 'none' ? '' : lockTag(FINISH_WAVES[finish])}`, () => {
        if (finish !== 'none' && b.classList.contains('locked')) return this.look({ finish });
        chooseFinish(this.settings, finish);
        this.changed();
      });
      if (finish !== 'none') b.title = finishName(finish);
      this.finishButtons.set(finish, b);
    }
    for (const crown of ['none', ...CROWN_TIERS] as const) {
      const art = crown === 'none' ? `<span class="none">${icon('x', 20)}</span><b>${t('orb.crownNone')}</b>` : `<img src="${crownPicture(crown)}" alt="" /><b>${t(CROWN_LABEL[crown])}</b>${lockTag(CROWN_WAVES[crown])}`;
      const b = this.button($('orbCrowns'), 'radio', art, () => {
        if (crown !== 'none' && b.classList.contains('locked')) return this.look({ crown });
        this.settings.crown = crown;
        this.changed();
      });
      if (crown !== 'none') b.title = crownName(crown);
      this.crownButtons.set(crown, b);
    }
    // The types being tried (src/sim/orbTypes.ts), on the testers' screens only
    for (const type of ORB_TYPES) {
      const b = this.button($('orbTypes'), 'radio', t(`orb.type.${type}`), () => {
        this.settings.orbType = type;
        this.changed();
      });
      b.dataset.type = type;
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
    $('orbRandom').addEventListener('click', () => {
      const others = availableSkins().filter((s) => s !== this.settings.skin);
      this.wear(others[Math.floor(Math.random() * others.length)]);
    });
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

  private button(into: HTMLElement, role: 'option' | 'radio' | null, html: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    if (role) b.setAttribute('role', role);
    b.innerHTML = html;
    b.addEventListener('click', onClick);
    into.appendChild(b);
    return b;
  }

  /** The Collection's tab: the Orbs (style, colours, finish, crown) or the milestones. */
  private showTab(marks: boolean): void {
    this.modal.querySelector<HTMLElement>('.orb-picker')!.hidden = marks;
    this.marks.hidden = !marks;
    for (const b of this.tabs.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-selected', String((b.dataset.tab === 'marks') === marks));
    if (marks) this.renderMarks();
  }

  /** The milestones of the record: the next one big, then every one as won, next or locked. */
  private renderMarks(): void {
    const best = loadWavesRecord()?.wave ?? 0;
    const next = nextMilestone(best);
    const card = (m: (typeof MILESTONES)[number]) => {
      const state = prizeOwned(m, best) ? 'won' : m === next ? 'next' : 'locked';
      return (
        `<div class="orb-mark ${state}"><span class="orb-mark-wave">${m.wave}</span>${prizeArt(m)}<b>${prizeName(m)}</b>` +
        `<small>${state === 'won' ? t('marks.won') : state === 'next' ? t('marks.next') : demoGives(m) ? t('orb.atWave', { n: m.wave }) : t('demo.fullGame')}</small></div>`
      );
    };
    const head = next
      ? `<div class="orb-mark-head">${prizeArt(next)}<div><small>${t('marks.next')}</small><b>${prizeName(next)}</b><span>${t('workshop.nextIn', { n: next.wave, left: next.wave - best })}</span></div>` +
        `<span class="orb-mark-bar"><i style="width:${Math.min(100, (100 * best) / next.wave).toFixed(1)}%"></i></span></div>`
      : '';
    this.marks.innerHTML = head + `<div class="orb-mark-grid">${MILESTONES.map(card).join('')}</div>`;
    // (the skins in their own colours, the finishes on the Orb worn)
    const worn = wornLook(this.settings);
    for (const img of this.marks.querySelectorAll<HTMLImageElement>('img[data-orb]')) void this.studio.picture(prizeLook(img.dataset.orb!, worn), 128).then((src) => (img.src = src));
  }

  get isOpen(): boolean {
    return !this.modal.hidden;
  }

  /** Called once when the picker closes (the prepare screen comes back). */
  private after: (() => void) | null = null;

  open(after: (() => void) | null = null): void {
    this.after = after;
    this.modal.hidden = false;
    // (on the next screens the type is chosen on the prepare screen, and the milestones get their tab)
    const next = nextUi();
    $('orbTypeBox').hidden = !isTester() || next;
    this.tabs.hidden = !next;
    this.showTab(false);
    // What was won so far
    const skins = availableSkins();
    const crowns = availableCrowns();
    for (const [skin, b] of this.skinButtons) b.classList.toggle('locked', !skins.includes(skin));
    for (const [crown, b] of this.crownButtons) b.classList.toggle('locked', crown !== 'none' && !crowns.includes(crown));
    $('orbCount').textContent = t('steam.collectionHint', { n: skins.length, m: SKIN_ORDER.length });
    this.look({});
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

  private wear(skin: string): void {
    chooseSkin(this.settings, skin);
    this.changed();
  }

  /** Paints the skin worn. A finish has tones of its own and would hide the paint: it comes off. */
  private paint(colors: SkinColors, byHand = false): void {
    chooseFinish(this.settings, 'none');
    paintSkin(this.settings, colors, byHand);
    this.changed();
  }

  private changed(): void {
    this.look({});
    this.onChange();
  }

  /** Shows a prize not won yet on the big Orb ({}: the Orb worn). */
  private look(peek: typeof this.peek): void {
    this.peek = peek;
    this.render();
  }

  /** The Orb and the crown shown big: the ones worn, or with the prize looked at in their place. */
  private shown(): { look: SkinInfo; crown: CrownTier | null } {
    const s = this.settings;
    const { skin, finish, crown } = this.peek;
    const worn = wornLook(s);
    const look = skin ? { ...prizeLook(skin, worn), finish: worn.finish } : worn;
    return { look: finish ? { ...look, finish } : look, crown: crown ?? wornCrown(s) };
  }

  private render(): void {
    const s = this.settings;
    const { peek } = this;
    const { look } = this.shown();
    const finish = wornFinish(s) ?? 'none';
    const crown = wornCrown(s) ?? 'none';
    // (`peeked`: looked at, not won)
    for (const [skin, b] of this.skinButtons) {
      b.setAttribute('aria-selected', String(skin === s.skin));
      b.classList.toggle('peeked', skin === peek.skin);
      // (a dot for each finish its chests gave it)
      b.querySelector('.orb-mats')!.innerHTML = FINISHES.filter((f) => chestWon(f, skin)).map((f) => `<i class="${f}"></i>`).join('');
    }
    for (const [f, b] of this.finishButtons) {
      b.classList.toggle('locked', f !== 'none' && !finishOpen(f, s.skin));
      b.setAttribute('aria-checked', String(f === finish));
      b.classList.toggle('peeked', f === peek.finish);
    }
    for (const [c, b] of this.crownButtons) {
      b.setAttribute('aria-checked', String(c === crown));
      b.classList.toggle('peeked', c === peek.crown);
    }
    for (const b of $('orbTypes').querySelectorAll<HTMLButtonElement>('[data-type]')) b.setAttribute('aria-checked', String(b.dataset.type === s.orbType));
    $('orbTypeHint').textContent = t(`orb.type.${s.orbType}.hint` as Key);

    // What the big Orb is, and how it is won
    const [name, locked] = peek.finish ? [finishName(peek.finish), FINISH_WAVES[peek.finish]] : peek.crown ? [crownName(peek.crown), CROWN_WAVES[peek.crown]] : peek.skin ? [orbName(peek.skin), skinWave(peek.skin)!] : [orbName(s.skin), 0];
    $('orbName').textContent = name;
    const won = $('orbWon');
    won.classList.toggle('locked', !!locked);
    const from = skinWave(s.skin);
    const how = fullOnly(locked) ? `${t('demo.fullGame')} · ${t('workshop.atWave', { n: locked })}` : t('orb.reach', { n: locked });
    won.innerHTML = locked ? icon('lock', 14) + (peek.finish ? `${t('orb.fromChest')}<br />${how}` : how) : from && (loadWavesRecord()?.wave ?? 0) >= from ? t('orb.wonAt', { n: from }) : '';

    // The colours the skin's drawing has, numbered as they show
    let n = 0;
    const colors: SkinColors = [s.red, s.green, s.blue];
    this.colorInputs.forEach((input, i) => {
      input.value = colors[i];
      const label = input.parentElement!;
      label.hidden = !usesColor(s.skin, i);
      if (!label.hidden) label.querySelector('span')!.textContent = t(`orb.color${++n}` as 'orb.color1');
    });
    $<HTMLButtonElement>('orbOwn').disabled = sameColors(colors, ownColors(s.skin));
    this.mineButton.hidden = !s.mine;
    if (s.mine) this.mineButton.querySelector('i')!.style.background = `linear-gradient(135deg, ${s.mine[0]} 0 34%, ${s.mine[1]} 34% 67%, ${s.mine[2]} 67%)`;

    // The small pictures that no longer show what they should: the skin shown in each finish (few, and what changes at each
    // click: first), then each skin as this player has it
    this.queue = [];
    const show = (b: HTMLButtonElement, info: SkinInfo) => {
      const canvas = b.querySelector('canvas')!;
      if (this.drawn.get(canvas) !== skinKey(info)) this.queue.push([canvas, info]);
    };
    for (const [f, b] of this.finishButtons) show(b, { ...look, finish: f === 'none' ? undefined : f });
    for (const [skin, b] of this.skinButtons) {
      const [red, green, blue] = colorsOf(s, skin);
      show(b, skinInfo({ skin, red, green, blue }, finishOf(s, skin)));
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
      // Rolls slowly towards the viewer, like on the ground (the eye looks at us)
      const { look, crown } = this.shown();
      this.studio.draw(this.big, await this.studio.texture(look, true), turning(look.skin, this.spin, 1.4), crown, crownSway(this.spin), wornType(this.settings));
      // (a few small ones per frame, so the page stays responsive)
      for (const [canvas, info] of this.queue.splice(0, 6)) {
        this.drawn.set(canvas, skinKey(info));
        this.studio.drawStill(canvas, await this.studio.texture(info), frontFor(info.skin));
      }
    } finally {
      this.drawing = false;
    }
  }
}
