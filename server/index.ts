// Server API Satap: Express + SQLite. Jalankan: npm run server  (dev) / npm run start (produksi)
import express, {type NextFunction, type Request, type Response} from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {COLLECTIONS, CollectionName, SETTING_KEYS, SettingKey, UPLOAD_DIR, db, migrate} from './db.ts';
import {
  clearLoginFailures,
  createSession,
  destroySession,
  destroyUserSessions,
  hashPassword,
  loadUser,
  loginRateLimit,
  recordLoginFailure,
  requireAdmin,
  requireAuth,
  rowToUser,
  verifyLogin,
} from './auth.ts';
import {canRead, canWrite, filterRead} from './permissions.ts';
import {assembleState, deleteRecord, getRecord, getSetting, listCollection, setSetting, transaction, upsertRecord} from './store.ts';
import {importState} from './importState.ts';
import {dbViewer} from './dbviewer.ts';

migrate();
const app = express();
const PORT = Number(process.env.PORT || 3001);
const isProd = process.env.NODE_ENV === 'production';

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use(express.json({limit: '50mb'}));
app.use(loadUser);

// Perlindungan CSRF: request yang mengubah data wajib membawa header kustom (memicu preflight CORS)
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers['x-requested-with'] !== 'satap') {
    res.status(403).json({error: 'Header X-Requested-With: satap wajib.'});
    return;
  }
  next();
});

const wrap =
  (fn: (req: Request, res: Response) => void) => (req: Request, res: Response, next: NextFunction) => {
    try {
      fn(req, res);
    } catch (e) {
      next(e);
    }
  };

// ---------- Publik (untuk halaman login) ----------
app.get('/api/health', (_req, res) => res.json({ok: true}));
app.get(
  '/api/public',
  wrap((_req, res) => {
    const activeId = getSetting<string>('activePeriodId');
    const activePeriod = (activeId && getRecord('periods', activeId)) || listCollection('periods')[0] || null;
    res.json({schoolProfile: getSetting('schoolProfile'), loginConfig: getSetting('loginConfig'), activePeriod});
  })
);

