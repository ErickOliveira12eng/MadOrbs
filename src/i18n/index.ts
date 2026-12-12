// The game's languages (16, the Steam store page's: Erick, 21/11/2026): English (the default, the page at /), Portuguese
// (Brazil, /pt/; Portugal, /pt-pt/), Spanish (Latin America, /es/; Spain, /es-es/), French, German, Italian, Polish,
// Turkish, Russian, Ukrainian, Japanese, Korean, Chinese (Simplified, /zh/; Traditional, /zh-tw/).
// A page's language comes from its address. At / a small script in index.html first sends the
// visitors whose earlier choice (the language button) or browser speaks another one to that version.
//
// Texts: t('key', { name: value }). The dictionaries (en.ts, pt.ts, es.ts) have the same keys,
// checked by TypeScript. The newer languages (fr.ts: Erick, 20/11/2026) translate the game's interface only, a
// Partial: what they lack (the texts under the lobby, home.*; the guides' addresses, link.*) comes in English. Their
// dictionaries are written by tools/i18n-lang.ts (export / import / translate); adding one: see that file's head. Static HTML marks its texts with data-i18n="key" (the element's text) and
// data-i18n-attr="attr=key;attr=key"; translateDom() fills them in the browser and
// tools/build-langs.ts writes them into each language's index.html at build time.
import { PLAY_SLUG as SLUGS } from './paths';
import { en, type Key } from './en';
import { es } from './es';
import { de } from './de';
import { fr } from './fr';
import { it } from './it';
import { ja } from './ja';
import { ko } from './ko';
import { pl } from './pl';
import { ptPt } from './pt-pt';
import { esEs } from './es-es';
import { ru } from './ru';
import { tr } from './tr';
import { uk } from './uk';
import { zh } from './zh';
import { zhTw } from './zh-tw';
import { pt } from './pt';

export type { Key };
export type Lang = 'en' | 'pt' | 'es' | 'fr' | 'de' | 'it' | 'pl' | 'tr' | 'ru' | 'uk' | 'ja' | 'ko' | 'zh' | 'zh-tw' | 'pt-pt' | 'es-es';
export const LANGS: readonly Lang[] = ['en', 'pt', 'pt-pt', 'es', 'es-es', 'fr', 'de', 'it', 'pl', 'tr', 'ru', 'uk', 'ja', 'ko', 'zh', 'zh-tw'];
/** The languages the guide pages (content/pages, tools/make-pages.ts) are written in; the others link to English ones. */
export type PageLang = 'en' | 'pt' | 'es';
export const PAGE_LANGS: readonly PageLang[] = ['en', 'pt', 'es'];
/** Each language in itself, for the language menu. */
export const LANG_NAMES: Record<Lang, string> = {
  en: 'English',
  pt: 'Português (Brasil)',
  'pt-pt': 'Português (Portugal)',
  es: 'Español (Latinoamérica)',
  'es-es': 'Español (España)',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  pl: 'Polski',
  tr: 'Türkçe',
  ru: 'Русский',
  uk: 'Українська',
  ja: '日本語',
  ko: '한국어',
  zh: '简体中文',
  'zh-tw': '繁體中文',
};
/** localStorage: the language picked with the language button (read by the script in index.html). */
export const LANG_KEY = 'madorbs.lang';

const DICTS: Record<Lang, Partial<Record<Key, string>>> = { en, pt, es, fr, de, it, pl, tr, ru, uk, ja, ko, zh, 'zh-tw': zhTw, 'pt-pt': ptPt, 'es-es': esEs };

/** The language of an address: /pt/..., /zh-tw/..., English otherwise. */
export function langOfPath(path: string): Lang {
  const m = /^\/([a-z]{2}(?:-[a-z]{2})?)(\/|$)/.exec(path);
  return m && (LANGS as readonly string[]).includes(m[1]) ? (m[1] as Lang) : 'en';
}

