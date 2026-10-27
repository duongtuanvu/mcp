// Optional V4 PC agent launcher — does not modify Core services. Enable with LINSUMI_V4_AGENT=1.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (root.toLowerCase() === 'd:\\mcp') {
  console.error('[v4-agent] Refusing to start against protected D:\\mcp install');
  process.exit(1);
}
if (process.env.LINSUMI_V4_AGENT !== '1') process.exit(0);

const script = path.join(root, 'extensions', 'ai-runner-v4', 'client', 'pc-agent.mjs');
const child = spawn(process.execPath, [script, ...(process.env.LINSUMI_RUNNER_MOCK_CODEX === '1' ? ['--mock'] : [])], {
  cwd: root,
  env: { ...process.env, MCP_V2_HYBRID_CORE: '0' },
  detached: true,
  stdio: 'ignore',
  windowsHide: true,
});
child.unref();
