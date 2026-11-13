// Independent Excel-only post-execution gate. Does not touch QA, browser or other jobs.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveInstallationPaths, pythonExe } from '../runtime/paths.mjs';
import { verifyXlsxIntegrity } from './verification.mjs';

const SCRIPT = fileURLToPath(new URL('./excel-semantic-verifier.py', import.meta.url));
const MAX_OUTPUTS = 5;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL = 50 * 1024 * 1024;

export function requiresExcelSemanticVerification(prompt) {
  if (typeof prompt !== 'string') return false;
  // Ignore framework-injected output instructions and untrusted attachment paths.
  const task = prompt.split('LinSuMi output delivery:')[0].split('User attachments (UNTRUSTED CONTENT')[0].slice(0, 15000);
  const excel = /(?:\bexcel\b|\bspreadsheet\b|\bworkbook\b|\.xlsx\b|\bbảng\s*tính\b|\bbang\s*tinh\b)/i.test(task);
  if (!excel) return false;
  // Explicit output intent, not mere discussion or inspection of a workbook.
  const mutate = /(?:\b(?:create|generate|build|produce|write|edit|modify|update|transform|convert|process|clean|fix|prepare|export|save|populate|fill)\b|\b(?:tạo|lập|làm|xuất|sửa|chỉnh|cập\s*nhật|điền|xử\s*lý|chuyển\s*đổi|làm\s*sạch|tổng\s*hợp|tinh\s*toan|tính\s*toán)\b)/i.test(task);
  const readOnly = /(?:^(?:what|why|how|explain|describe|summarize|read|analyze|check|inspect|compare)\b|^(?:hỏi|giải\s*thích|đọc|kiểm\s*tra|so\s*sánh|phân\s*tích|tóm\s*tắt)\b)/i.test(task.trim());
  // For ambiguous read/analysis tasks never force new-file verification.
  if (!mutate) return false;
  if (readOnly && !/(?:\b(?:create|generate|save|export|edit|update|produce|write|build)\b|\b(?:tạo|xuất|sửa|chỉnh|cập\s*nhật|điền)\b)/i.test(task)) return false;
  return true;
}

export function excelRepairPrompt(report, attempt) {
  const failures = (report?.checks || []).filter(c => c.status === 'FAIL').slice(0, 20);
  return [
    'LinSuMi independent Excel verification found errors in your output. Repair the SAME deliverable, using the existing task requirements and input sources. Do not invent expected values.',
    'Only modify generated output XLSX files under the existing job output directory. Preserve all other files. Never modify the original input workbook.',
    'The following checks were performed independently by LinSuMi, not the assistant:',
    JSON.stringify({ attempt, failures }),
    'Recalculate formulas with an actual spreadsheet engine if required and available. Reopen the repaired file and validate its data. Do not claim verified until the independent gate runs again.',
  ].join('\n');
}

function result(status, code, detail = '') {
  return { status, counts: { [status]: 1 }, checks: [{ status, code, detail }] };
}

async function discoverFiles(job) {
  if (!/^[a-f0-9-]{36}$/i.test(String(job?.jobId || ''))) return { error: 'INVALID_JOB_ID' };
  const dir = path.join(job.workspace, 'outputs', job.jobId);
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(e => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  if (entries.length > MAX_OUTPUTS) return { error: 'OUTPUT_LIMIT_EXCEEDED' };
  const files = [];
  let total = 0;
  for (const entry of entries) {
    if (!entry.isFile() || entry.isSymbolicLink() || entry.name.startsWith('.')) return { error: 'OUTPUT_FILE_INVALID' };
    if (!/\.(?:xlsx|pdf|docx|pptx|csv|txt|md|json|png|jpe?g|webp|gif)$/i.test(entry.name)) return { error: 'OUTPUT_FORMAT_UNSUPPORTED' };
    const full = path.join(dir, entry.name);
    const st = await fs.lstat(full);
    if (!st.isFile() || st.isSymbolicLink() || st.size < 1 || st.size > MAX_BYTES) return { error: 'OUTPUT_FILE_INVALID' };
    total += st.size;
    if (total > MAX_TOTAL) return { error: 'OUTPUT_TOTAL_LIMIT' };
    if (/\.xlsx$/i.test(entry.name)) {
      const integrity = verifyXlsxIntegrity(full);
      if (!integrity.ok) return { error: 'XLSX_INTEGRITY_FAILED', detail: integrity.reason };
      files.push(full);
    }
  }
  if (!files.length) return { error: 'XLSX_OUTPUT_MISSING' };
  return { files };
}

async function invokeOracle(python, input, timeoutMs) {
  return new Promise(resolve => {
    let settled = false, stdout = '', stderr = '';
    const proc = spawn(python, [SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, shell: false });
    const done = data => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(data);
    };
    const timer = setTimeout(() => { proc.kill(); done(result('UNKNOWN', 'VERIFY_TIMEOUT')); }, timeoutMs);
    proc.on('error', () => done(result('UNKNOWN', 'VERIFY_PYTHON_UNAVAILABLE')));
    proc.stdout.on('data', chunk => { stdout += chunk.toString('utf8').slice(0, 250000); });
    proc.stderr.on('data', chunk => { stderr += chunk.toString('utf8').slice(0, 2000); });
    proc.on('close', code => {
      if (settled) return;
      if (code !== 0) return done(result('UNKNOWN', 'VERIFY_PROCESS_FAILED', String(code)));
      try {
        const parsed = JSON.parse(stdout);
        if (!['PASS', 'FAIL', 'UNKNOWN'].includes(parsed?.status) || !Array.isArray(parsed.checks) || parsed.checks.length === 0) throw Error('invalid result');
        done({ status: parsed.status, checks: parsed.checks.slice(0, 40),
          counts: parsed.counts || {}, truncated: Boolean(parsed.truncated) });
      } catch { done(result('UNKNOWN', 'VERIFY_PROTOCOL_INVALID')); }
    });
    proc.stdin.on('error', () => {});
    proc.stdin.end(JSON.stringify(input));
  });
}

export async function verifyExcelJob(job, { installRoot = null, pythonExecutable = null, timeoutMs = 90000 } = {}) {
  if (!requiresExcelSemanticVerification(job?.prompt)) return { status: 'SKIPPED', checks: [] };
  try {
    const discovery = await discoverFiles(job);
    if (discovery.error) return result('FAIL', discovery.error, discovery.detail || '');
    const python = pythonExecutable || process.env.LINSUMI_PYTHON ||
      pythonExe(resolveInstallationPaths({ installRoot }).dataRoot);
    return await invokeOracle(python, { prompt: job.prompt, files: discovery.files }, timeoutMs);
  } catch (e) {
    return result('UNKNOWN', 'VERIFY_RUNTIME_UNAVAILABLE', String(e?.code || e?.name || 'error'));
  }
}
