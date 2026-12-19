// Jalankan: npm run db:seed   (menimpa seluruh data!)
// Default: password admin diacak & ditampilkan sekali. Untuk demo lokal: SEED_DEMO=1 npm run db:seed
import {db, migrate} from './db.ts';
import {importState} from './importState.ts';
import {createInitialSeedState} from '../src/data/seedData.ts';

await migrate();
const [rows] = await db.query('SELECT COUNT(*) AS c FROM users');
const existing = Number((rows as any[])[0].c);
if (existing > 0 && process.env.IF_EMPTY === '1') {
  console.log('Database sudah berisi data, seed dilewati.');
  await db.end();
  process.exit(0);
}
if (existing > 0 && process.env.FORCE !== '1') {
  console.error('Database sudah berisi data. Jalankan ulang dengan FORCE=1 untuk menimpa.');
  await db.end();
  process.exit(1);
}

const demo = process.env.SEED_DEMO === '1';
const res = await importState(createInitialSeedState() as any, {
  keepPasswords: demo,
  adminPassword: process.env.ADMIN_PASSWORD,
});
console.log('Seed selesai:', res.counts);
if (demo) console.log('MODE DEMO: password bawaan seed (admin/admin123, dst.) dipakai. Jangan dipakai di produksi.');
else if (res.adminPasswordGenerated) console.log(`Password admin (simpan sekarang, tidak ditampilkan lagi): ${res.adminPasswordGenerated}`);
else console.log('Password admin diambil dari ADMIN_PASSWORD.');
await db.end();
