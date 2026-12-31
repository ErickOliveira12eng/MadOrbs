// Mad Orbs for the desktop (Steam, 25/11/2026): the same game as madorbs.com, its built page (dist/, `npm run build`)
// served from inside the program through the app:// scheme, so it plays with no network. The window remembers its size
// and full screen; the progress is mirrored into a file (preload.cjs) that Steam's Auto-Cloud keeps. No Steamworks SDK
// here (the GPL: CLAUDE.md "Lançamento na Steam"): Steam is the business of Mad Orbs' Steam helper (steam-helper/, its
// own program under the MIT license), started next to the game and spoken to through plain messages; the game plays
// the same without it. Links to the web open in the system's browser.
//   npm run desktop        build the page and open it
//   npm run desktop:pack   the program for Windows, in release/
const { app, BrowserWindow, ipcMain, Menu, net, protocol, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { fork } = require('node:child_process');

// The demo's package says its own App ID (npm run steam:demo): its own name, so its own user folder (the save its
// Steam Cloud keeps, %APPDATA%/Mad Orbs Demo/save); until 29/11/2026 it shared the full game's folder.
const STEAM_APP = String(require('../package.json').madorbsSteamApp ?? '');
const IS_DEMO = STEAM_APP === '5769910';
app.setName(IS_DEMO ? 'Mad Orbs Demo' : 'Mad Orbs');
// The Steam overlay (Shift+Tab) draws over the game's window only with the GPU in the main process and without
// DirectComposition (what steamworks.js's electronEnableSteamOverlay sets; no SDK needed for it): only when Steam started
// the game (SteamGameId), the frames kept coming too (see the window). Steam injects the overlay itself.
const FROM_STEAM = !!process.env.SteamGameId;
if (FROM_STEAM) {
  app.commandLine.appendSwitch('in-process-gpu');
  app.commandLine.appendSwitch('disable-direct-composition');
}
// The tests (tools/test-desktop.mjs): their own folder, the window hidden and never full screen (it took over the screen)
const TEST = process.env.MADORBS_TEST === '1';
if (process.env.MADORBS_USER_DATA) app.setPath('userData', process.env.MADORBS_USER_DATA);

// One copy at a time (two would write the same save file over each other): a second start brings the first one forward
if (!TEST && !app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
});

/** What went wrong, for a player who writes in: <user folder>/logs/main.log (the last ~200 KB). */
function log(...parts) {
  try {
    const file = path.join(app.getPath('userData'), 'logs', 'main.log');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > 200_000) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, `${new Date().toISOString()} ${parts.map((p) => (p instanceof Error ? p.stack : String(p))).join(' ')}
`);
  } catch {
    /* nowhere to write: nothing more to do */
  }
}
process.on('uncaughtException', (err) => log('[main]', err));
// (the page's own pointer lock, audio and fonts: as in a browser tab, never slowed down behind another window)
app.commandLine.appendSwitch('disable-renderer-backgrounding');

const ROOT = path.join(__dirname, '..', 'dist');
/** The game's server: the site (the Waves' checked runs, the Steam sign-in and ranking); MADORBS_API for a local one. */
const API_ORIGIN = (process.env.MADORBS_API || 'https://madorbs.com').replace(/\/$/, '');
const HOME = 'app://madorbs/';

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, codeCache: true } },
]);

// ---------------------------------------------------------------- files kept in the user's folder

const userFile = (...parts) => path.join(app.getPath('userData'), ...parts);
/** Does `fn` again for a moment while another program (an antivirus, Steam's cloud) holds the file. */
function insist(fn) {
  for (let i = 0; ; i++) {
    try {
      return fn();
    } catch (err) {
      if (i >= 5 || !['EBUSY', 'EPERM', 'EACCES'].includes(err.code)) throw err;
      const until = Date.now() + 40;
      while (Date.now() < until);
    }
  }
}
/**
 * Writes `text` to `file` whole or not at all: a crash mid-write never leaves half a save, nor a power cut a file full of
 * zeros (what it holds is on the disk, fsync, before it takes the name).
 */
