# Deploy Satap ke subdomain Hostinger (CI/CD GitHub Actions)

Alur: `git push` ke `main` → GitHub Actions menjalankan typecheck + build → mengirim paket `release/` ke Hostinger lewat SSH/rsync → restart aplikasi → cek `/api/health`.
Pull request hanya menjalankan typecheck + build (tidak deploy).

Paket rilis (`npm run build:release`) berisi `dist/` (frontend) dan `server.mjs` (server **sudah ter-bundle beserta dependensinya**), jadi di hosting **tidak perlu `npm install`**.

## 0. Syarat paket Hostinger
Aplikasi ini punya backend Node.js (Express) + MySQL. Cek di hPanel Anda:
- **Shared/Business/Cloud:** harus ada menu **Websites → Add website → Node.js Apps** (atau "Node.js") dan akses **SSH**. Kalau menu Node.js tidak ada di paket Anda, paket itu tidak bisa menjalankan aplikasi ini.
- **VPS:** selalu bisa (lihat bagian "Alternatif VPS" di bawah).
- MySQL tersedia di semua paket (hPanel → Databases).

## 1. Subdomain & SSL
hPanel → **Domains → Subdomains** → buat, misalnya `sim.domainanda.com`. Aktifkan SSL (gratis). Cookie login ditandai `secure`, jadi aplikasi **wajib diakses lewat HTTPS**.

## 2. Database MySQL
hPanel → **Databases → Management** → buat database + user. Catat nama database, user, password (Hostinger biasanya memberi awalan seperti `u123456789_`). Host: `localhost`, port `3306`.
Tabel dibuat otomatis saat aplikasi pertama kali berjalan.

## 3. Aplikasi Node.js di hPanel
Buat Node.js app untuk subdomain tadi:
- Versi Node: **22** (minimal 20)
- Application root: folder tujuan deploy, mis. `domains/sim.domainanda.com/nodejs` (ini nilai `DEPLOY_PATH`)
- Startup file: **`server.mjs`**
- Environment variables:

| Variabel | Nilai |
|---|---|
| `NODE_ENV` | `production` |
| `DB_HOST` | `localhost` |
| `DB_PORT` | `3306` |
| `DB_USER` / `DB_PASSWORD` / `DB_NAME` | dari langkah 2 |
| `DATA_DIR` | folder **di luar** application root untuk berkas unggahan, mis. `/home/u123456789/satap-data` (buat foldernya) |
| `AUTO_SEED` | `1` (hanya untuk start pertama) |
| `ADMIN_PASSWORD` | password admin awal, **minimal 12 karakter** (hapus variabel ini setelah login pertama) |

Catatan: `DATA_DIR` di luar folder aplikasi supaya berkas unggahan tidak tertimpa saat deploy.

### Jika database sudah berisi data (mis. impor `satap.sql` lewat phpMyAdmin)
Data hasil ekspor dari lokal masih membawa **akun demo dengan password yang diketahui publik** (`admin/admin123`, `guru1/guru123`, dst.). Sebelum aplikasi dibuka ke internet, jalankan sekali di server (SSH, di folder aplikasi setelah deploy pertama):
```bash
CONFIRM=1 ADMIN_PASSWORD='password-admin-baru-min-12-karakter' node secure.mjs
```
Ini mengganti password `admin`, mengacak password semua akun lain, dan menghapus semua sesi. Setelah itu atur password guru/staf dari Panel Admin → Akun. `AUTO_SEED` tidak perlu diaktifkan karena tabel sudah berisi akun.
Variabel `DB_*` dibaca dari Environment Variables hPanel (atau file `.env` di application root yang tidak ikut Git).

