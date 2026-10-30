import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { redactSecrets } from './sanitize.mjs';

const execFileAsync = promisify(execFile);
const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const dpapiScript = path.join(moduleDir, 'dpapi-local-machine.ps1');

export const DEFAULT_CODEX_MODEL = 'gpt-5.6-terra';
export const DEFAULT_API_BASE = 'https://api.openai.com/v1';
export const DEFAULT_RESPONSES_URL = 'wss://api.openai.com/v1/responses';
const COMMENTED_KEYS = new Set(['OPENAI_API_KEY', 'CODEX_API_KEY']);
const SAFE_CODE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const SAFE_STAGE = /^[a-z][a-z0-9_]{0,63}$/;

export function resolveAuthInstallRoot(explicit) {
  if (explicit) return path.resolve(explicit);
  if (process.env.LINSUMI_MCP_ROOT) return path.resolve(process.env.LINSUMI_MCP_ROOT);
  return path.resolve(moduleDir, '../../..');
}

export function productionAuthPath(installRoot) {
  return path.join(resolveAuthInstallRoot(installRoot), 'runtime', 'v4-agent', 'openai-auth.json');
}

export function devEnvCandidates(installRoot) {
  const root = resolveAuthInstallRoot(installRoot);
  return [
    path.join(root, 'extensions', 'ai-runner-v4', 'spikes', '.env'),
    path.join(root, 'extensions', 'ai-runner-v4', '.env'),
    path.join(root, '.env'),
  ];
}

export function classifyKeyMaterial(value) {
  if (value == null) return { status: 'missing' };
  const raw = String(value);
  const trimmed = raw.trim();
  if (!trimmed) return { status: 'empty' };
  const placeholder = /^(changeme|placeholder|your[-_]?api[-_]?key|sk-xxx+|x{3,}|todo|test|null|undefined)$/i.test(trimmed)
    || /your[_-]?key/i.test(trimmed)
    || trimmed.includes('...')
    || trimmed.length < 20;
  if (placeholder) return { status: 'placeholder' };
  return { status: 'usable', value: trimmed };
}

export function parseEnvAssignments(text, { allowCommented = false } = {}) {
  const keys = {};
  for (const line of String(text || '').split(/\r?\n/)) {
    let trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      if (!allowCommented) continue;
      const uncommented = trimmed.replace(/^#\s*/, '');
      const keyCandidate = uncommented.split('=')[0]?.trim();
      if (!COMMENTED_KEYS.has(keyCandidate)) continue;
      trimmed = uncommented;
    }
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!Object.prototype.hasOwnProperty.call(keys, key)) keys[key] = value;
  }
  return keys;
}

export function applyEnvFileText(text, env, options = {}) {
  const keys = parseEnvAssignments(text, options);
  const names = [];
  for (const [key, value] of Object.entries(keys)) {
    if (options.override || env[key] === undefined) {
      env[key] = value;
      names.push(key);
    }
  }
  return { names };
}

function readDevEnv(installRoot) {
  const merged = {};
  const files = [];
  for (const file of devEnvCandidates(installRoot)) {
    if (!fs.existsSync(file)) continue;
    files.push(file);
    const parsed = parseEnvAssignments(fs.readFileSync(file, 'utf8'), { allowCommented: true });
    for (const [key, value] of Object.entries(parsed)) {
      if (!Object.prototype.hasOwnProperty.call(merged, key)) merged[key] = value;
    }
  }
  return { merged, files };
}

