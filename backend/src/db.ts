import mysql, { Pool, PoolConnection, ResultSetHeader } from 'mysql2/promise';
import { config } from './config';
import { SCHEMA, ADDED_COLUMNS, ADDED_INDEXES } from './schema';

// Rows come back already shaped for JSON: TINYINT(1) -> boolean, DECIMAL -> number,
// DATE -> "yyyy-MM-dd", DATETIME -> ISO-8601 UTC string (same shapes the ASP.NET API produced).
function typeCast(field: any, next: () => any): any {
  switch (field.type) {
    case 'TINY':
      if (field.length === 1) {
        const v = field.string();
        return v === null ? null : v === '1';
      }
      return next();
    case 'NEWDECIMAL':
    case 'DECIMAL': {
      const v = field.string();
      return v === null ? null : parseFloat(v);
    }
    case 'DATE':
      return field.string();
    case 'DATETIME':
    case 'TIMESTAMP': {
      const v = field.string();
      return v === null ? null : new Date(v.replace(' ', 'T') + 'Z').toISOString();
    }
    default:
      return next();
  }
}

let pool: Pool | undefined;

export function buildPoolOptions(): mysql.PoolOptions {
  const url = new URL(config.databaseUrl);
  const host = url.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  const sslWanted = config.dbSsl ? config.dbSsl.toLowerCase() === 'true' : !isLocal;
  return {
    host,
    port: url.port ? parseInt(url.port, 10) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    ssl: sslWanted ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
    waitForConnections: true,
    connectionLimit: 10,
    timezone: 'Z',
    charset: 'utf8mb4',
    typeCast,
    // Never let a dropped idle connection (common on serverless databases) surface as an error.
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  };
}

export function getPool(): Pool {
  if (!pool) pool = mysql.createPool(buildPoolOptions());
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) { await pool.end(); pool = undefined; }
}

export type Row = Record<string, any>;
type Params = any[];
export type Queryable = Pool | PoolConnection;

// Converts JS values to what MySQL wants: undefined -> NULL, ISO strings/Dates for DATETIME.
function clean(v: any): any {
  return v === undefined ? null : v;
}

export async function query<T = Row>(sql: string, params: Params = [], conn: Queryable = getPool()): Promise<T[]> {
  const [rows] = await conn.query(sql, params.map(clean));
  return rows as T[];
}

export async function queryOne<T = Row>(sql: string, params: Params = [], conn: Queryable = getPool()): Promise<T | undefined> {
  return (await query<T>(sql, params, conn))[0];
}

export async function scalar<T = number>(sql: string, params: Params = [], conn: Queryable = getPool()): Promise<T | null> {
  const row = await queryOne<Row>(sql, params, conn);
  if (!row) return null;
  const v = Object.values(row)[0];
  return v === undefined ? null : (v as T);
}

export async function insert(table: string, data: Row, conn: Queryable = getPool()): Promise<number> {
  const cols = Object.keys(data);
  const sql = `INSERT INTO ${table} (${cols.map(c => '`' + c + '`').join(',')}) VALUES (${cols.map(() => '?').join(',')})`;
  const [res] = await conn.query<ResultSetHeader>(sql, cols.map(c => clean(data[c])));
  return res.insertId;
}

export async function update(table: string, id: any, data: Row, conn: Queryable = getPool(), idCol = 'id'): Promise<void> {
  const cols = Object.keys(data);
  if (!cols.length) return;
  const sql = `UPDATE ${table} SET ${cols.map(c => '`' + c + '`=?').join(',')} WHERE ${idCol}=?`;
  await conn.query(sql, [...cols.map(c => clean(data[c])), id]);
}

export async function exec(sql: string, params: Params = [], conn: Queryable = getPool()): Promise<number> {
  const [res] = await conn.query<ResultSetHeader>(sql, params.map(clean));
  return res.affectedRows;
}

// Errors that mean "another request got in the way, simply try again": MySQL deadlock / lock wait,
// and TiDB's write-conflict codes.
const RETRYABLE = new Set([1213, 1205, 9007, 8022, 8028]);

// Runs fn inside a transaction; rolls back if it throws. A deadlock or write conflict rolls back and
// runs fn again (up to 4 tries), so two staff saving at the same moment both succeed.
export async function withTx<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (e: any) {
      try { await conn.rollback(); } catch { /* ignore */ }
      if (attempt >= 4 || !RETRYABLE.has(Number(e?.errno))) throw e;
      await new Promise(r => setTimeout(r, 20 * attempt + Math.floor(Math.random() * 40)));
    } finally {
      conn.release();
    }
  }
}

export async function ensureSchema(): Promise<void> {
  for (const ddl of SCHEMA) await getPool().query(ddl);
  for (const c of ADDED_COLUMNS) {
    const [rows]: any = await getPool().query(
      'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ? LIMIT 1',
      [c.table, c.column]);
    if (!rows.length) await getPool().query(`ALTER TABLE \`${c.table}\` ADD COLUMN \`${c.column}\` ${c.ddl}`);
  }
  for (const ix of ADDED_INDEXES) {
    const [rows]: any = await getPool().query(
      'SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1', [ix.table, ix.name]);
    if (!rows.length) await getPool().query(`ALTER TABLE \`${ix.table}\` ADD INDEX \`${ix.name}\` (${ix.columns})`);
  }
}