/** The last part of the game's address in each language: /play, /pt/jogar... (./paths, which the server reads too). */
export const PLAY_SLUG: Record<Lang, string> = SLUGS;

/** The game's page of a language on the site: /play, /pt/jogar... */
export function playPath(l: Lang): string {
  return (l === 'en' ? '' : `/${l}`) + `/${PLAY_SLUG[l]}`;
}

/** The site's front page (the marketing page) of a language: /, /pt/... */
export function sitePath(l: Lang): string {
  return l === 'en' ? '/' : `/${l}/`;
}

/**
 * The game's page of a language: its address on the site, and in the desktop program (app://) the folder of the
 * build, /pt/ (its pages are the build's files).
 */
export function homePath(l: Lang): string {
  if (typeof location !== 'undefined' && location.protocol === 'app:') return sitePath(l);
  return playPath(l);
}

/** itch.io's build (src/client/itch.ts; not imported here: the server reads this module too). */
const ITCH_BUILD = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ITCH === '1';

/**
 * itch.io's build: the language in the address (?lang=pt, the language menu's links), else the browser's first one we
 * speak (the same reading as the script at the top of index.html), else English.
 */
function itchLang(): Lang {
  const asked = new URLSearchParams(location.search).get('lang');
  if (asked && (LANGS as readonly string[]).includes(asked)) return asked as Lang;
  for (const raw of navigator.languages?.length ? navigator.languages : [navigator.language || '']) {
    const tag = String(raw).toLowerCase();
    const base = tag.slice(0, 2);
    if (base === 'zh') return /^zh-(tw|hk|mo|hant)/.test(tag) ? 'zh-tw' : 'zh';
    if (tag === 'pt-pt' || tag === 'es-es') return tag as Lang;
    if ((LANGS as readonly string[]).includes(base)) return base as Lang;
  }
  return 'en';
}

let current: Lang = typeof location === 'undefined' ? 'en' : ITCH_BUILD ? itchLang() : langOfPath(location.pathname);

export function lang(): Lang {
  return current;
}

/** Changes the language of the texts from now on (tools and tests; the page reloads instead). */
export function setLang(l: Lang): void {
  current = l;
}

export function hasKey(key: string): key is Key {
  return key in en;
}

export function t(key: Key, params?: Record<string, string | number>, l: Lang = current): string {
  const s = DICTS[l][key] ?? en[key];
  return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s;
}

/** The languages that write 1.5 with a point (the others: 1,5). */
const DECIMAL_POINT: readonly Lang[] = ['en', 'ja', 'ko', 'zh', 'zh-tw'];

/** 1.5 -> "1.5" in English, Japanese, Korean and Chinese, "1,5" in the others. */
export function num(v: number, decimals = 1): string {
  const r = Math.round(v * 10 ** decimals) / 10 ** decimals;
  return DECIMAL_POINT.includes(current) ? String(r) : String(r).replace('.', ',');
}

/** A whole number with the language's thousands separator. */
export function bigNum(v: number): string {
  return v.toLocaleString(t('meta.htmlLang'));
}

export function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Fills the page's marked elements in the current language (and <html lang>). */
export function translateDom(root: ParentNode = document): void {
  if (root === document) document.documentElement.lang = t('meta.htmlLang');
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n!;
    if (hasKey(key)) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr!.split(';')) {
      const [attr, key] = pair.split('=').map((s) => s.trim());
      if (attr && hasKey(key)) el.setAttribute(attr, t(key));
    }
  }
}

/** The address of the game's page in language `l`, keeping the address's query (?ui=...); in itch.io's build, ?lang=. */
export function langHref(l: Lang): string {
  return ITCH_BUILD ? `?lang=${l}` : homePath(l) + location.search;
}

/** The language button: remember the choice and open that language's page. */
export function switchLang(l: Lang): void {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* storage unavailable: the address alone keeps the language */
  }
  location.href = langHref(l);
}