export function selectApiKey({ production = null, openai, codex } = {}) {
  const codexClass = classifyKeyMaterial(codex);
  const ignoredCodex = codexClass.status === 'usable';
  if (production?.present) {
    if (production.unreadable || production.status !== 'usable') {
      return {
        ok: false,
        code: 'OPENAI_API_KEY_MISSING',
        source: 'production',
        reason: production.unreadable ? 'unreadable' : (production.status || 'missing'),
        ignoredCodex,
      };
    }
    return { ok: true, apiKey: production.value, source: 'production', reason: 'usable', ignoredCodex };
  }
  const openaiClass = classifyKeyMaterial(openai);
  if (openaiClass.status === 'usable') {
    return { ok: true, apiKey: openaiClass.value, source: 'openai_api_key', reason: 'usable', ignoredCodex };
  }
  if (openaiClass.status === 'empty' || openaiClass.status === 'placeholder') {
    return { ok: false, code: 'OPENAI_API_KEY_MISSING', source: 'openai_api_key', reason: openaiClass.status, ignoredCodex };
  }
  if (codexClass.status === 'usable') {
    return { ok: true, apiKey: codexClass.value, source: 'codex_api_key', reason: 'usable', ignoredCodex: false };
  }
  if (codexClass.status === 'empty' || codexClass.status === 'placeholder') {
    return { ok: false, code: 'OPENAI_API_KEY_MISSING', source: 'codex_api_key', reason: codexClass.status, ignoredCodex: false };
  }
  return { ok: false, code: 'OPENAI_API_KEY_MISSING', source: 'none', reason: 'missing', ignoredCodex: false };
}

export function resolveEndpoint(env = process.env) {
  const raw = String(env.OPENAI_BASE_URL || '').trim();
  if (!raw) return { ok: true, apiBase: DEFAULT_API_BASE, responsesUrl: DEFAULT_RESPONSES_URL, explicit: false };
  let url;
  try { url = new URL(raw); } catch { return { ok: false, code: 'OPENAI_CONFIG_INVALID', stage: 'openai_endpoint' }; }
  if (url.protocol !== 'https:') return { ok: false, code: 'OPENAI_CONFIG_INVALID', stage: 'openai_endpoint' };
  const apiBase = url.origin + url.pathname.replace(/\/$/, '');
  const responsesUrl = `wss://${url.host}${url.pathname.replace(/\/$/, '')}/responses`;
  return { ok: true, apiBase, responsesUrl, explicit: true };
}

export function resolveModel(env = process.env) {
  const model = String(env.CODEX_MODEL || DEFAULT_CODEX_MODEL).trim() || DEFAULT_CODEX_MODEL;
  if (model !== DEFAULT_CODEX_MODEL) return { ok: false, code: 'MODEL_NOT_ALLOWED', stage: 'model', model };
  return { ok: true, model };
}

export function preflightOpenAiAuth(resolved, env = process.env) {
  if (!resolved?.ok || !resolved.apiKey) {
    return { ok: false, code: 'OPENAI_API_KEY_MISSING', stage: 'openai_auth_preflight', reason: resolved?.reason || 'missing' };
  }
  const model = resolveModel(env);
  if (!model.ok) return model;
  const endpoint = resolveEndpoint(env);
  if (!endpoint.ok) return endpoint;
  return { ok: true, model: model.model, apiBase: endpoint.apiBase, responsesUrl: endpoint.responsesUrl, explicit: endpoint.explicit };
}

export function publicAuthView(resolved, env = process.env) {
  const endpoint = resolveEndpoint(env);
  const model = resolveModel(env);
  return {
    ok: Boolean(resolved?.ok),
    configured: Boolean(resolved?.ok),
    source: resolved?.source || 'none',
    reason: resolved?.reason || (resolved?.ok ? 'usable' : 'missing'),
    ignoredCodexKey: Boolean(resolved?.ignoredCodex),
    model: model.model || null,
    modelOk: Boolean(model.ok),
    responsesUrl: endpoint.ok ? endpoint.responsesUrl : null,
    endpointOk: Boolean(endpoint.ok),
  };
}

export function applyResolvedAuth(resolved, env = process.env) {
  delete env.CODEX_API_KEY;
  if (resolved?.ok && resolved.apiKey) env.OPENAI_API_KEY = resolved.apiKey;
  else delete env.OPENAI_API_KEY;
  return publicAuthView(resolved, env);
}

