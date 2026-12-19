<?php
declare(strict_types=1);
// Perintah administrasi (hanya lewat terminal/SSH):
//   php api/cli.php migrate
//   php api/cli.php seed        (IF_EMPTY=1 | FORCE=1 | SEED_DEMO=1 | ADMIN_PASSWORD=...)
//   CONFIRM=1 ADMIN_PASSWORD='...' php api/cli.php secure

namespace Satap;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
error_reporting(E_ALL);
ini_set('display_errors', '1');
spl_autoload_register(function (string $cls): void {
    if (str_starts_with($cls, 'Satap\\')) {
        $f = __DIR__ . '/lib/' . substr($cls, 6) . '.php';
        if (is_file($f)) {
            require $f;
        }
    }
});
require_once __DIR__ . '/lib/Json.php';
require_once __DIR__ . '/lib/Http.php';
Config::load(dirname(__DIR__));

function fail(string $m): never
{
    fwrite(STDERR, $m . "\n");
    exit(1);
}

$cmd = $argv[1] ?? '';
try {
    switch ($cmd) {
        case 'migrate':
            Setup::ensureDirs();
            Db::migrate();
            @file_put_contents(Config::dataDir() . '/.schema', (string)Db::SCHEMA_VERSION);
            echo "Skema database siap.\n";
            break;

        case 'seed':
            Setup::ensureDirs();
            Db::migrate();
            @file_put_contents(Config::dataDir() . '/.schema', (string)Db::SCHEMA_VERSION);
            $existing = (int)(Db::one('SELECT COUNT(*) AS c FROM users')['c'] ?? 0);
            if ($existing > 0 && Config::get('IF_EMPTY') === '1') {
                echo "Database sudah berisi data, seed dilewati.\n";
                break;
            }
            if ($existing > 0 && Config::get('FORCE') !== '1') {
                fail('Database sudah berisi data. Jalankan ulang dengan FORCE=1 untuk menimpa.');
            }
            $demo = Config::get('SEED_DEMO') === '1';
            $adminPw = Config::get('ADMIN_PASSWORD') ?: null;
            $r = Importer::import(Setup::loadSeed(), $demo, $adminPw);
            echo 'Seed selesai: ' . Json::enc($r['counts']) . "\n";
            if ($demo) {
                echo "MODE DEMO: password bawaan seed (admin/admin123, dst.) dipakai. Jangan dipakai di produksi.\n";
            } elseif ($r['adminPasswordGenerated']) {
                echo 'Password admin (simpan sekarang, tidak ditampilkan lagi): ' . $r['adminPasswordGenerated'] . "\n";
            } else {
                echo "Password admin diambil dari ADMIN_PASSWORD.\n";
            }
            break;

        case 'secure':
            // Ganti password admin, acak password semua akun lain, hapus semua sesi
            if (Config::get('CONFIRM') !== '1') {
                fail('Tambahkan CONFIRM=1 untuk melanjutkan (perintah ini mengubah password SEMUA akun).');
            }
            $pw = Config::get('ADMIN_PASSWORD');
            if (strlen($pw) < 12) {
                fail('ADMIN_PASSWORD wajib minimal 12 karakter.');
            }
            $adminUser = Config::get('ADMIN_USERNAME', 'admin');
            Setup::ensureDirs();
            Db::migrate();
            $users = Db::all('SELECT id, username FROM users');
            $admin = null;
            foreach ($users as $u) {
                if (mb_strtolower((string)$u['username']) === mb_strtolower($adminUser)) {
                    $admin = $u;
                }
            }
            if (!$admin) {
                fail("Akun \"$adminUser\" tidak ditemukan. Akun yang ada: " . implode(', ', array_column($users, 'username')));
            }
            foreach ($users as $u) {
                $plain = $u['id'] === $admin['id'] ? $pw : rtrim(strtr(base64_encode(random_bytes(18)), '+/', '-_'), '=');
                Db::run('UPDATE users SET password_hash = ? WHERE id = ?', [Auth::hashPassword($plain), $u['id']]);
            }
            Db::run('DELETE FROM sessions');
            echo "Selesai: password \"{$admin['username']}\" diganti; " . (count($users) - 1) . " akun lain diacak; semua sesi dihapus.\n";
            echo "Atur ulang password akun guru/staf lewat Panel Admin > Akun.\n";
            break;

        default:
            fail("Perintah: migrate | seed | secure");
    }
} catch (\Throwable $e) {
    fail('Gagal: ' . $e->getMessage());
}
