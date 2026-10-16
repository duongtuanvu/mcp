/** Local-only management utility. Database credentials are NEVER an MCP tool parameter. */
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config.js';
import { parseDatabaseUrl } from '../src/db.js';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i < 0 ? undefined : process.argv[i + 1];
}
async function hiddenInput(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    throw new Error('An interactive terminal is required to enter URL securely.');
  }
  process.stdout.write(prompt);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  let value = '';
  try {
    return await new Promise<string>((resolve, reject) => {
      const handler = (chunk: Buffer) => {
        for (const c of chunk.toString('utf8')) {
          if (c === '\r' || c === '\n') {
            process.stdout.write('\n'); process.stdin.off('data', handler); resolve(value); return;
          }
          if (c === '\u0003') {
            process.stdin.off('data', handler); reject(new Error('Cancelled')); return;
          }
          if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
          else value += c;
        }
      };
      process.stdin.on('data', handler);
    });
  } finally {
    process.stdin.setRawMode(false);
    process.stdin.pause();
  }
}
async function main() {
  const name = arg('--name') || process.argv.find((a, i) => i >= 2 && !a.startsWith('--'));
  if (!name) throw new Error('Usage: npm run db:add -- --name my_database [--replace]');
  const url = await hiddenInput('Database URL (hidden): ');
  if (!url) throw new Error('Database URL is empty');
  const entry = parseDatabaseUrl(name, url);
  let existing: Record<string, string> = {};
  try { existing = JSON.parse(await fs.readFile(config.databasesFile, 'utf8')); }
  catch (e) { if (!(e instanceof Error && 'code' in e && e.code === 'ENOENT')) throw e; }
  if (Object.hasOwn(existing, name) && !process.argv.includes('--replace')) {
    throw new Error(`${name} already exists. Use --replace to update it.`);
  }
  existing[name] = url;
  await fs.mkdir(path.dirname(config.databasesFile), { recursive: true });
  const tmp = `${config.databasesFile}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(existing, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, config.databasesFile);
  await fs.chmod(config.databasesFile, 0o600).catch(() => undefined);
  process.stdout.write(`Added ${entry.name} (${entry.engine}, ${entry.host}:${entry.port}/${entry.database}). Connection tested when used, not now.\n`);
}
main().catch(error => { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; });
