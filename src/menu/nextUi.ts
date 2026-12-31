// The start screen's newer pieces (Erick, 05/12/2026: the Workshop and the Orb types' choice were confusing): PLAY opens a
// prepare screen (the weapon and the wave, the Orb holding the weapon, the Power: src/menu/prepareModal.ts), a cleaner
// Workshop (src/menu/shopNext.ts), the milestones in the Collection and the symmetric start screen (board 4A). Tried on
// ?ui=next by the testers, then everyone's the same day (Erick: "Aprovado"); ?ui=old still opens the screens before them,
// to compare. The Orb types stay the testers' (src/menu/settings.ts isTester): the prepare screen shows them only there.

/** The newer screens are on: always, unless ?ui=old (index.html marks html.next-ui the same way before the page shows). */
export const nextUi = (): boolean => new URLSearchParams(location.search).get('ui') !== 'old';

/** The light menu to compare ("A leve", Erick, 31/12/2026): only on ?ui=leve (src/menu/light/look.ts; index.html marks html.look-light). */
export const lightLook = (): boolean => new URLSearchParams(location.search).get('ui') === 'leve';
