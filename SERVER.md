# Backend Satap (Express + MySQL)

Database: **MySQL** (mysql2). Konfigurasi di file `.env` (salin dari `.env.example`, file ini tidak masuk Git).
Berkas unggahan (foto/PDF/video) disimpan di folder `data/uploads/`; metadatanya ada di tabel `files`.

## Menjalankan (lokal, MySQL DBngin di port 9898)
```bash
cp .env.example .env            # lalu isi DB_USER / DB_PASSWORD (DB_PORT=9898 untuk DBngin)
npm install --legacy-peer-deps
npm run setup                   # membuat database `satap` + tabel + data demo bila masih kosong (tidak menimpa)
npm run dev:all                 # API :3001 + frontend :3000
```
Login demo: `admin` / `admin123`. Penjelajah database (admin, read-only): `http://localhost:3000/admin/db`.

Tabel juga bisa dilihat langsung di TablePlus/phpMyAdmin pada database `satap`.

### Pindah dari SQLite lama
Jika sebelumnya sudah ada `data/satap.db` (versi SQLite): `npm run db:from-sqlite` memindahkan semua data & akun ke MySQL.

### Produksi
`npm run build && NODE_ENV=production npm run start` (satu proses melayani `dist/` + `/api`; taruh di belakang Nginx/Caddy HTTPS).
Isi `.env` dengan kredensial MySQL hosting. Seed tanpa demo: `ADMIN_PASSWORD=... npm run db:seed` (tanpa `SEED_DEMO=1`).
Catatan: `max_allowed_packet` MySQL sebaiknya >= 64M (backup/restore berisi foto base64 bisa besar).

## API ringkas
- `POST /api/auth/login | logout`, `GET /api/auth/me`, `POST /api/auth/change-password`
- `GET /api/state` — snapshot data (tanpa akun/password, data sensitif disaring per peran)
- `GET /api/c/:koleksi?periodId=`, `PUT /api/c/:koleksi/:id` (upsert), `DELETE /api/c/:koleksi/:id`
  koleksi: periods, gurus, stafs, siswas, nilaiRecords, studentRaporExtras, adminGuruEntries, guruCertificates, buildings, assets, prestasis, announcements, financePeriods, financeWorksheets, activityLogs
- `PUT /api/settings/:key` (schoolProfile, loginConfig, gradeSettings, kepalaSekolah, subjects, ...)
- `GET/POST/PATCH/DELETE /api/users` (admin)
- `POST /api/files` (body = bytes, header `Content-Type` + `X-File-Name`), `GET/DELETE /api/files/:id`
- `GET /api/admin/export`, `POST /api/admin/import` (terima backup JSON lama)
- Semua request non-GET wajib header `X-Requested-With: satap`.

## Frontend
Frontend memuat data lewat `/api/state` dan menyimpan perubahan otomatis dengan `services/sync.ts` (diff snapshot -> `POST /api/batch`).
localStorage/IndexedDB tidak lagi dipakai untuk data (hanya tema). Berkas dan foto besar diunggah ke `/api/files`.
Pindah dari versi lama: unduh backup JSON dari aplikasi lama (Panel Admin), lalu Restore di versi baru (akun beserta password di-hash saat impor).

## Deploy
CI/CD ke Hostinger: lihat [DEPLOY.md](DEPLOY.md). Paket rilis: `npm run build:release` (hasil di `release/`).