async function runDpapi(mode, input) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'linsumi-dpapi-'));
  const inFile = path.join(dir, `${randomUUID()}.bin`);
  const outFile = path.join(dir, `${randomUUID()}.bin`);
  await fsp.writeFile(inFile, input, { mode: 0o600 });
  try {
    await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      dpapiScript,
      '-Mode',
      mode,
      '-InFile',
      inFile,
      '-OutFile',
      outFile,
    ], { windowsHide: true, timeout: 20000 });
    return await fsp.readFile(outFile);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

export async function protectSecret(plain, protect) {
  if (protect) return protect(plain);
  if (process.platform !== 'win32') throw Object.assign(new Error('DPAPI_WINDOWS_ONLY'), { code: 'DPAPI_WINDOWS_ONLY' });
  return (await runDpapi('protect', Buffer.from(plain, 'utf8'))).toString('base64');
}

export async function unprotectSecret(blob, unprotect) {
  if (unprotect) return unprotect(blob);
  if (process.platform !== 'win32') throw Object.assign(new Error('DPAPI_WINDOWS_ONLY'), { code: 'DPAPI_WINDOWS_ONLY' });
  return (await runDpapi('unprotect', Buffer.from(blob, 'base64'))).toString('utf8');
}

async function currentUserSid() {
  const { stdout } = await execFileAsync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 10000, encoding: 'utf8' });
  const match = String(stdout).match(/S-1-5-[0-9-]+/);
  if (!match) throw new Error('USER_SID_UNAVAILABLE');
  return match[0];
}

async function restrictCredentialAcl(file) {
  const sid = await currentUserSid();
  await execFileAsync('icacls.exe', [
    file,
    '/inheritance:r',
    '/grant:r', '*S-1-5-18:(R)',
    '/grant:r', '*S-1-5-32-544:(R)',
    '/grant:r', '*S-1-5-19:(R)',
    '/grant:r', `*${sid}:(R)`,
  ], { windowsHide: true, timeout: 15000 });
}

export async function saveProductionApiKey(file, apiKey, options = {}) {
  const material = classifyKeyMaterial(apiKey);
  if (material.status !== 'usable') {
    throw Object.assign(new Error('OPENAI_API_KEY_MISSING'), { code: 'OPENAI_API_KEY_MISSING' });
  }
  const blob = await protectSecret(material.value, options.protect);
  if (String(blob).includes(material.value)) {
    throw Object.assign(new Error('OPENAI_AUTH_STORE_UNPROTECTED'), { code: 'OPENAI_AUTH_STORE_UNPROTECTED' });
  }
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const body = `${JSON.stringify({ version: 1, scheme: 'dpapi-local-machine', blob })}\n`;
  await fsp.writeFile(tmp, body, { mode: 0o600 });
  await fsp.rename(tmp, file);
  if (options.restrictAcl !== false && process.platform === 'win32') {
    try {
      await restrictCredentialAcl(file);
    } catch (error) {
      await fsp.rm(file, { force: true });
      throw Object.assign(new Error('OPENAI_AUTH_STORE_ACL_FAILED'), { code: 'OPENAI_AUTH_STORE_ACL_FAILED', cause: error });
    }
  }
  return { file, scheme: 'dpapi-local-machine' };
}

export async function readProductionApiKey(file, options = {}) {
  if (!fs.existsSync(file)) return { present: false };
  try {
    const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
    if (parsed?.scheme !== 'dpapi-local-machine' || typeof parsed.blob !== 'string' || !parsed.blob) {
      return { present: true, unreadable: true, status: 'unreadable' };
    }
    const plain = await unprotectSecret(parsed.blob, options.unprotect);
    const material = classifyKeyMaterial(plain);
    if (material.status !== 'usable') return { present: true, status: material.status, unreadable: false };
    return { present: true, status: 'usable', value: material.value, unreadable: false };
  } catch {
    return { present: true, unreadable: true, status: 'unreadable' };
  }
}

