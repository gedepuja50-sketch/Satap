<?php
declare(strict_types=1);

namespace Satap;

/** Potongan JSON mentah yang disisipkan apa adanya (tanpa decode/encode ulang). */
final class Raw
{
    public function __construct(public string $json)
    {
    }
}

final class Json
{
    public const ENC = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE;

    public static function enc(mixed $v): string
    {
        $s = json_encode($v, self::ENC);
        if ($s === false) {
            throw new \RuntimeException('json_encode gagal: ' . json_last_error_msg());
        }
        return $s;
    }

    /** Decode ke objek (stdClass) agar {} dan [] tetap dibedakan saat di-encode ulang. */
    public static function dec(string $s): mixed
    {
        return json_decode($s, false, 512);
    }

    /** @param array<string,mixed> $kv nilai boleh berupa Raw */
    public static function obj(array $kv): string
    {
        $parts = [];
        foreach ($kv as $k => $v) {
            $parts[] = self::enc((string)$k) . ':' . ($v instanceof Raw ? $v->json : self::enc($v));
        }
        return '{' . implode(',', $parts) . '}';
    }
}
