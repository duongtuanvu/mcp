// Free Windows integration: installed updater + real Python/skills/Doctor.
// The local MCP endpoint is a test fixture; no AI turn or cloud deployment is used.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { artifactFixture } from '../extensions/ai-runner-v4/tests/phase7-fixtures.mjs';

const acceptance = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'v4-acceptance');
const tempAcceptance = path.join(os.tmpdir(), 'LinSuMi-V4-Phase7-Acceptance');
const userTempAcceptance = path.join(os.homedir(), 'AppData/Local/Temp/LinSuMi-V4-Phase7-Acceptance');
const root = path.resolve(process.argv[2] || '');
if (![acceptance, tempAcceptance, userTempAcceptance].some(parent => root.toLowerCase().startsWith(parent.toLowerCase() + path.sep))) throw Error('ACCEPTANCE_INSTALLATION_REQUIRED');
const { UpdateAgent } = await import(pathToFileURL(path.join(root, 'extensions/ai-runner-v4/client/update-agent.mjs')));
let gatewayReady = true;
const token = randomUUID() + randomUUID();
const server = http.createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/health') { res.end(JSON.stringify({ ready: gatewayReady })); return; }
  if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401); res.end('{}'); return; }
  if (req.method === 'DELETE') { res.end('{}'); return; }
  let raw = ''; for await (const chunk of req) raw += chunk;
  const rpc = JSON.parse(raw);
  if (rpc.method === 'initialize') res.setHeader('mcp-session-id', 'phase7-doctor-fixture');
  res.end(JSON.stringify({ jsonrpc: '2.0', id: rpc.id, result: rpc.method === 'tools/list' ? { tools: ['file_read', 'terminal_preview'].map(name => ({ name })) } : {} }));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  await fs.mkdir(path.join(root, 'mcp-gateway/secrets'), { recursive: true });
  await fs.writeFile(path.join(root, 'mcp-gateway/secrets/gateway-token'), token);
  await fs.writeFile(path.join(root, 'mcp-gateway/gateway-port.json'), JSON.stringify({ port: server.address().port }));
  let payload;
  const agent = new UpdateAgent({ installRoot: root, stateDir: path.join(root, 'runtime/phase7-update-test'), channel: 'staging', fetchFn: async () => new Response(payload.bytes) });
  const version = async () => JSON.parse(await fs.readFile(path.join(root, 'runtime/linsumi-version.json')));
  payload = await artifactFixture(root, { files: { 'extensions/hybrid/phase7-acceptance.txt': 'known-good' } });
  await agent.maybeApplyFromCheck(null, { updateAvailable: true, manifest: payload.manifest });
  assert.equal((await agent.loadState()).status, 'completed');
  assert.equal((await version()).version, '4.0.1');
  const lock = JSON.parse(await fs.readFile(path.join(root, 'runtime/bundled/python-win64/wheels.lock.json')));
  const wheelRel = `runtime/bundled/python-win64/wheels/${lock.wheels[0].file}`;
  const wheel = await fs.readFile(path.join(root, wheelRel));
  payload = await artifactFixture(root, { type: 'runtime', version: '4.0.2', files: { [wheelRel]: Buffer.from('corrupted wheel') } });
  await assert.rejects(agent.maybeApplyFromCheck(null, { updateAvailable: true, manifest: payload.manifest }), /RUNTIME_PROVISION_FAILED/);
  assert.equal((await version()).version, '4.0.1');
  assert.deepEqual(await fs.readFile(path.join(root, wheelRel)), wheel);
  payload = await artifactFixture(root, { type: 'runtime', version: '4.0.2', files: { [wheelRel]: wheel } });
  await agent.maybeApplyFromCheck(null, { updateAvailable: true, manifest: payload.manifest });
  assert.equal((await version()).version, '4.0.2');
  assert.equal((await agent.runDoctor()).healthStatus, 'healthy');
  gatewayReady = false;
  payload = await artifactFixture(root, { type: 'security', version: '4.0.3', files: { 'extensions/hybrid/phase7-acceptance.txt': 'must-roll-back', 'extensions/hybrid/phase7-new.txt': 'must-remove' } });
  await assert.rejects(agent.maybeApplyFromCheck(null, { updateAvailable: true, manifest: payload.manifest }), /DOCTOR_FAILED/);
  assert.equal((await agent.loadState()).status, 'rolled_back');
  assert.equal((await version()).version, '4.0.2');
  assert.equal(await fs.readFile(path.join(root, 'extensions/hybrid/phase7-acceptance.txt'), 'utf8'), 'known-good');
  await assert.rejects(fs.access(path.join(root, 'extensions/hybrid/phase7-new.txt')));
  console.log(JSON.stringify({ ok: true, tests: ['installed-patch', 'corrupt-wheel-rollback', 'offline-runtime-refresh', 'real-doctor', 'health-failure-rollback'], mcp: 'local test fixture', paidApiCalls: 0, root }));
} finally {
  await new Promise(resolve => server.close(resolve));
}
