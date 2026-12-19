<?php
declare(strict_types=1);

namespace Satap;

/** Penjelajah database web (khusus ADMIN, READ-ONLY). Halaman: /admin/db */
final class Viewer
{
    private const HIDDEN = ['password_hash', 'token_hash'];
    private const BLOCKED = '/password_hash|token_hash|\bsessions\b|\blogin_attempts\b|\binto\s+(outfile|dumpfile|@)|\bsleep\s*\(|\bbenchmark\s*\(|\bload_file\s*\(|information_schema|mysql\.|performance_schema|\bsys\./i';
    private const MAX_ROWS = 500;

    private static function mask(array $rows): array
    {
        return array_map(function ($r) {
            foreach (self::HIDDEN as $c) {
                if (array_key_exists($c, $r)) {
                    $r[$c] = '••• (disembunyikan)';
                }
            }
            return $r;
        }, $rows);
    }

    /** @return list<string> */
    private static function tableNames(): array
    {
        $rows = Db::all('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name', [Db::cfg()['name']]);
        return array_values(array_map(fn($r) => (string)($r['name'] ?? $r['TABLE_NAME']), $rows));
    }

    /** Satu query di dalam transaksi READ ONLY: database menolak perubahan data apa pun. */
    private static function readOnly(string $sql): array
    {
        $pdo = Db::pdo();
        try {
            $pdo->exec('SET SESSION max_execution_time = 5000');
        } catch (\Throwable) {
            try {
                $pdo->exec('SET SESSION max_statement_time = 5');
            } catch (\Throwable) {
            }
        }
        $pdo->exec('START TRANSACTION READ ONLY');
        try {
            $st = $pdo->query($sql);
            return $st->fetchAll();
        } finally {
            try {
                $pdo->exec('ROLLBACK');
            } catch (\Throwable) {
            }
        }
    }

    public static function tables(): never
    {
        Auth::requireAdmin();
        $out = [];
        foreach (self::tableNames() as $name) {
            $r = self::readOnly('SELECT COUNT(*) AS c FROM `' . $name . '`');
            $out[] = ['name' => $name, 'rows' => (int)$r[0]['c']];
        }
        Http::ok($out);
    }

    public static function table(string $name): never
    {
        Auth::requireAdmin();
        if (!in_array($name, self::tableNames(), true)) {
            throw new HttpError(404, 'Tabel tidak ditemukan.');
        }
        $limit = (int)($_GET['limit'] ?? 50);
        $limit = max(1, min($limit > 0 ? $limit : 50, self::MAX_ROWS));
        $offset = max((int)($_GET['offset'] ?? 0), 0);
        $rows = self::readOnly("SELECT * FROM `$name` LIMIT $limit OFFSET $offset");
        $t = self::readOnly("SELECT COUNT(*) AS c FROM `$name`");
        Http::ok(['total' => (int)$t[0]['c'], 'limit' => $limit, 'offset' => $offset, 'rows' => self::mask($rows)]);
    }

    public static function query(): never
    {
        Auth::requireAdmin();
        $b = Http::body();
        $sql = trim((string)(is_object($b) ? ($b->sql ?? '') : ''));
        $sql = preg_replace('/;+\s*$/', '', $sql) ?? '';
        if (!preg_match('/^(select|with)\b/i', $sql) || str_contains($sql, ';')) {
            throw new HttpError(400, 'Hanya satu perintah SELECT yang diizinkan.');
        }
        if (preg_match(self::BLOCKED, $sql)) {
            throw new HttpError(400, 'Query memuat tabel/kolom/fungsi yang tidak diizinkan (hash password, sesi, information_schema, dll).');
        }
        try {
            $rows = self::readOnly($sql);
        } catch (\PDOException $e) {
            throw new HttpError(400, $e->getMessage());
        }
        Http::ok(['total' => count($rows), 'truncated' => count($rows) > self::MAX_ROWS, 'rows' => self::mask(array_slice($rows, 0, self::MAX_ROWS))]);
    }

    public static function page(): never
    {
        header('Content-Type: text/html; charset=utf-8');
        header("Content-Security-Policy: default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
        readfile(__DIR__ . '/viewer_page.html');
        exit;
    }
}
