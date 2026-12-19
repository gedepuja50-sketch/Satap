// Klien HTTP untuk server Satap (cookie sesi httpOnly, same-origin / proxy Vite)
import type {SchoolDatabaseState, UserAccount} from '../types/school';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'satap',
        ...(body !== undefined ? {'Content-Type': 'application/json'} : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      ...init,
    });
  } catch {
    throw new ApiError(0, 'Tidak dapat terhubung ke server.');
  }
  if (!res.ok) {
    let msg = `Permintaan gagal (${res.status}).`;
    try {
      msg = (await res.json()).error || msg;
    } catch {
      /* abaikan */
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

export type BatchOp =
  | {op: 'put'; c: string; rec: unknown}
  | {op: 'del'; c: string; id: string}
  | {op: 'setting'; key: string; value: unknown}
  | {op: 'userPut'; user: unknown}
  | {op: 'userDel'; id: string};

export interface PublicInfo {
  schoolProfile: SchoolDatabaseState['schoolProfile'];
  loginConfig: SchoolDatabaseState['loginConfig'];
  activePeriod: SchoolDatabaseState['periods'][number] | null;
}

export const api = {
  publicInfo: () => request<PublicInfo>('GET', '/api/public'),
  me: () => request<{user: UserAccount}>('GET', '/api/auth/me'),
  login: (username: string, password: string) =>
    request<{user: UserAccount}>('POST', '/api/auth/login', {username, password}),
  logout: () => request<{ok: true}>('POST', '/api/auth/logout', {}),
  changePassword: (oldPassword: string, newPassword: string) =>
    request<{ok: true}>('POST', '/api/auth/change-password', {oldPassword, newPassword}),
  state: () => request<{state: SchoolDatabaseState; user: UserAccount}>('GET', '/api/state'),
  batch: (ops: BatchOp[]) => request<{ok: true}>('POST', '/api/batch', {ops}),
  exportBackup: () => request<{data: SchoolDatabaseState}>('GET', '/api/admin/export'),
  importBackup: (data: unknown) =>
    request<{ok: true; counts: Record<string, number>}>('POST', '/api/admin/import', {data}),
};
