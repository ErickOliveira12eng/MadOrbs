// The waves' milestone prizes in words and pictures (the Workshop, the end of a run).
import { t } from '../i18n';
import { CAMPAIGN } from './campaign';
import { newGuns } from './render/guns';
import type { Milestone } from './wavesProgress';
import type { CrownTier } from '../sim/crowns';
import { isFinish, type Finish } from '../sim/finishes';
import type { SkinInfo } from '../sim/player';
import { ownLook } from './skins';

/** A weapon's picture and name (the campaign's chapters know them all). */
export function weaponLook(weaponID: number): { picture: string; name: string } {
  const c = CAMPAIGN.find((x) => x.chapter.weaponID === weaponID)?.chapter;
  // (the weapons made in code, for now only on ?armas=novas: node tools/debug/gunshots.mjs --cards)
  return c ? { picture: `/guia/${newGuns() ? 'novas/' : ''}${c.picture}`, name: t(`w.${c.weaponKey}.name`) } : { picture: '', name: '' };
}

/** An Orb style's name. */
export const orbName = (skin: string): string => t(`orb.${skin}` as 'orb.skin24');

/** A Survival crown's name ("Bronze crown"). */
export const crownName = (tier: CrownTier): string => t(`crown.${tier}`);

/** A crown's picture (tools/make-crown-icons.mjs). */
export const crownPicture = (tier: CrownTier): string => `/menu/crown-${tier}.png`;

/** A finish's name ("Gold finish"). */
export const finishName = (finish: Finish): string => t(`finish.${finish}`);

/** A milestone's prize, short: the weapon, the Orb, the crown or the finish. */
export function prizeName(m: Milestone): string {
  if ('weapon' in m) return weaponLook(m.weapon).name;
  if ('crown' in m) return crownName(m.crown);
  if ('finish' in m) return finishName(m.finish);
  return t('workshop.orbNamed', { name: orbName(m.skin) });
}

/** A milestone's prize, in words. */
export function prizeText(m: Milestone): string {
  if ('weapon' in m) return t('workshop.prizeWeapon', { weapon: weaponLook(m.weapon).name });
  if ('crown' in m) return crownName(m.crown);
  if ('finish' in m) return finishName(m.finish);
  return t('workshop.prizeOrb', { name: orbName(m.skin) });
}

/**
 * A milestone's picture: the weapon's, the crown's, or an Orb to draw (its `data-orb`, filled by the caller with
 * prizeLook's; `orb` when it already has the picture).
 */
export function prizeArt(m: Milestone, orb?: string): string {
  if ('weapon' in m) return `<img class="w" src="${weaponLook(m.weapon).picture}" alt="" />`;
  if ('crown' in m) return `<img class="c" src="${crownPicture(m.crown)}" alt="" />`;
  return orb ? `<img class="o" src="${orb}" alt="" />` : `<img class="o" data-orb="${'finish' in m ? m.finish : m.skin}" alt="" />`;
}

/** The Orb a prize's picture shows (`prize`: a style or a finish, prizeArt's data-orb): the style in its own colours, or the Orb worn (`worn`) in that finish. */
export const prizeLook = (prize: string, worn: SkinInfo): SkinInfo => (isFinish(prize) ? { ...worn, finish: prize } : ownLook(prize));
