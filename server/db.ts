// Koneksi & skema SQLite (memakai modul bawaan Node: node:sqlite, tanpa kompilasi native)
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, {recursive: true});

export const db = new DatabaseSync(path.join(DATA_DIR, 'satap.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

// Koleksi data sekolah. Setiap koleksi = 1 tabel: kolom kunci (id, period_id) + isi JSON.
// period_id diisi otomatis bila entitas punya field periodId, sehingga bisa difilter per periode.
export const COLLECTIONS = {
  periods: 'periods',
  gurus: 'gurus',
  stafs: 'stafs',
  siswas: 'siswas',
  nilaiRecords: 'nilai_records',
  studentRaporExtras: 'rapor_extras',
  adminGuruEntries: 'admin_guru_entries',
  guruCertificates: 'guru_certificates',
  buildings: 'buildings',
  assets: 'assets',
  prestasis: 'prestasis',
  announcements: 'announcements',
  financePeriods: 'finance_periods',
  financeWorksheets: 'finance_worksheets',
  activityLogs: 'activity_logs',
} as const;
export type CollectionName = keyof typeof COLLECTIONS;

// Pengaturan tunggal (singleton) disimpan sebagai key -> JSON
export const SETTING_KEYS = [
  'schoolProfile',
  'loginConfig',
  'gradeSettings',
  'kepalaSekolah',
  'subjects',
  'customAdminCategories',
  'activePeriodId',
  'activeFinancePeriodId',
  'readNotificationsByUser',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export function migrate(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ADMIN','GURU','STAF')),
      nama_lengkap TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      guru_id TEXT,
      staf_id TEXT,
      akses_sarpras INTEGER NOT NULL DEFAULT 0,
      akses_keuangan INTEGER NOT NULL DEFAULT 0,
      tugas_tambahan TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size INTEGER NOT NULL,
      path TEXT NOT NULL,
      uploaded_by TEXT,
      created_at TEXT NOT NULL
    );
  `);
  for (const table of Object.values(COLLECTIONS)) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ${table} (
        id TEXT PRIMARY KEY,
        period_id TEXT,
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_${table}_period ON ${table}(period_id);
    `);
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_nilai_siswa ON nilai_records(json_extract(data,'$.siswaId'));
    CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);
  `);
}
