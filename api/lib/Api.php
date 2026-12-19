<?php
declare(strict_types=1);

namespace Satap;

final class Api
{
    private const MAX_FILE = 52428800; // 50 MB
    private const ALLOWED_MIME = '#^(image/(png|jpe?g|webp|gif)|application/pdf|video/(mp4|webm)|application/(vnd\.openxmlformats-officedocument\..+|msword|vnd\.ms-excel|vnd\.ms-powerpoint))$#';

    public static function handle(string $method, string $path): void
    {
        if (str_starts_with($path, '/api/') && !in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)
            && Http::header('X-Requested-With') !== 'satap') {
            throw new HttpError(403, 'Header X-Requested-With: satap wajib.');
        }
        $m = [];
        $is = function (string $meth, string $re) use (&$m, $method, $path): bool {
            return $method === $meth && preg_match('#^' . $re . '$#', $path, $m) === 1;
        };

        if ($is('GET', '/api/health')) {
            Http::ok(['ok' => true]);
        }
        if ($is('GET', '/admin/db')) {
            Viewer::page();
        }
        if ($is('GET', '/api/public')) {
            self::publicInfo();
        }
        if ($is('POST', '/api/auth/login')) {
            self::login();
        }
        if ($is('POST', '/api/auth/logout')) {
            Auth::destroySession();
            Http::ok(['ok' => true]);
        }
        if ($is('GET', '/api/auth/me')) {
            Http::ok(['user' => Auth::requireAuth()]);
        }
        if ($is('POST', '/api/auth/change-password')) {
            self::changePassword();
        }
        if ($is('GET', '/api/users')) {
            Auth::requireAdmin();
            Http::ok(array_map([Auth::class, 'rowToUser'], Db::all('SELECT * FROM users ORDER BY seq')));
        }
        if ($is('POST', '/api/users')) {
            $admin = Auth::requireAdmin();
            $b = Http::body();
            $id = (is_object($b) && !empty($b->id)) ? (string)$b->id : 'usr-' . Http::uuid();
            self::writeUser($b, $id, true, $admin['id']);
            Http::ok(self::getUser($id), 201);
        }
        if ($is('PATCH', '/api/users/([^/]+)')) {
            $admin = Auth::requireAdmin();
            $id = rawurldecode($m[1]);
            self::writeUser(Http::body(), $id, false, $admin['id']);
            Http::ok(self::getUser($id));
        }
        if ($is('DELETE', '/api/users/([^/]+)')) {
            $admin = Auth::requireAdmin();
            $id = rawurldecode($m[1]);
            if ($id === $admin['id']) {
                throw new HttpError(400, 'Tidak bisa menghapus akun sendiri.');
            }
            Db::run('DELETE FROM users WHERE id = ?', [$id]);
            Http::ok(['ok' => true]);
        }
        if ($is('GET', '/api/state')) {
            self::state();
        }
        if ($is('PUT', '/api/settings/([^/]+)')) {
            self::putSetting(rawurldecode($m[1]));
        }
        if ($is('GET', '/api/c/([^/]+)')) {
            self::listCollection(rawurldecode($m[1]));
        }
        if ($is('PUT', '/api/c/([^/]+)/([^/]+)')) {
            self::putRecord(rawurldecode($m[1]), rawurldecode($m[2]));
        }
        if ($is('DELETE', '/api/c/([^/]+)/([^/]+)')) {
            self::deleteRecord(rawurldecode($m[1]), rawurldecode($m[2]));
        }
        if ($is('POST', '/api/batch')) {
            self::batch();
        }
        if ($is('POST', '/api/files')) {
            self::uploadFile();
        }
        if ($is('GET', '/api/files/([^/]+)')) {
            self::downloadFile(rawurldecode($m[1]));
        }
        if ($is('DELETE', '/api/files/([^/]+)')) {
            self::deleteFile(rawurldecode($m[1]));
        }
        if ($is('GET', '/api/admin/export')) {
            Auth::requireAdmin();
            Http::send(200, Json::obj(['exportedAt' => Http::nowIso(), 'data' => new Raw(Store::assembleStateJson())]));
        }
        if ($is('POST', '/api/admin/import')) {
            self::importBackup();
        }
        if (Config::get('DISABLE_DB_VIEWER') !== '1') {
            if ($is('GET', '/api/admin/db/tables')) {
                Viewer::tables();
            }
            if ($is('GET', '/api/admin/db/table/([^/]+)')) {
                Viewer::table(rawurldecode($m[1]));
            }
            if ($is('POST', '/api/admin/db/query')) {
                Viewer::query();
            }
        }
        throw new HttpError(404, 'Endpoint tidak ditemukan.');
    }

    // ---------- publik ----------
    private static function publicInfo(): never
    {
        $activeRaw = Store::getSettingRaw('activePeriodId');
        $activeId = $activeRaw !== null ? Json::dec($activeRaw) : null;
        $period = null;
        if (is_string($activeId) && $activeId !== '') {
            $period = Store::getRaw('periods', $activeId);
        }
        if ($period === null) {
            $period = Store::listRaw('periods')[0] ?? null;
        }
        $kv = [];
        foreach (['schoolProfile', 'loginConfig'] as $k) {
            $raw = Store::getSettingRaw($k);
            if ($raw !== null) {
                $kv[$k] = new Raw($raw);
            }
        }
        $kv['activePeriod'] = $period !== null ? new Raw($period) : null;
        Http::send(200, Json::obj($kv));
    }

    // ---------- auth ----------
    private static function login(): never
    {
        $b = Http::body();
        $username = is_object($b) ? ($b->username ?? null) : null;
        $password = is_object($b) ? ($b->password ?? null) : null;
        if (!is_string($username) || !is_string($password)) {
            throw new HttpError(400, 'Username dan password wajib diisi.');
        }
        $key = Auth::rateKey(Http::ip(), $username);
        if (!Auth::loginAllowed($key)) {
            throw new HttpError(429, 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.');
        }
        $user = Auth::verifyLogin(trim($username), $password);
        if (!$user) {
            Auth::recordFailure($key);
            throw new HttpError(401, 'Username atau password salah, atau akun nonaktif.');
        }
        Auth::clearFailures($key);
        Auth::createSession($user['id']);
        Http::ok(['user' => $user]);
    }

    private static function changePassword(): never
    {
        $user = Auth::requireAuth();
        $b = Http::body();
        $new = is_object($b) ? ($b->newPassword ?? null) : null;
        $old = is_object($b) ? (string)($b->oldPassword ?? '') : '';
        if (!is_string($new) || strlen($new) < 8) {
            throw new HttpError(400, 'Password baru minimal 8 karakter.');
        }
        if (!Auth::verifyLogin($user['username'], $old)) {
            throw new HttpError(400, 'Password lama salah.');
        }
        Db::run('UPDATE users SET password_hash = ? WHERE id = ?', [Auth::hashPassword($new), $user['id']]);
        Auth::destroyUserSessions($user['id']);
        Auth::createSession($user['id']);
        Http::ok(['ok' => true]);
    }

    // ---------- akun ----------
    private static function getUser(string $id): array
    {
        $r = Db::one('SELECT * FROM users WHERE id = ?', [$id]);
        if (!$r) {
            throw new HttpError(404, 'Akun tidak ditemukan.');
        }
        return Auth::rowToUser($r);
    }

    private static function has(mixed $o, string $k): bool
    {
        return is_object($o) && property_exists($o, $k);
    }

    private static function writeUser(mixed $b, string $id, bool $isNew, ?string $selfId): void
    {
        if (!is_object($b)) {
            $b = new \stdClass();
        }
        if ($isNew) {
            if (empty($b->username) || empty($b->password) || empty($b->role) || empty($b->namaLengkap)) {
                throw new HttpError(400, 'username, password, role, namaLengkap wajib.');
            }
            if (strlen((string)$b->password) < 8) {
                throw new HttpError(400, 'Password minimal 8 karakter.');
            }
            if (!in_array($b->role, ['ADMIN', 'GURU', 'STAF'], true)) {
                throw new HttpError(400, 'Role tidak valid.');
            }
            Db::run(
                'INSERT INTO users (id, username, password_hash, role, nama_lengkap, active, guru_id, staf_id, akses_sarpras, akses_keuangan, tugas_tambahan)
                 VALUES (?,?,?,?,?,?,?,?,?,?,?)',
                [
                    $id, trim((string)$b->username), Auth::hashPassword((string)$b->password), $b->role, (string)$b->namaLengkap,
                    (($b->active ?? true) === false) ? 0 : 1,
                    $b->guruId ?? null, $b->stafId ?? null,
                    !empty($b->aksesSarpras) ? 1 : 0, !empty($b->aksesKeuangan) ? 1 : 0,
                    $b->tugasTambahan ?? null,
                ]
            );
            return;
        }
        $cur = Db::one('SELECT * FROM users WHERE id = ?', [$id]);
        if (!$cur) {
            throw new HttpError(404, 'Akun tidak ditemukan.');
        }
        if (self::has($b, 'password')) {
            if (strlen((string)$b->password) < 8) {
                throw new HttpError(400, 'Password minimal 8 karakter.');
            }
            Db::run('UPDATE users SET password_hash = ? WHERE id = ?', [Auth::hashPassword((string)$b->password), $id]);
            if (!($selfId && $selfId === $id)) {
                Auth::destroyUserSessions($id);
            }
        }
        $pick = fn(string $prop, string $col) => self::has($b, $prop) ? $b->$prop : $cur[$col];
        $flag = fn(string $prop, string $col) => self::has($b, $prop) ? (!empty($b->$prop) ? 1 : 0) : (int)$cur[$col];
        Db::run(
            'UPDATE users SET username=?, role=?, nama_lengkap=?, active=?, guru_id=?, staf_id=?, akses_sarpras=?, akses_keuangan=?, tugas_tambahan=? WHERE id=?',
            [
                $b->username ?? $cur['username'], $b->role ?? $cur['role'], $b->namaLengkap ?? $cur['nama_lengkap'],
                $flag('active', 'active'),
                $pick('guruId', 'guru_id'), $pick('stafId', 'staf_id'),
                $flag('aksesSarpras', 'akses_sarpras'), $flag('aksesKeuangan', 'akses_keuangan'),
                $pick('tugasTambahan', 'tugas_tambahan'), $id,
            ]
        );
        if (self::has($b, 'active') && ($b->active === false)) {
            Auth::destroyUserSessions($id);
        }
    }

    // ---------- state ----------
    private static function state(): never
    {
        $user = Auth::requireAuth();
        $kv = ['version' => 8];
        foreach (array_keys(Store::COLLECTIONS) as $name) {
            $kv[$name] = new Raw(Permissions::readJson($user, $name));
        }
        foreach (Store::SETTING_KEYS as $key) {
            $raw = Store::getSettingRaw($key);
            if ($raw === null) {
                continue;
            }
            if ($key === 'readNotificationsByUser' && $user['role'] !== 'ADMIN') {
                $all = Json::dec($raw);
                $own = is_object($all) ? ($all->{$user['id']} ?? null) : null;
                $raw = $own ? Json::obj([$user['id'] => $own]) : '{}';
            }
            $kv[$key] = new Raw($raw);
        }
        $accounts = [];
        if ($user['role'] === 'ADMIN') {
            foreach (Db::all('SELECT * FROM users ORDER BY seq') as $r) {
                $accounts[] = Auth::rowToUser($r) + ['password' => ''];
            }
        }
        $kv['accounts'] = $accounts;
        Http::send(200, Json::obj(['state' => new Raw(Json::obj($kv)), 'user' => $user]));
    }

    private static function putSetting(string $key): never
    {
        $user = Auth::requireAuth();
        if (!in_array($key, Store::SETTING_KEYS, true)) {
            throw new HttpError(404, 'Pengaturan tidak dikenal.');
        }
        $b = Http::body();
        $value = is_object($b) ? ($b->value ?? null) : null;
        if ($key === 'readNotificationsByUser') {
            if (!is_array($value)) {
                throw new HttpError(400, 'value harus array.');
            }
            Db::tx(function () use ($user, $key, $value) {
                self::setOwnNotifications($user['id'], $value);
            });
            Http::ok(['ok' => true]);
        }
        if ($user['role'] !== 'ADMIN') {
            throw new HttpError(403, 'Hanya admin.');
        }
        Store::setSetting($key, $value);
        Http::ok(['ok' => true]);
    }

    private static function setOwnNotifications(string $userId, array $ids): void
    {
        $raw = Store::getSettingRaw('readNotificationsByUser');
        $all = $raw !== null ? Json::dec($raw) : null;
        if (!is_object($all)) {
            $all = new \stdClass();
        }
        $all->{$userId} = array_values(array_map('strval', $ids));
        Store::setSetting('readNotificationsByUser', $all);
    }

    // ---------- koleksi ----------
    private static function collection(string $name): string
    {
        if (!Store::isCollection($name)) {
            throw new HttpError(404, 'Koleksi tidak dikenal.');
        }
        return $name;
    }

    private static function listCollection(string $name): never
    {
        $user = Auth::requireAuth();
        self::collection($name);
        if (!Permissions::canRead($user, $name)) {
            throw new HttpError(403, 'Tidak punya akses.');
        }
        $period = isset($_GET['periodId']) && is_string($_GET['periodId']) ? $_GET['periodId'] : null;
        Http::send(200, Permissions::readJson($user, $name, $period));
    }

    private static function stampLog(object $rec, array $user, bool $stampTime): void
    {
        // Jejak audit tidak boleh dipalsukan klien
        $rec->userId = $user['id'];
        $rec->userName = $user['namaLengkap'];
        $rec->role = $user['role'];
        if ($stampTime) {
            $rec->timestamp = Http::nowIso();
        }
    }

    private static function putRecord(string $name, string $id): never
    {
        $user = Auth::requireAuth();
        self::collection($name);
        $incoming = Http::body();
        if (!is_object($incoming) || !isset($incoming->id) || $incoming->id !== $id) {
            throw new HttpError(400, 'Body harus objek dengan id sama dengan URL.');
        }
        $existing = Store::get($name, $id);
        if (!Permissions::canWrite($user, $name, $existing, $incoming)) {
            throw new HttpError(403, 'Tidak punya akses menulis.');
        }
        if ($name === 'activityLogs') {
            self::stampLog($incoming, $user, true);
        }
        Store::upsert($name, $incoming);
        Http::ok($incoming, $existing ? 200 : 201);
    }

    private static function deleteRecord(string $name, string $id): never
    {
        $user = Auth::requireAuth();
        self::collection($name);
        $existing = Store::get($name, $id);
        if (!$existing) {
            throw new HttpError(404, 'Data tidak ditemukan.');
        }
        if ($name === 'activityLogs' || !Permissions::canWrite($user, $name, $existing, null)) {
            throw new HttpError(403, 'Tidak punya akses menghapus.');
        }
        Store::delete($name, $id);
        Http::ok(['ok' => true]);
    }

    // ---------- batch (atomik) ----------
    private static function batch(): never
    {
        $user = Auth::requireAuth();
        $b = Http::body();
        $ops = is_object($b) ? ($b->ops ?? null) : null;
        if (!is_array($ops) || count($ops) > 5000) {
            throw new HttpError(400, 'ops tidak valid.');
        }
        Db::tx(function () use ($ops, $user) {
            foreach ($ops as $o) {
                if (!is_object($o) || !isset($o->op) || !is_string($o->op)) {
                    throw new HttpError(400, 'Operasi tidak dikenal.');
                }
                if ($o->op === 'put' || $o->op === 'del') {
                    $c = $o->c ?? null;
                    if (!is_string($c) || !Store::isCollection($c)) {
                        throw new HttpError(400, 'Koleksi tidak dikenal: ' . (is_string($c) ? $c : ''));
                    }
                    $id = $o->op === 'put' ? ($o->rec->id ?? null) : ($o->id ?? null);
                    if (!is_string($id) || $id === '') {
                        throw new HttpError(400, 'id wajib.');
                    }
                    $existing = Store::get($c, $id);
                    if ($o->op === 'put') {
                        $rec = $o->rec;
                        if (!is_object($rec)) {
                            throw new HttpError(400, 'rec harus objek.');
                        }
                        if (!Permissions::canWrite($user, $c, $existing, $rec)) {
                            throw new HttpError(403, "Tidak punya akses menulis ke $c.");
                        }
                        if ($c === 'activityLogs') {
                            self::stampLog($rec, $user, false);
                        }
                        Store::upsert($c, $rec);
                        // Staf yang membuat profil pertamanya: tautkan ke akunnya
                        if ($c === 'stafs' && !$existing && $user['role'] === 'STAF' && empty($user['stafId'])) {
                            Db::run('UPDATE users SET staf_id = ? WHERE id = ?', [$rec->id, $user['id']]);
                        }
                    } elseif ($existing) {
                        if ($c === 'activityLogs' || !Permissions::canWrite($user, $c, $existing, null)) {
                            throw new HttpError(403, "Tidak punya akses menghapus dari $c.");
                        }
                        Store::delete($c, $id);
                    }
                } elseif ($o->op === 'setting') {
                    $key = $o->key ?? null;
                    if (!is_string($key) || !in_array($key, Store::SETTING_KEYS, true)) {
                        throw new HttpError(400, 'Pengaturan tidak dikenal.');
                    }
                    if ($key === 'readNotificationsByUser') {
                        $v = $o->value ?? null;
                        $mine = is_object($v) ? ($v->{$user['id']} ?? null) : null;
                        self::setOwnNotifications($user['id'], is_array($mine) ? $mine : []);
                    } else {
                        if ($user['role'] !== 'ADMIN') {
                            throw new HttpError(403, 'Hanya admin yang boleh mengubah pengaturan.');
                        }
                        Store::setSetting($key, $o->value ?? null);
                    }
                } elseif ($o->op === 'userPut' || $o->op === 'userDel') {
                    if ($user['role'] !== 'ADMIN') {
                        throw new HttpError(403, 'Hanya admin yang boleh mengelola akun.');
                    }
                    if ($o->op === 'userDel') {
                        if (($o->id ?? null) === $user['id']) {
                            throw new HttpError(400, 'Tidak bisa menghapus akun sendiri.');
                        }
                        Db::run('DELETE FROM users WHERE id = ?', [(string)($o->id ?? '')]);
                    } else {
                        $u = $o->user ?? null;
                        if (!is_object($u) || empty($u->id)) {
                            throw new HttpError(400, 'user.id wajib.');
                        }
                        $exists = Db::one('SELECT 1 AS x FROM users WHERE id = ?', [(string)$u->id]) !== null;
                        if (isset($u->password) && $u->password === '') {
                            unset($u->password);
                        }
                        self::writeUser($u, (string)$u->id, !$exists, $user['id']);
                    }
                } else {
                    throw new HttpError(400, 'Operasi tidak dikenal.');
                }
            }
        });
        Http::ok(['ok' => true]);
    }

    // ---------- file ----------
    private static function uploadFile(): never
    {
        $user = Auth::requireAuth();
        $mime = strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0]));
        if (!preg_match(self::ALLOWED_MIME, $mime)) {
            throw new HttpError(415, 'Tipe file tidak diizinkan.');
        }
        $len = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
        if ($len > self::MAX_FILE) {
            throw new HttpError(413, 'File terlalu besar (maks. 50 MB).');
        }
        $body = Http::rawBody();
        if ($body === '') {
            throw new HttpError($len > 0 ? 413 : 400, $len > 0
                ? 'Body upload dibuang oleh PHP: naikkan post_max_size/upload_max_filesize (min. 64M) di pengaturan PHP hosting.'
                : 'File kosong.');
        }
        if (strlen($body) > self::MAX_FILE) {
            throw new HttpError(413, 'File terlalu besar (maks. 50 MB).');
        }
        $id = 'media_' . Http::uuid();
        $rawName = rawurldecode((string)(Http::header('X-File-Name') ?? 'lampiran'));
        $name = (string)preg_replace('#^.*[\\\\/]#', '', $rawName);
        $name = mb_substr($name !== '' ? $name : 'lampiran', 0, 200);
        Setup::ensureDirs();
        if (file_put_contents(Config::uploadDir() . '/' . $id, $body) === false) {
            throw new \RuntimeException('Gagal menyimpan file.');
        }
        Db::run('INSERT INTO files (id, name, mime_type, size, path, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?)', [
            $id, $name, $mime, strlen($body), $id, $user['id'], Http::nowIso(),
        ]);
        Http::ok(['id' => $id, 'name' => $name, 'mimeType' => $mime, 'size' => strlen($body)], 201);
    }

    private static function downloadFile(string $id): never
    {
        Auth::requireAuth();
        $f = Db::one('SELECT * FROM files WHERE id = ?', [$id]);
        $full = $f ? Config::uploadDir() . '/' . basename((string)$f['path']) : '';
        if (!$f || !is_file($full)) {
            throw new HttpError(404, 'File tidak ditemukan.');
        }
        header('Content-Type: ' . $f['mime_type']);
        header("Content-Disposition: inline; filename*=UTF-8''" . rawurlencode((string)$f['name']));
        header('Content-Length: ' . filesize($full));
        header('Cache-Control: private, max-age=3600');
        readfile($full);
        exit;
    }

    private static function deleteFile(string $id): never
    {
        $user = Auth::requireAuth();
        $f = Db::one('SELECT * FROM files WHERE id = ?', [$id]);
        if (!$f) {
            throw new HttpError(404, 'File tidak ditemukan.');
        }
        if ($user['role'] !== 'ADMIN' && $f['uploaded_by'] !== $user['id']) {
            throw new HttpError(403, 'Bukan file Anda.');
        }
        @unlink(Config::uploadDir() . '/' . basename((string)$f['path']));
        Db::run('DELETE FROM files WHERE id = ?', [$id]);
        Http::ok(['ok' => true]);
    }

    // ---------- backup / restore ----------
    private static function importBackup(): never
    {
        Auth::requireAdmin();
        $b = Http::body();
        $cand = is_object($b) ? ($b->data ?? $b) : null;
        if (!is_object($cand) || empty($cand->schoolProfile) || !isset($cand->siswas) || !is_array($cand->siswas)) {
            throw new HttpError(400, 'Format backup tidak valid.');
        }
        // Backup lama (localStorage) berisi password teks biasa pada `accounts`; di-hash saat impor.
        $out = Importer::import($cand, true);
        Http::ok(['ok' => true, 'counts' => $out['counts']]);
    }
}
