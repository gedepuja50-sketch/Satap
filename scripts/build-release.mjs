// Membuat folder `release/` siap unggah: frontend (dist/) + server ter-bundle (server.mjs, seed.mjs).
// Server di-bundle lengkap dengan dependensinya, jadi di hosting TIDAK perlu `npm install`.
import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import {execSync} from 'node:child_process';

const out = path.resolve('release');
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});

console.log('> vite build');
execSync('npx vite build', {stdio: 'inherit'});
fs.cpSync('dist', path.join(out, 'dist'), {recursive: true});

console.log('> bundle server');
await build({
  entryPoints: {server: 'server/index.ts', seed: 'server/seed.ts', secure: 'server/secure.ts'},
  outdir: out,
  outExtension: {'.js': '.mjs'},
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  minify: false,
  sourcemap: false,
  logLevel: 'info',
  banner: {js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url);"},
});

fs.writeFileSync(
  path.join(out, 'package.json'),
  JSON.stringify(
    {name: 'satap', private: true, type: 'module', scripts: {start: 'node server.mjs'}, engines: {node: '>=20'}},
    null,
    2
  ) + '\n'
);
const sha = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'unknown';
  }
})();
fs.writeFileSync(path.join(out, 'VERSION'), `${sha} ${new Date().toISOString()}\n`);
console.log(`Rilis siap di ${out} (versi ${sha})`);
