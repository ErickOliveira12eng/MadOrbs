// The next start screen's pieces, to try (Erick, 05/12/2026: the Workshop and the Orb types' choice were confusing): PLAY
// opens a prepare screen (the type, the weapon and the wave, the Orb holding the weapon, the Power: src/menu/prepareModal.ts),
// a cleaner Workshop (src/menu/shopNext.ts) and the milestones in the Collection. Only on ?ui=next and only for the testers'
// accounts (DEBUG_USER_IDS): everyone else, and the testers on the plain address, get today's screens.
import { isTester } from './settings';

export const nextUiAsked = (): boolean => new URLSearchParams(location.search).get('ui') === 'next';

/** The next screens are on: ?ui=next and a tester's account (known a moment after signing in). */
export const nextUi = (): boolean => nextUiAsked() && isTester();
