// Halaman Login Sistem Manajemen Sekolah SMPN Satu Atap Besakih
// Autentikasi dilakukan di server; halaman ini tidak menampilkan data akun atau kredensial apa pun.

import React, {useState} from 'react';
import {Eye, EyeOff, LogIn, Moon, StickyNote, Sun} from 'lucide-react';
import {useSchool} from '../context/SchoolContext';
import {SCHOOL_BANNER_IMAGE} from '../data/images';
import {formatTanggalId} from '../utils/gradeUtils';

export const LoginPage: React.FC = () => {
  const {state, activePeriod, login, theme, toggleTheme} = useSchool();
  const {schoolProfile, loginConfig} = state;

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Mohon isi username dan kata sandi.');
      return;
    }
    setSubmitting(true);
    const res = await login(username, password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.message || 'Gagal masuk.');
      setPassword('');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Bar Atas Sederhana */}
      <header className="w-full px-4 sm:px-8 py-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={schoolProfile.logoDataUrl}
            alt={`Logo ${schoolProfile.nama}`}
            className="w-10 h-10 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-slate-100 truncate">
              {schoolProfile.nama}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              NPSN {schoolProfile.npsn} · Kec. Rendang, Kab. Karangasem, Bali
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            aria-label="Ubah mode tampilan"
          >
            {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-amber-400" />}
            <span className="hidden sm:inline">{theme === 'light' ? 'Mode Gelap' : 'Mode Terang'}</span>
          </button>
        </div>
      </header>

      {/* Konten Utama Login 2 Kolom */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-7 flex flex-col gap-6">
          <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 min-h-[220px] sm:min-h-[250px] flex items-end">
            <img
              src={SCHOOL_BANNER_IMAGE}
              alt="Lingkungan SMPN Satu Atap Besakih"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent" />
            <div className="relative p-6 sm:p-8 text-white max-w-2xl">
              <p className="text-xs font-medium text-amber-300 tracking-wide">
                {loginConfig.bannerTagline} · {activePeriod.label}
              </p>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-display font-bold leading-tight text-balance">
                {loginConfig.bannerHeadline || schoolProfile.nama}
              </h2>
              <p className="mt-2 text-sm text-slate-200 leading-relaxed">
                {loginConfig.bannerSubtext}
              </p>
            </div>
          </div>


          {/* Catatan & Informasi Sekolah pada Halaman Login (Dikelola Admin) */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <StickyNote className="w-4 h-4 text-amber-500 shrink-0" />
                <h3 className="text-sm sm:text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                  Catatan &amp; Informasi Sekolah ({loginConfig.notes.length})
                </h3>
              </div>
            </div>

            {loginConfig.notes.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada catatan khusus yang ditambahkan Admin di halaman login.
              </p>
            ) : (
              <div className="space-y-2.5">
                {loginConfig.notes.map((note) => (
                  <div
                    key={note.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center gap-2 text-[11px]">
                      <span
                        className={`font-semibold ${
                          note.kategori === 'Penting'
                            ? 'text-red-600 dark:text-red-400'
                            : note.kategori === 'Jadwal'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {note.kategori}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-slate-500">{formatTanggalId(note.tanggal)}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                      {note.judul}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {note.isi}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Kolom Kanan: Formulir Masuk */}
        <section className="lg:col-span-5 flex flex-col justify-center lg:sticky lg:top-8">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
            <div className="flex items-center gap-3.5 mb-6">
              <img
                src={schoolProfile.logoDataUrl}
                alt="Logo Sekolah"
                className="w-14 h-14 rounded-2xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shrink-0"
              />
              <div>
                <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
                  {loginConfig.formTitle}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {loginConfig.formSubtitle}
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-username"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Username
                </label>
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    autoComplete="current-password"
                    className="w-full px-3.5 py-2.5 pr-11 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600/30 focus:border-teal-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg"
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors shadow-sm cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                {submitting ? 'Memeriksa...' : 'Masuk Sekarang'}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
              {loginConfig.footerNote && <p>{loginConfig.footerNote}</p>}
            </div>
          </div>
        </section>
      </main>

    </div>
  );
};
