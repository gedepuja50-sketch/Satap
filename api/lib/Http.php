<?php
declare(strict_types=1);

namespace Satap;

final class HttpError extends \Exception
{
    public function __construct(public int $status, string $message)
    {
        parent::__construct($message);
    }
}

final class Http
{
    public static function send(int $status, string $json): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        echo $json;
        exit;
    }

    public static function ok(mixed $data, int $status = 200): never
    {
        self::send($status, Json::enc($data));
    }

    public static function header(string $name): ?string
    {
        $k = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        return isset($_SERVER[$k]) ? (string)$_SERVER[$k] : null;
    }

    public static function isHttps(): bool
    {
        $h = $_SERVER['HTTPS'] ?? '';
        if ($h !== '' && strtolower((string)$h) !== 'off') {
            return true;
        }
        return strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https'
            || (int)($_SERVER['SERVER_PORT'] ?? 0) === 443;
    }

    public static function ip(): string
    {
        if (Config::get('TRUST_PROXY') === '1') {
            $xff = self::header('X-Forwarded-For');
            if ($xff) {
                return trim(explode(',', $xff)[0]);
            }
        }
        return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    }

    private static ?string $raw = null;

    public static function rawBody(): string
    {
        return self::$raw ??= (string)file_get_contents('php://input');
    }

    /** Body JSON sebagai objek/array (stdClass untuk objek); null bila kosong. */
    public static function body(): mixed
    {
        $raw = self::rawBody();
        if (trim($raw) === '') {
            return null;
        }
        $d = json_decode($raw, false, 512);
        if (json_last_error() !== JSON_ERROR_NONE) {
            throw new HttpError(400, 'JSON tidak valid.');
        }
        return $d;
    }

    public static function uuid(): string
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
        $h = bin2hex($b);
        return sprintf('%s-%s-%s-%s-%s', substr($h, 0, 8), substr($h, 8, 4), substr($h, 12, 4), substr($h, 16, 4), substr($h, 20));
    }

    public static function nowIso(): string
    {
        return (new \DateTimeImmutable('now', new \DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z');
    }
}
