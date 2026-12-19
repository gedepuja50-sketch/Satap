// Mengamankan akun setelah database berisi data demo (mis. hasil impor satap.sql):
//  - password akun admin utama diganti ke ADMIN_PASSWORD
//  - password SEMUA akun lain diacak (tidak ada yang tahu) -> atur ulang lewat Panel Admin > Akun
//  - semua sesi login dihapus
// Jalankan: CONFIRM=1 ADMIN_PASSWORD='...' npm run db:secure   (di server: node secure.mjs)
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import {db, migrate} from './db.ts';

const adminUser = process.env.ADMIN_USERNAME || 'admin';
const pw = process.env.ADMIN_PASSWORD || '';
if (process.env.CONFIRM !== '1') {
  console.error('Tambahkan CONFIRM=1 untuk melanjutkan (perintah ini mengubah password SEMUA akun).');
  process.exit(1);
}
if (pw.length < 12) {
  console.error('ADMIN_PASSWORD wajib minimal 12 karakter.');
  process.exit(1);
}

await migrate();
const [rows] = await db.query('SELECT id, username FROM users');
const users = rows as {id: string; username: string}[];
const admin = users.find((u) => u.username.toLowerCase() === adminUser.toLowerCase());
if (!admin) {
  console.error(`Akun "${adminUser}" tidak ditemukan. Akun yang ada: ${users.map((u) => u.username).join(', ')}`);
  await db.end();
  process.exit(1);
}
for (const u of users) {
  const plain = u.id === admin.id ? pw : crypto.randomBytes(18).toString('base64url');
  await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(plain, 10), u.id]);
}
await db.query('DELETE FROM sessions');
console.log(`Selesai: password "${admin.username}" diganti; ${users.length - 1} akun lain diacak; semua sesi dihapus.`);
console.log('Atur ulang password akun guru/staf lewat Panel Admin > Akun.');
await db.end();
