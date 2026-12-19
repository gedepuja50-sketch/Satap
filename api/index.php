<?php
declare(strict_types=1);
// Front controller API Satap (PHP 8.1+ & MySQL/MariaDB). Semua /api/* dan /admin/db diarahkan ke sini oleh .htaccess.

namespace Satap;

error_reporting(E_ALL);
ini_set('display_errors', '0');
ini_set('log_errors', '1');

spl_autoload_register(function (string $cls): void {
    if (str_starts_with($cls, 'Satap\\')) {
        $f = __DIR__ . '/lib/' . substr($cls, 6) . '.php';
        if (is_file($f)) {
            require $f;
        }
    }
});
// File yang memuat beberapa kelas
require_once __DIR__ . '/lib/Json.php';
require_once __DIR__ . '/lib/Http.php';

Config::load(dirname(__DIR__));

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store');

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
$path = rawurldecode((string)parse_url((string)($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH));
$path = rtrim($path, '/') ?: '/';

try {
    Setup::ensure();
    Api::handle($method === 'HEAD' ? 'GET' : $method, $path);
} catch (HttpError $e) {
    Http::send($e->status, Json::enc(['error' => $e->getMessage()]));
} catch (\PDOException $e) {
    if ((int)($e->errorInfo[1] ?? 0) === 1062) {
        Http::send(409, Json::enc(['error' => 'Data sudah ada (duplikat), misalnya username sudah dipakai.']));
    }
    error_log('[satap] DB: ' . $e->getMessage());
    Http::send(500, Json::enc(['error' => 'Terjadi kesalahan server.']));
} catch (\Throwable $e) {
    error_log('[satap] ' . $e::class . ': ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    Http::send(500, Json::enc(['error' => 'Terjadi kesalahan server.']));
}
