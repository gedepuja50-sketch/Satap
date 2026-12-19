<?php
declare(strict_types=1);

namespace Satap;

/** Akses data koleksi (1 tabel per koleksi, isi JSON) dan pengaturan tunggal. */
final class Store
{
    public const COLLECTIONS = [
        'periods' => 'periods',
        'gurus' => 'gurus',
        'stafs' => 'stafs',
        'siswas' => 'siswas',
        'nilaiRecords' => 'nilai_records',
        'studentRaporExtras' => 'rapor_extras',
        'adminGuruEntries' => 'admin_guru_entries',
        'guruCertificates' => 'guru_certificates',
        'buildings' => 'buildings',
        'assets' => 'assets',
        'prestasis' => 'prestasis',
        'announcements' => 'announcements',
        'financePeriods' => 'finance_periods',
        'financeWorksheets' => 'finance_worksheets',
        'activityLogs' => 'activity_logs',
    ];

    public const SETTING_KEYS = [
        'schoolProfile', 'loginConfig', 'gradeSettings', 'kepalaSekolah', 'subjects',
        'customAdminCategories', 'activePeriodId', 'activeFinancePeriodId', 'readNotificationsByUser',
    ];

    public static function isCollection(string $name): bool
    {
        return isset(self::COLLECTIONS[$name]);
    }

    /** @return list<string> JSON mentah tiap record */
    public static function listRaw(string $name, ?string $periodId = null): array
    {
        $t = self::COLLECTIONS[$name];
        $order = $name === 'activityLogs' ? 'ORDER BY seq DESC LIMIT 200' : 'ORDER BY seq';
        $rows = $periodId !== null
            ? Db::all("SELECT data FROM `$t` WHERE period_id = ? $order", [$periodId])
            : Db::all("SELECT data FROM `$t` $order");
        return array_map(fn($r) => (string)$r['data'], $rows);
    }

    public static function listRawJson(string $name, ?string $periodId = null): string
    {
        return '[' . implode(',', self::listRaw($name, $periodId)) . ']';
    }

    public static function getRaw(string $name, string $id): ?string
    {
        $r = Db::one('SELECT data FROM `' . self::COLLECTIONS[$name] . '` WHERE id = ?', [$id]);
        return $r ? (string)$r['data'] : null;
    }

    public static function get(string $name, string $id): ?object
    {
        $raw = self::getRaw($name, $id);
        if ($raw === null) {
            return null;
        }
        $d = Json::dec($raw);
        return is_object($d) ? $d : null;
    }

    public static function upsert(string $name, object $rec): void
    {
        $period = $rec->periodId ?? null;
        Db::run(
            'INSERT INTO `' . self::COLLECTIONS[$name] . '` (id, period_id, data) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE period_id = VALUES(period_id), data = VALUES(data)',
            [(string)$rec->id, is_scalar($period) ? (string)$period : null, Json::enc($rec)]
        );
    }

    public static function delete(string $name, string $id): bool
    {
        return Db::run('DELETE FROM `' . self::COLLECTIONS[$name] . '` WHERE id = ?', [$id]) > 0;
    }

    /** JSON mentah pengaturan, atau null bila belum pernah disimpan. */
    public static function getSettingRaw(string $key): ?string
    {
        $r = Db::one('SELECT v FROM settings WHERE k = ?', [$key]);
        return $r ? (string)$r['v'] : null;
    }

    public static function getSetting(string $key): mixed
    {
        $raw = self::getSettingRaw($key);
        return $raw === null ? null : Json::dec($raw);
    }

    public static function setSetting(string $key, mixed $value): void
    {
        Db::run(
            'INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)',
            [$key, Json::enc($value)]
        );
    }

    /** Seluruh state (tanpa akun) sebagai JSON mentah; dipakai untuk backup/export. */
    public static function assembleStateJson(): string
    {
        $kv = ['version' => 8];
        foreach (array_keys(self::COLLECTIONS) as $name) {
            $kv[$name] = new Raw(self::listRawJson($name));
        }
        foreach (self::SETTING_KEYS as $key) {
            $raw = self::getSettingRaw($key);
            if ($raw !== null) {
                $kv[$key] = new Raw($raw);
            }
        }
        return Json::obj($kv);
    }
}
