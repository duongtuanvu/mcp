#!/usr/bin/env node
/** PostgreSQL alias administration. Only db:test connects to PostgreSQL. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DB_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'databases.json');
const ALIAS = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const [action, ...args] = process.argv.slice(2);
const help = 'Usage:\n  npm run db:add alias "postgresql://user:password@host:5432/database"\n  npm run db:test alias\n  npm run db:remove alias\n  npm run db:list';

export function parseDbUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('Invalid PostgreSQL URL.'); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || !url.hostname || url.pathname.length < 2) {
    throw new Error('Expected postgres:// or postgresql:// URL with username, host and database name.');
  }
  return { host: url.hostname, port: url.port || '5432', database: decodeURIComponent(url.pathname.slice(1)) };
}
function requireAlias(alias) {
  if (!ALIAS.test(alias || '')) throw new Error('Alias must start with a letter; only letters, digits, _ and - allowed (1-64 characters).');
}
async function readDb() {
  try {
    const data = JSON.parse(await fs.readFile(DB_FILE, 'utf8'));
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('databases.json must contain a JSON object.');
    for (const [k,v] of Object.entries(data)) { requireAlias(k); if(typeof v !== 'string') throw new Error(`Invalid URL value for alias ${k}`); }
    return data;
  } catch (e) { if (e?.code === 'ENOENT') return {}; throw e; }
}
async function saveDb(data) {
  await fs.mkdir(path.dirname(DB_FILE), {recursive: true});
  const temp = `${DB_FILE}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temp, JSON.stringify(data, null, 2) + '\n', {mode:0o600,flag:'wx'});
    await fs.rename(temp, DB_FILE);
    if (process.platform !== 'win32') await fs.chmod(DB_FILE,0o600);
  } finally { await fs.rm(temp,{force:true}).catch(()=>{}); }
}
async function main() {
  if(action === 'list') {
    if(args.length) throw new Error(help);
    const data = await readDb();
    const aliases = Object.keys(data);
    if(!aliases.length) { console.log('No PostgreSQL connections configured.'); return; }
    for (const alias of aliases) {
      const info = parseDbUrl(data[alias]);
      console.log(`${alias}: ${info.host}:${info.port}/${info.database}`);
    }
    return;
  }
  if(action === 'add') {
    if(args.length !== 2) throw new Error(help);
    const [alias,dbUrl] = args;
    requireAlias(alias); const details = parseDbUrl(dbUrl);
    const data=await readDb();
    data[alias]=dbUrl;
    await saveDb(data);
    console.log(`[OK] ${alias} -> ${details.host}:${details.port}/${details.database} (${Object.keys(data).length} connection(s)).`);
    console.log('[INFO] Connection is not tested yet. Run: npm run db:test ' + alias);
    return;
  }
  if(action === 'remove') {
    if(args.length!==1)throw new Error(help);
    const [alias]=args;requireAlias(alias);
    const data=await readDb();
    if(!Object.hasOwn(data,alias))throw new Error(`Alias '${alias}' does not exist.`);
    delete data[alias];
    await saveDb(data);
    console.log(`[OK] Removed alias '${alias}' from databases.json. Actual PostgreSQL data was NOT deleted.`);
    return;
  }
  if(action === 'test') {
    if(args.length!==1)throw new Error(help);
    const [alias]=args;requireAlias(alias);
    const data=await readDb();
    if(!Object.hasOwn(data,alias))throw new Error(`Alias '${alias}' does not exist.`);
    const info=parseDbUrl(data[alias]);
    const pg=await import('pg');
    const client = new pg.default.Client({connectionString:data[alias],application_name:'mcp-db-test'});
    try {
      await client.connect();
      const result=await client.query('SELECT current_database() AS database, current_user AS username, 1 AS ok');
      console.log(`[PASS] ${alias}: ${info.host}:${info.port}/${result.rows[0].database} (connected as ${result.rows[0].username})`);
    } catch(e) {
      // Avoid logging full URLs/credentials from libpq/driver errors.
      const msg=String(e?.message||'Unknown connection error').replaceAll(data[alias],'[REDACTED_URL]');
      throw new Error(`Connection test failed for '${alias}': ${msg}`);
    } finally { await client.end().catch(()=>{}); }
    return;
  }
  throw new Error(help);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e=>{console.error('[ERROR] '+e.message);process.exitCode=1;});
}
