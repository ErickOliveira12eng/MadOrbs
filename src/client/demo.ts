// The demo (Erick, 25/11 and 28/11/2026): the same game built with VITE_DEMO=1 (npm run steam:demo; one day the site
// too, once the demo is out on Steam). It plays the Waves up to wave 30 (the Big Eye, the Gunner and the Pyromancer;
// up to 20 until 29/11/2026, Erick: some 10 minutes, too short): the checkpoints of waves 10 and 20, the starting weapons
// of the milestones before 30, the Workshop without its Mastery; the cards past wave 30 (legendary, mythic) and the
// crowns don't come that soon anyway (the bronze one is wave 25's: it does). Bringing down wave 30's boss ends it: a summary,
// the feedback box and the wishlist button (HudLayer.showDemoEnd). No Steam achievements nor ranking in it.
import { desktop } from './desktop';

/** This build is the demo. */
export const DEMO = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DEMO === '1';

/** The demo's last wave: its boss down ends the demo. */
export const DEMO_LAST_WAVE = 30;

/** The full game on Steam (the wishlist button opens its page). */
export const FULL_GAME_APP = 5641570;

/** The full game's page: in the Steam client from the desktop program, in the browser from the site. */
export const wishlistUrl = (): string => (desktop ? `steam://store/${FULL_GAME_APP}` : `https://store.steampowered.com/app/${FULL_GAME_APP}/`);

/** Opens the full game's page to add it to the wishlist. */
export function openWishlist(): void {
  window.open(wishlistUrl(), '_blank', 'noopener');
}
