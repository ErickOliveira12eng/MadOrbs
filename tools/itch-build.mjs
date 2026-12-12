// itch.io's build of the demo (Erick, 12/12/2026): the page built with VITE_DEMO=1 and VITE_ITCH=1 (src/client/itch.ts,
// vite.config.ts: relative addresses), only the files the game uses, the page's storage swapped for a memory one before
// anything runs (nothing kept in the browser), no cookie notice nor ads, zipped for itch's HTML upload
// (release-itch/mad-orbs-itch.zip: index.html at its root; itch takes up to 1,000 files and 500 MB).
//   node tools/itch-build.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'dist-itch';
const ZIP = 'release-itch/mad-orbs-itch.zip';

const env = { ...process.env, VITE_DEMO: '1', VITE_ITCH: '1' };
const r = spawnSync('npx', ['vite', 'build', '--outDir', OUT, '--emptyOutDir'], { stdio: 'inherit', env, shell: true });
if (r.status !== 0) process.exit(r.status ?? 1);

// Only what the game itself loads (the site's pages, the press kit, the other languages' pages... stay out)
const KEEP = new Set(['index.html', 'bundle', 'assets', 'brand', 'menu', 'menu-bg.webp', 'guia', 'fonts']);
for (const f of readdirSync(OUT)) if (!KEEP.has(f)) rmSync(join(OUT, f), { recursive: true, force: true });
// (the guide's map views are the site's)
rmSync(join(OUT, 'guia', 'maps'), { recursive: true, force: true });

// The page: a memory storage first (localStorage and sessionStorage: the game keeps nothing in the browser), marked
// html.itch; no cookie notice (no analytics nor ads here), no AdSense tag; root addresses made relative
const SHIM = `<script>
      // itch.io's build (tools/itch-build.mjs): nothing kept in the browser, the page's storage lives in memory
      (function () {
        function mem() {
          var d = {};
          return {
            getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; },
            setItem: function (k, v) { d[k] = String(v); },
            removeItem: function (k) { delete d[k]; },
            clear: function () { d = {}; },
            key: function (i) { return Object.keys(d)[i] || null; },
            get length() { return Object.keys(d).length; },
          };
        }
        try {
          Object.defineProperty(window, 'localStorage', { value: mem(), configurable: true });
          Object.defineProperty(window, 'sessionStorage', { value: mem(), configurable: true });
        } catch (e) {}
        document.documentElement.classList.add('itch');
      })();
    </script>`;
const page = join(OUT, 'index.html');
let html = readFileSync(page, 'utf8');
html = html.replace(/<head>/, `<head>\n    ${SHIM}`);
html = html.replace(/\s*<script src="[^"]*consent\.js[^"]*"[^>]*><\/script>/, '');
html = html.replace(/\s*<meta name="google-adsense-account"[^>]*>/, '');
html = html.replace(/\s*<link rel="(canonical|alternate)"[^>]*>/g, '');
html = html.replace(/(\s(?:src|href)=")\/(?!\/)/g, '$1./');
writeFileSync(page, html);

// Count, then zip (index.html at the root)
let files = 0;
let bytes = 0;
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else {
      files++;
      bytes += statSync(p).size;
    }
  }
};
walk(OUT);
console.log(`${files} files, ${(bytes / 1048576).toFixed(1)} MB`);
if (files > 1000) {
  console.error('itch.io takes at most 1,000 files');
  process.exit(1);
}
mkdirSync('release-itch', { recursive: true });
if (existsSync(ZIP)) rmSync(ZIP);
const z = spawnSync(
  'python',
  ['-c', 'import sys,zipfile,os\nz=zipfile.ZipFile(sys.argv[2],"w",zipfile.ZIP_DEFLATED)\nfor r,_,fs in os.walk(sys.argv[1]):\n  for f in fs:\n    p=os.path.join(r,f); z.write(p,os.path.relpath(p,sys.argv[1]).replace(os.sep,"/"))\nz.close()', OUT, ZIP],
  { stdio: 'inherit' },
);
if (z.status !== 0) process.exit(z.status ?? 1);
console.log(`${ZIP}: ${(statSync(ZIP).size / 1048576).toFixed(1)} MB`);
