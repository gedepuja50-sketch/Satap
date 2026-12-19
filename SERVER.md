# Backend Satap (Express + SQLite)

Database: file `data/satap.db` (modul bawaan `node:sqlite`, butuh Node ≥ 22.5). Upload: `data/uploads/`. Folder `data/` di-gitignore.

## Menjalankan (lokal)
```bash
npm install --legacy-peer-deps
SEED_DEMO=1 npm run db:seed     # data contoh + password demo (admin/admin123). Tanpa SEED_DEMO: password admin diacak & dicetak sekali
npm run server                  # API di :3001
npm run dev                     # frontend di :3000 (proxy /api -> :3001)
```
Produksi: `npm run build && ADMIN_PASSWORD=... npm run start` (satu proses melayani `dist/` + `/api`; taruh di belakang Nginx/Caddy HTTPS).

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
