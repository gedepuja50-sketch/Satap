// Aturan akses per koleksi berdasarkan peran
import type {CollectionName} from './db.ts';
import type {AuthUser} from './auth.ts';

type Rec = Record<string, any>;

const SENSITIVE_GURU_FIELDS = ['nik', 'npwp', 'noRekening', 'kontakDarurat'];

export function canRead(user: AuthUser, name: CollectionName): boolean {
  if (user.role === 'ADMIN') return true;
  if (name === 'activityLogs') return false;
  if (name === 'financePeriods' || name === 'financeWorksheets') return user.aksesKeuangan;
  return true;
}

// Sembunyikan data sensitif guru dari pengguna lain
export function filterRead(user: AuthUser, name: CollectionName, rows: Rec[]): Rec[] {
  if (name === 'gurus' && user.role !== 'ADMIN') {
    return rows.map((g) => {
      if (g.id === user.guruId) return g;
      const copy = {...g};
      for (const f of SENSITIVE_GURU_FIELDS) delete copy[f];
      return copy;
    });
  }
  if (name === 'guruCertificates' || name === 'adminGuruEntries') {
    if (user.role === 'ADMIN') return rows;
    // Kepala sekolah/admin melihat semua; guru hanya miliknya
    return user.role === 'GURU' ? rows.filter((r) => r.userId === user.id || r.guruId === user.guruId) : [];
  }
  return rows;
}

// existing = data lama di DB (null bila baru); incoming = data yang dikirim (null bila hapus)
export function canWrite(user: AuthUser, name: CollectionName, existing: Rec | null, incoming: Rec | null): boolean {
  if (user.role === 'ADMIN') return true;
  const target = existing ?? incoming ?? {};
  const owns = (r: Rec) => (r.userId && r.userId === user.id) || (r.guruId && r.guruId === user.guruId);

  switch (name) {
    case 'nilaiRecords':
    case 'studentRaporExtras':
      return user.role === 'GURU';
    case 'adminGuruEntries':
    case 'guruCertificates':
      return user.role === 'GURU' && owns(target) && (!incoming || owns(incoming));
    case 'gurus':
      return user.role === 'GURU' && !!existing && existing.id === user.guruId && incoming?.id === existing.id;
    case 'stafs':
      // Staf boleh mengubah profilnya sendiri, atau membuat profil pertamanya bila belum tertaut
      return (
        user.role === 'STAF' &&
        ((!!existing && existing.id === user.stafId && incoming?.id === existing.id) || (!existing && !user.stafId && !!incoming))
      );
    case 'prestasis':
      return (user.role === 'GURU' || user.role === 'STAF') && (!existing || existing.createdByUserId === user.id);
    case 'buildings':
    case 'assets':
      return user.aksesSarpras;
    case 'financePeriods':
    case 'financeWorksheets':
      return user.aksesKeuangan;
    case 'activityLogs':
      return !existing && !!incoming; // siapa pun hanya boleh menambah log
    default:
      return false; // periods, siswas, announcements, dst. = admin
  }
}
