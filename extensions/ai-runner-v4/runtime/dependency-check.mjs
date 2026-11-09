import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { listInstalledSkillPaths } from './skill-installer.mjs';
import { pythonExe, defaultLinSuMiDataRoot } from './paths.mjs';
import { readJson } from '../lib/safe-files.mjs';

function commandOk(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? { ok: true, out: (r.stdout || '').trim() } : { ok: false, error: r.stderr || r.stdout };
}

// Services launched by WinSW/LocalService may not inherit the interactive
// user's PATH, even if Git for Windows is installed machine-wide. Resolve
// system Git from its conventional Program Files location before PATH fallback.
// Do not call a user-profile Git executable from the low-privilege service.
export async function resolveGitForDoctor({
  platform = process.platform,
  env = process.env,
  isFile = async file => (await fs.stat(file)).isFile(),
} = {}) {
  if (platform !== 'win32') return 'git';
  const programFiles = [
    env.ProgramFiles || 'C:\\Program Files',
    env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
  ];
  const candidates = programFiles.flatMap(root => [
    path.win32.join(root, 'Git', 'cmd', 'git.exe'),
    path.win32.join(root, 'Git', 'bin', 'git.exe'),
  ]);
  for (const candidate of candidates) {
    try {
      if (await isFile(candidate)) return candidate;
    } catch (error) {
      if (error?.code !== 'ENOENT' && error?.code !== 'ENOTDIR') throw error;
    }
  }
  return 'git';
}

export async function checkPythonImport(pythonPath, moduleName, expectedVersion = null) {
  const distributions = { docx: 'python-docx', pptx: 'python-pptx', fitz: 'pymupdf', PIL: 'Pillow' };
  const distribution = distributions[moduleName] || moduleName;
  const r = spawnSync(pythonPath, ['-c', `import ${moduleName}; import importlib.metadata; print(importlib.metadata.version(${JSON.stringify(distribution)}))`], {
    encoding: 'utf8',
    windowsHide: true,
  });
  if (r.status !== 0) return { status: 'MISSING', detail: r.stderr?.trim() || 'import failed' };
  const actual = r.stdout.trim();
  return expectedVersion && actual !== expectedVersion ? { status: 'DEGRADED', detail: `expected ${expectedVersion}, installed ${actual}` } : { status: 'READY', detail: actual };
}

// LinSuMi V4 intentionally exposes only GUI and Gateway lifecycle MCP tools.
// Codex owns native file, terminal, Git and database operations; they must NOT be
// required from the local MCP gateway during installer provisioning.
export const REQUIRED_GATEWAY_CONTROL_TOOLS = Object.freeze([
  'gateway_status',
  'gateway_desktop_acquire',
  'gateway_desktop_release',
]);

export function evaluateGatewayToolCatalog(names) {
  const catalog = Array.isArray(names) ? names : [];
  const missing = REQUIRED_GATEWAY_CONTROL_TOOLS.filter(name => !catalog.includes(name));
  return missing.length
    ? { status: 'MISSING', detail: `required gateway lifecycle tools missing: ${missing.join(', ')}` }
    : { status: 'READY', detail: 'authenticated Gateway lifecycle tool discovery verified' };
}

const REQUIRED_IMPORTS = [
  ['lib.openpyxl', 'openpyxl'],
  ['lib.pandas', 'pandas'],
  ['lib.numpy', 'numpy'],
  ['lib.xlsxwriter', 'xlsxwriter'],
  ['lib.python-docx', 'docx'],
  ['lib.python-pptx', 'pptx'],
  ['lib.pymupdf', 'fitz'],
  ['lib.pypdf', 'pypdf'],
  ['lib.pdfplumber', 'pdfplumber'],
  ['lib.reportlab', 'reportlab'],
  ['lib.pillow', 'PIL'],
  ['lib.matplotlib', 'matplotlib'],
  ['lib.psycopg', 'psycopg'],
];

