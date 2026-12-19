// Penjelajah database berbasis web (khusus ADMIN, READ-ONLY). Buka: /admin/db
import {Router, type Request, type Response} from 'express';
import {db, DB_CONFIG} from './db.ts';
import {requireAdmin, requireAuth} from './auth.ts';

const HIDDEN_COLUMNS = new Set(['password_hash', 'token_hash']);
const BLOCKED_IN_QUERY = /password_hash|token_hash|\bsessions\b|\binto\s+(outfile|dumpfile|@)|\bsleep\s*\(|\bbenchmark\s*\(|\bload_file\s*\(|information_schema|mysql\./i;
const MAX_ROWS = 500;

function maskRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((r) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(r)) o[k] = HIDDEN_COLUMNS.has(k) ? '••• (disembunyikan)' : v;
    return o;
  });
}

async function tableNames(): Promise<string[]> {
  const [rows] = await db.query('SELECT table_name AS name FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name', [
    DB_CONFIG.database,
  ]);
  return (rows as any[]).map((r) => r.name ?? r.TABLE_NAME);
}

// Jalankan satu query di dalam transaksi READ ONLY: MySQL menolak perubahan data apa pun
async function readOnly<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const conn = await db.getConnection();
  try {
    // Batas waktu query (MySQL: max_execution_time ms; MariaDB: max_statement_time detik); abaikan bila tidak didukung
    await conn.query('SET SESSION max_execution_time = 5000').catch(() => conn.query('SET SESSION max_statement_time = 5').catch(() => {}));
    await conn.query('START TRANSACTION READ ONLY');
    const [rows] = await conn.query(sql, params);
    return rows as T[];
  } finally {
    await conn.query('ROLLBACK').catch(() => {});
    conn.release();
  }
}

export const dbViewer = Router();
const wrapA = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: (e?: unknown) => void) =>
  fn(req, res).catch(next);

dbViewer.get('/api/admin/db/tables', requireAuth, requireAdmin, wrapA(async (_req, res) => {
  const out = [];
  for (const name of await tableNames()) {
    const [r] = await readOnly<{c: number}>(`SELECT COUNT(*) AS c FROM \`${name}\``);
    out.push({name, rows: Number(r.c)});
  }
  res.json(out);
}));

dbViewer.get('/api/admin/db/table/:name', requireAuth, requireAdmin, wrapA(async (req, res) => {
  const name = req.params.name;
  if (!(await tableNames()).includes(name)) {
    res.status(404).json({error: 'Tabel tidak ditemukan.'});
    return;
  }
  const limit = Math.min(Number(req.query.limit) || 50, MAX_ROWS);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const rows = await readOnly<Record<string, unknown>>(`SELECT * FROM \`${name}\` LIMIT ? OFFSET ?`, [limit, offset]);
  const [t] = await readOnly<{c: number}>(`SELECT COUNT(*) AS c FROM \`${name}\``);
  res.json({total: Number(t.c), limit, offset, rows: maskRows(rows)});
}));

dbViewer.post('/api/admin/db/query', requireAuth, requireAdmin, wrapA(async (req, res) => {
  const sql = String(req.body?.sql ?? '').trim().replace(/;+\s*$/, '');
  if (!/^(select|with)\b/i.test(sql) || sql.includes(';')) {
    res.status(400).json({error: 'Hanya satu perintah SELECT yang diizinkan.'});
    return;
  }
  if (BLOCKED_IN_QUERY.test(sql)) {
    res.status(400).json({error: 'Query memuat tabel/kolom/fungsi yang tidak diizinkan (hash password, sesi, information_schema, dll).'});
    return;
  }
  try {
    const rows = await readOnly<Record<string, unknown>>(sql);
    res.json({total: rows.length, truncated: rows.length > MAX_ROWS, rows: maskRows(rows.slice(0, MAX_ROWS))});
  } catch (e) {
    res.status(400).json({error: e instanceof Error ? e.message : 'Query gagal.'});
  }
}));

