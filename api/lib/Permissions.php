<?php
declare(strict_types=1);

namespace Satap;

/** Aturan akses per koleksi berdasarkan peran (record berupa stdClass). */
final class Permissions
{
    private const SENSITIVE_GURU = ['nik', 'npwp', 'noRekening', 'kontakDarurat'];

    public static function canRead(array $user, string $name): bool
    {
        if ($user['role'] === 'ADMIN') {
            return true;
        }
        if ($name === 'activityLogs') {
            return false;
        }
        if ($name === 'financePeriods' || $name === 'financeWorksheets') {
            return (bool)$user['aksesKeuangan'];
        }
        return true;
    }

    /** JSON array mentah isi koleksi yang boleh dilihat user (data sensitif disaring). */
    public static function readJson(array $user, string $name, ?string $periodId = null): string
    {
        if (!self::canRead($user, $name)) {
            return '[]';
        }
        $isAdmin = $user['role'] === 'ADMIN';
        $needsFilter = !$isAdmin && in_array($name, ['gurus', 'guruCertificates', 'adminGuruEntries'], true);
        if (!$needsFilter) {
            return Store::listRawJson($name, $periodId);
        }
        $rows = array_map([Json::class, 'dec'], Store::listRaw($name, $periodId));
        if ($name === 'gurus') {
            $rows = array_map(function ($g) use ($user) {
                if (($g->id ?? null) === ($user['guruId'] ?? null)) {
                    return $g;
                }
                foreach (self::SENSITIVE_GURU as $f) {
                    unset($g->$f);
                }
                return $g;
            }, $rows);
        } else {
            $rows = $user['role'] === 'GURU'
                ? array_values(array_filter($rows, fn($r) => (($r->userId ?? null) === $user['id'])
                    || (($r->guruId ?? null) !== null && ($r->guruId ?? null) === ($user['guruId'] ?? null))))
                : [];
        }
        return Json::enc(array_values($rows));
    }

    private static function owns(array $user, object $r): bool
    {
        return (!empty($r->userId) && $r->userId === $user['id'])
            || (!empty($r->guruId) && $r->guruId === ($user['guruId'] ?? null));
    }

    /** existing = data lama (null bila baru); incoming = data kiriman (null bila hapus) */
    public static function canWrite(array $user, string $name, ?object $existing, ?object $incoming): bool
    {
        if ($user['role'] === 'ADMIN') {
            return true;
        }
        $target = $existing ?? $incoming ?? new \stdClass();
        $role = $user['role'];
        switch ($name) {
            case 'nilaiRecords':
            case 'studentRaporExtras':
                return $role === 'GURU';
            case 'adminGuruEntries':
            case 'guruCertificates':
                return $role === 'GURU' && self::owns($user, $target) && (!$incoming || self::owns($user, $incoming));
            case 'gurus':
                return $role === 'GURU' && $existing && ($existing->id ?? null) === ($user['guruId'] ?? null)
                    && $incoming && ($incoming->id ?? null) === $existing->id;
            case 'stafs':
                return $role === 'STAF' && (
                    ($existing && ($existing->id ?? null) === ($user['stafId'] ?? null) && $incoming && ($incoming->id ?? null) === $existing->id)
                    || (!$existing && empty($user['stafId']) && $incoming)
                );
            case 'prestasis':
                return ($role === 'GURU' || $role === 'STAF') && (!$existing || ($existing->createdByUserId ?? null) === $user['id']);
            case 'buildings':
            case 'assets':
                return (bool)$user['aksesSarpras'];
            case 'financePeriods':
            case 'financeWorksheets':
                return (bool)$user['aksesKeuangan'];
            case 'activityLogs':
                return !$existing && $incoming;
            default:
                return false; // periods, siswas, announcements, dst. = admin
        }
    }
}
