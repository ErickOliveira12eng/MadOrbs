// The desktop program (desktop/main.cjs): opens it on the built page (dist/), or with --pack makes the Windows program
// in release/win-unpacked/ (electron-builder, the "build" field of package.json). `npm run desktop` / `npm run
// desktop:pack` build the page first. (VS Code's terminals set ELECTRON_RUN_AS_NODE, which turns Electron into plain
// Node: it is taken out here.)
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
if (pack) run('npx', ['electron-builder', '--win', '--x64', '--publish', 'never']);
else run(require('electron'), ['.']);