function writeSafe(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  insist(() => fs.renameSync(tmp, file));
}
const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** The progress (preload.cjs): one file in save/, the folder Steam's Auto-Cloud is set to keep. */
const SAVE = () => userFile('save', 'madorbs.json');
/** The demo's save, for the full game's first start: the progress made in the demo comes along. */
const DEMO_SAVE = () => path.join(app.getPath('appData'), 'Mad Orbs Demo', 'save', 'madorbs.json');
/** The save before the last one, for when the last one can't be read. */
const BACKUP = () => `${SAVE()}.bak`;
/** A save's text, or null when there is none or the file isn't one. */
function readSave(file) {
  try {
    const text = insist(() => fs.readFileSync(file, 'utf8'));
    const save = JSON.parse(text);
    return save?.keys && typeof save.keys === 'object' ? text : null;
  } catch {
    return null;
  }
}
/** What the page starts from: this game's save, its backup when that can't be read, or the demo's (the full game's first start). */
function loadSave() {
  const text = readSave(SAVE());
  if (text) return text;
  if (fs.existsSync(SAVE())) {
    const backup = readSave(BACKUP());
    log(`[save] the save file can't be read, ${backup ? 'its backup taken in' : 'nor its backup'}`);
    return backup;
  }
  const demo = IS_DEMO || TEST ? null : readSave(DEMO_SAVE());
  if (demo) log('[save] the progress of the demo taken in');
  return demo;
}
// (a synchronous message takes one answer: the first value goes at once and any other is dropped. Until 31/12/2026 a null
// went before the demo's save was read, and its progress never came into the full game)
ipcMain.on('save:load', (e) => {
  e.returnValue = loadSave();
});
ipcMain.on('save:store', (e, text) => {
  // (answered before the disk: the page waits on this message, in the middle of a run too)
  e.returnValue = true;
  try {
    // (the one before kept beside it, never a broken one over a good backup)
    if (readSave(SAVE())) fs.copyFileSync(SAVE(), BACKUP());
    writeSafe(SAVE(), text);
  } catch (err) {
    log('[save]', err);
  }
});

// ---------------------------------------------------------------- the window

const WINDOW = () => userFile('window.json');
const SIZES = [
  [1280, 720],
  [1600, 900],
  [1920, 1080],
];
let win = null;
let state = { fullscreen: true, width: 1600, height: 900 };

/** The window's state into its file; `measure`: the size from the window itself (a resize by hand). */
function saveState(measure = false) {
  if (!win) return;
  state.fullscreen = win.isFullScreen();
  if (measure && !state.fullscreen) [state.width, state.height] = win.getContentSize();
  try {
    writeSafe(WINDOW(), JSON.stringify(state));
  } catch {
    /* the next start opens with the defaults */
  }
}

