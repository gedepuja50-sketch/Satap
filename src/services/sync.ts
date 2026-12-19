// Sinkronisasi state klien -> server. Menghitung selisih (diff) dua snapshot state dan
// menghasilkan operasi batch, sehingga aksi di SchoolContext tidak perlu memanggil API satu per satu.
import type {SchoolDatabaseState} from '../types/school';
import type {BatchOp} from './api';

export const COLLECTION_KEYS = [
  'periods',
  'gurus',
  'stafs',
  'siswas',
  'nilaiRecords',
  'studentRaporExtras',
  'adminGuruEntries',
  'guruCertificates',
  'buildings',
  'assets',
  'prestasis',
  'announcements',
  'financePeriods',
  'financeWorksheets',
  'activityLogs',
] as const;

export const SETTING_KEYS = [
  'schoolProfile',
  'loginConfig',
  'gradeSettings',
  'kepalaSekolah',
  'subjects',
  'customAdminCategories',
  'activePeriodId',
  'activeFinancePeriodId',
] as const;

type AnyRec = {id: string} & Record<string, any>;
const json = (v: unknown) => JSON.stringify(v);

function stripPassword(a: AnyRec): string {
  const {password: _p, ...rest} = a;
  return json(rest);
}

export function diffState(
  prev: SchoolDatabaseState,
  next: SchoolDatabaseState,
  currentUserId: string | null
): BatchOp[] {
  const ops: BatchOp[] = [];

  for (const key of COLLECTION_KEYS) {
    const a = prev[key] as unknown as AnyRec[];
    const b = next[key] as unknown as AnyRec[];
    if (a === b) continue;
    const prevById = new Map(a.map((r) => [r.id, r]));
    const nextIds = new Set<string>();
    for (const rec of b) {
      nextIds.add(rec.id);
      const old = prevById.get(rec.id);
      if (old === rec) continue;
      if (key === 'activityLogs') {
        if (!old) ops.push({op: 'put', c: key, rec}); // log hanya boleh ditambah
        continue;
      }
      if (!old || json(old) !== json(rec)) ops.push({op: 'put', c: key, rec});
    }
    if (key !== 'activityLogs') {
      for (const old of a) if (!nextIds.has(old.id)) ops.push({op: 'del', c: key, id: old.id});
    }
  }

  // Akun (hanya terisi untuk admin). Password dikirim hanya bila diisi.
  if (prev.accounts !== next.accounts) {
    const prevById = new Map((prev.accounts as unknown as AnyRec[]).map((r) => [r.id, r]));
    const nextIds = new Set<string>();
    for (const acc of next.accounts as unknown as AnyRec[]) {
      nextIds.add(acc.id);
      const old = prevById.get(acc.id);
      if (old === acc) continue;
      const changed = !old || stripPassword(old) !== stripPassword(acc) || (!!acc.password && acc.password !== old.password);
      if (changed) ops.push({op: 'userPut', user: acc});
    }
    for (const old of prevById.values()) if (!nextIds.has(old.id)) ops.push({op: 'userDel', id: old.id});
  }

  for (const key of SETTING_KEYS) {
    if (prev[key] !== next[key] && json(prev[key]) !== json(next[key])) {
      ops.push({op: 'setting', key, value: next[key]});
    }
  }

  // Notifikasi terbaca: hanya milik pengguna yang sedang login
  if (currentUserId && prev.readNotificationsByUser !== next.readNotificationsByUser) {
    const a = prev.readNotificationsByUser?.[currentUserId] ?? [];
    const b = next.readNotificationsByUser?.[currentUserId] ?? [];
    if (json(a) !== json(b)) {
      ops.push({op: 'setting', key: 'readNotificationsByUser', value: {[currentUserId]: b}});
    }
  }
  return ops;
}

// Antrean serial: operasi dikirim berurutan agar urutan perubahan terjaga
export class SyncQueue {
  private chain: Promise<unknown> = Promise.resolve();
  private pending = 0;
  constructor(
    private send: (ops: BatchOp[]) => Promise<unknown>,
    private onError: (e: unknown) => void,
    private onIdleChange?: (busy: boolean) => void
  ) {}

  push(ops: BatchOp[]): void {
    if (ops.length === 0) return;
    this.pending++;
    this.onIdleChange?.(true);
    // Pecah bila sangat besar agar request tidak melewati batas ukuran body
    const chunks: BatchOp[][] = [];
    for (let i = 0; i < ops.length; i += 500) chunks.push(ops.slice(i, i + 500));
    this.chain = this.chain
      .then(async () => {
        for (const c of chunks) await this.send(c);
      })
      .catch((e) => this.onError(e))
      .finally(() => {
        this.pending--;
        if (this.pending === 0) this.onIdleChange?.(false);
      });
  }

  flush(): Promise<unknown> {
    return this.chain;
  }
}
