import { config } from './config.js';
import { closePool, listConnections } from './db.js';
import { buildServer } from './server.js';
import { serveStdio } from '@modelcontextprotocol/server/stdio';

async function main(): Promise<void> {
  console.error('[mcp] filesystem=all-accessible-host-paths (no project allowlist)');
  console.error(`[mcp] database aliases=${(await listConnections()).map(x => x.name + ':' + x.engine).join(', ') || 'none'}`);
  console.error(`[mcp] Git write tools=${config.gitWriteEnabled ? 'ENABLED' : 'disabled'}`);
  console.error('[mcp] SQL DML, file management and terminal=enabled (preview-first)');

  const shutdown = async () => {
    await closePool().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  console.error('[mcp] transport=stdio');
  await serveStdio(buildServer);
}
main().catch(error => { console.error('[mcp] fatal:', error); process.exit(1); });