function createWindow() {
  state = { ...state, ...(readJson(WINDOW()) ?? {}) };
  if (TEST) state.fullscreen = false;
  win = new BrowserWindow({
    width: state.width,
    height: state.height,
    useContentSize: true,
    minWidth: 960,
    minHeight: 540,
    fullscreen: !!state.fullscreen,
    backgroundColor: '#07061a',
    title: IS_DEMO ? 'Mad Orbs Demo' : 'Mad Orbs',
    icon: path.join(ROOT, 'icon-192.png'),
    show: false,
    autoHideMenuBar: true,
    ...(TEST ? { x: -4000, y: 0, skipTaskbar: true, focusable: false } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  // (the tests' window off the screen and without the focus: hidden, Windows never measured its frame)
  win.once('ready-to-show', () => (TEST ? win.showInactive() : win.show()));
  // (the Steam overlay draws on the window's frames: a still menu sends none, so a frame is asked for 60 times a second)
  if (FROM_STEAM) {
    // (only with the game in front: Alt+Tab out of a paused game left several ghost "Mad Orbs Demo" windows; Erick,
    // 30/11/2026: under suspicion; the overlay is only opened over a focused game anyway)
    const frames = setInterval(() => {
      if (!win || win.isDestroyed()) return clearInterval(frames);
      if (win.isFocused() && !win.isMinimized()) win.webContents.invalidate();
    }, 1000 / 60);
  }
  // The window's title is the game's, not the page's (the site's long title for search engines)
  win.on('page-title-updated', (e) => e.preventDefault());
  // (what the window does, for the ghost windows of Alt+Tab: each one written down with its process)
  for (const what of ['blur', 'focus', 'minimize', 'restore', 'hide', 'show', 'enter-full-screen', 'leave-full-screen']) {
    win.on(what, () => log('[window]', what, `windows=${BrowserWindow.getAllWindows().length}`));
  }
  // The page's process gone (a crash, the GPU lost): written down, and the game opened again
  win.webContents.on('render-process-gone', (_e, details) => {
    log('[page gone]', details.reason, details.exitCode);
    if (details.reason !== 'clean-exit') void win.loadURL(HOME);
  });
  win.webContents.on('console-message', (_e, level, message) => level >= 3 && log('[page]', message));
  win.on('enter-full-screen', () => saveState());
  win.on('leave-full-screen', () => saveState());
  win.on('resized', () => saveState(true));
  win.on('close', () => saveState());
  // The web outside the game (a profile, the source code): the system's browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    // (and the full game's page in the Steam client: the demo's wishlist button, steam://store/<app>)
    if (/^https?:/.test(url) || /^steam:\/\/store\/\d+$/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // A picture the page saves (the stats' Share): the save dialog opens in the Pictures folder
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('pictures'), item.getFilename()) });
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('app://')) return;
    e.preventDefault();
    if (/^https?:/.test(url)) void shell.openExternal(url);
  });
  // F11 and Alt+Enter: full screen or a window; Ctrl+Shift+I the developer tools, only out of the package
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    } else if (!app.isPackaged && input.control && input.shift && input.key.toLowerCase() === 'i') {
      e.preventDefault();
      win.webContents.toggleDevTools();
    }
  });
  void win.loadURL(HOME);
}

ipcMain.on('win:get', (e) => {
  e.returnValue = { fullscreen: !!win?.isFullScreen(), size: win ? win.getContentSize() : [state.width, state.height], sizes: SIZES };
});
ipcMain.on('win:fullscreen', (_e, on) => !TEST && win?.setFullScreen(!!on));
ipcMain.on('win:size', (_e, w, h) => {
  if (!win || win.isFullScreen()) return;
  state.width = Math.round(w);
  state.height = Math.round(h);
  win.setContentSize(state.width, state.height);
  win.center();
  // (the size asked, not one read back: an unseen window, the tests', reads its frame as nothing after a resize)
  try {
    writeSafe(WINDOW(), JSON.stringify(state));
  } catch {
    /* the next start opens with the defaults */
  }
});
ipcMain.on('app:quit', () => app.quit());
ipcMain.on('app:version', (e) => {
  e.returnValue = app.getVersion();
});

