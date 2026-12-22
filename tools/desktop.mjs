// The desktop program (desktop/main.cjs): opens it on the built page (dist/), or with --pack makes the Windows program
// in release/win-unpacked/ (electron-builder, the "build" field of package.json). `npm run desktop` / `npm run
// desktop:pack` build the page first. (VS Code's terminals set ELECTRON_RUN_AS_NODE, which turns Electron into plain
// Node: it is taken out here.)
//   node tools/desktop.mjs --demo   the demo (npm run steam:demo): the page built with VITE_DEMO=1, then packed in
//                                   release-demo/ as "Mad Orbs Demo", its Steam App ID in the package (the helper's)
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const pack = process.argv.includes('--pack');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const require = createRequire(import.meta.url);
const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env, shell: process.platform === 'win32' });
  process.exit(r.status ?? 1);
};
const step = (cmd, args, extra = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', env: { ...env, ...extra }, shell: process.platform === 'win32' });
  if (r.status) process.exit(r.status);
};
if (process.argv.includes('--demo')) {
  // The demo: the page cut at wave 20 (src/client/demo.ts), and its own package
  step('npx', ['vite', 'build'], { VITE_DEMO: '1' });
  step('npx', ['tsx', 'tools/build-langs.ts']);
  run('npx', [
    'electron-builder', '--win', '--x64', '--publish', 'never',
    '-c.directories.output=release-demo',
    // (in quotes on Windows: the command goes through its shell, which splits it at the spaces)
    process.platform === 'win32' ? '"-c.productName=Mad Orbs Demo"' : '-c.productName=Mad Orbs Demo',
    '-c.extraMetadata.madorbsSteamApp=5769910',
  ]);
} else if (pack) run('npx', ['electron-builder', '--win', '--x64', '--publish', 'never']);
else run(require('electron'), ['.']);
