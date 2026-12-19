// Akses data: koleksi, pengaturan, dan perakitan SchoolDatabaseState
import {COLLECTIONS, CollectionName, Q, SETTING_KEYS, SettingKey, db} from './db.ts';

type Row = Record<string, any>;

export async function listCollection(name: CollectionName, periodId?: string, q: Q = db): Promise<Row[]> {
  const t = COLLECTIONS[name];
  // Log aktivitas: terbaru di atas (sesuai tampilan), maks. 200
  const order = name === 'activityLogs' ? 'ORDER BY seq DESC LIMIT 200' : 'ORDER BY seq';
  const [rows] = periodId
    ? await q.query(`SELECT data FROM \`${t}\` WHERE period_id = ? ${order}`, [periodId])
    : await q.query(`SELECT data FROM \`${t}\` ${order}`);
  return (rows as any[]).map((r) => JSON.parse(r.data));
}

export async function getRecord(name: CollectionName, id: string, q: Q = db): Promise<Row | null> {
  const [rows] = await q.query(`SELECT data FROM \`${COLLECTIONS[name]}\` WHERE id = ?`, [id]);
  const r = (rows as any[])[0];
  return r ? JSON.parse(r.data) : null;
}

export async function upsertRecord(name: CollectionName, record: Row, q: Q = db): Promise<void> {
  await q.query(
    `INSERT INTO \`${COLLECTIONS[name]}\` (id, period_id, data) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE period_id = VALUES(period_id), data = VALUES(data)`,
    [record.id, record.periodId ?? null, JSON.stringify(record)]
  );
}

export async function deleteRecord(name: CollectionName, id: string, q: Q = db): Promise<boolean> {
  const [res] = await q.query(`DELETE FROM \`${COLLECTIONS[name]}\` WHERE id = ?`, [id]);
  return (res as any).affectedRows > 0;
}

export async function getSetting<T = any>(key: SettingKey, q: Q = db): Promise<T | undefined> {
  const [rows] = await q.query('SELECT v FROM settings WHERE k = ?', [key]);
  const r = (rows as any[])[0];
  return r ? (JSON.parse(r.v) as T) : undefined;
}

export async function setSetting(key: SettingKey, value: unknown, q: Q = db): Promise<void> {
  await q.query('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)', [
    key,
    JSON.stringify(value ?? null),
  ]);
}

// Susun objek mirip SchoolDatabaseState dari database (tanpa akun/password)
export async function assembleState(): Promise<Row> {
  const state: Row = {version: 8};
  for (const name of Object.keys(COLLECTIONS) as CollectionName[]) state[name] = await listCollection(name);
  for (const key of SETTING_KEYS) state[key] = await getSetting(key);
  return state;
}
