import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PcAgent } from '../client/pc-agent-core.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { MockCodexProvider } from '../lib/mock-codex-provider.mjs';
import { buildLinSuMiPythonEnv } from '../runtime/python-env.mjs';
import {
  buildAgentChildEnv,
  classifyTransportFailure,
  createCodexSdkOptions,
  describeRunnerError,
  loadOpenAiAuth,
  preflightOpenAiAuth,
  protectSecret,
  readProductionApiKey,
  saveProductionApiKey,
  selectApiKey,
  unprotectSecret,
} from '../lib/openai-auth.mjs';

const OPENAI = 'sk-test-openai-mock-value-0001';
const CODEX = 'sk-test-codex-old-value-0002';
const PRODUCTION = 'sk-test-production-mock-value-0003';
const priorOpenAi = process.env.OPENAI_API_KEY;
const priorCodex = process.env.CODEX_API_KEY;

test.after(() => {
  if (priorOpenAi === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = priorOpenAi;
  if (priorCodex === undefined) delete process.env.CODEX_API_KEY;
  else process.env.CODEX_API_KEY = priorCodex;
});

function tempRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'linsumi-auth-'));
  fs.mkdirSync(path.join(root, 'extensions', 'ai-runner-v4', 'spikes'), { recursive: true });
  return root;
}

function writeEnv(root, text) {
  fs.writeFileSync(path.join(root, 'extensions', 'ai-runner-v4', 'spikes', '.env'), text);
}

const protect = async (plain) => Buffer.from(`enc:${plain}`).toString('base64');
const unprotect = async (blob) => {
  const text = Buffer.from(blob, 'base64').toString('utf8');
  if (!text.startsWith('enc:')) throw new Error('bad blob');
  return text.slice(4);
};

