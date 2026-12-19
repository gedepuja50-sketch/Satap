// Akses data: koleksi, pengaturan, dan perakitan SchoolDatabaseState
import {COLLECTIONS, CollectionName, SETTING_KEYS, SettingKey, db} from './db.ts';

type Row = Record<string, any>;

export function listCollection(name: CollectionName, periodId?: string): Row[] {
  const t = COLLECTIONS[name];
  // Log aktivitas: terbaru di atas (sesuai tampilan), maks. 200
  const order = name === 'activityLogs' ? 'ORDER BY rowid DESC LIMIT 200' : 'ORDER BY rowid';
  const rows = periodId
    ? db.prepare(`SELECT data FROM ${t} WHERE period_id = ? ${order}`).all(periodId)
    : db.prepare(`SELECT data FROM ${t} ${order}`).all();
  return rows.map((r: any) => JSON.parse(r.data));
}

export function getRecord(name: CollectionName, id: string): Row | null {
  const r = db.prepare(`SELECT data FROM ${COLLECTIONS[name]} WHERE id = ?`).get(id) as any;
  return r ? JSON.parse(r.data) : null;
}

export function upsertRecord(name: CollectionName, record: Row): void {
  db.prepare(
    `INSERT INTO ${COLLECTIONS[name]} (id, period_id, data, updated_at)
     VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
     ON CONFLICT(id) DO UPDATE SET period_id = excluded.period_id, data = excluded.data, updated_at = excluded.updated_at`
  ).run(record.id, record.periodId ?? null, JSON.stringify(record));
}

export function deleteRecord(name: CollectionName, id: string): boolean {
  return Number(db.prepare(`DELETE FROM ${COLLECTIONS[name]} WHERE id = ?`).run(id).changes) > 0;
}

export function getSetting<T = any>(key: SettingKey): T | undefined {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as any;
  return r ? (JSON.parse(r.value) as T) : undefined;
}

export function setSetting(key: SettingKey, value: unknown): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(value));
}

export function transaction<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Susun objek mirip SchoolDatabaseState dari database (tanpa akun/password)
export function assembleState(): Row {
  const state: Row = {version: 8};
  for (const name of Object.keys(COLLECTIONS) as CollectionName[]) state[name] = listCollection(name);
  for (const key of SETTING_KEYS) state[key] = getSetting(key);
  return state;
}