export async function loadOpenAiAuth(options = {}) {
  const env = options.env || process.env;
  const installRoot = resolveAuthInstallRoot(options.installRoot);
  const file = options.productionFile || productionAuthPath(installRoot);
  const production = options.readProduction
    ? await options.readProduction(file)
    : await readProductionApiKey(file, options);
  const dev = production?.present ? { merged: {}, files: [] } : readDevEnv(installRoot);
  const openai = Object.prototype.hasOwnProperty.call(env, 'OPENAI_API_KEY') ? env.OPENAI_API_KEY : dev.merged.OPENAI_API_KEY;
  const codex = Object.prototype.hasOwnProperty.call(env, 'CODEX_API_KEY') ? env.CODEX_API_KEY : dev.merged.CODEX_API_KEY;
  const selected = selectApiKey({ production, openai, codex });
  return { ...selected, installRoot, productionFile: file, devFiles: dev.files };
}

export function buildAgentChildEnv(parentEnv, { mock = false, auth = null, extra = {} } = {}) {
  const env = { ...parentEnv, ...extra };
  delete env.CODEX_API_KEY;
  delete env.OPENAI_API_KEY;
  if (mock) delete env.LINSUMI_API_BUDGET_APPROVAL;
  else if (auth?.ok && auth.apiKey) env.OPENAI_API_KEY = auth.apiKey;
  return env;
}

export function createCodexSdkOptions({ apiKey, env = {}, baseUrl, config }) {
  const childEnv = { ...env };
  delete childEnv.CODEX_API_KEY;
  delete childEnv.OPENAI_API_KEY;
  const options = { apiKey: apiKey || undefined, env: childEnv, config };
  if (apiKey) {
    childEnv.OPENAI_API_KEY = apiKey;
    childEnv.CODEX_API_KEY = apiKey;
  }
  if (baseUrl) options.baseUrl = baseUrl;
  return options;
}

export function safeErrorCode(value, fallback = 'runner_failed') {
  return typeof value === 'string' && SAFE_CODE.test(value) ? value : fallback;
}

export function safeStage(value) {
  return typeof value === 'string' && SAFE_STAGE.test(value) ? value : null;
}

export function userMessage(code, httpStatus = null) {
  if (code === 'OPENAI_AUTH_FAILED') {
    const status = Number(httpStatus) === 403 ? 403 : 401;
    return `Không thể xác thực OpenAI API key (${status}). Vui lòng kiểm tra cấu hình API key trên PC.`;
  }
  if (code === 'OPENAI_API_KEY_MISSING') return 'Chưa cấu hình OpenAI API key trên PC. LinSuMi không thể gọi mô hình.';
  if (code === 'ANTHROPIC_API_KEY_MISSING') return 'Chưa cấu hình Anthropic API key trên PC. Hãy liên hệ quản trị viên LinSuMi.';
  if (code === 'OPENAI_CONNECTION_FAILED') return 'Không kết nối được tới OpenAI. Vui lòng kiểm tra mạng trên PC.';
  if (code === 'MCP_SESSION_EXPIRED') return 'Phiên MCP trên PC đã hết hạn (404). Đây không phải lỗi xác thực OpenAI.';
  if (code === 'OPENAI_CONFIG_INVALID') return 'Cấu hình máy chủ OpenAI không hợp lệ.';
  if (code === 'MODEL_NOT_ALLOWED') return 'Mô hình AI không được phép. LinSuMi chỉ dùng gpt-5.6-terra.';
  if (code === 'cancelled') return 'Đã hủy.';
  if (code === 'needs_review' || code === 'VERIFY_FAILED') return 'Cần kiểm tra kết quả trước khi tiếp tục.';
  return code ? `Không hoàn thành: ${code}` : 'Không hoàn thành.';
}

