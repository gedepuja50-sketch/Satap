// Memuat SchoolDatabaseState (seed / file backup JSON) ke database SQL
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import {COLLECTIONS, CollectionName, SETTING_KEYS, transaction} from './db.ts';
import {setSetting, upsertRecord} from './store.ts';

export interface ImportOptions {
  keepPasswords: boolean; // true = pakai password dari data (hanya untuk demo/dev atau backup lama)
  adminPassword?: string;
}

export interface ImportResult {
  adminPasswordGenerated?: string;
  counts: Record<string, number>;
}

const randomPassword = () => crypto.randomBytes(9).toString('base64url');

export async function importState(state: Record<string, any>, opts: ImportOptions): Promise<ImportResult> {
  const result: ImportResult = {counts: {}};
  // Hash dihitung dulu (CPU) di luar transaksi agar transaksi singkat
  const replaceUsers = Array.isArray(state.accounts) && state.accounts.some((a: any) => a?.password);
  const accounts: any[] = replaceUsers ? state.accounts : [];
  const hashed = accounts.map((a) => {
    let plain: string;
    if (opts.keepPasswords && a.password) plain = a.password;
    else if (a.role === 'ADMIN' && opts.adminPassword) plain = opts.adminPassword;
    else {
      plain = randomPassword();
      if (a.role === 'ADMIN' && !result.adminPasswordGenerated) result.adminPasswordGenerated = plain;
    }
    return bcrypt.hashSync(plain, 10);
  });

  await transaction(async (q) => {
    for (const table of Object.values(COLLECTIONS)) await q.query(`DELETE FROM \`${table}\``);
    await q.query('DELETE FROM settings');
    // Backup dari /api/admin/export tidak memuat akun: biarkan akun & sesi yang ada
    if (replaceUsers) {
      await q.query('DELETE FROM sessions');
      await q.query('DELETE FROM users');
    }

    for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
      let items: any[] = Array.isArray(state[name]) ? state[name] : [];
      if (name === 'activityLogs') items = [...items].reverse(); // data terbaru berada di awal array
      for (const rec of items) await upsertRecord(name, rec, q);
      result.counts[name] = items.length;
    }
    for (const key of SETTING_KEYS) {
      if (state[key] !== undefined) await setSetting(key, state[key], q);
    }

    for (let i = 0; i < accounts.length; i++) {
      const a = accounts[i];
      await q.query(
        `INSERT INTO users (id, username, password_hash, role, nama_lengkap, active, guru_id, staf_id, akses_sarpras, akses_keuangan, tugas_tambahan)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          a.id,
          a.username,
          hashed[i],
          a.role,
          a.namaLengkap,
          a.active === false ? 0 : 1,
          a.guruId ?? null,
          a.stafId ?? null,
          a.aksesSarpras ? 1 : 0,
          a.aksesKeuangan ? 1 : 0,
          a.tugasTambahan ?? null,
        ]
      );
    }
    result.counts.users = accounts.length;
  });
  return result;
}
