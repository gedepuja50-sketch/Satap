# Deploy Satap ke subdomain Hostinger (PHP, tanpa Node.js)

Alur: `git push` ke `main` → GitHub Actions: uji API (PHP+MySQL), typecheck, build → kirim ke Hostinger lewat SSH/rsync → cek `/api/health`.
Pull request hanya menjalankan uji dan build (tidak deploy).

Isi paket rilis (`npm run build:release`): frontend statis (`index.html`, `assets/`), backend `api/` (PHP), `.htaccess`, `.user.ini`.
Tidak ada proses yang harus di-restart: PHP membaca berkas baru pada request berikutnya.

## 1. Syarat di hPanel
- **Versi PHP 8.2** (atau 8.1+): hPanel → website → **PHP Configuration**. Pastikan ekstensi `pdo_mysql` dan `mbstring` aktif (biasanya sudah).
- **SSL** aktif untuk subdomain (cookie login bertanda Secure). hPanel → **Keamanan → SSL**.
- **Akses SSH** aktif (hPanel → **Tingkat lanjut → Akses SSH**). Catat host, port, username.
- Database MySQL (hPanel → **Database**): nama, user, password.

## 2. Berkas `.env` di server
Di hPanel → **File Manager**, buka `/home/u365639347/domains/satap.myd4s.online/` (satu tingkat DI ATAS `public_html`) dan buat berkas `.env`
(isinya sama dengan `.env.hostinger` di komputer Anda):
```
DB_HOST=localhost
DB_PORT=3306
DB_USER=u365639347_adm_satap
DB_PASSWORD=...password database...
DB_NAME=u365639347_satap
DATA_DIR=/home/u365639347/domains/satap.myd4s.online/satap-data
```
Di luar `public_html` berarti tidak bisa diunduh lewat web. `DATA_DIR` (berkas unggahan) juga di luar `public_html`; foldernya dibuat otomatis.
Deploy tidak pernah menimpa `.env` maupun `data/`.

## 3. Kunci SSH untuk GitHub Actions
```bash
ssh-keygen -t ed25519 -C "github-actions-satap" -f ~/.ssh/satap_deploy -N ""
cat ~/.ssh/satap_deploy.pub                       # tempel di hPanel → Akses SSH
ssh-keyscan -p PORT HOST                          # → secret SSH_KNOWN_HOSTS
ssh -i ~/.ssh/satap_deploy -p PORT USER@HOST "pwd && ls domains"
```

## 4. Secrets GitHub
Repo → **Settings → Environments → New environment** `production`:

| Tipe | Nama | Isi |
|---|---|---|
| Secret | `SSH_HOST`, `SSH_PORT`, `SSH_USER` | dari hPanel → Akses SSH |
| Secret | `SSH_PRIVATE_KEY` | isi `~/.ssh/satap_deploy` (privat) |
| Secret | `SSH_KNOWN_HOSTS` | keluaran `ssh-keyscan` |
| Secret | `DEPLOY_PATH` | **`/home/u365639347/domains/satap.myd4s.online/public_html`** |
| Variable | `APP_URL` | `https://satap.myd4s.online` |

`DEPLOY_PATH` harus `public_html` subdomain, bukan folder `nodejs`. Isinya akan disinkronkan penuh (`rsync --delete`), kecuali `.env`, `data/`, `.well-known/`, `cgi-bin/`.

## 5. Deploy pertama
1. Merge PR ke `main` (atau Actions → CI/CD → Run workflow).
2. Tunggu job **Deploy ke Hostinger** hijau, lalu buka `https://satap.myd4s.online/api/health` → `{"ok":true}`.
3. Database yang sudah berisi data (hasil impor `satap.sql`) masih memuat **akun demo** (`admin/admin123`, `guru1/guru123`, dst.).
   **Segera** amankan lewat SSH (di folder `public_html`):
   ```bash
   cd /home/u365639347/domains/satap.myd4s.online/public_html
   php -v    # harus 8.1+
   CONFIRM=1 ADMIN_PASSWORD='password-admin-baru-min-12-karakter' php api/cli.php secure
   ```
   Ini mengganti password `admin`, mengacak password semua akun lain, dan menghapus semua sesi.
   Jika `php -v` di SSH lebih rendah dari 8.1, cari versi lain: `ls /opt/alt/php*/usr/bin/php` lalu jalankan dengan jalur itu.
4. Login `admin` di `https://satap.myd4s.online`, lalu atur ulang password guru/staf di **Panel Admin → Akun**.

Database kosong (baru)? Isi `.env` dengan `AUTO_SEED=1` dan `ADMIN_PASSWORD=...` (min. 12 karakter): data awal + akun admin dibuat otomatis pada request pertama, lalu **hapus kedua baris itu**.

Tabel dibuat otomatis (termasuk tabel baru `login_attempts`); database dari versi Node sebelumnya kompatibel.

## 6. Operasional
- **Rollback:** Actions → CI/CD → Run workflow, pilih commit lama di "Use workflow from".
- **Backup:** aktifkan backup hPanel; unduh berkala dump database + folder `satap-data/`. Backup JSON dari Panel Admin → Backup juga bisa dipakai (tanpa akun).
- **Data asli sekolah:** di aplikasi lokal Panel Admin → Backup → unduh JSON; di produksi Panel Admin → Restore.
- **Penjelajah DB** `https://…/admin/db` hanya untuk admin (read-only). Matikan: `DISABLE_DB_VIEWER=1` di `.env`.
- **Log error PHP:** hPanel → **Website → Log error** (atau `error_log` di folder `api/`).
- **Batas unggah** 50 MB per berkas; `.user.ini` menaikkan `post_max_size` ke 64M. Jika unggahan besar ditolak, cek di hPanel → PHP Configuration bahwa `post_max_size`/`upload_max_filesize` ≥ 64M.
- **Ganti password database:** hPanel → Database, lalu perbarui `DB_PASSWORD` di `.env` server (tanpa deploy ulang).

## Troubleshooting
| Gejala | Penyebab umum |
|---|---|
| Langkah SSH/rsync gagal | `SSH_KNOWN_HOSTS`/port salah, kunci publik belum ditambahkan di hPanel, `DEPLOY_PATH` tidak ada |
| `/api/health` 404 atau halaman React muncul | `.htaccess` tidak terkirim/tidak aktif (rsync tanpa berkas tersembunyi) atau server bukan Apache/LiteSpeed |
| `/api/health` 500 | PHP < 8.1, ekstensi `pdo_mysql` mati, atau `.env` salah (lihat log error) |
| "Access denied" ke MySQL | `DB_USER`/`DB_PASSWORD`/`DB_NAME` di `.env` server tidak cocok dengan hPanel |
| Login berhasil lalu langsung keluar | diakses lewat HTTP, bukan HTTPS |
| Unggahan gagal 413 | `post_max_size` hosting < 64M |
