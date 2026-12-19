// Koneksi & skema MySQL (mysql2). Konfigurasi dibaca dari file .env (lihat .env.example).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import mysql, {type Pool, type PoolConnection} from 'mysql2/promise';

// Folder berkas unggahan (foto/PDF/video). Metadata file ada di tabel `files`.
export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, {recursive: true});

export const DB_CONFIG = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'satap',
};

// Pool koneksi. Semua nilai dikirim sebagai parameter (?), bukan digabung ke string SQL.
export const db: Pool = mysql.createPool({
  ...DB_CONFIG,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  timezone: 'Z',
  dateStrings: true,
});

// Executor: pool biasa, atau koneksi tunggal di dalam transaksi
export type Q = Pool | PoolConnection;

export async function transaction<T>(fn: (q: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

// Koleksi data sekolah. Setiap koleksi = 1 tabel: kolom kunci (id, period_id) + isi JSON (teks).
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

// Pengaturan tunggal (singleton): key -> JSON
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

const TABLE_OPTS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci';
const ID = 'VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin';

// Buat database bila belum ada (butuh hak CREATE); bila tidak punya hak, database harus sudah dibuat manual.
async function ensureDatabase(): Promise<void> {
  const {database, ...rest} = DB_CONFIG;
  let conn: mysql.Connection | null = null;
  try {
    conn = await mysql.createConnection(rest);
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci`);
  } catch (e: any) {
    if (e?.code === 'ECONNREFUSED' || e?.code === 'ER_ACCESS_DENIED_ERROR') throw e;
    // Tidak punya hak CREATE DATABASE: lanjut, mungkin database sudah ada
  } finally {
    await conn?.end().catch(() => {});
  }
}

export async function migrate(): Promise<void> {
  await ensureDatabase();
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id ${ID} NOT NULL PRIMARY KEY,
      username VARCHAR(100) NOT NULL,
      password_hash VARCHAR(100) NOT NULL,
      role ENUM('ADMIN','GURU','STAF') NOT NULL,
      nama_lengkap VARCHAR(255) NOT NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      guru_id VARCHAR(100) NULL,
      staf_id VARCHAR(100) NULL,
      akses_sarpras TINYINT(1) NOT NULL DEFAULT 0,
      akses_keuangan TINYINT(1) NOT NULL DEFAULT 0,
      tugas_tambahan TEXT NULL,
      seq BIGINT NOT NULL AUTO_INCREMENT,
      UNIQUE KEY uq_users_username (username),
      UNIQUE KEY uq_users_seq (seq)
    ) ${TABLE_OPTS}`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash CHAR(64) NOT NULL PRIMARY KEY,
      user_id ${ID} NOT NULL,
      expires_at BIGINT NOT NULL,
      KEY idx_sessions_exp (expires_at),
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ${TABLE_OPTS}`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS settings (
      k VARCHAR(64) NOT NULL PRIMARY KEY,
      v LONGTEXT NOT NULL
    ) ${TABLE_OPTS}`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS files (
      id ${ID} NOT NULL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(150) NOT NULL,
      size BIGINT NOT NULL,
      path VARCHAR(255) NOT NULL,
      uploaded_by VARCHAR(100) NULL,
      created_at VARCHAR(40) NOT NULL
    ) ${TABLE_OPTS}`);
  for (const table of Object.values(COLLECTIONS)) {
    await db.query(`
      CREATE TABLE IF NOT EXISTS \`${table}\` (
        id ${ID} NOT NULL PRIMARY KEY,
        period_id VARCHAR(100) NULL,
        data LONGTEXT NOT NULL,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        seq BIGINT NOT NULL AUTO_INCREMENT,
        UNIQUE KEY uq_${table}_seq (seq),
        KEY idx_${table}_period (period_id)
      ) ${TABLE_OPTS}`);
  }
}
