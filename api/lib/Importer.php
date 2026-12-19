<?php
declare(strict_types=1);

namespace Satap;

/** Memuat SchoolDatabaseState (seed / file backup JSON) ke database. */
final class Importer
{
    /**
     * @param bool $keepPasswords true = pakai password dari data (demo/dev atau backup lama)
     * @return array{counts:array<string,int>,adminPasswordGenerated:?string}
     */
    public static function import(object $state, bool $keepPasswords, ?string $adminPassword = null): array
    {
        $result = ['counts' => [], 'adminPasswordGenerated' => null];
        $acc = (isset($state->accounts) && is_array($state->accounts)) ? $state->accounts : [];
        $replaceUsers = false;
        foreach ($acc as $a) {
            if (!empty($a->password)) {
                $replaceUsers = true;
                break;
            }
        }
        $accounts = $replaceUsers ? $acc : [];
        // Hash dihitung dulu (CPU) di luar transaksi
        $hashed = [];
        foreach ($accounts as $a) {
            if ($keepPasswords && !empty($a->password)) {
                $plain = (string)$a->password;
            } elseif (($a->role ?? '') === 'ADMIN' && $adminPassword) {
                $plain = $adminPassword;
            } else {
                $plain = rtrim(strtr(base64_encode(random_bytes(9)), '+/', '-_'), '=');
                if (($a->role ?? '') === 'ADMIN' && $result['adminPasswordGenerated'] === null) {
                    $result['adminPasswordGenerated'] = $plain;
                }
            }
            $hashed[] = Auth::hashPassword($plain);
        }

        Db::tx(function () use ($state, $replaceUsers, $accounts, $hashed, &$result) {
            foreach (Store::COLLECTIONS as $table) {
                Db::run("DELETE FROM `$table`");
            }
            Db::run('DELETE FROM settings');
            // Backup dari /api/admin/export tidak memuat akun: akun & sesi yang ada dibiarkan
            if ($replaceUsers) {
                Db::run('DELETE FROM sessions');
                Db::run('DELETE FROM users');
            }
            foreach (array_keys(Store::COLLECTIONS) as $name) {
                $items = (isset($state->$name) && is_array($state->$name)) ? $state->$name : [];
                if ($name === 'activityLogs') {
                    $items = array_reverse($items); // data terbaru berada di awal array
                }
                foreach ($items as $rec) {
                    if (is_object($rec) && isset($rec->id)) {
                        Store::upsert($name, $rec);
                    }
                }
                $result['counts'][$name] = count($items);
            }
            foreach (Store::SETTING_KEYS as $key) {
                if (property_exists($state, $key)) {
                    Store::setSetting($key, $state->$key);
                }
            }
            foreach ($accounts as $i => $a) {
                Db::run(
                    'INSERT INTO users (id, username, password_hash, role, nama_lengkap, active, guru_id, staf_id, akses_sarpras, akses_keuangan, tugas_tambahan)
                     VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                    [
                        (string)$a->id, (string)$a->username, $hashed[$i], (string)$a->role, (string)$a->namaLengkap,
                        (($a->active ?? true) === false) ? 0 : 1,
                        $a->guruId ?? null, $a->stafId ?? null,
                        !empty($a->aksesSarpras) ? 1 : 0, !empty($a->aksesKeuangan) ? 1 : 0,
                        $a->tugasTambahan ?? null,
                    ]
                );
            }
            $result['counts']['users'] = count($accounts);
        });
        return $result;
    }
}
