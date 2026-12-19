<?php
declare(strict_types=1);

namespace Satap;

/** Skema database + pemasangan pertama otomatis. */
final class Setup
{
    public static function seedPath(): string
    {
        return Config::$appDir . '/api/seed.json';
    }

    public static function loadSeed(): object
    {
        $p = self::seedPath();
        if (!is_file($p)) {
            throw new \RuntimeException("seed.json tidak ditemukan di $p (jalankan: npm run build:seed).");
        }
        $d = Json::dec((string)file_get_contents($p));
        if (!is_object($d)) {
            throw new \RuntimeException('seed.json rusak.');
        }
        return $d;
    }

    /** Pastikan folder data ada & terlindungi dari akses web. */
    public static function ensureDirs(): void
    {
        $up = Config::uploadDir();
        if (!is_dir($up) && !@mkdir($up, 0755, true) && !is_dir($up)) {
            throw new \RuntimeException('Folder data tidak bisa dibuat: ' . $up . ' (atur DATA_DIR).');
        }
        $ht = Config::dataDir() . '/.htaccess';
        if (!is_file($ht)) {
            @file_put_contents($ht, "Require all denied\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n");
        }
    }

    /** Dipanggil di setiap request: murah (cek file penanda), migrasi hanya saat versi skema berubah. */
    public static function ensure(): void
    {
        self::ensureDirs();
        $marker = Config::dataDir() . '/.schema';
        $cur = is_file($marker) ? (int)trim((string)file_get_contents($marker)) : 0;
        if ($cur < Db::SCHEMA_VERSION) {
            Db::migrate();
            @file_put_contents($marker, (string)Db::SCHEMA_VERSION);
        }
        self::autoSeed();
    }

    /**
     * Pemasangan pertama tanpa SSH: AUTO_SEED=1 + ADMIN_PASSWORD (>=12 karakter) dan belum ada akun sama sekali.
     * Tidak pernah menimpa data yang ada.
     */
    public static function autoSeed(): void
    {
        if (Config::get('AUTO_SEED') !== '1') {
            return;
        }
        $c = (int)(Db::one('SELECT COUNT(*) AS c FROM users')['c'] ?? 0);
        if ($c > 0) {
            return;
        }
        $pw = Config::get('ADMIN_PASSWORD');
        if (strlen($pw) < 12) {
            error_log('AUTO_SEED=1 butuh ADMIN_PASSWORD minimal 12 karakter. Seed dilewati.');
            return;
        }
        $r = Importer::import(self::loadSeed(), false, $pw);
        error_log('AUTO_SEED: data awal dibuat. ' . Json::enc($r['counts']));
    }
}
