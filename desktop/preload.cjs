// The bridge between the program (main.cjs) and the game's page: window.madorbsDesktop (src/client/desktop.ts), and the
// progress mirrored into a file. The game keeps everything in localStorage under "madorbs." (the Waves, the Workshop,
// the settings...); here those keys are put back from the save file before the page's scripts run, and written to it
// whenever they change and as the page goes (a language switch reloads it). The file is what Steam's Auto-Cloud keeps,
// so a second computer, or a reinstall, starts where the last one stopped.
const { contextBridge, ipcRenderer } = require('electron');

const PREFIX = 'madorbs.';
/** Keys that belong to the browser, not to the player's progress. */
const SKIP = new Set(['madorbs.consent', 'madorbs.visitor']);
const kept = (k) => k.startsWith(PREFIX) && !SKIP.has(k);

function snapshot() {
  const keys = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && kept(k)) keys[k] = localStorage.getItem(k);
  }
  return keys;
}

// The save file, if there is one, is the truth: the page's own keys give way to it
try {
  const text = ipcRenderer.sendSync('save:load');
  if (text) {
    const save = JSON.parse(text);
    if (save && save.keys && typeof save.keys === 'object') {
      for (const k of Object.keys(snapshot())) if (!(k in save.keys)) localStorage.removeItem(k);
      for (const [k, v] of Object.entries(save.keys)) if (kept(k) && typeof v === 'string') localStorage.setItem(k, v);
    }
  }
} catch (err) {
  console.error('[save] could not read the save file', err);
}

let last = JSON.stringify(snapshot());
function store(force = false) {
  const keys = snapshot();
  const text = JSON.stringify(keys);
  if (!force && text === last) return;
  last = text;
  ipcRenderer.sendSync('save:store', JSON.stringify({ v: 1, at: new Date().toISOString(), keys }, null, 1));
}
// (no event tells when the page writes its storage: a look every 2 s, and always as it goes)
setInterval(() => store(), 2000);
window.addEventListener('pagehide', () => store());
window.addEventListener('beforeunload', () => store());

contextBridge.exposeInMainWorld('madorbsDesktop', {
  /** The program's version (package.json), shown in Settings. */
  version: ipcRenderer.sendSync('app:version'),
  /** The window: full screen, its size, the sizes offered. */
  window: () => ipcRenderer.sendSync('win:get'),
  setFullscreen: (on) => ipcRenderer.send('win:fullscreen', !!on),
  setSize: (w, h) => ipcRenderer.send('win:size', Number(w), Number(h)),
  /** The progress written now (before quitting). */
  save: () => store(true),
  quit: () => {
    store(true);
    ipcRenderer.send('app:quit');
  },
  /** A message to the Steam helper (desktop/main.cjs passes it on): src/client/steam.ts. */
  steam: (op, args) => ipcRenderer.invoke('steam', String(op), args ?? {}),
});
