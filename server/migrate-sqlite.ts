// Pindahkan data dari SQLite lama (data/satap.db) ke MySQL. Jalankan: npm run db:from-sqlite
// Membutuhkan database MySQL yang masih kosong (atau FORCE=1 untuk menimpa).
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {COLLECTIONS, DATA_DIR, db, migrate, transaction} from './db.ts';

const file = path.join(DATA_DIR, 'satap.db');
if (!fs.existsSync(file)) {
  console.error(`File SQLite tidak ditemukan: ${file}`);
  process.exit(1);
}
await migrate();
const [cnt] = await db.query('SELECT COUNT(*) AS c FROM users');
if (Number((cnt as any[])[0].c) > 0 && process.env.FORCE !== '1') {
  console.error('Database MySQL sudah berisi data. Jalankan ulang dengan FORCE=1 untuk menimpa.');
  await db.end();
  process.exit(1);
}

const lite = new DatabaseSync(file, {readOnly: true});
const all = (sql: string) => lite.prepare(sql).all() as Record<string, any>[];
const counts: Record<string, number> = {};

await transaction(async (q) => {
  for (const t of Object.values(COLLECTIONS)) await q.query(`DELETE FROM \`${t}\``);
  for (const t of ['settings', 'files', 'sessions', 'users']) await q.query(`DELETE FROM ${t}`);

  for (const u of all('SELECT * FROM users ORDER BY rowid')) {
    await q.query(
      `INSERT INTO users (id, username, password_hash, role, nama_lengkap, active, guru_id, staf_id, akses_sarpras, akses_keuangan, tugas_tambahan)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [u.id, u.username, u.password_hash, u.role, u.nama_lengkap, u.active, u.guru_id, u.staf_id, u.akses_sarpras, u.akses_keuangan, u.tugas_tambahan]
    );
  }
  counts.users = all('SELECT id FROM users').length;

  for (const [name, table] of Object.entries(COLLECTIONS)) {
    const rows = all(`SELECT id, period_id, data FROM ${table} ORDER BY rowid`);
    for (const r of rows) {
      await q.query(`INSERT INTO \`${table}\` (id, period_id, data) VALUES (?,?,?)`, [r.id, r.period_id, r.data]);
    }
    counts[name] = rows.length;
  }
  for (const s of all('SELECT key, value FROM settings')) {
    await q.query('INSERT INTO settings (k, v) VALUES (?,?)', [s.key, s.value]);
  }
  for (const f of all('SELECT * FROM files')) {
    await q.query('INSERT INTO files (id, name, mime_type, size, path, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?)', [
      f.id, f.name, f.mime_type, f.size, f.path, f.uploaded_by, f.created_at,
    ]);
  }
  counts.files = all('SELECT id FROM files').length;
});
console.log('Selesai dipindahkan ke MySQL:', counts);
console.log('Berkas unggahan tetap di folder data/uploads (tidak perlu dipindah).');
await db.end();
