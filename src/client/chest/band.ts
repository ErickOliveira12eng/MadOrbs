// The chest's band (rules.ts): how full it is, over PLAY on the start screen and, with what the run just put in it, at a
// run's end; full, a button that opens it. The opening (opening.ts, scene.ts) is another file, fetched only then or a
// little before (preloadChest).
import { bigNum, t } from '../../i18n';
import { versioned } from '../../sim/assetVersion';
import { audio } from '../audio/audio';
import type { At, ChestOptions } from './opening';
import { chestState, loadChest } from './rules';

export type { At };
/** Opens the player's next chest (src/menu/chest.ts) and resolves once its window closes. */
export type OpenChest = (at?: At) => Promise<void>;
/** Where a click on the band's button was (a key's has no place). */
export const clickAt = (e: MouseEvent): At | undefined => (e.detail ? { x: e.clientX, y: e.clientY } : undefined);

/** The opening that couldn't be loaded the last time: the band says so, and its button tries again. */
let missed = false;

/**
 * The band, to be put where it goes (menu.css .bm). `run`: at a run's end, the energy it put in the chest, its part of the
 * bar in a brighter colour.
 */
export function chestBand(run?: number): string {
  const { number: n, have, cost, ready } = chestState(loadChest());
  const end = run !== undefined;
  const picture = `<img class="bm-chest" src="${versioned(ready ? '/menu/chest-full.webp' : '/menu/chest-filling.webp')}" alt="" draggable="false" />`;
  const plus = run ? `<span class="bm-plus">+${bigNum(run)}</span>` : '';
  const where = `bm ${end ? 'end' : 'band'}`;
  if (ready)
    return (
      `<div class="${where} full" data-pad-box>${picture}<div class="bm-mid"><div class="bm-top"><b>${t('chest.full', { n })}${ready > 1 ? `<em>×${ready}</em>` : ''}</b>${plus}</div>` +
      `<span class="bm-s">${t(missed ? 'chest.failed' : 'chest.prize')}</span></div><button type="button" class="bm-open">${t('chest.open')}</button></div>`
    );
  const part = (energy: number) => `<i style="width:${((energy / cost) * 100).toFixed(2)}%"></i>`;
  const bar = `<span class="bm-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${cost}" aria-valuenow="${have}" aria-label="${t('chest.name', { n })}">${part(Math.max(0, have - (run ?? 0)))}${run ? part(Math.min(have, run)) : ''}</span>`;
  const count = `<span class="bm-n"><em>${bigNum(have)}</em> / ${bigNum(cost)}</span>`;
  return (
    `<div class="${where}" title="${t('chest.how')}">${picture}<div class="bm-mid"><div class="bm-top"><b>${t('chest.name', { n })}</b>${end ? plus : count}</div>${bar}</div>` +
    `${end ? count : ''}</div>`
  );
}

let code: Promise<typeof import('./opening')> | null = null;
/**
 * The opening's code, ahead of the click: a chest is full, or a run began (an update of the site meanwhile would leave the
 * page asking for a file that is gone).
 */
export const preloadChest = (): Promise<typeof import('./opening')> =>
  (code ??= import('./opening').catch((e: unknown) => {
    code = null;
    throw e;
  }));

let open = false;
/** Its window covers the page: a run's end under it keeps quiet (hudLayer.ts), the menu draws nothing (menu.ts). */
export const chestIsOpen = (): boolean => open;

/** Opens the next chest, from a click (browsers let sounds play only from one). Resolves once the window is closed. */
export async function openChest(options: ChestOptions): Promise<void> {
  if (open) return;
  open = true;
  missed = false;
  audio.unlock();
  try {
    await (await preloadChest()).playChest(options);
  } catch (e) {
    console.warn("the chest couldn't open:", e);
    missed = true;
  } finally {
    open = false;
  }
}
