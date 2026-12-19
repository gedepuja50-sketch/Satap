// Uji integrasi API (Node 20+, tanpa dependensi). Butuh server yang berjalan dengan DB DEMO (SEED_DEMO=1).
//   BASE=http://127.0.0.1:3001 node scripts/api-smoke.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3001';
const seed = JSON.parse(fs.readFileSync(new URL('../api/seed.json', import.meta.url), 'utf8'));
const acc = (pred) => seed.accounts.find(pred);
const admin = acc((a) => a.role === 'ADMIN');
const guru = acc((a) => a.role === 'GURU' && a.guruId);
const stafFin = acc((a) => a.role === 'STAF' && a.aksesKeuangan);
const stafNoFin = acc((a) => a.role === 'STAF' && !a.aksesKeuangan);

let passed = 0;
const t = async (name, fn) => {
  try {
    await fn();
    passed++;
    console.log('  ok  ', name);
  } catch (e) {
    console.error('  GAGAL', name, '\n       ', e.message);
    process.exitCode = 1;
  }
};

class Client {
  cookie = '';
  async req(method, path, body, {raw, headers = {}, csrf = true} = {}) {
    const h = {...headers};
    if (csrf) h['X-Requested-With'] = 'satap';
    if (this.cookie) h.Cookie = this.cookie;
    let payload = raw;
    if (body !== undefined && raw === undefined) {
      h['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(BASE + path, {method, headers: h, body: payload});
    const sc = res.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0].includes('=;') || /satap_sid=;/.test(sc) ? '' : sc.split(';')[0];
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {}
    return {status: res.status, json, text, headers: res.headers, buf: text};
  }
  login = (a, pw = a.password) => this.req('POST', '/api/auth/login', {username: a.username, password: pw});
}
const as = async (a) => {
  const c = new Client();
  const r = await c.login(a);
  assert.equal(r.status, 200, `login ${a.username}: ${r.text}`);
  return c;
};

console.log('API smoke test ->', BASE);
const anon = new Client();

await t('health & publik tanpa login', async () => {
  assert.deepEqual((await anon.req('GET', '/api/health')).json, {ok: true});
  const p = await anon.req('GET', '/api/public');
  assert.equal(p.status, 200);
  assert.ok(p.json.schoolProfile && p.json.loginConfig && p.json.activePeriod);
});
await t('state tanpa login = 401; endpoint tak dikenal = 404 JSON', async () => {
  assert.equal((await anon.req('GET', '/api/state')).status, 401);
  const r = await anon.req('GET', '/api/nope');
  assert.equal(r.status, 404);
  assert.ok(r.json.error);
});
await t('CSRF: POST tanpa header X-Requested-With ditolak', async () => {
  const r = await anon.req('POST', '/api/auth/login', {username: 'x', password: 'y'}, {csrf: false});
  assert.equal(r.status, 403);
});
await t('login salah = 401, cookie httpOnly saat benar', async () => {
  assert.equal((await new Client().login(admin, 'salah-banget')).status, 401);
  const c = new Client();
  const r = await c.login(admin);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /satap_sid=.+HttpOnly/i);
  assert.equal(r.json.user.role, 'ADMIN');
  assert.equal(r.json.user.password, undefined);
  assert.equal((await c.req('GET', '/api/auth/me')).json.user.username, admin.username);
});

const adminC = await as(admin);
await t('state admin identik dengan seed (paritas JSON, {} vs [] terjaga)', async () => {
  const {json} = await adminC.req('GET', '/api/state');
  const s = json.state;
  for (const k of ['periods', 'gurus', 'stafs', 'siswas', 'nilaiRecords', 'studentRaporExtras', 'adminGuruEntries', 'guruCertificates', 'buildings', 'assets', 'prestasis', 'announcements', 'financePeriods', 'financeWorksheets', 'activityLogs']) {
    assert.deepEqual(s[k], JSON.parse(JSON.stringify(seed[k])), `koleksi ${k} berbeda dari seed`);
  }
  for (const k of ['schoolProfile', 'loginConfig', 'gradeSettings', 'kepalaSekolah', 'subjects', 'customAdminCategories', 'activePeriodId', 'activeFinancePeriodId']) {
    assert.deepEqual(s[k], JSON.parse(JSON.stringify(seed[k])), `pengaturan ${k} berbeda dari seed`);
  }
  assert.equal(s.accounts.length, seed.accounts.length);
  assert.ok(s.accounts.every((a) => a.password === ''));
});

