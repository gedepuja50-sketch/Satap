// Penyimpanan lokal browser kini hanya dipakai untuk preferensi tampilan (tema).
// Seluruh data sekolah, akun, dan sesi login disimpan di server (SQLite) — lihat services/api.ts.

import {SchoolDatabaseState} from '../types/school';

const THEME_KEY = 'smpn_besakih_theme_v1';

export function loadSavedTheme(): 'light' | 'dark' {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Abaikan error penyimpanan tema
  }
}

// Berkas backup JSON. Akun/password sengaja tidak diekspor; saat dipulihkan akun di server dipertahankan.
export const backupFormat = {
  exportBackupJson(state: SchoolDatabaseState): string {
    const {accounts: _accounts, ...data} = state;
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: 'Sistem Manajemen Sekolah SMPN Satu Atap Besakih',
        npsn: state.schoolProfile.npsn,
        data,
      },
      null,
      2
    );
  },

  parseBackupJson(raw: string): SchoolDatabaseState {
    const parsed = JSON.parse(raw);
    const candidate = parsed?.data ? parsed.data : parsed;
    if (!candidate || !candidate.schoolProfile || !Array.isArray(candidate.siswas)) {
      throw new Error('Format file backup JSON tidak valid atau tidak lengkap.');
    }
    return candidate as SchoolDatabaseState;
  },
};
