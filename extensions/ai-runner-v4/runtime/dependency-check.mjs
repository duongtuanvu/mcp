import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { listInstalledSkillPaths } from './skill-installer.mjs';
import { pythonExe, defaultLinSuMiDataRoot } from './paths.mjs';

function commandOk(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  return r.status === 0 ? { ok: true, out: (r.stdout || '').trim() } : { ok: false, error: r.stderr || r.stdout };
}

export async function checkPythonImport(pythonPath, moduleName) {
  const r = spawnSync(pythonPath, ['-c', `import ${moduleName}; print(${moduleName}.__name__)`], {
    encoding: 'utf8',
    windowsHide: true,
  });
  return r.status === 0 ? { status: 'READY', detail: r.stdout.trim() } : { status: 'MISSING', detail: r.stderr?.trim() || 'import failed' };
}

export async function runDependencyChecks(ctx) {
  const { installRoot, workspace, codexHome, dataRoot, gatewayPort, gatewayToken } = ctx;
  const checks = [];
  const py = pythonExe(dataRoot || defaultLinSuMiDataRoot(installRoot));
  const pyExists = await fs.stat(py).then(() => true).catch(() => false);

  checks.push({
    id: 'python.runtime',
    status: pyExists ? 'READY' : 'MISSING',
    detail: pyExists ? py : 'Run bootstrap with LINSUMI_ALLOW_RUNTIME_INSTALL=1 during setup',
  });

  const nodeV = commandOk(process.execPath, ['-v']);
  checks.push({ id: 'node.runtime', status: nodeV.ok ? 'READY' : 'MISSING', detail: nodeV.out || nodeV.error });

  const git = commandOk('git', ['--version']);
  checks.push({ id: 'git.cli', status: git.ok ? 'READY' : 'MISSING', detail: git.out || git.error });

  if (pyExists) {
    for (const [id, mod] of [
      ['lib.openpyxl', 'openpyxl'],
      ['lib.pandas', 'pandas'],
      ['lib.python-docx', 'docx'],
      ['lib.python-pptx', 'pptx'],
      ['lib.pymupdf', 'fitz'],
      ['lib.pillow', 'PIL'],
    ]) {
      const r = await checkPythonImport(py, mod);
      checks.push({ id, ...r });
    }
    checks.push(await checkPythonImport(py, 'cv2').then((r) => ({ id: 'media.opencv', ...r })).catch(() => ({ id: 'media.opencv', status: 'MISSING' })));
  }

  if (workspace && codexHome) {
    const paths = await listInstalledSkillPaths(workspace, codexHome);
    checks.push({
      id: 'skill.packs.linsumi',
      status: paths.length >= 10 ? 'READY' : paths.length ? 'DEGRADED' : 'MISSING',
      detail: `${paths.length} SKILL.md paths`,
    });
    checks.push({
      id: 'codex.skill_discovery',
      status: paths.some((p) => p.includes('.agents')) ? 'READY' : 'DEGRADED',
      detail: 'workspace .agents/skills provisioned; MODEL_SKILL_SELECTION_NOT_TESTED',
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

  checks.push({ id: 'mcp.file_terminal', status: 'NOT_TESTED', detail: 'use runtime:smoke MCP section' });
  checks.push({ id: 'mcp.desktop_browser', status: 'NOT_TESTED', detail: 'requires signed-in GUI session' });
  checks.push({ id: 'mcp.postgres', status: 'NOT_TESTED', detail: 'requires databases.json configuration' });
  checks.push({ id: 'office.excel_com', status: 'UNSUPPORTED', detail: 'optional; probe via desktop-mcp when Excel installed' });
  checks.push({ id: 'office.libreoffice', status: 'NOT_TESTED', detail: 'optional soffice on PATH' });
  checks.push({ id: 'media.ocr', status: 'NOT_TESTED', detail: 'optional Tesseract' });

  return checks;
}