const guruC = await as(guru);
await t('guru: data sensitif guru lain disembunyikan, miliknya utuh', async () => {
  const {json} = await guruC.req('GET', '/api/state');
  const gs = json.state.gurus;
  for (const g of gs) {
    if (g.id === guru.guruId) continue;
    for (const f of ['nik', 'npwp', 'noRekening', 'kontakDarurat']) assert.equal(g[f], undefined, `${f} bocor`);
  }
  assert.deepEqual(json.state.activityLogs, []);
  assert.equal(json.state.accounts.length, 0);
});
await t('guru: batch menulis ke koleksi terlarang = 403 dan SEMUA dibatalkan (atomik)', async () => {
  const before = (await adminC.req('GET', '/api/state')).json.state.nilaiRecords[0];
  const ops = [
    {op: 'put', c: 'nilaiRecords', rec: {...before, __uji: 'harus-batal'}},
    {op: 'put', c: 'announcements', rec: {id: 'ann-hack', judul: 'x'}},
  ];
  const r = await guruC.req('POST', '/api/batch', {ops});
  assert.equal(r.status, 403);
  const after = (await adminC.req('GET', '/api/state')).json.state;
  assert.equal(after.nilaiRecords.find((n) => n.id === before.id).__uji, undefined);
  assert.equal(after.announcements.find((a) => a.id === 'ann-hack'), undefined);
});
await t('guru: boleh mengubah nilai', async () => {
  const {json} = await guruC.req('GET', '/api/state');
  const rec = json.state.nilaiRecords[0];
  const r = await guruC.req('POST', '/api/batch', {ops: [{op: 'put', c: 'nilaiRecords', rec: {...rec, __ok: 1}}]});
  assert.equal(r.status, 200, r.text);
  const back = (await adminC.req('GET', '/api/state')).json.state.nilaiRecords.find((n) => n.id === rec.id);
  assert.equal(back.__ok, 1);
  await adminC.req('POST', '/api/batch', {ops: [{op: 'put', c: 'nilaiRecords', rec}]});
});
await t('guru: tidak boleh kelola akun/pengaturan', async () => {
  assert.equal((await guruC.req('GET', '/api/users')).status, 403);
  assert.equal((await guruC.req('PUT', '/api/settings/schoolProfile', {value: {}})).status, 403);
  assert.equal((await guruC.req('GET', '/api/admin/export')).status, 403);
  assert.equal((await guruC.req('GET', '/api/admin/db/tables')).status, 403);
});
await t('staf: akses keuangan sesuai flag', async () => {
  const withFin = await as(stafFin);
  const noFin = await as(stafNoFin);
  const a = (await withFin.req('GET', '/api/state')).json.state;
  const b = (await noFin.req('GET', '/api/state')).json.state;
  assert.ok(a.financePeriods.length > 0);
  assert.deepEqual(b.financePeriods, []);
  const fp = a.financePeriods[0];
  assert.equal((await noFin.req('POST', '/api/batch', {ops: [{op: 'put', c: 'financePeriods', rec: fp}]})).status, 403);
  assert.equal((await withFin.req('POST', '/api/batch', {ops: [{op: 'put', c: 'financePeriods', rec: fp}]})).status, 200);
});
await t('notifikasi terbaca: hanya milik sendiri', async () => {
  assert.equal((await guruC.req('PUT', '/api/settings/readNotificationsByUser', {value: ['n1', 'n2']})).status, 200);
  const g = (await guruC.req('GET', '/api/state')).json.state.readNotificationsByUser;
  assert.deepEqual(Object.keys(g), [guru.id]);
  assert.deepEqual(g[guru.id], ['n1', 'n2']);
});
await t('log aktivitas: server menimpa userId/peran, siapa pun boleh menambah', async () => {
  const rec = {id: 'log-uji-1', userId: 'palsu', userName: 'Palsu', role: 'ADMIN', timestamp: '2000-01-01', action: 'uji'};
  assert.equal((await guruC.req('PUT', '/api/c/activityLogs/log-uji-1', rec)).status, 201);
  const logs = (await adminC.req('GET', '/api/c/activityLogs')).json;
  const mine = logs.find((l) => l.id === 'log-uji-1');
  assert.equal(mine.userId, guru.id);
  assert.equal(mine.role, 'GURU');
  assert.equal(logs[0].id, 'log-uji-1', 'terbaru harus di atas');
  assert.equal((await guruC.req('DELETE', '/api/c/activityLogs/log-uji-1')).status, 403);
});
await t('admin: CRUD pengumuman via /api/c', async () => {
  const rec = {id: 'ann-uji', judul: 'Uji', isi: 'isi', meta: {}, list: []};
  assert.equal((await adminC.req('PUT', '/api/c/announcements/ann-uji', rec)).status, 201);
  const got = (await adminC.req('GET', '/api/c/announcements')).json.find((a) => a.id === 'ann-uji');
  assert.deepEqual(got, rec, '{} dan [] harus utuh');
  assert.equal((await adminC.req('DELETE', '/api/c/announcements/ann-uji')).status, 200);
  assert.equal((await adminC.req('PUT', '/api/c/nope/x', rec)).status, 404);
  assert.equal((await adminC.req('PUT', '/api/c/announcements/lain', rec)).status, 400);
});
await t('akun: buat, duplikat (case-insensitive) = 409, ubah, hapus', async () => {
  const mk = {username: 'Uji.Baru', password: 'rahasia-123', role: 'GURU', namaLengkap: 'Uji Baru'};
  const c = await adminC.req('POST', '/api/users', mk);
  assert.equal(c.status, 201, c.text);
  assert.equal(c.json.password, undefined);
  assert.equal((await adminC.req('POST', '/api/users', {...mk, username: 'uji.baru'})).status, 409);
  assert.equal((await adminC.req('POST', '/api/users', {...mk, username: 'x', password: 'pendek'})).status, 400);
  const login = await new Client().login({username: 'uji.baru'}, 'rahasia-123');
  assert.equal(login.status, 200);
  assert.equal((await adminC.req('PATCH', `/api/users/${c.json.id}`, {active: false})).status, 200);
  assert.equal((await new Client().login({username: 'uji.baru'}, 'rahasia-123')).status, 401, 'akun nonaktif tidak boleh login');
  assert.equal((await adminC.req('DELETE', `/api/users/${c.json.id}`)).status, 200);
  assert.equal((await adminC.req('DELETE', `/api/users/${(await adminC.req('GET', '/api/auth/me')).json.user.id}`)).status, 400);
});
await t('akun via batch (cara frontend): buat, ganti username tanpa password, duplikat ditolak', async () => {
  const id = 'usr-uji-batch';
  const mk = {id, username: 'batch.satu', password: 'rahasia-123', role: 'GURU', namaLengkap: 'Batch', active: true, guruId: 'guru-1'};
  assert.equal((await adminC.req('POST', '/api/batch', {ops: [{op: 'userPut', user: mk}]})).status, 200);
  assert.equal((await new Client().login({username: 'batch.satu'}, 'rahasia-123')).status, 200);
  const renamed = {...mk, username: 'batch.dua', password: ''};
  assert.equal((await adminC.req('POST', '/api/batch', {ops: [{op: 'userPut', user: renamed}]})).status, 200);
  assert.equal((await new Client().login({username: 'batch.dua'}, 'rahasia-123')).status, 200, 'password lama tetap berlaku');
  assert.equal((await new Client().login({username: 'batch.satu'}, 'rahasia-123')).status, 401);
  const dup = await adminC.req('POST', '/api/batch', {ops: [{op: 'userPut', user: {...renamed, username: admin.username}}]});
  assert.equal(dup.status, 409);
  assert.equal((await adminC.req('POST', '/api/batch', {ops: [{op: 'userDel', id}]})).status, 200);
});
await t('ganti password sendiri', async () => {
  const mk = await adminC.req('POST', '/api/users', {username: 'ganti.pw', password: 'awal-12345', role: 'STAF', namaLengkap: 'G'});
  const c = new Client();
  await c.login({username: 'ganti.pw'}, 'awal-12345');
  assert.equal((await c.req('POST', '/api/auth/change-password', {oldPassword: 'salah', newPassword: 'baru-12345'})).status, 400);
  assert.equal((await c.req('POST', '/api/auth/change-password', {oldPassword: 'awal-12345', newPassword: 'baru-12345'})).status, 200);
  assert.equal((await c.req('GET', '/api/auth/me')).status, 200, 'sesi baru tetap valid');
  assert.equal((await new Client().login({username: 'ganti.pw'}, 'baru-12345')).status, 200);
  await adminC.req('DELETE', `/api/users/${mk.json.id}`);
});
await t('file: unggah PDF, unduh identik, exe ditolak, hapus', async () => {
  const pdf = Buffer.from('%PDF-1.4\n%uji unggah \u00e9\n%%EOF\n');
  const up = await guruC.req('POST', '/api/files', undefined, {raw: pdf, headers: {'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent('Laporan Ujian é.pdf')}});
  assert.equal(up.status, 201, up.text);
  assert.equal(up.json.name, 'Laporan Ujian é.pdf');
  const down = await fetch(BASE + '/api/files/' + up.json.id, {headers: {Cookie: guruC.cookie}});
  assert.equal(down.status, 200);
  assert.equal(down.headers.get('content-type'), 'application/pdf');
  assert.ok(Buffer.from(await down.arrayBuffer()).equals(pdf));
  const exe = await guruC.req('POST', '/api/files', undefined, {raw: Buffer.from('MZ'), headers: {'Content-Type': 'application/x-msdownload'}});
  assert.equal(exe.status, 415);
  assert.equal((await new Client().req('GET', '/api/files/' + up.json.id)).status, 401);
  assert.equal((await as(stafNoFin).then((c) => c.req('DELETE', '/api/files/' + up.json.id))).status, 403);
  assert.equal((await guruC.req('DELETE', '/api/files/' + up.json.id)).status, 200);
  assert.equal((await guruC.req('GET', '/api/files/' + up.json.id)).status, 404);
});
await t('backup -> restore keeps data & akun/sesi admin', async () => {
  const exp = await adminC.req('GET', '/api/admin/export');
  assert.equal(exp.status, 200);
  assert.ok(exp.json.data.siswas.length === seed.siswas.length);
  assert.equal(exp.json.data.accounts, undefined, 'backup tidak boleh memuat akun');
  const before = (await adminC.req('GET', '/api/state')).json.state;
  const imp = await adminC.req('POST', '/api/admin/import', exp.json);
  assert.equal(imp.status, 200, imp.text);
  assert.equal((await adminC.req('GET', '/api/auth/me')).status, 200, 'sesi admin harus tetap');
  const after = (await adminC.req('GET', '/api/state')).json.state;
  for (const k of Object.keys(before)) if (k !== 'accounts') assert.deepEqual(after[k], before[k], `koleksi ${k} berubah setelah restore`);
  assert.equal((await adminC.req('POST', '/api/admin/import', {foo: 1})).status, 400);
});
await t('penjelajah DB: baca saja, hash tersembunyi, perintah berbahaya ditolak', async () => {
  const tb = await adminC.req('GET', '/api/admin/db/tables');
  assert.equal(tb.status, 200);
  assert.ok(tb.json.find((x) => x.name === 'siswas').rows === seed.siswas.length);
  const users = await adminC.req('GET', '/api/admin/db/table/users');
  assert.ok(users.json.rows.every((r) => String(r.password_hash).includes('disembunyikan')));
  const q = (sql) => adminC.req('POST', '/api/admin/db/query', {sql});
  const ok = await q("SELECT JSON_UNQUOTE(JSON_EXTRACT(data,'$.nama')) AS nama FROM siswas LIMIT 3");
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.rows.length, 3);
  for (const bad of ['DELETE FROM siswas', 'SELECT password_hash FROM users', 'SELECT 1; DROP TABLE siswas', 'SELECT SLEEP(5)', 'SELECT * FROM sessions', 'UPDATE users SET role="ADMIN"', 'SELECT * FROM information_schema.tables']) {
    assert.equal((await q(bad)).status, 400, bad);
  }
  assert.equal((await adminC.req('GET', '/api/admin/db/table/..%2Fetc')).status, 404);
  const page = await fetch(BASE + '/admin/db');
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Database Satap/);
});
await t('logout menghapus sesi di server', async () => {
  const c = await as(stafNoFin);
  const old = c.cookie;
  assert.equal((await c.req('POST', '/api/auth/logout')).status, 200);
  const r = await fetch(BASE + '/api/auth/me', {headers: {Cookie: old}});
  assert.equal(r.status, 401);
});
await t('pembatas login: 8 gagal -> 429, lalu login benar pun ditahan', async () => {
  // Pakai username acak agar akun asli tidak terkunci setelah uji
  const victim = {username: 'korban.' + Math.random().toString(36).slice(2), password: 'x'};
  const c = new Client();
  let last;
  for (let i = 0; i < 9; i++) last = await c.login(victim, 'salah-' + i);
  assert.equal(last.status, 429);
  assert.equal((await c.login(victim)).status, 429);
  assert.equal((await new Client().login(admin)).status, 200, 'akun lain tidak ikut terkunci');
});

console.log(process.exitCode ? '\nADA YANG GAGAL' : `\nSemua ${passed} uji lulus`);
