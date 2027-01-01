// Everybody's Orb in the rankings (Erick, 31/12/2026: "mostrar no rank a orb da pessoa, sim: vai incentivar ela a ter uma
// orb legal"): each row's as its player wears it, with its colours and what it is made of, and on Steam the player's photo
// small by the name. Used by the start screen's column (lobbyRanking.ts) and the ranking's window (rankingModal.ts).
import { isCrownTier, type CrownTier } from '../sim/crowns';
import { isFinish } from '../sim/finishes';
import type { SkinInfo } from '../sim/player';
import type { RankingRow } from './account';
import type { OrbStudio } from './orbStudio';
import { SKINS, liveSkin, skinInfo, wornFinish, type Settings } from './settings';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The rows with the player's own Orb as worn in this browser now: the list may be a minute old. */
export const asWorn = (rows: RankingRow[], s: Settings): RankingRow[] =>
  rows.map((r) => (r.is_me ? { ...r, skin: s.skin, red: s.red, green: s.green, blue: s.blue, finish: wornFinish(s) } : r));

/** Whether the row's Orb is known (on Steam, only once its player opened a version that tells it). */
export const orbKnown = (r: RankingRow): boolean => SKINS.includes(liveSkin(r.skin));

/** The row's Orb as the OrbStudio draws it. */
export const lookOfRow = (r: RankingRow): SkinInfo => skinInfo({ skin: liveSkin(r.skin), red: r.red, green: r.green, blue: r.blue }, r.finish);

/** Steam's photo of the row's player, by the name when the Orb has the big place. */
export const photoImg = (r: RankingRow): string => (r.avatar && orbKnown(r) ? `<img class="av" alt="" src="${esc(r.avatar)}" referrerpolicy="no-referrer" />` : '');

/** The rows' Orbs already drawn, by skin, colours, material, crown and size; the oldest go past MAX_PICS. */
const pics = new Map<string, string>();
const MAX_PICS = 400;
/** How big the skin is made for a picture of this size (px; OrbStudio.texture): a smaller one looks the same there and is drawn sooner. */
const skinSize = (size: number): boolean | number => (size >= 120 ? true : size >= 60 ? 8 : 4);

/**
 * A row's Orb, `size` px wide, `crown`ed or not: its picture once drawn (drawOrbPics), a ball in its colours until then;
 * Steam's photo when the Orb isn't known.
 */
export function orbImg(r: RankingRow, size: number, cls = 'orb', crown: CrownTier | null = null): string {
  const box = `alt="" width="${size}" height="${size}"`;
  if (r.avatar && !orbKnown(r)) return `<img class="${cls} ready avatar" ${box} src="${esc(r.avatar)}" referrerpolicy="no-referrer" />`;
  const key = [liveSkin(r.skin), r.red, r.green, r.blue, r.finish ?? '', crown ?? '', size].join('|');
  const src = pics.get(key);
  return src
    ? `<img class="${cls} ready" ${box} src="${src}" />`
    : `<img class="${cls}" ${box} style="background: radial-gradient(circle at 35% 30%, ${esc(r.red)}, ${esc(r.green)} 55%, ${esc(r.blue)})" data-orbpic="${esc(key)}" />`;
}

/** Draws the Orbs orbImg left waiting in `root`, one at a time with the page free between two, each kept for the next list. */
export async function drawOrbPics(root: HTMLElement, studio: OrbStudio): Promise<void> {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-orbpic]')) {
    if (!img.isConnected) continue; // (another list took its place)
    const key = img.dataset.orbpic!;
    let src = pics.get(key);
    if (!src) {
      const [skin, red, green, blue, finish, crown, px] = key.split('|');
      const size = Number(px);
      try {
        src = await studio.portrait(skinInfo({ skin, red, green, blue }, isFinish(finish) ? finish : undefined), size * 2, skinSize(size), isCrownTier(crown) ? crown : null);
      } catch {
        continue; // (the skin's file didn't come: the colours stay)
      }
      pics.set(key, src);
      if (pics.size > MAX_PICS) pics.delete(pics.keys().next().value!);
      await new Promise((next) => setTimeout(next, 16));
    }
    img.src = src;
    img.removeAttribute('style');
    img.removeAttribute('data-orbpic');
    img.classList.add('ready');
  }
}
