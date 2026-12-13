// The cleaner Workshop (Erick, 05/12/2026; laid out again 06/12/2026 after the canvas "Mad Orbs - Oficina (redesign)"):
// five columns of upgrade rows (icon, name, levels, and the price, MAX or the Mastery level on the right), and a panel
// beside them with the chosen one: what it does now and after, its level or Mastery, the Power it adds and the price. The
// reset asks in a popup over it. No filters, chart, milestones (they went to the Collection) or Play.
import { track } from '../client/analytics';
import { achievePower } from '../client/achievements';
import { DEMO } from '../client/demo';
import { FULL_UPGRADES, isFullUpgrade, type FullUpgrade, type FullUpgradeID } from '../client/fullUpgrades';
import { wavesPower } from '../client/wavesPower';
import { uiBuy, uiSound } from '../client/uiSounds';
import { MASTERY, UPGRADES, WAVES_UPGRADES, balance, buy, demoLocked, loadProgress, nextCost, resetQuote, resetWorkshop, type UpgradeGroup, type UpgradeID } from '../client/wavesProgress';
import { bigNum, t, type Key } from '../i18n';
import type { Account } from './account';
import { icon, type IconName } from './icons';
import { wornType, type Settings } from './settings';
import { UPGRADE_ICON, WavesModal, coreIcon, upgradeValue } from './wavesModal';

/**
 * The Workshop's five kinds, a column each (Erick, 06/12/2026, the canvas "Mad Orbs - Oficina (redesign)"): Attack, Defence,
 * Survival, Abilities and Utility (the cards and the limits), each in its own colour (menu.css .shopn-col.<id>).
 */
const SHOP_GROUPS: { id: 'attack' | 'defense' | 'survival' | 'abilities' | 'utility'; has: UpgradeGroup[] }[] = [
  { id: 'attack', has: ['attack'] },
  { id: 'defense', has: ['defense'] },
  { id: 'survival', has: ['survival'] },
  { id: 'abilities', has: ['abilities'] },
  { id: 'utility', has: ['cards', 'limits'] },
];
const groupOf = (g: UpgradeGroup) => SHOP_GROUPS.find((x) => x.has.includes(g))!.id;

export class ShopNext {
  private readonly root = document.createElement('div');
  private selected: UpgradeID | FullUpgradeID = 'damage';
  private confirming = false;

