<?php
declare(strict_types=1);

namespace Satap;

/** Konfigurasi dari environment atau file .env (tidak pernah dari Git). */
final class Config
{
    public static string $appDir = '';
    /** @var array<string,string> */
    private static array $file = [];

    public static function load(string $appDir): void
    {
        self::$appDir = $appDir;
        $candidates = [];
        $explicit = getenv('SATAP_ENV_FILE');
        if ($explicit) {
            $candidates[] = $explicit;
        }
        $candidates[] = $appDir . '/.env';
        // Di hosting: .env boleh diletakkan SATU TINGKAT DI ATAS public_html (di luar jangkauan web)
        if (basename($appDir) === 'public_html') {
            $candidates[] = dirname($appDir) . '/.env';
        }
        foreach ($candidates as $f) {
            if (!is_file($f) || !is_readable($f)) {
                continue;
            }
            foreach (file($f, FILE_IGNORE_NEW_LINES) ?: [] as $line) {
                $line = trim($line);
                if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) {
                    continue;
                }
                [$k, $v] = explode('=', $line, 2);
                $k = trim($k);
                $v = trim($v);
                if (strlen($v) >= 2 && ($v[0] === '"' || $v[0] === "'") && substr($v, -1) === $v[0]) {
                    $v = substr($v, 1, -1);
                }
                if (!array_key_exists($k, self::$file)) {
                    self::$file[$k] = $v;
                }
            }
        }
    }

    public static function get(string $key, string $default = ''): string
    {
        $v = getenv($key);
        if ($v !== false) {
            return $v;
        }
        return self::$file[$key] ?? $default;
    }

    public static function dataDir(): string
    {
        $d = self::get('DATA_DIR', '');
        if ($d === '') {
            $d = self::$appDir . '/data';
        } elseif ($d[0] !== '/') {
            $d = self::$appDir . '/' . $d;
        }
        return rtrim($d, '/');
    }

    public static function uploadDir(): string
    {
        return self::dataDir() . '/uploads';
    }
}