export function classifyTransportFailure(message) {
  const text = String(message || '');
  const mcpSessionExpired = /streamable HTTP session expired with 404|rmcp::transport::streamable_http_client:[\s\S]{0,240}404 Not Found/i.test(text);
  const authMatch = text.match(/(?:responses_websocket|api\.openai\.com\/v1\/responses)[\s\S]{0,180}?\b(401|403)\b|\b(401|403)\b[\s\S]{0,180}?(?:responses_websocket|api\.openai\.com\/v1\/responses)|invalid_api_key|incorrect api key/i);
  if (authMatch) {
    const httpStatus = Number(authMatch[1] || authMatch[2] || 401);
    return {
      code: 'OPENAI_AUTH_FAILED',
      stage: 'codex_responses_websocket',
      httpStatus: httpStatus === 403 ? 403 : 401,
      relatedCode: mcpSessionExpired ? 'MCP_SESSION_EXPIRED' : null,
      safeMessage: userMessage('OPENAI_AUTH_FAILED', httpStatus),
      detail: redactSecrets(text).slice(0, 500),
    };
  }
  if (mcpSessionExpired) {
    return {
      code: 'MCP_SESSION_EXPIRED',
      stage: 'mcp_http',
      httpStatus: 404,
      relatedCode: null,
      safeMessage: userMessage('MCP_SESSION_EXPIRED'),
      detail: redactSecrets(text).slice(0, 500),
    };
  }
  if (/\b(ETIMEDOUT|ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN)\b|network (?:error|unreachable)|connect timed out|timeout exceeded|timed out/i.test(text)) {
    return {
      code: 'OPENAI_CONNECTION_FAILED',
      stage: 'codex_transport',
      httpStatus: null,
      relatedCode: null,
      safeMessage: userMessage('OPENAI_CONNECTION_FAILED'),
      detail: redactSecrets(text).slice(0, 500),
    };
  }
  return {
    code: 'runner_failed',
    stage: 'codex_exec',
    httpStatus: null,
    relatedCode: null,
    safeMessage: userMessage('runner_failed'),
    detail: redactSecrets(text).slice(0, 500),
  };
}

export function describeRunnerError(error) {
  const code = error && typeof error === 'object' && typeof error.code === 'string' ? error.code : '';
  if (['OPENAI_API_KEY_MISSING', 'ANTHROPIC_API_KEY_MISSING', 'OPENAI_AUTH_FAILED', 'OPENAI_CONNECTION_FAILED', 'OPENAI_CONFIG_INVALID', 'MODEL_NOT_ALLOWED'].includes(code)) {
    const httpStatus = Number(error.httpStatus) === 403 ? 403 : (Number(error.httpStatus) === 401 ? 401 : null);
    return {
      code,
      stage: safeStage(error.stage) || (code === 'ANTHROPIC_API_KEY_MISSING' ? 'claude_auth_preflight' : 'openai_auth_preflight'),
      httpStatus,
      relatedCode: null,
      safeMessage: userMessage(code, httpStatus),
      detail: redactSecrets(String(error.message || code)).slice(0, 500),
    };
  }
  const text = typeof error === 'string' ? error : String(error?.message || error || '');
  if (text.includes('JOB_CANCELLED') || text.includes('USER_CANCEL')) {
    return { code: 'cancelled', stage: 'runner', httpStatus: null, relatedCode: null, safeMessage: userMessage('cancelled'), detail: null };
  }
  if (text.includes('VERIFY')) {
    return { code: 'VERIFY_FAILED', stage: 'verify', httpStatus: null, relatedCode: null, safeMessage: userMessage('VERIFY_FAILED'), detail: null, stateHint: 'needs_review' };
  }
  return classifyTransportFailure(text);
}

export function cloudFailureFields(described) {
  return {
    errorCode: safeErrorCode(described?.code),
    errorStage: safeStage(described?.stage),
    httpStatus: described?.httpStatus === 401 || described?.httpStatus === 403 ? described.httpStatus : undefined,
    relatedCode: described?.relatedCode === 'MCP_SESSION_EXPIRED' ? described.relatedCode : undefined,
  };
}
