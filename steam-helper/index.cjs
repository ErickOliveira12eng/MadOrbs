// madorbs-steam: Mad Orbs' Steam helper (28/11/2026). A program of its own, under the MIT license (LICENSE here), that
// the game starts next to it and talks to through plain messages (Node's IPC channel: one JSON object per message). It
// is the only part that loads the Steamworks SDK (through steamworks.js): the game (GPL v3) never does, and plays fully
// without this helper (no Steam open, the browser, the site).
//
// Messages from the game: { id, op, args } -> { id, ok: true, value } or { id, ok: false, error }
//   status                 { ready, steamId, name, lang, deck, reason }
//   ticket                 a ticket for our server (Steam's Web API checks it: ISteamUserAuth/AuthenticateUserTicket), hex
//   achieve   { name }     unlocks an achievement (true when Steam took it)
//   presence  { key, value } the rich presence shown to friends ("Playing Mad Orbs: wave 47")
//   overlay   { url }      opens a page in the Steam overlay
// And one the helper sends by itself when it starts: { event: 'status', value: <status> }.
'use strict';

const APP_ID = Number(process.env.MADORBS_STEAM_APP_ID) || 5641570;
/** The identity our server asks the ticket for (the same string on both sides). */
const WEB_IDENTITY = 'madorbs';

let client = null;
let reason = '';
try {
  client = require('steamworks.js').init(APP_ID);
} catch (e) {
  // Steam closed, not logged in, or the game not owned: the game goes on without Steam
  reason = String((e && e.message) || e);
}

function status() {
  if (!client) return { ready: false, reason };
  return {
    ready: true,
    steamId: client.localplayer.getSteamId().steamId64.toString(),
    name: client.localplayer.getName(),
    lang: client.apps.currentGameLanguage(),
    deck: client.utils.isSteamRunningOnSteamDeck(),
  };
}

const OPS = {
  status: async () => status(),
  ticket: async () => {
    const ticket = await client.auth.getAuthTicketForWebApi(WEB_IDENTITY);
    return Buffer.from(ticket.getBytes()).toString('hex');
  },
  achieve: async ({ name }) => {
    if (typeof name !== 'string' || !/^[A-Z0-9_]{1,64}$/.test(name)) throw new Error('bad achievement name');
    if (client.achievement.isActivated(name)) return true;
    return client.achievement.activate(name);
  },
  presence: async ({ key, value }) => {
    if (typeof key !== 'string' || key.length > 64) throw new Error('bad key');
    client.localplayer.setRichPresence(key, value == null ? null : String(value).slice(0, 256));
    return true;
  },
  overlay: async ({ url }) => {
    if (typeof url !== 'string' || !/^https:\/\//.test(url)) throw new Error('bad url');
    client.overlay.activateToWebPage(url);
    return true;
  },
};

function reply(msg) {
  if (process.connected) process.send(msg);
}

process.on('message', (msg) => {
  if (!msg || typeof msg !== 'object') return;
  const { id, op, args } = msg;
  const run = OPS[op];
  if (!run) return reply({ id, ok: false, error: `unknown op ${op}` });
  if (!client && op !== 'status') return reply({ id, ok: false, error: 'steam not ready' });
  run(args || {}).then(
    (value) => reply({ id, ok: true, value }),
    (e) => reply({ id, ok: false, error: String((e && e.message) || e) }),
  );
});

// (Steam's callbacks, the tickets' answers among them, run on steamworks.js's own timer: init starts it)
// The game gone (closed, crashed): the helper too
process.on('disconnect', () => process.exit(0));
reply({ event: 'status', value: status() });
