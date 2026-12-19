// Memuat SchoolDatabaseState (seed / file backup JSON) ke database SQL
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import {COLLECTIONS, CollectionName, SETTING_KEYS, db} from './db.ts';
import {setSetting, transaction, upsertRecord} from './store.ts';

export interface ImportOptions {
  keepPasswords: boolean; // true = pakai password dari data (hanya untuk demo/dev)
  adminPassword?: string;
}

export interface ImportResult {
  adminPasswordGenerated?: string;
  counts: Record<string, number>;
}

const randomPassword = () => crypto.randomBytes(9).toString('base64url');

export function importState(state: Record<string, any>, opts: ImportOptions): ImportResult {
  const result: ImportResult = {counts: {}};
  transaction(() => {
    for (const table of Object.values(COLLECTIONS)) db.exec(`DELETE FROM ${table}`);
    db.exec('DELETE FROM settings;');
    // Backup dari /api/admin/export tidak memuat akun: biarkan akun & sesi yang ada
    const replaceUsers = Array.isArray(state.accounts) && state.accounts.some((a: any) => a?.password);
    if (replaceUsers) db.exec('DELETE FROM sessions; DELETE FROM users;');

    for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
      let items: any[] = Array.isArray(state[name]) ? state[name] : [];
      if (name === 'activityLogs') items = [...items].reverse(); // data terbaru berada di awal array
      items.forEach((rec) => upsertRecord(name, rec));
      result.counts[name] = items.length;
    }
    for (const key of SETTING_KEYS) {
      if (state[key] !== undefined) setSetting(key, state[key]);
    }

    const ins = db.prepare(
      `INSERT INTO users (id, username, password_hash, role, nama_lengkap, active, guru_id, staf_id, akses_sarpras, akses_keuangan, tugas_tambahan)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const accounts: any[] = replaceUsers ? state.accounts : [];
    for (const a of accounts) {
      let plain: string;
      if (opts.keepPasswords && a.password) plain = a.password;
      else if (a.role === 'ADMIN' && opts.adminPassword) plain = opts.adminPassword;
      else {
        plain = randomPassword();
        if (a.role === 'ADMIN' && !result.adminPasswordGenerated) result.adminPasswordGenerated = plain;
      }
      ins.run(
        a.id,
        a.username,
        bcrypt.hashSync(plain, 10),
        a.role,
        a.namaLengkap,
        a.active === false ? 0 : 1,
        a.guruId ?? null,
        a.stafId ?? null,
        a.aksesSarpras ? 1 : 0,
        a.aksesKeuangan ? 1 : 0,
        a.tugasTambahan ?? null
      );
    }
    result.counts.users = accounts.length;
  });
  return result;
}
