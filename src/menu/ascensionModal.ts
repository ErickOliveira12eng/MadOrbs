// The Ascension's pacts (src/client/ascension.ts): a window over Preparar partida. Each pact a card; a click takes it,
// then each rank up, then leaves it. The total level, the Cores it gives and the best one beaten on top.
import { ASCEND, MAX_HEAT, PACTS, heatOf, loadAscension, saveAscension, type PactId, type Pacts } from '../client/ascension';
import { uiSound } from '../client/uiSounds';
import { num, t } from '../i18n';
import { icon, type IconName } from './icons';

/** The number a pact's text shows at `rank` (its percent, or waves). */
function shown(id: PactId, rank: number): number {
  const r = Math.max(1, rank);
  switch (id) {
    case 'tough':
    case 'fierce':
    case 'swift':
    case 'crowd':
    case 'tyrant':
      return Math.round(ASCEND[id] * 100 * r);
    case 'foes':
      return ASCEND.foes * r;
    default:
      return 0;
  }
}

export class AscensionModal {
  private readonly root = document.createElement('div');
  private pacts: Pacts = {};
  private onDone: () => void = () => {};

  constructor() {
    this.root.id = 'ascModal';
    this.root.className = 'modal asc';
    this.root.hidden = true;
    this.root.innerHTML =
      `<div class="asc-card" role="dialog" aria-modal="true" aria-labelledby="ascTitle">` +
      `<header class="asc-head"><span class="asc-flame">${icon('flame', 34)}</span><div><h2 id="ascTitle">${t('asc.title')}</h2><p>${t('asc.sub')}</p></div>` +
      `<div class="asc-heat"><b></b><small></small></div></header>` +
      `<div class="asc-grid"></div>` +
      `<footer class="asc-foot"><span class="asc-best"></span><button type="button" class="asc-clear">${t('asc.clear')}</button>` +
      `<button type="button" class="asc-done">${t('asc.done')}</button></footer></div>`;
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => {
      const el = e.target as HTMLElement;
      if (el === this.root || el.closest('.asc-done')) return this.close();
      if (el.closest('.asc-clear')) {
        this.pacts = {};
        uiSound('click');
        return this.render();
      }
      const id = el.closest<HTMLElement>('[data-pact]')?.dataset.pact as PactId | undefined;
      if (id) this.cycle(id);
    });
    // (before Preparar partida's own keys: Esc and Enter close this one only)
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.root.hidden) return;
        if (e.key === 'Escape' || (e.key === 'Enter' && !(document.activeElement as HTMLElement | null)?.closest('button'))) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.close();
        }
      },
      true,
    );
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(onDone: () => void): void {
    this.onDone = onDone;
    this.pacts = { ...loadAscension().pacts };
    this.root.hidden = false;
    this.render();
    this.root.querySelector<HTMLElement>('.asc-done')!.focus();
  }

  close(): void {
    if (this.root.hidden) return;
    this.root.hidden = true;
    saveAscension({ ...loadAscension(), pacts: this.pacts });
    this.onDone();
  }

  private cycle(id: PactId): void {
    const def = PACTS.find((p) => p.id === id)!;
    const next = ((this.pacts[id] ?? 0) + 1) % (def.heat.length + 1);
    if (next) this.pacts[id] = next;
    else delete this.pacts[id];
    uiSound('click');
    this.render();
  }

  private render(): void {
    const heat = heatOf(this.pacts);
    const q = <T extends HTMLElement = HTMLElement>(s: string) => this.root.querySelector<T>(s)!;
    q('.asc-heat b').textContent = `${num(heat)}`;
    q('.asc-heat small').textContent = heat ? t('asc.cores', { n: num(Math.round(ASCEND.cores * 100 * heat)) }) : t('asc.none');
    q('.asc-heat').style.setProperty('--fill', `${(heat / MAX_HEAT) * 100}%`);
    const best = loadAscension().best;
    q('.asc-best').textContent = best ? t('asc.best', { n: num(best) }) : '';
    q('.asc-grid').innerHTML = PACTS.map((p) => {
      const rank = this.pacts[p.id] ?? 0;
      const pips = p.heat.length > 1 ? `<span class="asc-pips">${p.heat.map((_, i) => `<i class="${i < rank ? 'on' : ''}"></i>`).join('')}</span>` : '';
      const lvl = rank ? p.heat[rank - 1] : p.heat[0];
      return (
        `<button type="button" class="asc-pact${rank ? ' on' : ''}${p.id === 'oneLife' ? ' dire' : ''}" data-pact="${p.id}" aria-pressed="${rank > 0}">` +
        `<span class="asc-ico">${icon(p.icon as IconName, 26)}</span>` +
        `<span class="asc-txt"><b>${t(`asc.${p.id}`)}</b><small>${t(`asc.${p.id}.desc`, { n: num(shown(p.id, rank)) })}</small></span>` +
        `<span class="asc-side"><em>+${num(lvl)}</em>${pips}</span></button>`
      );
    }).join('');
  }
}
