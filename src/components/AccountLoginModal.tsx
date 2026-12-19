// Form akun login untuk guru/staf: admin dapat mengisi & mengubah username, serta mengatur password.
import React, {useEffect, useState} from 'react';
import {UserAccount} from '../types/school';
import {Modal} from './ui/AvatarAndModal';

interface Props {
  open: boolean;
  onClose: () => void;
  role: 'GURU' | 'STAF';
  entity: {id: string; nama: string} | null;
  existing?: UserAccount;
  accounts: UserAccount[];
  onSave: (account: UserAccount, isNew: boolean) => void;
  onError: (message: string) => void;
}

const USERNAME_RE = /^[A-Za-z0-9._-]{3,50}$/;

export function randomPassword(): string {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/[+/=]/g, 'x');
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);

export const AccountLoginModal: React.FC<Props> = ({open, onClose, role, entity, existing, accounts, onSave, onError}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [active, setActive] = useState(true);
  const isNew = !existing;

  useEffect(() => {
    if (!open || !entity) return;
    if (existing) {
      setUsername(existing.username);
      setPassword('');
      setActive(existing.active);
    } else {
      const base = `${role === 'STAF' ? 'staf' : 'guru'}.${slug(entity.nama) || 'baru'}`;
      let candidate = base;
      let i = 1;
      while (accounts.some((a) => a.username.toLowerCase() === candidate.toLowerCase())) candidate = `${base}${i++}`;
      setUsername(candidate);
      setPassword(randomPassword());
      setActive(true);
    }
  }, [open, entity, existing, role, accounts]);

  if (!entity) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const uname = username.trim();
    if (!USERNAME_RE.test(uname)) {
      onError('Username 3-50 karakter: huruf, angka, titik, garis bawah, atau strip (tanpa spasi).');
      return;
    }
    if (accounts.some((a) => a.username.toLowerCase() === uname.toLowerCase() && a.id !== existing?.id)) {
      onError('Username sudah digunakan akun lain.');
      return;
    }
    const pw = password.trim();
    if ((isNew || pw) && pw.length < 8) {
      onError('Password minimal 8 karakter.');
      return;
    }
    if (existing) {
      onSave({...existing, username: uname, password: pw, active}, false);
    } else {
      onSave(
        {
          id: `usr-${role.toLowerCase()}-${Date.now()}`,
          username: uname,
          password: pw,
          role,
          namaLengkap: entity.nama,
          active: true,
          ...(role === 'GURU' ? {guruId: entity.id} : {stafId: entity.id, aksesSarpras: true, tugasTambahan: 'Input Data Sarana & Prasarana Sekolah'}),
        },
        true
      );
      window.alert(`Akun login dibuat.\nUsername: ${uname}\nPassword awal: ${pw}\n\nCatat dan serahkan ke yang bersangkutan; password ini tidak ditampilkan lagi.`);
    }
    onClose();
  };

  const input = 'w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num';
  return (
    <Modal open={open} onClose={onClose} title={isNew ? `Buat Akun Login ${role === 'GURU' ? 'Guru' : 'Staf'}` : `Ubah Akun Login ${role === 'GURU' ? 'Guru' : 'Staf'}`} subtitle={entity.nama} maxWidthClass="max-w-md">
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold mb-1">Username *</label>
          <input type="text" required autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} className={input} />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">
            Kata Sandi {isNew ? '*' : <span className="font-normal text-slate-500">(kosongkan bila tidak diubah)</span>}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              required={isNew}
              autoComplete="off"
              placeholder={isNew ? '' : 'Tidak diubah'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={input}
            />
            <button
              type="button"
              onClick={() => setPassword(randomPassword())}
              className="shrink-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Acak
            </button>
          </div>
        </div>
        {!isNew && (
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Akun aktif (bisa login)
          </label>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium">
            Batal
          </button>
          <button type="submit" className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold">
            {isNew ? 'Buat Akun' : 'Simpan'}
          </button>
        </div>
      </form>
    </Modal>
  );
};