test('valid .env loads the OpenAI key and ignores a stale Codex key', async () => {
  const root = tempRoot();
  try {
    writeEnv(root, `CODEX_API_KEY=${CODEX}\nOPENAI_API_KEY=${OPENAI}\n`);
    const auth = await loadOpenAiAuth({ installRoot: root, env: {} });
    assert.equal(auth.ok, true);
    assert.equal(auth.apiKey, OPENAI);
    assert.equal(auth.source, 'openai_api_key');
    assert.equal(auth.ignoredCodex, true);
    const child = buildAgentChildEnv({ CODEX_API_KEY: CODEX, PATH: 'C:\\Windows' }, { auth });
    assert.equal(child.OPENAI_API_KEY, OPENAI);
    assert.equal(child.CODEX_API_KEY, undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a commented development .env remains compatible and only Codex is used when OpenAI is absent', async () => {
  const root = tempRoot();
  try {
    writeEnv(root, `# CODEX_API_KEY=\n# OPENAI_API_KEY=${OPENAI}\n`);
    const commented = await loadOpenAiAuth({ installRoot: root, env: {} });
    assert.equal(commented.apiKey, OPENAI);
    assert.equal(commented.source, 'openai_api_key');
    writeEnv(root, `CODEX_API_KEY=${CODEX}\n`);
    const onlyCodex = await loadOpenAiAuth({ installRoot: root, env: {} });
    assert.equal(onlyCodex.ok, true);
    assert.equal(onlyCodex.source, 'codex_api_key');
    assert.equal(onlyCodex.apiKey, CODEX);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('missing, empty, and placeholder keys do not fall back to another key', () => {
  assert.equal(selectApiKey({}).ok, false);
  assert.equal(selectApiKey({}).code, 'OPENAI_API_KEY_MISSING');
  for (const openai of ['', '   ', 'your-api-key', 'sk-...', 'placeholder']) {
    const selected = selectApiKey({ openai, codex: CODEX });
    assert.equal(selected.ok, false, openai);
    assert.equal(selected.apiKey, undefined);
    assert.equal(selected.code, 'OPENAI_API_KEY_MISSING');
  }
  assert.equal(preflightOpenAiAuth(selectApiKey({})).code, 'OPENAI_API_KEY_MISSING');
});

test('production credential is used when the parent process has no key', async () => {
  const root = tempRoot();
  try {
    const file = path.join(root, 'runtime', 'v4-agent', 'openai-auth.json');
    await saveProductionApiKey(file, PRODUCTION, { protect, restrictAcl: false });
    const raw = fs.readFileSync(file, 'utf8');
    assert.equal(raw.includes(PRODUCTION), false);
    const auth = await loadOpenAiAuth({
      installRoot: root,
      env: {},
      productionFile: file,
      unprotect,
    });
    assert.equal(auth.ok, true);
    assert.equal(auth.source, 'production');
    assert.equal(auth.apiKey, PRODUCTION);
    const restarted = buildAgentChildEnv({}, { auth });
    assert.equal(restarted.OPENAI_API_KEY, PRODUCTION);
    assert.equal(restarted.CODEX_API_KEY, undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a parent Codex key cannot override OpenAI or an unreadable production store', async () => {
  const root = tempRoot();
  try {
    writeEnv(root, `OPENAI_API_KEY=${OPENAI}\n`);
    const fromFile = await loadOpenAiAuth({ installRoot: root, env: { CODEX_API_KEY: CODEX } });
    assert.equal(fromFile.apiKey, OPENAI);
    assert.equal(fromFile.ignoredCodex, true);
    const child = buildAgentChildEnv({ CODEX_API_KEY: CODEX, OPENAI_API_KEY: CODEX }, { auth: fromFile });
    assert.equal(child.OPENAI_API_KEY, OPENAI);
    assert.equal(child.CODEX_API_KEY, undefined);

    const blocked = await loadOpenAiAuth({
      installRoot: root,
      env: { OPENAI_API_KEY: OPENAI, CODEX_API_KEY: CODEX },
      readProduction: async () => ({ present: true, unreadable: true, status: 'unreadable' }),
    });
    assert.equal(blocked.ok, false);
    assert.equal(blocked.apiKey, undefined);
    assert.equal(blocked.source, 'production');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Windows supervisor restart keeps loading the production key into a clean process', async () => {
  const root = tempRoot();
  try {
    const readProduction = async () => ({ present: true, status: 'usable', value: PRODUCTION, unreadable: false });
    const first = await loadOpenAiAuth({ installRoot: root, env: {}, readProduction });
    const second = await loadOpenAiAuth({ installRoot: root, env: { CODEX_API_KEY: CODEX }, readProduction });
    const firstChild = buildAgentChildEnv({ PATH: 'C:\\Windows' }, { auth: first });
    const restarted = buildAgentChildEnv({ CODEX_API_KEY: CODEX }, { auth: second, mock: false });
    assert.equal(firstChild.OPENAI_API_KEY, PRODUCTION);
    assert.equal(restarted.OPENAI_API_KEY, PRODUCTION);
    assert.equal(restarted.CODEX_API_KEY, undefined);
    const mockChild = buildAgentChildEnv({ OPENAI_API_KEY: OPENAI, CODEX_API_KEY: CODEX }, { auth: second, mock: true });
    assert.equal(mockChild.OPENAI_API_KEY, undefined);
    assert.equal(mockChild.CODEX_API_KEY, undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Codex SDK options receive the selected key rather than a stripped or stale environment', () => {
  const stripped = buildLinSuMiPythonEnv({
    installRoot: os.tmpdir(),
    codexHome: path.join(os.tmpdir(), 'codex-home'),
    baseEnv: { PATH: 'C:\\Windows', SystemRoot: 'C:\\Windows', OPENAI_API_KEY: OPENAI, CODEX_API_KEY: CODEX },
  });
  assert.equal(stripped.OPENAI_API_KEY, undefined);
  assert.equal(stripped.CODEX_API_KEY, undefined);
  const options = createCodexSdkOptions({
    apiKey: OPENAI,
    env: { ...stripped, CODEX_API_KEY: CODEX, OPENAI_API_KEY: CODEX },
    config: { model: 'gpt-5.6-terra' },
  });
  let seen = null;
  const FakeCodex = class { constructor(opts) { seen = opts; } };
  const client = new FakeCodex(options);
  assert.ok(client instanceof FakeCodex);
  assert.equal(seen.apiKey, OPENAI);
  assert.equal(seen.env.OPENAI_API_KEY, OPENAI);
  assert.equal(seen.env.CODEX_API_KEY, OPENAI);
  assert.equal(seen.config.model, 'gpt-5.6-terra');
});

test('OpenAI 401 and 403 are distinct from MCP session 404, timeout, and generic failure', () => {
  const both = [
    'ERROR rmcp::transport::streamable_http_client: fail to get common stream: Client error: streamable HTTP session expired with 404 Not Found',
    'ERROR codex_api::endpoint::responses_websocket: failed to connect to websocket: HTTP error: 401 Unauthorized, url: wss://api.openai.com/v1/responses',
  ].join('\n');
  const auth = classifyTransportFailure(both);
  assert.equal(auth.code, 'OPENAI_AUTH_FAILED');
  assert.equal(auth.httpStatus, 401);
  assert.equal(auth.relatedCode, 'MCP_SESSION_EXPIRED');
  assert.equal(auth.safeMessage, 'Không thể xác thực OpenAI API key (401). Vui lòng kiểm tra cấu hình API key trên PC.');
  assert.equal(classifyTransportFailure('HTTP error: 403 Forbidden, url: wss://api.openai.com/v1/responses').code, 'OPENAI_AUTH_FAILED');
  assert.equal(classifyTransportFailure('HTTP error: 403 Forbidden, url: wss://api.openai.com/v1/responses').httpStatus, 403);
  const mcp = classifyTransportFailure('ERROR rmcp::transport::streamable_http_client: streamable HTTP session expired with 404 Not Found');
  assert.equal(mcp.code, 'MCP_SESSION_EXPIRED');
  assert.notEqual(mcp.code, 'OPENAI_AUTH_FAILED');
  assert.equal(classifyTransportFailure('connect timed out while contacting api.openai.com').code, 'OPENAI_CONNECTION_FAILED');
  assert.equal(classifyTransportFailure('Codex Exec exited with code 1: unexpected parser failure').code, 'runner_failed');
  assert.equal(describeRunnerError(Object.assign(new Error('OPENAI_API_KEY_MISSING'), { code: 'OPENAI_API_KEY_MISSING' })).code, 'OPENAI_API_KEY_MISSING');
});

test('a failed Codex turn keeps usage and sends a sanitized code to the agent', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'linsumi-job-'));
  try {
    const stderr = `ERROR rmcp::transport::streamable_http_client: streamable HTTP session expired with 404 Not Found\nERROR codex_api::endpoint::responses_websocket: HTTP error: 401 Unauthorized, url: wss://api.openai.com/v1/responses\n${OPENAI}`;
    const runner = new LocalJobRunner({
      dataDir,
      useMock: true,
      mockProvider: new MockCodexProvider({
        failTurn: true,
        failMessage: stderr,
        usageBeforeFail: { input_tokens: 7, output_tokens: 2 },
      }),
    });
    await runner.init();
    const created = await runner.createJob({ prompt: 'Hnay là thứ mấy', workspace: path.join(dataDir, 'ws') });
    const job = await runner.runJob(created.jobId);
    assert.equal(job.state, 'failed');
    assert.equal(job.errorCode, 'OPENAI_AUTH_FAILED');
    assert.equal(job.errorStage, 'codex_responses_websocket');
    assert.equal(job.relatedCode, 'MCP_SESSION_EXPIRED');
    assert.deepEqual(job.usage, { input_tokens: 7, output_tokens: 2 });
    assert.equal(String(job.error).includes(OPENAI), false);
    assert.match(job.errorDetail, /\[REDACTED\]/);
    const leaked = JSON.stringify(runner.getEvents(job.jobId));
    assert.equal(leaked.includes(OPENAI), false);
    assert.match(leaked, /OPENAI_AUTH_FAILED/);

    const calls = [];
    const agent = new PcAgent({
      runner,
      transport: { agentPost: async (_id, op, body) => { calls.push({ op, body }); return { status: 'failed' }; } },
      dataDir,
    });
    await agent.finish(job.jobId, 4, job);
    assert.equal(calls[0].op, 'fail');
    assert.equal(calls[0].body.errorCode, 'OPENAI_AUTH_FAILED');
    assert.equal(calls[0].body.errorStage, 'codex_responses_websocket');
    assert.equal(calls[0].body.httpStatus, 401);
    assert.equal(calls[0].body.relatedCode, 'MCP_SESSION_EXPIRED');
    assert.deepEqual(calls[0].body.usage, { input_tokens: 7, output_tokens: 2 });
    assert.equal(JSON.stringify(calls[0].body).includes(OPENAI), false);
    assert.equal(calls[0].body.errorDetail, undefined);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('DPAPI local-machine protection round-trips a mock credential without storing plaintext', { skip: process.platform !== 'win32' }, async () => {
  const secret = 'mock-credential-for-dpapi-roundtrip-0001';
  const blob = await protectSecret(secret);
  assert.equal(String(blob).includes(secret), false);
  assert.equal(await unprotectSecret(blob), secret);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linsumi-dpapi-'));
  try {
    const file = path.join(dir, 'openai-auth.json');
    await saveProductionApiKey(file, OPENAI);
    assert.equal(fs.readFileSync(file, 'utf8').includes(OPENAI), false);
    const loaded = await readProductionApiKey(file);
    assert.equal(loaded.value, OPENAI);
    assert.equal(loaded.status, 'usable');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