## 4. Kunci SSH untuk GitHub Actions
Di komputer Anda:
```bash
ssh-keygen -t ed25519 -C "github-actions-satap" -f ~/.ssh/satap_deploy -N ""
```
- Tambahkan isi `~/.ssh/satap_deploy.pub` di hPanel → **Advanced → SSH Access** (SSH keys).
- Ambil sidik jari server (isi `SSH_KNOWN_HOSTS`): `ssh-keyscan -p <PORT_SSH> <HOST_SSH>` (port & host ada di halaman SSH Access hPanel; di Hostinger shared biasanya port `65002`).

## 5. Secrets di GitHub
Repo → **Settings → Environments → New environment** bernama `production`, lalu isi:

| Tipe | Nama | Isi |
|---|---|---|
| Secret | `SSH_HOST` | host SSH Hostinger |
| Secret | `SSH_PORT` | port SSH (mis. `65002`) |
| Secret | `SSH_USER` | user SSH |
| Secret | `SSH_PRIVATE_KEY` | isi file `~/.ssh/satap_deploy` (privat) |
| Secret | `SSH_KNOWN_HOSTS` | keluaran `ssh-keyscan` |
| Secret | `DEPLOY_PATH` | application root dari langkah 3 |
| Variable | `APP_URL` | `https://sim.domainanda.com` |

Opsional: aktifkan **Required reviewers** pada environment `production` bila ingin persetujuan manual sebelum deploy.

## 6. Deploy pertama
1. Merge branch kerja ke `main` (atau jalankan workflow manual: Actions → CI/CD → Run workflow).
2. Tunggu job **Deploy ke Hostinger** hijau.
3. Buka `https://sim.domainanda.com` → login `admin` dengan `ADMIN_PASSWORD`.
4. **Hapus** `ADMIN_PASSWORD` (dan `AUTO_SEED`) dari environment variables hPanel, lalu restart app.
5. Ganti password semua akun dari Panel Admin. Akun lain dibuat dengan password acak: atur ulang lewat Panel Admin → Akun.

Data awal dari AUTO_SEED adalah **data contoh**. Untuk memasukkan data asli: di aplikasi lokal buka Panel Admin → Backup → unduh JSON, lalu di produksi Panel Admin → Restore. (Backup tidak memuat akun; akun produksi tetap.)

## 7. Operasional
- **Rollback:** Actions → CI/CD → Run workflow, pilih commit/tag lama di "Use workflow from".
- **Backup:** aktifkan backup otomatis hPanel, dan unduh berkala dump MySQL + folder `DATA_DIR`. Backup JSON dari Panel Admin juga bisa dipakai.
- **Penjelajah DB** `https://…/admin/db` hanya bisa dibaca admin (read-only). Matikan dengan env `DISABLE_DB_VIEWER=1`.
- **Log:** lihat di hPanel (Node.js app → logs) atau `stderr.log` di application root.
- **Batas upload:** 50 MB per berkas. Bila ditolak proxy, naikkan batas upload di hosting.
- Rate limit login (8 gagal / 15 menit per IP+username) disimpan di memori: ikut reset saat restart.

## Alternatif VPS (Hostinger VPS)
Tanpa hPanel Node.js: pasang Node 22, `pm2`, dan Nginx.
```bash
# di VPS, sekali saja
npm i -g pm2
mkdir -p /var/www/satap && cd /var/www/satap
# isi /var/www/satap/.env dengan variabel dari tabel di atas (PORT=3001)
pm2 start server.mjs --name satap && pm2 save && pm2 startup
```
Nginx (`/etc/nginx/sites-available/satap`), lalu `certbot --nginx -d sim.domainanda.com`:
```nginx
server {
  server_name sim.domainanda.com;
  client_max_body_size 60m;
  location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```
Workflow yang sama bisa dipakai (rsync ke `/var/www/satap`, lalu `pm2 restart satap`).

## Uji rilis di komputer sendiri
```bash
npm run build:release
cd release && NODE_ENV=production PORT=3111 DB_PORT=9898 DB_USER=root DB_NAME=satap_uji node server.mjs
```
