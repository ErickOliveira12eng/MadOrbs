// The demo's funnel (Erick, 30/11/2026): reaching the demo's end and clicking "Add to wishlist" (from the menu's card or
// the end summary) go to the server (POST /api/demo/event, src/server/demoEvents.ts: the admin page's Waves screen) and
// to the analytics, with the SteamID (the desktop program) or the browser's identifier (the site).
import { track } from './analytics';
import { DEMO, openWishlist } from './demo';
import { desktop } from './desktop';
import { steamStatus } from './steam';
import { visitor } from './wavesReport';

export type DemoEventPlace = 'menu' | 'end' | 'pause';

/** Tells the server and the analytics. Never waits, never fails out loud. */
export function demoEvent(kind: 'finish' | 'wishlist', place?: DemoEventPlace, wave?: number): void {
  track(kind === 'wishlist' ? 'wishlist_click' : 'demo_finish', { ...(place ? { from: place } : {}), ...(wave ? { wave } : {}) });
  void (async () => {
    const steam = await steamStatus().catch(() => null);
    await fetch('/api/demo/event', {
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
        source: desktop ? 'desktop' : 'site',
      }),
    });
  })().catch(() => {});
}

/** The wishlist button: the full game's page, counted. */
export function wishlistClick(place: DemoEventPlace): void {
  demoEvent('wishlist', place);
  openWishlist();
}
