// Membuat folder `release/` siap unggah ke root website (public_html subdomain):
//   index.html + assets/ (frontend)  ·  api/ (backend PHP + seed.json)  ·  .htaccess  ·  .user.ini
import fs from 'node:fs';
import path from 'node:path';
import {execSync} from 'node:child_process';

const out = path.resolve('release');
fs.rmSync(out, {recursive: true, force: true});
fs.mkdirSync(out, {recursive: true});

console.log('> vite build');
execSync('npx vite build', {stdio: 'inherit'});
fs.cpSync('dist', out, {recursive: true});

console.log('> backend PHP');
execSync('npx tsx scripts/export-seed.ts api/seed.json', {stdio: 'inherit'});
fs.mkdirSync(path.join(out, 'api'), {recursive: true});
for (const f of ['index.php', 'cli.php', 'seed.json']) fs.copyFileSync(path.join('api', f), path.join(out, 'api', f));
fs.cpSync('api/lib', path.join(out, 'api', 'lib'), {recursive: true});
fs.copyFileSync('deploy/htaccess', path.join(out, '.htaccess'));
fs.copyFileSync('deploy/user.ini', path.join(out, '.user.ini'));

const sha = (() => {
  try {
    return execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    return 'unknown';
  }
})();
fs.writeFileSync(path.join(out, 'api', 'VERSION'), `${sha} ${new Date().toISOString()}\n`);
console.log(`Rilis siap di ${out} (versi ${sha})`);
