# Backend Satap (PHP + MySQL/MariaDB)

Backend berupa API PHP (`api/`, PHP 8.1+, PDO) sehingga bisa berjalan di hosting PHP biasa (Hostinger shared) tanpa Node.js.
Frontend React (Vite) dibangun menjadi berkas statis. Database MySQL/MariaDB; skema dibuat otomatis.

## Menjalankan di komputer sendiri (MySQL DBngin port 9898)
Syarat: PHP 8.1+ (ekstensi `pdo_mysql`, `mbstring`; mis. Laravel Herd) dan Node 20+.
```bash
cp .env.example .env              # isi DB_USER / DB_PASSWORD (DB_PORT=9898 untuk DBngin)
npm install --legacy-peer-deps
npm run setup                     # buat DB `satap` + tabel + data demo bila masih kosong (tidak menimpa)
npm run dev:all                   # API PHP :3001 + frontend :3000
```
Login demo: `admin` / `admin123`. Penjelajah database (admin, read-only): `http://localhost:3000/admin/db`.

Perintah lain:
| Perintah | Fungsi |
|---|---|
| `npm run server` | hanya API (php -S :3001) |
| `npm run db:seed` | seed data (menimpa bila `FORCE=1`) |
| `CONFIRM=1 ADMIN_PASSWORD=... npm run db:secure` | ganti password admin, acak akun lain, hapus sesi |
| `npm run test:api` | uji integrasi API (butuh server jalan dengan DB demo bersih) |
| `npm run build:release` | paket siap unggah di `release/` |

## Struktur
- `api/index.php` — front controller; `api/lib/*.php` — Config, Db (skema), Store, Auth, Permissions, Importer, Viewer, Api (rute)
- `api/cli.php` — `migrate | seed | secure` (hanya terminal)
- `api/seed.json` — data awal, dihasilkan dari `src/data/seedData.ts` (`npm run build:seed`, tidak masuk Git)
- `deploy/htaccess`, `deploy/user.ini` — aturan Apache/LiteSpeed (SPA + routing API) dan batas unggah

## Keamanan
Password bcrypt; sesi acak di cookie httpOnly (Secure di HTTPS) dengan hash di tabel `sessions`; pembatas login 8 gagal/15 menit per IP+username (tabel `login_attempts`); header `X-Requested-With: satap` wajib pada request non-GET (CSRF); hak akses per peran di server (`Permissions.php`); semua query memakai prepared statement.

## API ringkas
- `POST /api/auth/login | logout`, `GET /api/auth/me`, `POST /api/auth/change-password`
- `GET /api/state` — snapshot data (tanpa password, data sensitif disaring per peran)
- `GET /api/c/:koleksi?periodId=`, `PUT /api/c/:koleksi/:id`, `DELETE /api/c/:koleksi/:id`
- `POST /api/batch` — banyak operasi sekaligus (atomik); dipakai sinkronisasi frontend (`src/services/sync.ts`)
- `PUT /api/settings/:key`, `GET/POST/PATCH/DELETE /api/users` (admin)
- `POST /api/files` (body = bytes, header `Content-Type` + `X-File-Name`), `GET/DELETE /api/files/:id`
- `GET /api/admin/export`, `POST /api/admin/import`
- `GET /admin/db`, `/api/admin/db/*` — penjelajah database read-only (admin)

## Deploy
CI/CD ke Hostinger: lihat [DEPLOY.md](DEPLOY.md).
