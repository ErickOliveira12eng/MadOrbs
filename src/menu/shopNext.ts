// The cleaner Workshop (Erick, 05/12/2026; the canvas "Mad Orbs · Oficina e Tipos", board 2), after Vampire Survivors'
// PowerUps: the upgrades as plain tiles (icon, name, levels), and one panel under them with what the chosen one does now and
// at its next level, the Power it adds and the price. No filters, chart, milestones (they went to the Collection) or Play.
// Only on the next screens (src/menu/nextUi.ts).
import { track } from '../client/analytics';
import { achievePower } from '../client/achievements';
import { DEMO } from '../client/demo';
import { wavesPower } from '../client/wavesPower';
import { WAVES_UPGRADES, balance, buy, demoLocked, loadProgress, nextCost, resetQuote, resetWorkshop, type UpgradeID } from '../client/wavesProgress';
import { bigNum, t, type Key } from '../i18n';
import type { Account } from './account';
import { icon } from './icons';
import { wornType, type Settings } from './settings';
import { UPGRADE_ICON, WavesModal, coreIcon, upgradeValue } from './wavesModal';

export class ShopNext {
  private readonly root = document.createElement('div');
  private selected: UpgradeID = 'damage';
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
      `<header class="prep-head"><button type="button" class="prep-back" data-close>${icon('chevron_left', 18)}<span>${t('prep.back')}</span></button>` +
      `<h2 id="shopnTitle">${t('workshop.title')}</h2><span class="shopn-power"></span><span class="shopn-cores"></span></header>` +
      `<div class="shopn-grid"></div><div class="shopn-panel" aria-live="polite"></div>` +
      `<button type="button" class="shopn-reset">${t('workshop.reset')}</button></div>`;
    document.getElementById('orbModal')!.after(this.root);
    this.root.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      if (el === this.root || el.closest('[data-close]')) return this.close();
      const pick = el.closest<HTMLElement>('[data-pick]')?.dataset.pick as UpgradeID | undefined;
      if (pick) {
        this.selected = pick;
        this.confirming = false;
        return this.render();
      }
      if (el.closest('[data-buy]')) return this.buy();
      if (el.closest('.shopn-reset')) {
        this.confirming = !!resetQuote();
        return this.render();
      }
      if (el.closest('[data-no]')) {
        this.confirming = false;
        return this.render();
      }
      if (el.closest('[data-yes]')) {
        const p = resetWorkshop();
        this.confirming = false;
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
      this.close();
    });
  }

  open(): void {
    this.root.hidden = false;
    this.confirming = false;
    queueMicrotask(() => achievePower(this.power()));
    this.render();
  }

  close(): void {
    this.root.hidden = true;
  }

  /** The Power with the run's weapon and the Orb type chosen. */
  private power(): number {
    return wavesPower(loadProgress().levels, WavesModal.startChoice().startWeapon, wornType(this.settings)).power;
  }

  private buy(): void {
    const before = this.power();
    const p = buy(this.selected);
    if (!p) return;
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
    q('.shopn-power').innerHTML = `${icon('zap', 22)}<small>${t('workshop.power')}</small><b>${bigNum(this.power())}</b>`;
    q('.shopn-cores').innerHTML = `${coreIcon(22)}<b>${bigNum(cash)}</b>`;
    q('.shopn-grid').innerHTML = WAVES_UPGRADES.map((u) => {
      const level = lv[u.id];
      const base = u.costs.length;
      const pips = Array.from({ length: base }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('');
      const extra = level > base ? `<em>+${level - base}</em>` : '';
      const cost = nextCost(u, lv);
      const can = cost !== null && cost <= cash;
      return (
        `<button type="button" class="shopn-tile ${u.group}${u.id === this.selected ? ' on' : ''}${can ? ' can' : ''}${cost === null ? ' max' : ''}" data-pick="${u.id}" aria-pressed="${u.id === this.selected}">` +
        `<span class="shopn-ico">${icon(UPGRADE_ICON[u.id], 30)}</span><b>${t(`up.${u.id}` as Key)}</b><span class="shopn-pips">${pips}${extra}</span></button>`
      );
    }).join('');
    // The chosen one
    const u = WAVES_UPGRADES.find((x) => x.id === this.selected)!;
    const level = lv[u.id];
    const cost = nextCost(u, lv);
    const panel = q('.shopn-panel');
    if (this.confirming) {
      const r = resetQuote();
      panel.innerHTML = r
        ? `<div class="shopn-what"><b>${t('workshop.resetTitle')}</b><span>${t('workshop.resetText', { back: bigNum(r.back), spent: bigNum(r.spent), fee: bigNum(r.fee) })}</span></div>` +
          `<button type="button" class="shopn-ghost" data-no>${t('workshop.resetCancel')}</button><button type="button" class="shopn-buy danger" data-yes>${t('workshop.resetOk')}</button>`
        : '';
      return;
    }
    let gain = 0;
    if (cost !== null) {
      const next = { ...lv, [u.id]: level + 1 };
      gain = wavesPower(next, WavesModal.startChoice().startWeapon, wornType(this.settings)).power - this.power();
    }
    const top = cost === null;
    const lockedFull = DEMO && demoLocked(u, lv);
    panel.innerHTML =
      `<div class="shopn-what"><b>${t(`up.${u.id}` as Key)}</b><span>${t(`up.${u.id}.desc` as Key)}</span></div>` +
      `<div class="shopn-values"><span>${upgradeValue(u.id, level)}</span>${top ? '' : `${icon('chevron_right', 26)}<span class="next">${upgradeValue(u.id, level + 1)}</span>`}</div>` +
      (gain > 0 ? `<span class="shopn-gain">${t('workshop.powerGain', { n: bigNum(gain) })}</span>` : '<span class="shopn-gain"></span>') +
      (top
        ? `<span class="shopn-buy off">${lockedFull ? t('demo.fullGame') : t('workshop.maxed')}</span>`
        : `<button type="button" class="shopn-buy" data-buy ${cost > balance(p) ? 'disabled' : ''}><span>${t('workshop.upgradeTo', { n: level + 1 })}</span><b>${coreIcon(18)}${bigNum(cost)}</b></button>`);
  }
}
