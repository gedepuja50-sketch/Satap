// Halaman 4: Daftar Staf / Tenaga Kependidikan

import React, {useState} from 'react';
import {
  Building2,
  Edit3,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  Plus,
  Trash2,
  Upload,
  UserCog,
  Wallet,
} from 'lucide-react';
import {useSchool} from '../context/SchoolContext';
import {compressImageToDataUrl} from '../services/mediaDb';
import {Staf} from '../types/school';
import {Avatar, EmptyState, Modal} from '../components/ui/AvatarAndModal';

const emptyStaf = (): Staf => ({
  id: `staf_${Date.now()}`,
  foto: '',
  nama: '',
  nipAtauId: '',
  jabatan: 'Staf Tata Usaha',
  status: 'PTT / Honorer',
  noHp: '',
  email: '',
  alamat: '',
});

// Password awal acak (min. 8 karakter); admin dapat meresetnya dari Panel Admin
function generateInitialPassword(): string {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, 'x');
}

export const StafPage: React.FC = () => {
  const {
    state,
    currentUser,
    currentStaf,
    saveStaf,
    deleteStaf,
    saveAccount,
    toggleSarprasAccess,
    toggleKeuanganAccess,
    confirmDelete,
    showToast,
  } = useSchool();
  const isAdmin = currentUser?.role === 'ADMIN';
  const isStaf = currentUser?.role === 'STAF';

  const [modalOpen, setModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState<Staf>(emptyStaf());

  const displayedStafs = isAdmin ? state.stafs : currentStaf ? [currentStaf] : [];

  const openAdd = () => {
    setIsNew(true);
    setForm(emptyStaf());
    setModalOpen(true);
  };

  const openCreateSelfProfile = () => {
    setIsNew(true);
    setForm({
      ...emptyStaf(),
      nama: currentUser?.namaLengkap || '',
      jabatan: currentUser?.tugasTambahan || 'Staf Administrasi Sekolah',
    });
    setModalOpen(true);
  };

  const openEdit = (s: Staf) => {
    setIsNew(false);
    setForm({...s});
    setModalOpen(true);
  };

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 400, 0.85);
      setForm((prev) => ({...prev, foto: dataUrl}));
      showToast('Foto staf dimuat.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memuat foto.', 'error');
    }
    e.target.value = '';
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.nama.trim() || !form.jabatan.trim()) {
      showToast('Nama dan jabatan staf wajib diisi.', 'error');
      return;
    }
    saveStaf(form, isNew);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            {isStaf ? 'Profil Staf Saya' : 'Staf & Tenaga Kependidikan'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isStaf
              ? 'Kelola dan perbarui identitas profil Anda. Akses dibatasi hanya untuk profil Anda sendiri.'
              : 'Tata Usaha, Operator Sekolah, Petugas Perpustakaan, dan Penjaga Sekolah.'}
          </p>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer self-start"
          >
            <Plus className="w-4 h-4" />
            Tambah Staf
          </button>
        ) : (
          isStaf && (
            <button
              type="button"
              onClick={() => (currentStaf ? openEdit(currentStaf) : openCreateSelfProfile())}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors cursor-pointer self-start"
            >
              <Edit3 className="w-4 h-4" />
              {currentStaf ? 'Edit Profil Saya' : 'Lengkapi Profil Saya'}
            </button>
          )
        )}
      </div>

      {displayedStafs.length === 0 ? (
        <EmptyState
          icon={<UserCog className="w-6 h-6" />}
          title={isStaf ? 'Profil Staf Anda Belum Dilengkapi' : 'Belum Ada Data Staf'}
          description={
            isStaf
              ? 'Silakan lengkapi biodata, foto, jabatan, dan kontak profil staf Anda sendiri.'
              : 'Tambahkan data tenaga kependidikan sekolah melalui tombol Tambah Staf.'
          }
          action={
            isStaf ? (
              <button
                type="button"
                onClick={openCreateSelfProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Buat Profil Staf Saya
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={`grid gap-4 ${isStaf ? 'grid-cols-1 max-w-2xl' : 'grid-cols-1 md:grid-cols-2'}`}>
          {displayedStafs.map((s) => {
            const linkedAccount = state.accounts.find(
              (a) =>
                a.role === 'STAF' &&
                (a.stafId === s.id || a.namaLengkap.toLowerCase() === s.nama.toLowerCase())
            );
            const canEditCard = isAdmin || (isStaf && currentStaf?.id === s.id);
            const handleCreateStafLogin = () => {
              const baseSlug =
                s.nama
                  .toLowerCase()
                  .replace(/[^a-z0-9]/g, '')
                  .slice(0, 8) || 'staf';
              let candidate = `staf_${baseSlug}`;
              let idx = 1;
              while (state.accounts.some((a) => a.username.toLowerCase() === candidate.toLowerCase())) {
                candidate = `staf_${baseSlug}${idx++}`;
              }
              const initialPassword = generateInitialPassword();
              saveAccount(
                {
                  id: `usr-staf-${Date.now()}`,
                  username: candidate,
                  password: initialPassword,
                  role: 'STAF',
                  namaLengkap: s.nama,
                  active: true,
                  stafId: s.id,
                  aksesSarpras: true,
                  tugasTambahan: 'Input Data Sarana & Prasarana Sekolah',
                },
                true
              );
              window.alert(`Akun login dibuat.\nUsername: ${candidate}\nPassword awal: ${initialPassword}\n\nCatat dan serahkan ke yang bersangkutan; password ini tidak ditampilkan lagi.`);
            };

            return (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-start justify-between gap-4"
              >
                <div className="flex items-start gap-4 min-w-0 flex-1">
                  <Avatar src={s.foto} name={s.nama} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                      {s.status} · <span className="font-mono-num text-slate-500 dark:text-slate-400">{s.nipAtauId || '-'}</span>
                    </p>
                    <h2 className="mt-0.5 text-base font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {s.nama}
                    </h2>
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{s.jabatan}</p>

                    <div className="mt-3 space-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <p className="flex items-center gap-1.5 font-mono-num">
                        <Phone className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        {s.noHp || '-'}
                      </p>
                      <p className="flex items-center gap-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        <span className="truncate">{s.email || '-'}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span className="truncate">{s.alamat || '-'}</span>
                      </p>
                    </div>

                    {/* Status Akun Login & Penugasan */}
                    <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-[11px]">
                      {linkedAccount ? (
                        <>
                          <span className="inline-flex items-center gap-1 font-mono-num font-semibold text-slate-700 dark:text-slate-300">
                            <KeyRound className="w-3 h-3 text-amber-500" />
                            @{linkedAccount.username}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              linkedAccount.aksesSarpras
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-slate-400'
                            }`}
                          >
                            <Building2 className="w-3 h-3" />
                            {linkedAccount.aksesSarpras
                              ? 'Tugas: Input Sarpras'
                              : 'Tanpa Tugas Sarpras'}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              linkedAccount.aksesKeuangan
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-400'
                            }`}
                          >
                            <Wallet className="w-3 h-3" />
                            {linkedAccount.aksesKeuangan
                              ? 'Tugas: Input Keuangan'
                              : 'Tanpa Tugas Keuangan'}
                          </span>
                          {isAdmin && (
                            <div className="ml-auto flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleSarprasAccess(linkedAccount.id)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-teal-600 text-[11px] font-semibold text-teal-700 dark:text-teal-400 cursor-pointer"
                              >
                                {linkedAccount.aksesSarpras ? 'Cabut Sarpras' : 'Tugaskan Sarpras'}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleKeuanganAccess(linkedAccount.id)}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-amber-600 text-[11px] font-semibold text-amber-700 dark:text-amber-400 cursor-pointer"
                              >
                                {linkedAccount.aksesKeuangan ? 'Cabut Keuangan' : 'Tugaskan Keuangan'}
                              </button>
                            </div>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="text-slate-400">Belum punya akun login staf</span>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={handleCreateStafLogin}
                              className="ml-auto px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              + Buat Akun Login &amp; Tugas Sarpras
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {canEditCard && (
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="inline-flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-teal-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      aria-label="Edit profil staf"
                      title={isStaf ? 'Edit Profil Saya' : 'Edit staf'}
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() =>
                          confirmDelete(
                            'Hapus Data Staf?',
                            `Data tenaga kependidikan "${s.nama}" akan dihapus.`,
                            () => deleteStaf(s.id)
                          )
                        }
                        className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        aria-label="Hapus staf"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          isStaf
            ? isNew
              ? 'Lengkapi Profil Staf Saya'
              : `Edit Profil Saya — ${form.nama}`
            : isNew
              ? 'Tambah Staf Baru'
              : `Edit Data Staf — ${form.nama}`
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4">
            <Avatar src={form.foto} name={form.nama || 'Staf'} size="lg" />
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
              <Upload className="w-4 h-4 text-teal-700" />
              Unggah Foto
              <input type="file" accept="image/*" onChange={handlePhoto} className="hidden" />
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={form.nama}
                onChange={(e) => setForm({...form, nama: e.target.value})}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">NIP / ID Pegawai</label>
              <input
                type="text"
                value={form.nipAtauId}
                onChange={(e) => setForm({...form, nipAtauId: e.target.value})}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Jabatan *</label>
              <input
                type="text"
                required
                value={form.jabatan}
                onChange={(e) => setForm({...form, jabatan: e.target.value})}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Status Kepegawaian</label>
              <select
                value={form.status}
                onChange={(e) => setForm({...form, status: e.target.value as Staf['status']})}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="PNS">PNS</option>
                <option value="PPPK">PPPK</option>
                <option value="PTT / Honorer">PTT / Honorer</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">No. HP</label>
              <input
                type="text"
                value={form.noHp}
                onChange={(e) => setForm({...form, noHp: e.target.value})}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({...form, email: e.target.value})}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Alamat</label>
            <input
              type="text"
              value={form.alamat}
              onChange={(e) => setForm({...form, alamat: e.target.value})}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              Simpan Data Staf
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
