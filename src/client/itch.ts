// The itch.io build of the demo (Erick, 12/12/2026; tools/itch-build.mjs, VITE_ITCH=1): the demo in itch's page, from
// its own files (relative addresses: itch serves them from a folder of its domain), with no sign-in and nothing kept in
// the browser (the page's storage is a memory one: index.html's first script, put there by the build), its language
// from the address (?lang=pt) or the browser, and its runs, feedback and demo events sent to madorbs.com (CORS:
// src/server/index.ts, itchCors) with the source 'itch'.
import { desktop } from './desktop';

/** This build is itch.io's. */
export const ITCH = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ITCH === '1';

/** Where the game's server API is: madorbs.com from itch's domain, the page's own server elsewhere. */
export const API = ITCH ? 'https://madorbs.com' : '';

/** Where the page runs, as the server records it. */
export const SOURCE: 'desktop' | 'itch' | 'site' = desktop ? 'desktop' : ITCH ? 'itch' : 'site';
