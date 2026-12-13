// The demo (Erick, 25/11 and 28/11/2026): the same game built with VITE_DEMO=1 (npm run steam:demo; one day the site
// too, once the demo is out on Steam). It plays the Waves up to wave 20 (the Big Eye and the Gunner; 30 for a day,
// 29/11/2026, and back to 20 on 30/11, Erick: from scratch wave 30 took well over an hour, most would quit before the
// ending): the checkpoint of wave 10, the starting weapons of the milestones before 20, the Workshop without its Mastery
// and its abilities only to DEMO_ABILITY_LEVELS; the legendary and mythic cards and the crowns are the full game's (shown
// locked: the cards' collection, the Orb's window). Bringing down wave 20's boss ends it: the finale, then a summary, the
// feedback box and the wishlist button (HudLayer.showDemoEnd).
import { desktop } from './desktop';
import { ITCH } from './itch';

/** This build is the demo (the site's, the desktop demo's, itch.io's). */
export const DEMO_BUILD = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_DEMO === '1';

/** The testers' box in the account window (Erick, 13/12/2026: to play past the demo's wave 20 on the site). */
export const FULL_GAME_TEST_KEY = 'madorbs.debugFullGame';

function fullGameTest(): boolean {
  // (only the site: the desktop program and itch.io are the demo whatever the browser holds)
  if (desktop || ITCH) return false;
  try {
    return localStorage.getItem(FULL_GAME_TEST_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The demo is being played: the demo's build, unless a tester ticked the full game on the site (the box only the testers'
 * accounts see, src/menu/accountModal.ts; it reloads the page).
 */
export const DEMO = DEMO_BUILD && !fullGameTest();

/** The demo's last wave: its boss down ends the demo. */
export const DEMO_LAST_WAVE = 20;

/** The Workshop's abilities (dash, energy shield, shock wave, magnetism) go only this far in the demo (Erick, 30/11/2026). */
export const DEMO_ABILITY_LEVELS = 2;

/** The full game on Steam (the wishlist button opens its page). */
export const FULL_GAME_APP = 5641570;

/** The full game's page: in the Steam client from the desktop program, in the browser from the site. */
// (itch.io's build with the Steam UTM report's source, src/client/itch.ts)
export const wishlistUrl = (): string =>
  desktop ? `steam://store/${FULL_GAME_APP}` : `https://store.steampowered.com/app/${FULL_GAME_APP}/${ITCH ? '?utm_source=itch.io' : ''}`;

/** Opens the full game's page to add it to the wishlist. */
export function openWishlist(): void {
  window.open(wishlistUrl(), '_blank', 'noopener');
}
