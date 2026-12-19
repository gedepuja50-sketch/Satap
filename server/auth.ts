// Autentikasi: password di-hash (bcrypt), sesi disimpan di SQLite, token acak di cookie httpOnly
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import type {NextFunction, Request, Response} from 'express';
import {db, type Q} from './db.ts';

export const COOKIE = 'satap_sid';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 jam
const isProd = process.env.NODE_ENV === 'production';

export interface AuthUser {
  id: string;
  username: string;
  role: 'ADMIN' | 'GURU' | 'STAF';
  namaLengkap: string;
  active: boolean;
  guruId?: string;
  stafId?: string;
  aksesSarpras: boolean;
  aksesKeuangan: boolean;
  tugasTambahan?: string;
}
declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function rowToUser(r: any): AuthUser {
  return {
    id: r.id,
    username: r.username,
    role: r.role,
    namaLengkap: r.nama_lengkap,
    active: !!r.active,
    guruId: r.guru_id ?? undefined,
    stafId: r.staf_id ?? undefined,
    aksesSarpras: !!r.akses_sarpras,
    aksesKeuangan: !!r.akses_keuangan,
    tugasTambahan: r.tugas_tambahan ?? undefined,
  };
}

export const hashPassword = (p: string) => bcrypt.hashSync(p, 10);

export async function verifyLogin(username: string, password: string): Promise<AuthUser | null> {
  const [rows] = await db.query('SELECT * FROM users WHERE username = ?', [username]);
  const row = (rows as any[])[0];
  // Bandingkan hash walau user tidak ada, agar waktu respons tidak membocorkan username
  const hash = row?.password_hash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali';
  const ok = bcrypt.compareSync(password, hash);
  if (!row || !ok || !row.active) return null;
  return rowToUser(row);
}

export async function createSession(res: Response, userId: string): Promise<void> {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query('DELETE FROM sessions WHERE expires_at < ?', [Date.now()]);
  await db.query('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [
    sha(token),
    userId,
    Date.now() + SESSION_TTL_MS,
  ]);
  res.cookie(COOKIE, token, {httpOnly: true, sameSite: 'lax', secure: isProd, maxAge: SESSION_TTL_MS, path: '/'});
}

export async function destroySession(req: Request, res: Response): Promise<void> {
  const token = readCookie(req, COOKIE);
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = ?', [sha(token)]);
  res.clearCookie(COOKIE, {path: '/'});
}

export async function destroyUserSessions(userId: string, q: Q = db): Promise<void> {
  await q.query('DELETE FROM sessions WHERE user_id = ?', [userId]);
}

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

// Pasang req.user bila sesi valid
export function loadUser(req: Request, _res: Response, next: NextFunction): void {
  const token = readCookie(req, COOKIE);
  if (!token) {
    next();
    return;
  }
  db.query(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.active = 1`,
    [sha(token), Date.now()]
  )
    .then(([rows]) => {
      const row = (rows as any[])[0];
      if (row) req.user = rowToUser(row);
      next();
    })
    .catch(next);
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({error: 'Belum login.'});
    return;
  }
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.user?.role !== 'ADMIN') {
    res.status(403).json({error: 'Hanya admin yang boleh melakukan ini.'});
    return;
  }
  next();
}

// Pembatas percobaan login sederhana (in-memory): 8 gagal / 15 menit per IP+username
const attempts = new Map<string, {n: number; reset: number}>();
export function loginRateLimit(key: string): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) return true;
  return a.n < 8;
}
export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) attempts.set(key, {n: 1, reset: now + 15 * 60 * 1000});
  else a.n++;
}
export function clearLoginFailures(key: string): void {
  attempts.delete(key);
}