export async function runDependencyChecks(ctx) {
  const {
    installRoot,
    workspace,
    codexHome,
    dataRoot,
    gatewayPort: configuredPort,
    librarySmoke,
    provisionedSkills = 0,
    expectedSkills = 10,
  } = ctx;
  const checks = [];
  const data = dataRoot || defaultLinSuMiDataRoot(installRoot);
  const py = pythonExe(data);
  const pyExists = await fs.stat(py).then(() => true).catch(() => false);
  const portConfig = installRoot ? await readJson(path.join(installRoot, 'mcp-gateway/gateway-port.json')) : null;
  const gatewayPort = configuredPort || portConfig?.port;

  let bundledOk = false;
  if (installRoot) {
    const embed = path.join(path.resolve(installRoot), 'runtime', 'bundled', 'python-win64', 'embed', 'python.exe');
    bundledOk = await fs.stat(embed).then(() => true).catch(() => false);
    checks.push({
      id: 'python.bundled',
      status: bundledOk ? 'READY' : 'MISSING',
      detail: bundledOk ? embed : 'runtime/bundled/python-win64 missing from install',
    });
  }

  checks.push({
    id: 'python.runtime',
    status: pyExists ? 'READY' : 'MISSING',
    detail: pyExists ? py : 'Run bootstrap with LINSUMI_ALLOW_RUNTIME_INSTALL=1 during setup',
  });

  const nodeV = commandOk(process.execPath, ['-v']);
  checks.push({ id: 'node.runtime', status: nodeV.ok ? 'READY' : 'MISSING', detail: nodeV.out || nodeV.error });

  const gitExecutable = await resolveGitForDoctor();
  const git = commandOk(gitExecutable, ['--version']);
  checks.push({ id: 'git.cli', status: git.ok ? 'READY' : 'MISSING', detail: git.out || git.error });

  if (pyExists) {
    for (const [id, mod] of REQUIRED_IMPORTS) {
      const expectedVersion = ctx.libraryManifest?.capabilities?.find(c => c.id === id)?.version;
      const r = await checkPythonImport(py, mod, expectedVersion);
      checks.push({ id, ...r });
    }
    const cv2 = await checkPythonImport(py, 'cv2');
    checks.push({ id: 'media.opencv', ...cv2 });
    if (librarySmoke) {
      checks.push({
        id: 'library.functional_smoke',
        status: librarySmoke.status,
        detail: librarySmoke.detail || '',
      });
    }
  } else {
    for (const [id] of REQUIRED_IMPORTS) {
      checks.push({ id, status: 'MISSING', detail: 'venv python missing' });
    }
    checks.push({
      id: 'library.functional_smoke',
      status: librarySmoke?.status || 'MISSING',
      detail: librarySmoke?.detail || 'venv missing',
    });
  }

  if (ctx.masterManifestValid === false) {
    checks.push({ id: 'skill.master_manifest', status: 'MISSING', detail: 'master manifest invalid or missing' });
  } else if (ctx.masterManifestValid === true) {
    checks.push({ id: 'skill.master_manifest', status: 'READY', detail: `pack ${ctx.skillPackVersion || '?'}` });
  }

  if (workspace && codexHome) {
    const paths = await listInstalledSkillPaths(workspace, codexHome);
    const uniqueSkills = new Set(paths.map((p) => path.basename(path.dirname(p))));
    const skillCount = uniqueSkills.size;
    const packsOk = skillCount >= expectedSkills && provisionedSkills >= expectedSkills;
    checks.push({
      id: 'skill.packs.linsumi',
      status: packsOk ? 'READY' : skillCount ? 'DEGRADED' : 'MISSING',
      detail: `${skillCount} unique skills, ${paths.length} paths (expected ${expectedSkills})`,
    });
    const agentsOk = paths.filter((p) => p.includes('.agents')).length >= expectedSkills;
    checks.push({
      id: 'codex.skill_discovery',
      status: agentsOk ? 'READY' : paths.length ? 'DEGRADED' : 'MISSING',
      detail: 'filesystem paths only; MODEL_SKILL_SELECTION_NOT_TESTED',
    });
  }

  if (gatewayPort) {
    try {
      const res = await fetch(`http://127.0.0.1:${gatewayPort}/health`, { signal: AbortSignal.timeout(3000) });
      const body = await res.json();
      checks.push({
        id: 'mcp.gateway',
        status: res.ok && body.ready ? 'READY' : 'DEGRADED',
        detail: JSON.stringify(body).slice(0, 120),
      });
    } catch (e) {
      checks.push({ id: 'mcp.gateway', status: 'MISSING', detail: e.message });
    }
  } else {
    checks.push({ id: 'mcp.gateway', status: 'NOT_TESTED', detail: 'no gateway port' });
  }

  let toolStatus = { status: 'NOT_TESTED', detail: 'installation gateway not configured' };
  if (gatewayPort && installRoot) {
    let sessionId;
    let token;
    const url = `http://127.0.0.1:${gatewayPort}/mcp`;
    try {
      token = ctx.gatewayToken || (await fs.readFile(path.join(installRoot, 'mcp-gateway/secrets/gateway-token'), 'utf8')).trim();
      const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
      const rpc = (method, params, id) => fetch(url, { method: 'POST', headers: { ...headers, ...(sessionId ? { 'mcp-session-id': sessionId } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(5000) });
      const init = await rpc('initialize', { protocolVersion: '2025-03-26', clientInfo: { name: 'linsumi-doctor', version: '4.0.0' }, capabilities: {} }, 1);
      sessionId = init.headers.get('mcp-session-id');
      if (!init.ok || !sessionId) throw Error('gateway authentication failed');
      await rpc('notifications/initialized', {}, null);
      const res = await rpc('tools/list', {}, 2);
      const body = await res.json();
      const names = (body.result?.tools || []).map(t => t.name);
      toolStatus = res.ok
        ? evaluateGatewayToolCatalog(names)
        : { status: 'MISSING', detail: `MCP tools/list failed (HTTP ${res.status})` };
    } catch (e) { toolStatus = { status: 'MISSING', detail: e.message }; }
    finally { if (sessionId) await fetch(url, { method: 'DELETE', headers: { authorization: `Bearer ${token}`, 'mcp-session-id': sessionId }, signal: AbortSignal.timeout(3000) }).catch(() => {}); }
  }
  checks.push({ id: 'mcp.gateway_control', ...toolStatus });
  checks.push({ id: 'mcp.desktop_browser', status: 'NOT_TESTED', detail: 'requires signed-in GUI session' });
  checks.push({ id: 'mcp.postgres', status: 'NOT_TESTED', detail: 'requires databases.json configuration' });
  checks.push({ id: 'office.excel_com', status: 'UNSUPPORTED', detail: 'optional; probe via desktop-mcp when Excel installed' });
  checks.push({ id: 'office.libreoffice', status: 'NOT_TESTED', detail: 'optional soffice on PATH' });
  checks.push({ id: 'media.ocr', status: 'NOT_TESTED', detail: 'optional Tesseract' });

  return checks;
}