const PAGE = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Database Satap (read-only)</title>
<style>
body{font:14px system-ui,sans-serif;margin:0;display:flex;height:100vh;color:#0f172a}
aside{width:230px;border-right:1px solid #e2e8f0;overflow:auto;background:#f8fafc;padding:12px}
main{flex:1;overflow:auto;padding:16px}
h1{font-size:15px;margin:0 0 10px} .t{display:block;width:100%;text-align:left;padding:6px 8px;border:0;background:none;cursor:pointer;border-radius:6px}
.t:hover,.t.on{background:#ccfbf1} .n{color:#64748b;float:right}
table{border-collapse:collapse;font-size:12px} th,td{border:1px solid #e2e8f0;padding:4px 8px;max-width:360px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;vertical-align:top}
th{background:#f1f5f9;position:sticky;top:0} textarea{width:100%;height:70px;font:12px ui-monospace,monospace}
button.a{background:#0f766e;color:#fff;border:0;border-radius:6px;padding:6px 12px;cursor:pointer;margin:6px 6px 6px 0} .err{color:#b91c1c} .muted{color:#64748b}
</style></head><body>
<aside><h1>Database Satap <span class="muted">(read-only, MySQL)</span></h1><div id="tables">Memuat...</div></aside>
<main>
<textarea id="sql" placeholder="SELECT JSON_UNQUOTE(JSON_EXTRACT(data,'$.nama')) AS nama FROM siswas LIMIT 20"></textarea>
<div><button class="a" id="run">Jalankan SELECT</button><span id="info" class="muted"></span></div>
<div id="out"></div></main>
<script>
const H={'X-Requested-With':'satap','Content-Type':'application/json'};
const $=id=>document.getElementById(id); let cur=null, off=0;
async function j(u,o){const r=await fetch(u,{credentials:'same-origin',headers:H,...o});const b=await r.json().catch(()=>({}));if(!r.ok)throw new Error(b.error||r.status);return b}
function render(rows){const out=$('out');out.textContent='';if(!rows.length){out.textContent='(kosong)';return}
 const cols=Object.keys(rows[0]);const t=document.createElement('table');const hr=t.insertRow();
 cols.forEach(c=>{const th=document.createElement('th');th.textContent=c;hr.appendChild(th)});
 rows.forEach(r=>{const tr=t.insertRow();cols.forEach(c=>{const td=tr.insertCell();const v=r[c];td.textContent=v===null?'NULL':String(v);td.title=td.textContent})});out.appendChild(t)}
async function load(name,o=0){cur=name;off=o;document.querySelectorAll('.t').forEach(b=>b.classList.toggle('on',b.dataset.n===name));
 try{const d=await j('/api/admin/db/table/'+encodeURIComponent(name)+'?limit=50&offset='+o);
 $('info').textContent=name+': baris '+(o+1)+'–'+(o+d.rows.length)+' dari '+d.total;render(d.rows);
 const out=$('out');const nav=document.createElement('div');
 if(o>0){const b=document.createElement('button');b.className='a';b.textContent='‹ Sebelumnya';b.onclick=()=>load(name,o-50);nav.appendChild(b)}
 if(o+50<d.total){const b=document.createElement('button');b.className='a';b.textContent='Berikutnya ›';b.onclick=()=>load(name,o+50);nav.appendChild(b)}
 out.prepend(nav)}catch(e){$('out').innerHTML='<p class="err"></p>';$('out').firstChild.textContent=e.message}}
$('run').onclick=async()=>{try{const d=await j('/api/admin/db/query',{method:'POST',body:JSON.stringify({sql:$('sql').value})});
 $('info').textContent=d.total+' baris'+(d.truncated?' (ditampilkan 500 pertama)':'');render(d.rows)}catch(e){$('out').innerHTML='<p class="err"></p>';$('out').firstChild.textContent=e.message}};
(async()=>{try{const ts=await j('/api/admin/db/tables');const box=$('tables');box.textContent='';
 ts.forEach(t=>{const b=document.createElement('button');b.className='t';b.dataset.n=t.name;b.innerHTML='<span class="n">'+t.rows+'</span>';b.prepend(t.name);b.onclick=()=>load(t.name);box.appendChild(b)});
 if(ts[0])load(ts[0].name)}catch(e){$('tables').innerHTML='';$('out').innerHTML='<p class="err">Akses ditolak. Login sebagai admin di aplikasi dulu, lalu muat ulang halaman ini. ('+e.message+')</p>'}})();
</script></body></html>`;

dbViewer.get('/admin/db', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'");
  res.send(PAGE);
});
