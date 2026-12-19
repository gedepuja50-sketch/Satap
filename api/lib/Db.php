<?php
declare(strict_types=1);

namespace Satap;

use PDO;

final class Db
{
    public const SCHEMA_VERSION = 2;
    private static ?PDO $pdo = null;

    /** @return array{host:string,port:int,user:string,pass:string,name:string} */
    public static function cfg(): array
    {
        return [
            'host' => Config::get('DB_HOST', '127.0.0.1'),
            'port' => (int)Config::get('DB_PORT', '3306'),
            'user' => Config::get('DB_USER', 'root'),
            'pass' => Config::get('DB_PASSWORD', ''),
            'name' => Config::get('DB_NAME', 'satap'),
        ];
    }

    private static function open(array $c, bool $withDb): PDO
    {
        $dsn = "mysql:host={$c['host']};port={$c['port']};charset=utf8mb4" . ($withDb ? ";dbname={$c['name']}" : '');
        $opts = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => false,
        ];
        if (defined('PDO::MYSQL_ATTR_MULTI_STATEMENTS')) {
            $opts[PDO::MYSQL_ATTR_MULTI_STATEMENTS] = false;
        }
        return new PDO($dsn, $c['user'], $c['pass'], $opts);
    }

    public static function pdo(): PDO
    {
        if (self::$pdo) {
            return self::$pdo;
        }
        $c = self::cfg();
        try {
            self::$pdo = self::open($c, true);
        } catch (\PDOException $e) {
            // 1049 = database belum ada. Coba buat (butuh hak CREATE); di hosting, database dibuat lewat hPanel.
            if ((int)$e->getCode() !== 1049) {
                throw $e;
            }
            $tmp = self::open($c, false);
            $tmp->exec('CREATE DATABASE IF NOT EXISTS `' . str_replace('`', '', $c['name']) . '` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci');
            self::$pdo = self::open($c, true);
        }
        return self::$pdo;
    }

    /** @return list<array<string,mixed>> */
    public static function all(string $sql, array $p = []): array
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($p);
        return $st->fetchAll();
    }

    /** @return array<string,mixed>|null */
    public static function one(string $sql, array $p = []): ?array
    {
        return self::all($sql, $p)[0] ?? null;
    }

    public static function run(string $sql, array $p = []): int
    {
        $st = self::pdo()->prepare($sql);
        $st->execute($p);
        return $st->rowCount();
    }

    public static function tx(callable $fn): mixed
    {
        $pdo = self::pdo();
        $pdo->beginTransaction();
        try {
            $r = $fn();
            $pdo->commit();
            return $r;
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public static function close(): void
    {
        self::$pdo = null;
    }

    public static function migrate(): void
    {
        $pdo = self::pdo();
        $opts = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci';
        $id = 'VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin';
        $pdo->exec("CREATE TABLE IF NOT EXISTS users (
            id $id NOT NULL PRIMARY KEY,
            username VARCHAR(100) NOT NULL,
            password_hash VARCHAR(100) NOT NULL,
            role ENUM('ADMIN','GURU','STAF') NOT NULL,
            nama_lengkap VARCHAR(255) NOT NULL,
            active TINYINT(1) NOT NULL DEFAULT 1,
            guru_id VARCHAR(100) NULL,
            staf_id VARCHAR(100) NULL,
            akses_sarpras TINYINT(1) NOT NULL DEFAULT 0,
            akses_keuangan TINYINT(1) NOT NULL DEFAULT 0,
            tugas_tambahan TEXT NULL,
            seq BIGINT NOT NULL AUTO_INCREMENT,
            UNIQUE KEY uq_users_username (username),
            UNIQUE KEY uq_users_seq (seq)
        ) $opts");
        $pdo->exec("CREATE TABLE IF NOT EXISTS sessions (
            token_hash CHAR(64) NOT NULL PRIMARY KEY,
            user_id $id NOT NULL,
            expires_at BIGINT NOT NULL,
            KEY idx_sessions_exp (expires_at),
            CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) $opts");
        $pdo->exec("CREATE TABLE IF NOT EXISTS settings (
            k VARCHAR(64) NOT NULL PRIMARY KEY,
            v LONGTEXT NOT NULL
        ) $opts");
        $pdo->exec("CREATE TABLE IF NOT EXISTS files (
            id $id NOT NULL PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            mime_type VARCHAR(150) NOT NULL,
            size BIGINT NOT NULL,
            path VARCHAR(255) NOT NULL,
            uploaded_by VARCHAR(100) NULL,
            created_at VARCHAR(40) NOT NULL
        ) $opts");
        // Pembatas percobaan login (PHP tidak punya memori antar-request)
        $pdo->exec("CREATE TABLE IF NOT EXISTS login_attempts (
            k CHAR(40) NOT NULL PRIMARY KEY,
            n INT NOT NULL,
            reset_at BIGINT NOT NULL
        ) $opts");
        foreach (Store::COLLECTIONS as $table) {
            $pdo->exec("CREATE TABLE IF NOT EXISTS `$table` (
                id $id NOT NULL PRIMARY KEY,
                period_id VARCHAR(100) NULL,
                data LONGTEXT NOT NULL,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                seq BIGINT NOT NULL AUTO_INCREMENT,
                UNIQUE KEY uq_{$table}_seq (seq),
                KEY idx_{$table}_period (period_id)
            ) $opts");
        }
    }
}
