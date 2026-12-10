// The game's address in each language (Erick, 10/12/2026: the site's front page, /, /pt/..., is the game's marketing
// page, and the game, the demo, moved to /play, /pt/jogar, /es/jugar...). Apart from the dictionaries: the server reads it.

/** The last part of the game's address in each language (src/i18n LANGS: the same languages). */
export const PLAY_SLUG = {
  en: 'play',
  pt: 'jogar',
  'pt-pt': 'jogar',
  es: 'jugar',
  'es-es': 'jugar',
  fr: 'jouer',
  de: 'spielen',
  it: 'gioca',
  pl: 'graj',
  tr: 'oyna',
  ru: 'play',
  uk: 'play',
  ja: 'play',
  ko: 'play',
  zh: 'play',
  'zh-tw': 'play',
} as const;