// ---------------------------------------------------------------- Steam (the helper, steam-helper/index.cjs)
// A separate process (Electron's own binary run as plain Node), so the SDK never loads in the game's process. The page
// asks through ipc 'steam' (preload.cjs, src/client/steam.ts); the helper's first message says whether Steam is there.
let steam = null;
let steamStatus = null;
const steamWaiting = [];
const steamPending = new Map();
let steamNextId = 1;
function setSteamStatus(value) {
  steamStatus = value;
  while (steamWaiting.length) steamWaiting.shift()(value);
}
function startSteam() {
  const file = app.isPackaged ? path.join(process.resourcesPath, 'steam-helper', 'index.cjs') : path.join(__dirname, '..', 'steam-helper', 'index.cjs');
  if (process.env.MADORBS_NO_STEAM === '1' || !fs.existsSync(file)) return setSteamStatus({ ready: false, reason: 'no helper' });
  try {
    // (the demo's package says its own App ID: npm run steam:demo, package.json's madorbsSteamApp)
    const appId = STEAM_APP;
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...(/^\d+$/.test(appId) ? { MADORBS_STEAM_APP_ID: appId } : {}) };
    steam = fork(file, [], { execPath: process.execPath, env, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  } catch (e) {
    log('[steam] could not start the helper:', e);
    return setSteamStatus({ ready: false, reason: 'helper failed' });
  }
  steam.stderr?.on('data', (d) => log('[steam]', String(d).trim()));
  steam.on('message', (m) => {
    if (m && m.event === 'status') {
      log('[steam]', m.value.ready ? `ready (${m.value.steamId})` : `off: ${m.value.reason}`);
      return setSteamStatus(m.value);
    }
    const p = m && steamPending.get(m.id);
    if (!p) return;
    steamPending.delete(m.id);
    clearTimeout(p.timer);
    if (m.ok) p.resolve(m.value);
    else p.reject(new Error(m.error));
  });
  steam.on('exit', (code) => {
    steam = null;
    for (const p of steamPending.values()) p.reject(new Error('the Steam helper stopped'));
    steamPending.clear();
    if (!steamStatus) setSteamStatus({ ready: false, reason: `helper exited (${code})` });
    else if (steamStatus.ready) steamStatus = { ready: false, reason: `helper exited (${code})` };
  });
  // No word in 10 s: as if there were no Steam
  setTimeout(() => !steamStatus && setSteamStatus({ ready: false, reason: 'helper silent' }), 10_000);
}
ipcMain.handle('steam', async (_e, op, args) => {
  const status = steamStatus ?? (await new Promise((resolve) => steamWaiting.push(resolve)));
  if (op === 'status') return status;
  if (!steam || !status.ready) throw new Error('steam not ready');
  return new Promise((resolve, reject) => {
    const id = steamNextId++;
    const timer = setTimeout(() => {
      steamPending.delete(id);
      reject(new Error('the Steam helper took too long'));
    }, 15_000);
    steamPending.set(id, { resolve, reject, timer });
    steam.send({ id, op: String(op), args: args && typeof args === 'object' ? args : {} });
  });
});
app.on('will-quit', () => steam?.kill());

// ---------------------------------------------------------------- the game's files

/** app://madorbs/<path>: dist/<path>, a folder's index.html, a page without ".html" (the guides' addresses). */
async function serve(req) {
  const url = new URL(req.url);
  // The game's server (the Waves' runs checked, the Steam sign-in and ranking): app://madorbs/api/... goes to
  // madorbs.com (MADORBS_API for a local server), from here, so the page keeps its own addresses
  if (url.pathname.startsWith('/api/')) {
    const to = `${API_ORIGIN}${url.pathname}${url.search}`;
    const init = { method: req.method, headers: req.headers };
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      init.body = await req.arrayBuffer();
    }
    return net.fetch(to, init).catch((e) => {
      log('[api]', url.pathname, e.message ?? e);
      return new Response('', { status: 502 });
    });
  }
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  let file = path.normalize(path.join(ROOT, rel));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
  if (!fs.existsSync(file) && fs.existsSync(`${file}.html`)) file += '.html';
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return new Response('Not found', { status: 404 });
  // (the request's Range goes along: the music streams in an <audio>)
  return net.fetch(pathToFileURL(file).toString(), { headers: req.headers, bypassCustomProtocolHandlers: true });
}

app.on('browser-window-created', (_e, w) => log('[window] created', w.id, `windows=${BrowserWindow.getAllWindows().length}`));
app.on('web-contents-created', (_e, c) => log('[contents] created', c.getType()));
app.whenReady().then(() => {
  log('[start]', `pid=${process.pid}`, `parent=${process.ppid}`, `steam=${FROM_STEAM}`, process.argv.slice(1).join(' '));
  Menu.setApplicationMenu(null);
  protocol.handle('app', serve);
  startSteam();
  createWindow();
});
app.on('window-all-closed', () => app.quit());
