<?php
declare(strict_types=1);

namespace Satap;

/** Autentikasi: password bcrypt, sesi di tabel `sessions`, token acak di cookie httpOnly. */
final class Auth
{
    public const COOKIE = 'satap_sid';
    private const TTL = 43200; // 12 jam
    // Hash bcrypt valid untuk menyamakan waktu respons saat username tidak ada
    private const DUMMY_HASH = '$2y$10$vu6LbkBhvNfW1Z2LkP7G7Owrb9ayzMk58GY.FhRzfhZdZFXdCPBXS';

    /** @var array<string,mixed>|null */
    private static ?array $current = null;
    private static bool $loaded = false;

    public static function sha(string $s): string
    {
        return hash('sha256', $s);
    }

    public static function hashPassword(string $p): string
    {
        return password_hash($p, PASSWORD_BCRYPT, ['cost' => 10]);
    }

    /** @param array<string,mixed> $r @return array<string,mixed> */
    public static function rowToUser(array $r): array
    {
        $u = [
            'id' => (string)$r['id'],
            'username' => (string)$r['username'],
            'role' => (string)$r['role'],
            'namaLengkap' => (string)$r['nama_lengkap'],
            'active' => (bool)$r['active'],
        ];
        if ($r['guru_id'] !== null) {
            $u['guruId'] = (string)$r['guru_id'];
        }
        if ($r['staf_id'] !== null) {
            $u['stafId'] = (string)$r['staf_id'];
        }
        $u['aksesSarpras'] = (bool)$r['akses_sarpras'];
        $u['aksesKeuangan'] = (bool)$r['akses_keuangan'];
        if ($r['tugas_tambahan'] !== null) {
            $u['tugasTambahan'] = (string)$r['tugas_tambahan'];
        }
        return $u;
    }

    /** @return array<string,mixed>|null */
    public static function verifyLogin(string $username, string $password): ?array
    {
        $row = Db::one('SELECT * FROM users WHERE username = ?', [$username]);
        $ok = password_verify($password, $row['password_hash'] ?? self::DUMMY_HASH);
        if (!$row || !$ok || !$row['active']) {
            return null;
        }
        return self::rowToUser($row);
    }

    private static function cookieOpts(int $expires): array
    {
        return ['expires' => $expires, 'path' => '/', 'secure' => Http::isHttps(), 'httponly' => true, 'samesite' => 'Lax'];
    }

    public static function createSession(string $userId): void
    {
        $token = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        Db::run('DELETE FROM sessions WHERE expires_at < ?', [time() * 1000]);
        Db::run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [
            self::sha($token), $userId, (time() + self::TTL) * 1000,
        ]);
        setcookie(self::COOKIE, $token, self::cookieOpts(time() + self::TTL));
    }

    public static function destroySession(): void
    {
        $t = $_COOKIE[self::COOKIE] ?? '';
        if ($t !== '') {
            Db::run('DELETE FROM sessions WHERE token_hash = ?', [self::sha($t)]);
        }
        setcookie(self::COOKIE, '', self::cookieOpts(time() - 3600));
        self::$current = null;
    }

    public static function destroyUserSessions(string $userId): void
    {
        Db::run('DELETE FROM sessions WHERE user_id = ?', [$userId]);
    }

    /** @return array<string,mixed>|null */
    public static function user(): ?array
    {
        if (self::$loaded) {
            return self::$current;
        }
        self::$loaded = true;
        $t = $_COOKIE[self::COOKIE] ?? '';
        if ($t === '' || !is_string($t)) {
            return null;
        }
        $row = Db::one(
            'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1',
            [self::sha($t), time() * 1000]
        );
        return self::$current = $row ? self::rowToUser($row) : null;
    }

    /** @return array<string,mixed> */
    public static function requireAuth(): array
    {
        $u = self::user();
        if (!$u) {
            throw new HttpError(401, 'Belum login.');
        }
        return $u;
    }

    /** @return array<string,mixed> */
    public static function requireAdmin(): array
    {
        $u = self::requireAuth();
        if ($u['role'] !== 'ADMIN') {
            throw new HttpError(403, 'Hanya admin yang boleh melakukan ini.');
        }
        return $u;
    }

    // Pembatas login: 8 gagal / 15 menit per IP+username, disimpan di DB
    private const MAX_FAIL = 8;
    private const WINDOW_MS = 900000;

    public static function rateKey(string $ip, string $username): string
    {
        return sha1($ip . '|' . mb_strtolower($username));
    }

    public static function loginAllowed(string $key): bool
    {
        $r = Db::one('SELECT n, reset_at FROM login_attempts WHERE k = ?', [$key]);
        if (!$r || (int)$r['reset_at'] < (int)(microtime(true) * 1000)) {
            return true;
        }
        return (int)$r['n'] < self::MAX_FAIL;
    }

    public static function recordFailure(string $key): void
    {
        $now = (int)(microtime(true) * 1000);
        Db::run('DELETE FROM login_attempts WHERE reset_at < ?', [$now]);
        Db::run(
            'INSERT INTO login_attempts (k, n, reset_at) VALUES (?, 1, ?)
             ON DUPLICATE KEY UPDATE n = n + 1',
            [$key, $now + self::WINDOW_MS]
        );
    }

    public static function clearFailures(string $key): void
    {
        Db::run('DELETE FROM login_attempts WHERE k = ?', [$key]);
    }
}