// ---------- Auth ----------
app.post(
  '/api/auth/login',
  wrap((req, res) => {
    const {username, password} = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({error: 'Username dan password wajib diisi.'});
      return;
    }
    const key = `${req.ip}|${username.toLowerCase()}`;
    if (!loginRateLimit(key)) {
      res.status(429).json({error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.'});
      return;
    }
    const user = verifyLogin(username.trim(), password);
    if (!user) {
      recordLoginFailure(key);
      res.status(401).json({error: 'Username atau password salah, atau akun nonaktif.'});
      return;
    }
    clearLoginFailures(key);
    createSession(res, user.id);
    res.json({user});
  })
);
app.post('/api/auth/logout', (req, res) => {
  destroySession(req, res);
  res.json({ok: true});
});
app.get('/api/auth/me', requireAuth, (req, res) => res.json({user: req.user}));
app.post(
  '/api/auth/change-password',
  requireAuth,
  wrap((req, res) => {
    const {oldPassword, newPassword} = req.body ?? {};
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({error: 'Password baru minimal 8 karakter.'});
      return;
    }
    if (!verifyLogin(req.user!.username, String(oldPassword ?? ''))) {
      res.status(400).json({error: 'Password lama salah.'});
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
    destroyUserSessions(req.user!.id);
    createSession(res, req.user!.id);
    res.json({ok: true});
  })
);

// ---------- Manajemen akun (admin) ----------
app.get(
  '/api/users',
  requireAuth,
  requireAdmin,
  wrap((_req, res) => {
    res.json(db.prepare('SELECT * FROM users ORDER BY rowid').all().map(rowToUser));
  })
);
function writeUser(body: any, id: string, isNew: boolean, selfId?: string): void {
  const b = body ?? {};
  if (isNew) {
    if (!b.username || !b.password || !b.role || !b.namaLengkap) throw new HttpError(400, 'username, password, role, namaLengkap wajib.');
    if (String(b.password).length < 8) throw new HttpError(400, 'Password minimal 8 karakter.');
    if (!['ADMIN', 'GURU', 'STAF'].includes(b.role)) throw new HttpError(400, 'Role tidak valid.');
    db.prepare(
      `INSERT INTO users (id, username, password_hash, role, nama_lengkap, active, guru_id, staf_id, akses_sarpras, akses_keuangan, tugas_tambahan)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    ).run(id, String(b.username).trim(), hashPassword(b.password), b.role, b.namaLengkap, b.active === false ? 0 : 1,
      b.guruId ?? null, b.stafId ?? null, b.aksesSarpras ? 1 : 0, b.aksesKeuangan ? 1 : 0, b.tugasTambahan ?? null);
    return;
  }
  const cur = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
  if (!cur) throw new HttpError(404, 'Akun tidak ditemukan.');
  if (b.password !== undefined) {
    if (String(b.password).length < 8) throw new HttpError(400, 'Password minimal 8 karakter.');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(b.password), id);
    if (!(selfId && selfId === id)) destroyUserSessions(id);
  }
  db.prepare(
    `UPDATE users SET username=?, role=?, nama_lengkap=?, active=?, guru_id=?, staf_id=?, akses_sarpras=?, akses_keuangan=?, tugas_tambahan=? WHERE id=?`
  ).run(
    b.username ?? cur.username, b.role ?? cur.role, b.namaLengkap ?? cur.nama_lengkap,
    b.active === undefined ? cur.active : b.active ? 1 : 0,
    b.guruId === undefined ? cur.guru_id : b.guruId, b.stafId === undefined ? cur.staf_id : b.stafId,
    b.aksesSarpras === undefined ? cur.akses_sarpras : b.aksesSarpras ? 1 : 0,
    b.aksesKeuangan === undefined ? cur.akses_keuangan : b.aksesKeuangan ? 1 : 0,
    b.tugasTambahan === undefined ? cur.tugas_tambahan : b.tugasTambahan, id
  );
  if (b.active === false) destroyUserSessions(id);
}
class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
app.post('/api/users', requireAuth, requireAdmin, wrap((req, res) => {
  const id = req.body?.id || `usr-${crypto.randomUUID()}`;
  writeUser(req.body, id, true);
  res.status(201).json(rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)));
}));
app.patch('/api/users/:id', requireAuth, requireAdmin, wrap((req, res) => {
  writeUser(req.body, req.params.id, false, req.user!.id);
  res.json(rowToUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id)));
}));
app.delete('/api/users/:id', requireAuth, requireAdmin, wrap((req, res) => {
  if (req.params.id === req.user!.id) throw new HttpError(400, 'Tidak bisa menghapus akun sendiri.');
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ok: true});
}));

// ---------- Snapshot state (tahap migrasi frontend) ----------
app.get(
  '/api/state',
  requireAuth,
  wrap((req, res) => {
    const state = assembleState();
    for (const name of Object.keys(COLLECTIONS) as CollectionName[]) {
      state[name] = canRead(req.user!, name) ? filterRead(req.user!, name, state[name]) : [];
    }
    // Akun hanya untuk admin, tanpa password (password selalu kosong di klien)
    state.accounts =
      req.user!.role === 'ADMIN'
        ? db.prepare('SELECT * FROM users ORDER BY rowid').all().map((r: any) => ({...rowToUser(r), password: ''}))
        : [];
    if (req.user!.role !== 'ADMIN') {
      // Notifikasi terbaca hanya milik sendiri
      const own = state.readNotificationsByUser?.[req.user!.id];
      state.readNotificationsByUser = own ? {[req.user!.id]: own} : {};
    }
    res.json({state, user: req.user});
  })
);

// ---------- Pengaturan tunggal ----------
app.put(
  '/api/settings/:key',
  requireAuth,
  wrap((req, res) => {
    const key = req.params.key as SettingKey;
    if (!SETTING_KEYS.includes(key)) throw new HttpError(404, 'Pengaturan tidak dikenal.');
    if (key === 'readNotificationsByUser') {
      const all = getSetting<Record<string, string[]>>(key) ?? {};
      const ids = req.body?.value;
      if (!Array.isArray(ids)) throw new HttpError(400, 'value harus array.');
      all[req.user!.id] = ids.map(String);
      setSetting(key, all);
      res.json({ok: true});
      return;
    }
    if (req.user!.role !== 'ADMIN') throw new HttpError(403, 'Hanya admin.');
    setSetting(key, req.body?.value);
    res.json({ok: true});
  })
);

// ---------- CRUD koleksi ----------
function collectionOf(req: Request): CollectionName {
  const name = req.params.collection as CollectionName;
  if (!(name in COLLECTIONS)) throw new HttpError(404, 'Koleksi tidak dikenal.');
  return name;
}

app.get('/api/c/:collection', requireAuth, wrap((req, res) => {
  const name = collectionOf(req);
  if (!canRead(req.user!, name)) throw new HttpError(403, 'Tidak punya akses.');
  const periodId = typeof req.query.periodId === 'string' ? req.query.periodId : undefined;
  res.json(filterRead(req.user!, name, listCollection(name, periodId)));
}));

app.put('/api/c/:collection/:id', requireAuth, wrap((req, res) => {
  const name = collectionOf(req);
  const incoming = req.body;
  if (!incoming || typeof incoming !== 'object' || incoming.id !== req.params.id) {
    throw new HttpError(400, 'Body harus objek dengan id sama dengan URL.');
  }
  const existing = getRecord(name, req.params.id);
  if (!canWrite(req.user!, name, existing, incoming)) throw new HttpError(403, 'Tidak punya akses menulis.');
  if (name === 'activityLogs') {
    // Jejak audit tidak boleh dipalsukan klien
    incoming.userId = req.user!.id;
    incoming.userName = req.user!.namaLengkap;
    incoming.role = req.user!.role;
    incoming.timestamp = new Date().toISOString();
  }
  upsertRecord(name, incoming);
  res.status(existing ? 200 : 201).json(incoming);
}));

app.delete('/api/c/:collection/:id', requireAuth, wrap((req, res) => {
  const name = collectionOf(req);
  const existing = getRecord(name, req.params.id);
  if (!existing) throw new HttpError(404, 'Data tidak ditemukan.');
  if (name === 'activityLogs' || !canWrite(req.user!, name, existing, null)) throw new HttpError(403, 'Tidak punya akses menghapus.');
  deleteRecord(name, req.params.id);
  res.json({ok: true});
}));

// ---------- Batch (dipakai sinkronisasi frontend; atomik dalam satu transaksi) ----------
type BatchOp =
  | {op: 'put'; c: CollectionName; rec: Record<string, any>}
  | {op: 'del'; c: CollectionName; id: string}
  | {op: 'setting'; key: SettingKey; value: unknown}
  | {op: 'userPut'; user: Record<string, any>}
  | {op: 'userDel'; id: string};

app.post('/api/batch', requireAuth, wrap((req, res) => {
  const ops: BatchOp[] = req.body?.ops;
  if (!Array.isArray(ops) || ops.length > 5000) throw new HttpError(400, 'ops tidak valid.');
  const user = req.user!;
  transaction(() => {
    for (const o of ops) {
      if (o.op === 'put' || o.op === 'del') {
        if (!(o.c in COLLECTIONS)) throw new HttpError(400, `Koleksi tidak dikenal: ${o.c}`);
        const id = o.op === 'put' ? o.rec?.id : o.id;
        if (typeof id !== 'string' || !id) throw new HttpError(400, 'id wajib.');
        const existing = getRecord(o.c, id);
        if (o.op === 'put') {
          if (!canWrite(user, o.c, existing, o.rec)) throw new HttpError(403, `Tidak punya akses menulis ke ${o.c}.`);
          if (o.c === 'activityLogs') {
            o.rec.userId = user.id;
            o.rec.userName = user.namaLengkap;
            o.rec.role = user.role;
          }
          upsertRecord(o.c, o.rec);
          // Staf yang membuat profil pertamanya: tautkan ke akunnya
          if (o.c === 'stafs' && !existing && user.role === 'STAF' && !user.stafId) {
            db.prepare('UPDATE users SET staf_id = ? WHERE id = ?').run(o.rec.id, user.id);
          }
        } else if (existing) {
          if (o.c === 'activityLogs' || !canWrite(user, o.c, existing, null)) throw new HttpError(403, `Tidak punya akses menghapus dari ${o.c}.`);
          deleteRecord(o.c, id);
        }
      } else if (o.op === 'setting') {
        if (!SETTING_KEYS.includes(o.key)) throw new HttpError(400, 'Pengaturan tidak dikenal.');
        if (o.key === 'readNotificationsByUser') {
          const all = getSetting<Record<string, string[]>>(o.key) ?? {};
          const mine = (o.value as Record<string, string[]>)?.[user.id];
          all[user.id] = Array.isArray(mine) ? mine.map(String) : [];
          setSetting(o.key, all);
        } else {
          if (user.role !== 'ADMIN') throw new HttpError(403, 'Hanya admin yang boleh mengubah pengaturan.');
          setSetting(o.key, o.value);
        }
      } else if (o.op === 'userPut' || o.op === 'userDel') {
        if (user.role !== 'ADMIN') throw new HttpError(403, 'Hanya admin yang boleh mengelola akun.');
        if (o.op === 'userDel') {
          if (o.id === user.id) throw new HttpError(400, 'Tidak bisa menghapus akun sendiri.');
          db.prepare('DELETE FROM users WHERE id = ?').run(o.id);
        } else {
          const exists = !!db.prepare('SELECT 1 FROM users WHERE id = ?').get(o.user?.id);
          const {password, ...rest} = o.user ?? {};
          writeUser(password ? {...rest, password} : rest, o.user?.id, !exists, user.id);
        }
      } else {
        throw new HttpError(400, 'Operasi tidak dikenal.');
      }
    }
  });
  res.json({ok: true});
}));

// ---------- File upload (disk + metadata SQL) ----------
const MAX_FILE = 50 * 1024 * 1024;
const ALLOWED_MIME = /^(image\/(png|jpe?g|webp|gif)|application\/pdf|video\/(mp4|webm)|application\/(vnd\.openxmlformats-officedocument\..+|msword|vnd\.ms-excel|vnd\.ms-powerpoint))$/;

app.post(
  '/api/files',
  requireAuth,
  express.raw({type: () => true, limit: MAX_FILE}),
  wrap((req, res) => {
    const mime = String(req.headers['content-type'] || '').split(';')[0].trim();
    if (!ALLOWED_MIME.test(mime)) throw new HttpError(415, 'Tipe file tidak diizinkan.');
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new HttpError(400, 'File kosong.');
    const id = `media_${crypto.randomUUID()}`;
    const rawName = decodeURIComponent(String(req.headers['x-file-name'] || 'lampiran'));
    const name = path.basename(rawName).slice(0, 200);
    fs.writeFileSync(path.join(UPLOAD_DIR, id), req.body);
    db.prepare('INSERT INTO files (id, name, mime_type, size, path, uploaded_by, created_at) VALUES (?,?,?,?,?,?,?)').run(
      id, name, mime, req.body.length, id, req.user!.id, new Date().toISOString()
    );
    res.status(201).json({id, name, mimeType: mime, size: req.body.length});
  })
);

app.get('/api/files/:id', requireAuth, wrap((req, res) => {
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(req.params.id) as any;
  if (!f) throw new HttpError(404, 'File tidak ditemukan.');
  const full = path.join(UPLOAD_DIR, path.basename(f.path));
  res.setHeader('Content-Type', f.mime_type);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  res.sendFile(full);
}));

app.delete('/api/files/:id', requireAuth, wrap((req, res) => {
  const f = db.prepare('SELECT * FROM files WHERE id = ?').get(req.params.id) as any;
  if (!f) throw new HttpError(404, 'File tidak ditemukan.');
  if (req.user!.role !== 'ADMIN' && f.uploaded_by !== req.user!.id) throw new HttpError(403, 'Bukan file Anda.');
  fs.rmSync(path.join(UPLOAD_DIR, path.basename(f.path)), {force: true});
  db.prepare('DELETE FROM files WHERE id = ?').run(f.id);
  res.json({ok: true});
}));

// ---------- Backup / restore (admin) ----------
app.get('/api/admin/export', requireAuth, requireAdmin, wrap((_req, res) => {
  res.json({exportedAt: new Date().toISOString(), data: assembleState()});
}));
app.post('/api/admin/import', requireAuth, requireAdmin, wrap((req, res) => {
  const candidate = req.body?.data ?? req.body;
  if (!candidate?.schoolProfile || !Array.isArray(candidate?.siswas)) throw new HttpError(400, 'Format backup tidak valid.');
  // Backup lama (localStorage) berisi password teks biasa pada `accounts`; di-hash saat impor.
  const out = importState(candidate, {keepPasswords: true});
  res.json({ok: true, counts: out.counts});
}));

// ---------- Penjelajah database (admin, read-only) ----------
app.use(dbViewer);

// ---------- Frontend produksi ----------
if (isProd) {
  const dist = path.resolve('dist');
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use('/api', (_req, res) => res.status(404).json({error: 'Endpoint tidak ditemukan.'}));
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({error: err.message});
    return;
  }
  if (String(err?.message).includes('UNIQUE')) {
    res.status(409).json({error: 'Data sudah ada (duplikat).'});
    return;
  }
  console.error(err);
  res.status(err?.status || 500).json({error: err?.status ? err.message : 'Terjadi kesalahan server.'});
});

app.listen(PORT, () => console.log(`Satap API berjalan di http://localhost:${PORT}`));
