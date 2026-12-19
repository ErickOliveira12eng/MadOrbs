// The cards' collection (Erick, 30/11/2026: the demo shows what the full game has, locked): every card the Waves can
// offer, by rarity, each at its top level with the wave it starts coming on. In the demo, the ones it never offers (the
// legendaries and mythics, a card from past its last wave) carry a lock and "Full game"; the offers themselves never
// show a locked card.
import { DEMO, DEMO_LAST_WAVE } from '../client/demo';
import { cardIcon } from '../client/hud/hudLayer';
import { CARDS, cardValue, type CardDef, type CardID } from '../client/wavesCards';
import { t } from '../i18n';
import { icon } from './icons';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const RARITIES = ['common', 'epic', 'legendary', 'mythic'] as const;

/** The first wave a card can come on in the Waves (null: never there, a Horde card). */
function firstWave(c: CardDef): number | null {
  if (c.horde && c.waves === undefined) return null;
  return Math.max(c.from ?? 1, c.waves ?? 1);
}

/** The Waves' cards (not the stat ones, not the Horde's own). */
export const WAVES_CARDS = CARDS.filter((c) => !c.stat && !c.test && firstWave(c) !== null);

/** The demo never offers it. */
export const demoLockedCard = (c: CardDef): boolean => DEMO && (c.rarity === 'legendary' || c.rarity === 'mythic' || (firstWave(c) ?? 1) > DEMO_LAST_WAVE);

/** "n of m": the cards this build can offer, of all of them (the menu's line). */
export function cardsCount(): { n: number; m: number } {
  return { n: WAVES_CARDS.filter((c) => !demoLockedCard(c)).length, m: WAVES_CARDS.length };
}

export class CardsModal {
  private readonly root = $('cardsModal');

  constructor() {
    for (const el of this.root.querySelectorAll('[data-close]')) el.addEventListener('click', () => this.close());
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target === this.root) this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.root.hidden) this.close();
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
    const card = (c: CardDef): string => {
      const locked = demoLockedCard(c);
      const from = firstWave(c) ?? 1;
      const id = c.id as CardID;
      const tag = locked
        ? `<span class="cc-tag full">${icon('lock', 12)}${t('demo.fullGame')}</span>`
        : from > 1
          ? `<span class="cc-tag">${t('cards.fromWave', { n: from })}</span>`
          : '';
      return (
        `<div class="cc-card ${c.rarity}${locked ? ' locked' : ''}">` +
        `<div class="cc-head">${cardIcon(id, 'cc-ico')}<div><b>${t(`card.${id}`)}</b><small>${t('cards.levels', { n: c.max })}</small></div></div>` +
        `<p>${t(`card.${id}.desc`, { v: cardValue(id, c.max) })}</p>${tag}</div>`
      );
    };
    $('cardsBody').innerHTML = RARITIES.map((r) => {
      const list = WAVES_CARDS.filter((c) => c.rarity === r);
      return list.length ? `<section class="cc-group ${r}"><h3>${t(`cards.${r}`)} <span>${list.length}</span></h3><div class="cc-grid">${list.map(card).join('')}</div></section>` : '';
    }).join('');
  }
}
