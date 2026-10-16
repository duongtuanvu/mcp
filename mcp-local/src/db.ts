import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { assertTestcaseWriteSql } from './security/dbWritePolicy.js';
import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;
export type DbEngine = 'postgres';
export type ConnectionInfo = { name: string; engine: DbEngine; database: string; host: string; port: number };
type DbEntry = ConnectionInfo & { url: string };
type PoolEntry = { url: string; pool: pg.Pool };
const pools = new Map<string, PoolEntry>();
const IDENTIFIER = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;

export function parseDatabaseUrl(name: string, raw: string): DbEntry {
  if (!IDENTIFIER.test(name)) throw new Error(`Invalid connection name: ${name}`);
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error(`Invalid database URL for ${name}`); }
  const protocol = u.protocol.slice(0, -1).toLowerCase();
  if (!['postgres', 'postgresql'].includes(protocol)) {
    throw new Error(`Unsupported database scheme for ${name}: ${protocol}. Only postgres:// or postgresql:// are supported.`);
  }
  if (!u.hostname || !u.pathname || u.pathname === '/') throw new Error(`Database URL for ${name} must include host and database name`);
  if (!u.username) throw new Error(`Database URL for ${name} must include a username`);
  const port = u.port ? Number(u.port) : 5432;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Invalid database port for ${name}`);
  return { name, engine: 'postgres', database: decodeURIComponent(u.pathname.slice(1)), host: u.hostname, port, url: raw };
}

// Read configuration for every tool call, so added/edited aliases take effect
// without restarting MCP. Pools belonging to removed/changed aliases are closed.
export async function connections(): Promise<Map<string, DbEntry>> {
  const entries: Record<string, string> = {};
  try {
    const raw: unknown = JSON.parse(await fs.readFile(config.databasesFile, 'utf8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Expected object of name -> PostgreSQL URL');
    for (const [name, url] of Object.entries(raw)) {
      if (typeof url !== 'string') throw new Error(`URL for ${name} must be a string`);
      entries[name] = url;
    }
  } catch (e) {
    if (!(e instanceof Error && 'code' in e && e.code === 'ENOENT')) throw e;
  }
  const parsed = new Map(Object.entries(entries).map(([name, url]) => [name, parseDatabaseUrl(name, url)]));
  for (const [name, old] of pools) {
    if (parsed.get(name)?.url !== old.url) {
      pools.delete(name);
      void old.pool.end().catch(() => {});
    }
  }
  return parsed;
}

async function getEntry(name?: string): Promise<DbEntry> {
  const all = await connections();
  const selected = name || (all.has('default') ? 'default' : all.keys().next().value);
  if (!selected) throw new Error('No PostgreSQL database configured. Add a connection URL to databases.json.');
  const entry = all.get(selected);
  if (!entry) throw new Error(`Unknown database '${selected}'. Use db_list_connections to see configured aliases.`);
  return entry;
}

export async function listConnections(): Promise<ConnectionInfo[]> {
  return [...(await connections()).values()].map(({ name, engine, database, host, port }) => ({ name, engine, database, host, port }));
}

export async function getConnection(name?: string): Promise<{ entry: DbEntry; pool: pg.Pool }> {
  const entry = await getEntry(name);
  const existing = pools.get(entry.name);
  if (existing && existing.url === entry.url) return { entry, pool: existing.pool };
  const pool = new Pool({
    connectionString: entry.url,
    application_name: 'local-source-multi-postgres-mcp',
  });
  pools.set(entry.name, { url: entry.url, pool });
  return { entry, pool };
}

export async function requirePool(database?: string): Promise<pg.Pool> {
  return (await getConnection(database)).pool;
}

// Remove comments, SQL strings and quoted identifiers from the text inspected
// by the conservative single-statement / first-keyword filter.
export function sqlCodeOnly(sql: string): string {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const c = sql[i]!;
    if (c === "'") {
      out += ' ';
      i++;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "'") { if (sql[i + 1] === "'") { i += 2; continue; } i++; closed = true; break; }
        i++;
      }
      if (!closed) throw new Error('Unterminated SQL string');
      continue;
    }
    if (c === '-' && sql[i + 1] === '-') {
      i += 2;
      while (i < sql.length && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }
    if (c === '/' && sql[i + 1] === '*') {
      i += 2;
      let depth = 1;
      while (i < sql.length && depth > 0) {
        if (sql.slice(i, i + 2) === '/*') { depth++; i += 2; }
        else if (sql.slice(i, i + 2) === '*/') { depth--; i += 2; }
        else i++;
      }
      if (depth) throw new Error('Unterminated SQL comment');
      out += ' ';
      continue;
    }
    if (c === '"') {
      i++;
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === '"') { if (sql[i + 1] === '"') { i += 2; continue; } i++; closed = true; break; }
        i++;
      }
      if (!closed) throw new Error('Unterminated SQL identifier');
      out += ' ';
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

export function assertReadOnlySql(sql: string): string {
  const trimmed = sql.trim();
  if (!trimmed) throw new Error('SQL query is empty.');
  const code = sqlCodeOnly(trimmed);
  if ((code.match(/;/g) ?? []).length > 1 || /;\s*\S/.test(code)) {
    throw new Error('Only one SQL statement is allowed.');
  }
  const firstWord = code.match(/^\s*([a-zA-Z]+)/)?.[1]?.toUpperCase();
  if (!firstWord || !['SELECT', 'WITH', 'EXPLAIN', 'SHOW', 'VALUES'].includes(firstWord)) {
    throw new Error('PostgreSQL query must start with SELECT/WITH/EXPLAIN/SHOW/VALUES.');
  }
  return trimmed.replace(/;\s*$/, '');
}

export async function runReadOnlyQuery(sql: string, params: unknown[] = [], database?: string) {
  const { entry, pool } = await getConnection(database);
  const safeSql = assertReadOnlySql(sql);
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    const result = await client.query(safeSql, params);
    await client.query('ROLLBACK');
    return {
      database: entry.name, engine: entry.engine, command: result.command,
      rowCount: result.rowCount ?? result.rows.length,
      rows: result.rows,
      fields: result.fields.map(f => ({ name: f.name, dataTypeID: f.dataTypeID })),
      truncated: false,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve original error. */ }
    throw error;
  } finally { client.release(); }
}

// Two-phase, opt-in testcase writes. A dry run is rolled back; successful preview
// yields an opaque, one-time ticket required to commit exactly the same SQL/params.
// PostgreSQL sequences and external trigger effects may NOT roll back.
type Preview = {
  database: string;
  // Pin the exact connection target; never commit if databases.json changed.
  targetUrl: string;
  sql: string;
  params: unknown[];
  affectedRows: number;
};
const previews = new Map<string, Preview>();

async function authorizeWrite(database?: string): Promise<DbEntry> {
  const entry = await getEntry(database);
  return entry;
}

/** Transaction core exported for safety regression tests with a mock client. */
export async function executeWriteTransaction(
  client: pg.PoolClient,
  sql: string,
  params: unknown[],
  commit: boolean,
  expectedRows?: number,
) {
  try {
    await client.query('BEGIN READ WRITE');
    const result = await client.query(sql, params);
    const affectedRows = result.rowCount ?? 0;
    if (commit && expectedRows !== undefined && affectedRows !== expectedRows) {
      throw new Error(`Affected rows changed since preview (${expectedRows} -> ${affectedRows}). Transaction rolled back; preview again.`);
    }
    await client.query(commit ? 'COMMIT' : 'ROLLBACK');
    return { affectedRows, command: result.command, rows: result.rows, truncated: false };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve original error. */ }
    throw error;
  }
}

async function runDml(sql: string, params: unknown[], database: string, commit: boolean, expectedRows?: number) {
  const { pool } = await getConnection(database);
  const client = await pool.connect();
  try {
    return await executeWriteTransaction(client, sql, params, commit, expectedRows);
  } finally { client.release(); }
}

export async function previewTestcaseWrite(sql: string, params: unknown[] = [], database?: string) {
  const entry = await authorizeWrite(database);
  const safe = assertTestcaseWriteSql(sql);
  const result = await runDml(safe.sql, params, entry.name, false);
  const previewId = randomUUID();
  previews.set(previewId, { database: entry.name, targetUrl: entry.url, sql: safe.sql, params: [...params], affectedRows: result.affectedRows });
  console.error(`[mcp-db-write] preview db=${entry.name} operation=${safe.verb} affected=${result.affectedRows} rolledBack=true`);
  return {
    database: entry.name, target: { host: entry.host, port: entry.port, name: entry.database },
    operation: safe.verb, affectedRows: result.affectedRows,
    returnedRows: result.rows, returnedRowsTruncated: result.truncated,
    previewId,
    confirmation: `APPLY ${entry.name} ${result.affectedRows}`,
    note: 'Preview transaction was rolled back. Sequences and external side effects of triggers may not roll back. Ask the user before committing.',
  };
}

export async function executeTestcaseWrite(previewId: string, confirmation: string) {
  const preview = previews.get(previewId);
  if (!preview) throw new Error('Unknown/expired preview ID. Run db_write_preview again.');
  const expected = `APPLY ${preview.database} ${preview.affectedRows}`;
  if (confirmation !== expected) throw new Error(`Confirmation must be exactly: ${expected}`);
  const entry = await authorizeWrite(preview.database);
  // Consume before execution to prevent replay after a failed commit/connection.
  previews.delete(previewId);
  if (entry.url !== preview.targetUrl) {
    throw new Error('Database URL changed since preview. Nothing committed; preview again.');
  }
  const result = await runDml(preview.sql, preview.params, preview.database, true, preview.affectedRows);
  console.error(`[mcp-db-write] commit db=${preview.database} command=${result.command} affected=${result.affectedRows}`);
  return { committed: true, database: preview.database, affectedRows: result.affectedRows, command: result.command,
    returnedRows: result.rows, returnedRowsTruncated: result.truncated };
}

export async function queryMetadata(database: string | undefined, pgQuery: string, pgParams: unknown[] = []) {
  const { pool } = await getConnection(database);
  const result = await pool.query(pgQuery, pgParams);
  return result.rows;
}

export async function testConnection(database?: string) {
  const { entry, pool } = await getConnection(database);
  const result = await pool.query('SELECT current_database() AS database, current_user AS username');
  return { name: entry.name, engine: entry.engine, database: entry.database, ok: true, identity: result.rows[0] };
}

export async function closePool(): Promise<void> {
  const active = [...pools.values()];
  pools.clear();
  await Promise.all(active.map(p => p.pool.end()));
}