  constructor(
    private readonly account: Account,
    private readonly settings: Settings,
    /** The Cores or the levels changed (the start screen). */
    private readonly onChange: () => void,
  ) {
    this.root.id = 'shopNext';
    this.root.className = 'modal shopn';
    this.root.hidden = true;
    this.root.innerHTML =
      `<div class="shopn-card" role="dialog" aria-modal="true" aria-labelledby="shopnTitle">` +
      `<header class="prep-head"><h2 id="shopnTitle">${t('workshop.title')}</h2><p class="shopn-tag">${t('workshop.tagline')}</p>` +
      `<span class="shopn-power"></span><span class="shopn-cores"></span>` +
      `<button type="button" class="shopn-reset">${icon('rotate', 16)}<span>${t('workshop.reset')}</span></button>` +
      `<button type="button" class="prep-x" data-close aria-label="${t('prep.back')}">${icon('x', 26)}</button></header>` +
      `<div class="shopn-body"><div class="shopn-grid"></div><aside class="shopn-panel" aria-live="polite"></aside></div>` +
      `<div class="shopn-confirm" hidden><div class="shopn-ask" role="alertdialog" aria-modal="true" aria-labelledby="shopnAskTitle"></div></div></div>`;
    document.getElementById('orbModal')!.after(this.root);
    this.root.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      if (this.confirming && (el.classList.contains('shopn-confirm') || el.closest('[data-no]'))) return this.ask(false);
      if (el === this.root || el.closest('[data-close]')) return this.close();
      const pick = el.closest<HTMLElement>('[data-pick]')?.dataset.pick as UpgradeID | FullUpgradeID | undefined;
      if (pick) {
        this.selected = pick;
        return this.render();
      }
      if (el.closest('[data-buy]')) return this.buy();
      if (el.closest('.shopn-reset')) return this.ask(!!resetQuote());
      if (el.closest('[data-yes]')) {
        const p = resetWorkshop();
        this.ask(false);
        if (p) {
          track('waves_reset', { fee: p.fee, back: p.back });
          void this.account.resetWavesWorkshop(p.earned);
          this.onChange();
        }
        this.render();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (this.root.hidden || e.key !== 'Escape') return;
      e.preventDefault();
      if (this.confirming) this.ask(false);
      else this.close();
    });
  }

  open(): void {
    this.root.hidden = false;
    this.ask(false);
    queueMicrotask(() => achievePower(this.power()));
    this.render();
  }

  close(): void {
    this.root.hidden = true;
  }

  /** The reset's question, in a popup over the Workshop (Erick, 06/12/2026), or away. */
  private ask(on: boolean): void {
    const r = on ? resetQuote() : null;
    this.confirming = !!r;
    const box = this.root.querySelector<HTMLElement>('.shopn-confirm')!;
    box.hidden = !r;
    if (!r) return;
    box.querySelector('.shopn-ask')!.innerHTML =
      `<span class="shopn-askico">${icon('rotate', 30)}</span><h3 id="shopnAskTitle">${t('workshop.resetTitle')}</h3>` +
      `<p>${t('workshop.resetText', { back: bigNum(r.back), spent: bigNum(r.spent), fee: bigNum(r.fee) })}</p>` +
      `<div class="shopn-askrow"><button type="button" class="shopn-ghost" data-no>${t('workshop.resetCancel')}</button>` +
      `<button type="button" class="shopn-buy danger" data-yes>${t('workshop.resetOk')}</button></div>`;
    box.querySelector<HTMLButtonElement>('[data-no]')!.focus();
  }

  /** The Power with the run's weapon and the Orb type chosen. */
  private power(): number {
    return wavesPower(loadProgress().levels, WavesModal.startChoice().startWeapon, wornType(this.settings)).power;
  }

  private buy(): void {
    if (isFullUpgrade(this.selected)) return;
    const before = this.power();
    const p = buy(this.selected);
    // (the menu's sounds: a denied purchase thuds, a bought one climbs with the level)
    if (!p) return uiSound('deny');
    uiBuy(p.levels[this.selected] ?? 0, UPGRADES.find((u) => u.id === this.selected)?.costs.length ?? 0);
    track('waves_upgrade', { upgrade: this.selected, level: p.levels[this.selected] });
    achievePower(this.power());
    void this.account.saveWavesProgress();
    this.onChange();
    this.render();
    const gain = this.power() - before;
    const pop = this.root.querySelector<HTMLElement>('.shopn-power');
    if (pop && gain > 0) {
      pop.classList.remove('bought');
      void pop.offsetWidth;
      pop.classList.add('bought');
    }
  }

  private render(): void {
    const p = loadProgress();
    const lv = p.levels;
    const cash = balance(p);
    const q = <T extends HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    q('.shopn-power').innerHTML = `<i>${icon('zap', 22)}</i><span><small>${t('workshop.power')}</small><b>${bigNum(this.power())}</b></span>`;
    q('.shopn-cores').innerHTML = `<i>${coreIcon(22)}</i><span><small>${t('workshop.cores')}</small><b>${bigNum(cash)}</b></span>`;
    q<HTMLButtonElement>('.shopn-reset').disabled = !resetQuote();
    const tile = (u: (typeof WAVES_UPGRADES)[number]): string => {
      const level = lv[u.id];
      const base = u.costs.length;
      const pips = Array.from({ length: base }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
      const cost = nextCost(u, lv);
      const can = cost !== null && cost <= cash;
      // On the right: the price; at the top, MAX; in its Mastery (Erick: it has to show it goes on), the Mastery level
      const mastery = !DEMO && !!MASTERY[u.id];
      const side =
        mastery && level > base
          ? `<span class="shopn-mast" title="${t('workshop.masteryHint')}">∞ ${level - base}</span>`
          : cost === null
            ? `<span class="shopn-chip">${t('waves.livesMax')}</span>`
            : `<span class="shopn-cost${can ? '' : ' short'}">${coreIcon(14)}${bigNum(cost)}</span>`;
      return (
        `<button type="button" class="shopn-tile${u.id === this.selected ? ' on' : ''}${cost === null ? ' max' : ''}" data-pick="${u.id}" aria-pressed="${u.id === this.selected}">` +
        `<span class="shopn-ico">${icon(UPGRADE_ICON[u.id], 24)}</span><b>${t(`up.${u.id}` as Key)}</b><span class="shopn-pips">${pips}</span>${side}</button>`
      );
    };
    // The full game's (src/client/fullUpgrades.ts): at the end of their column, locked, nothing to buy yet
    const lockedTile = (u: FullUpgrade): string =>
      `<button type="button" class="shopn-tile locked${u.id === this.selected ? ' on' : ''}" data-pick="${u.id}" aria-pressed="${u.id === this.selected}">` +
      `<span class="shopn-ico">${icon(u.icon, 24)}</span><b>${t(`up.${u.id}` as Key)}</b>` +
      `<span class="shopn-pips">${u.costs.map(() => '<i></i>').join('')}</span><span class="shopn-lock">${icon('lock', 14)}</span></button>`;
    q('.shopn-grid').innerHTML = SHOP_GROUPS.map(
      (g) =>
        `<section class="shopn-col ${g.id}"><h3>${t(`workshop.group.${g.id}`)}</h3>` +
        WAVES_UPGRADES.filter((u) => g.has.includes(u.group)).map(tile).join('') +
        FULL_UPGRADES.filter((u) => g.has.includes(u.group)).map(lockedTile).join('') +
        `</section>`,
    ).join('');
    const sel = this.selected;
    if (isFullUpgrade(sel)) return this.renderLocked(FULL_UPGRADES.find((x) => x.id === sel)!);
    // The chosen one
    const u = WAVES_UPGRADES.find((x) => x.id === sel)!;
    const level = lv[u.id];
    const base = u.costs.length;
    const cost = nextCost(u, lv);
    const top = cost === null;
    const panel = q('.shopn-panel');
    panel.className = `shopn-panel ${groupOf(u.group)}`;
    let gain = 0;
    if (!top) {
      const next = { ...lv, [u.id]: level + 1 };
      gain = wavesPower(next, WavesModal.startChoice().startWeapon, wornType(this.settings)).power - this.power();
    }
    const lockedFull = DEMO && demoLocked(u, lv);
    const mastery = !DEMO && !!MASTERY[u.id];
    const inMastery = mastery && level >= base;
    const stepLabel = inMastery ? t('workshop.mastery', { n: '' }).trim() : t('workshop.levelN', { n: '' }).trim();
    const stepNow = inMastery ? level - base : level;
    const values = top
      ? `<div class="shopn-vals one"><div><small>${t('workshop.now')}</small><b>${upgradeValue(u.id, level)}</b></div></div>`
      : `<div class="shopn-vals"><div><small>${t('workshop.now')}</small><b>${upgradeValue(u.id, level)}</b></div>${icon('arrowRight', 26)}` +
        `<div class="next"><small>${t('workshop.after')}</small><b>${upgradeValue(u.id, level + 1)}</b></div></div>`;
    panel.innerHTML =
      `<div class="shopn-who"><span class="shopn-ico big">${icon(UPGRADE_ICON[u.id], 40)}</span><div><small>${t(`workshop.group.${groupOf(u.group)}`)}</small><h3>${t(`up.${u.id}` as Key)}</h3></div></div>` +
      `<p class="shopn-desc">${t(`up.${u.id}.desc` as Key)}</p>` +
      values +
      `<dl class="shopn-rows"><div><dt>${stepLabel}</dt><dd>${top ? stepNow : `${stepNow} → ${stepNow + 1}`}</dd></div>` +
      (gain > 0 ? `<div><dt>${t('workshop.power')}</dt><dd class="gold">+${bigNum(gain)}</dd></div>` : '') +
      `</dl>` +
      (mastery ? `<p class="shopn-masthint"><b>∞ ${t('workshop.mastery', { n: '' }).trim()}:</b> ${t('workshop.masteryHint')}</p>` : '') +
      `<span class="shopn-fill"></span>` +
      (top
        ? `<span class="shopn-buy off">${lockedFull ? t('demo.fullGame') : t('workshop.maxed')}</span>`
        : `<button type="button" class="shopn-buy" data-buy ${cost > cash ? 'aria-disabled="true"' : ''}><span>${t('workshop.upgrade')}</span><b>${coreIcon(18)}${bigNum(cost)}</b></button>`);
  }

  /** A full game's upgrade chosen: what it will do, each level's value and price, and the lock. */
  private renderLocked(u: FullUpgrade): void {
    const panel = this.root.querySelector<HTMLElement>('.shopn-panel')!;
    const group = groupOf(u.group);
    panel.className = `shopn-panel ${group} locked`;
    const levels = u.costs
      .map((c, i) => `<div><dt>${t('workshop.levelN', { n: i + 1 })}</dt><dd><b>${u.value(i + 1)}</b><span>${coreIcon(13)}${bigNum(c)}</span></dd></div>`)
      .join('');
    panel.innerHTML =
      `<div class="shopn-who"><span class="shopn-ico big">${icon(u.icon, 40)}</span><div><small>${t(`workshop.group.${group}`)}</small><h3>${t(`up.${u.id}` as Key)}</h3></div></div>` +
      `<p class="shopn-desc">${t(`up.${u.id}.desc` as Key)}</p>` +
      `<dl class="shopn-rows shopn-levels">${levels}</dl>` +
      `<p class="shopn-masthint">${icon('lock', 14)} ${t('workshop.fullOnly')}</p>` +
      `<span class="shopn-fill"></span>` +
      `<span class="shopn-buy off">${icon('lock', 18)}<span>${DEMO ? t('demo.fullGame') : t('workshop.soon')}</span></span>`;
  }
}
