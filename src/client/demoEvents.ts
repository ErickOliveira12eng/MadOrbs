// The demo's funnel (Erick, 30/11/2026): reaching the demo's end and clicking "Add to wishlist" (from the menu's card or
// the end summary) go to the server (POST /api/demo/event, src/server/demoEvents.ts: the admin page's Waves screen) and
// to the analytics, with the SteamID (the desktop program) or the browser's identifier (the site). Since 10/12/2026 also
// the demo opened ('open', once a launch: who installed it and never played) and its tutorial ('tutorial': started, done,
// or left halfway), for the admin page's Demo screen; with the language, the version and whether it's a Steam Deck.
import { track } from './analytics';
import { lang } from '../i18n';
import { DEMO, openWishlist } from './demo';
import { desktop, desktopApi } from './desktop';
import { API, SOURCE } from './itch';
import { steamStatus } from './steam';
import { visitor } from './wavesReport';

export type DemoEventPlace = 'menu' | 'end' | 'pause' | 'start' | 'done' | 'quit';

/** Tells the server and the analytics. Never waits, never fails out loud. */
export function demoEvent(kind: 'finish' | 'wishlist' | 'open' | 'tutorial', place?: DemoEventPlace, wave?: number): void {
  if (kind === 'finish' || kind === 'wishlist') track(kind === 'wishlist' ? 'wishlist_click' : 'demo_finish', { ...(place ? { from: place } : {}), ...(wave ? { wave } : {}) });
  void (async () => {
    const steam = await steamStatus().catch(() => null);
    await fetch(`${API}/api/demo/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({
        kind,
        place,
        wave,
        steamId: steam?.ready ? steam.steamId : undefined,
        visitor: desktop ? undefined : visitor(),
        demo: DEMO,
        source: SOURCE,
        deck: steam?.ready ? !!steam.deck : undefined,
        lang: lang(),
        version: desktopApi?.version ?? SOURCE,
      }),
    });
  })().catch(() => {});
}

/** The wishlist button: the full game's page, counted. */
export function wishlistClick(place: DemoEventPlace): void {
  demoEvent('wishlist', place);
  openWishlist();
}

/** The demo opened (once a launch, src/main.ts): only the demo's build. */
export function demoOpened(): void {
  if (DEMO) demoEvent('open');
}

/** The Waves' tutorial in the demo: started, done, or left halfway (src/client/tutorial.ts). */
export function demoTutorial(place: 'start' | 'done' | 'quit'): void {
  if (DEMO) demoEvent('tutorial', place);
}
