// Test-Doppel für den Teil der supabase-js-API, den die Synchronisierung nutzt –
// aber gegen eine ECHTE Postgres-Datenbank mit dem echten Schema: Jede Abfrage
// läuft als Rolle `authenticated` mit gesetzter JWT-Kennung, sodass Row Level
// Security, Trigger und RPCs genau wie in Supabase greifen.

import pg from 'pg';

// Zeitstempel wie PostgREST als ISO-Text liefern
pg.types.setTypeParser(1184, (v: string) => v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));

type Filter = { col: string; op: '=' | '>=' | '>'; val: unknown };
type Result = { data: unknown; error: { message: string; code?: string } | null };

const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`ungültiger Bezeichner ${s}`);
  return `"${s}"`;
};
const val = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

export class PgSupabase {
  pool: pg.Pool;
  uid: string;
  online = true;
  constructor(pool: pg.Pool, uid: string) {
    this.pool = pool;
    this.uid = uid;
  }

  async run(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    if (!this.online) throw Object.assign(new Error('Failed to fetch'), { code: 'offline' });
    const c = await this.pool.connect();
    try {
      await c.query('begin');
      await c.query('set local role authenticated');
      await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: this.uid, role: 'authenticated', session_id: this.uid, aal: 'aal1' })]);
      const r = await c.query(sql, params);
      await c.query('commit');
      return r;
    } catch (e) {
      await c.query('rollback').catch(() => undefined);
      throw e;
    } finally {
      c.release();
    }
  }

  from(table: string) {
    return new Query(this, table);
  }

  async rpc(fn: string, args: Record<string, unknown> = {}): Promise<Result> {
    const keys = Object.keys(args);
    const sql = `select public.${ident(fn)}(${keys.map((k, i) => `${ident(k)} => $${i + 1}`).join(', ')}) as r`;
    try {
      const r = await this.run(sql, keys.map((k) => val(args[k])));
      return { data: r.rows[0]?.r ?? null, error: null };
    } catch (e) {
      const err = e as { message: string; code?: string };
      return { data: null, error: { message: err.message, code: err.code } };
    }
  }
}

class Query implements PromiseLike<Result> {
  private op: 'select' | 'upsert' | 'update' = 'select';
  private cols = '*';
  private filters: Filter[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private lim: number | null = null;
  private row: Record<string, unknown> | null = null;
  private mode: 'many' | 'single' | 'maybe' = 'many';
  private returning = false;
  private db: PgSupabase;
  private table: string;
  constructor(db: PgSupabase, table: string) {
    this.db = db;
    this.table = table;
  }
  select(cols = '*') {
    if (this.op === 'select') this.cols = cols;
    else this.returning = true, (this.cols = cols);
    return this;
  }
  upsert(row: Record<string, unknown>) {
    this.op = 'upsert';
    this.row = row;
    return this;
  }
  update(row: Record<string, unknown>) {
    this.op = 'update';
    this.row = row;
    return this;
  }
  eq(col: string, v: unknown) {
    this.filters.push({ col, op: '=', val: v });
    return this;
  }
  gte(col: string, v: unknown) {
    this.filters.push({ col, op: '>=', val: v });
    return this;
  }
  order(col: string, o: { ascending?: boolean } = {}) {
    this.orderBy = { col, asc: o.ascending !== false };
    return this;
  }
  limit(n: number) {
    this.lim = n;
    return this;
  }
  single() {
    this.mode = 'single';
    return this;
  }
  maybeSingle() {
    this.mode = 'maybe';
    return this;
  }
  private cols_() {
    return this.cols === '*' ? '*' : this.cols.split(',').map((c) => ident(c.trim())).join(', ');
  }
  private async exec(): Promise<Result> {
    const params: unknown[] = [];
    const p = (v: unknown) => (params.push(val(v)), `$${params.length}`);
    const where = this.filters.length ? ` where ${this.filters.map((f) => `${ident(f.col)} ${f.op} ${p(f.val)}`).join(' and ')}` : '';
    const t = `public.${ident(this.table)}`;
    let sql: string;
    if (this.op === 'select') {
      sql = `select ${this.cols_()} from ${t}${where}${this.orderBy ? ` order by ${ident(this.orderBy.col)} ${this.orderBy.asc ? 'asc' : 'desc'}` : ''}${this.lim ? ` limit ${this.lim}` : ''}`;
    } else if (this.op === 'upsert') {
      const keys = Object.keys(this.row!);
      sql = `insert into ${t} (${keys.map(ident).join(', ')}) values (${keys.map((k) => p(this.row![k])).join(', ')}) on conflict (id) do update set ${keys
        .filter((k) => k !== 'id')
        .map((k) => `${ident(k)} = excluded.${ident(k)}`)
        .join(', ')} returning ${this.returning ? this.cols_() : 'id'}`;
    } else {
      const keys = Object.keys(this.row!);
      sql = `update ${t} set ${keys.map((k) => `${ident(k)} = ${p(this.row![k])}`).join(', ')}${where} returning ${this.returning ? this.cols_() : 'id'}`;
    }
    try {
      const r = await this.db.run(sql, params);
      if (this.mode === 'single') {
        if (r.rows.length !== 1) return { data: null, error: { message: `erwartet 1 Zeile, erhalten ${r.rows.length}`, code: 'PGRST116' } };
        return { data: r.rows[0], error: null };
      }
      if (this.mode === 'maybe') return { data: r.rows[0] ?? null, error: null };
      return { data: r.rows, error: null };
    } catch (e) {
      const err = e as { message: string; code?: string };
      return { data: null, error: { message: err.message, code: err.code } };
    }
  }
  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return this.exec().then(ok, bad);
  }
}

/** Frische Testdatenbank mit Supabase-Nachbildung und allen Migrationen. */
export async function freshDatabase(name: string): Promise<pg.Pool> {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const admin = new pg.Client({ database: 'postgres' });
  await admin.connect();
  await admin.query(`drop database if exists ${ident(name)} with (force)`);
  await admin.query(`create database ${ident(name)}`);
  await admin.end();
  const pool = new pg.Pool({ database: name, max: 4, options: '-c timezone=UTC' });
  const root = path.resolve(__dirname, '../..');
  const files = [path.join(root, 'supabase/tests/00_auth_stub.sql'), ...fs.readdirSync(path.join(root, 'supabase/migrations')).sort().map((f) => path.join(root, 'supabase/migrations', f))];
  for (const f of files) await pool.query(fs.readFileSync(f, 'utf8'));
  await pool.query(`set time zone 'UTC'`);
  return pool;
}
