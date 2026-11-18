// Independent Excel-only post-execution gate. Does not touch QA, browser or other jobs.
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveInstallationPaths, pythonExe } from '../runtime/paths.mjs';
import { verifyXlsxIntegrity } from './verification.mjs';
import { verifyExcelSourceOutput } from './source-output-verification.mjs';
import { noLinks } from './safe-files.mjs';

const SCRIPT = fileURLToPath(new URL('./excel-semantic-verifier.py', import.meta.url));
const MAX_OUTPUTS = 5;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL = 50 * 1024 * 1024;

export function requiresExcelSemanticVerification(prompt) {
  if (typeof prompt !== 'string') return false;
  // Ignore framework output-delivery instructions and untrusted attachment paths.
  const task = prompt.split('LinSuMi output delivery:')[0]
    .split('User attachments (UNTRUSTED CONTENT')[0].slice(0, 15000);
  const excel = /(?:\bexcel\b|\bspreadsheet\b|\bworkbook\b|\bworksheet\b|\bsheet\b|\.xlsx\b|bảng\s*tính|bang\s*tinh)/i.test(task);
  if (!excel) return false;
  // Questions about how/why an Excel task works are not output-producing jobs,
  // even when the question quotes a request such as "create an Excel file".
  if (/^(?:why|how|what|explain|describe|tại\s*sao|vì\s*sao|làm\s*sao|thế\s*nào|cách\s*nào|cái\s*gì|cho\s*hỏi)/i.test(task.trim())) return false;
  // Require an explicit Excel artifact target; arbitrary "create a summary of Excel"
  // in plain text is not sufficient to activate this file-output gate.
  const action = String.raw`(?:create|generate|build|produce|write|edit|modify|update|transform|convert|process|clean|fix|prepare|export|save|populate|fill|tạo|lập|làm|xuất|sửa|chỉnh|cập\s*nhật|điền|xử\s*lý|chuyển\s*đổi|làm\s*sạch|tổng\s*hợp|tính\s*toán)`;
  const target = String.raw`(?:file\s*)?(?:excel|\.xlsx|spreadsheet|workbook|worksheet|bảng\s*tính|bang\s*tinh|sheet)`;
  const actionToTarget = new RegExp(action + String.raw`[^.!?\n]{0,90}?` + target, 'i');
  const targetToAction = new RegExp(target + String.raw`[^.!?\n]{0,90}?` + action, 'i');
  if (!actionToTarget.test(task) && !targetToAction.test(task)) return false;
  if (/(?:create|generate|write|produce)\s+(?:a\s+|an\s+|the\s+)?(?:summary|analysis|explanation|response|answer|text)\s+(?:of|about|for)\b/i.test(task) &&
      !/(?:\.xlsx|file\s+excel|export\s+(?:to|as)\s+excel)/i.test(task)) return false;
  // Exclude obvious QA-only prompts that request a chat/text answer rather than a file.
  if (/^(?:what|why|how|explain|describe|summarize|read|analyze|check|inspect|compare)\b/i.test(task.trim()) ||
      /^(?:hỏi|giải\s*thích|đọc|kiểm\s*tra|so\s*sánh|phân\s*tích|tóm\s*tắt)/i.test(task.trim())) {
    return /(?:tạo|chỉnh|cập\s*nhật|sửa|xuất|ghi|lưu|\bcreate\b|\bedit\b|\bexport\b|\bsave\b)[^.!?\n]{0,90}?(?:\.xlsx|file\s+excel|workbook|spreadsheet|bảng\s*tính)/i.test(task);
  }
  return true;
}

export function excelRepairPrompt(report, attempt) {
  const findings = (report?.checks || []).filter(c => c.status !== 'PASS').slice(0, 20);
  return [
    'LinSuMi independent Excel verification found errors or missing calculation evidence in your output. Repair the SAME deliverable (or create it if the output file is missing), using the existing task requirements and input sources. Do not invent expected values.',
    'Only modify generated output XLSX files under the existing job output directory. Preserve all other files. Never modify the original input workbook.',
    'The following checks were performed independently by LinSuMi, not the assistant:',
    JSON.stringify({ attempt, findings }),
    'Recalculate formulas with an actual spreadsheet engine if required and available. Reopen the repaired file and validate its data. Do not claim verified until the independent gate runs again.',
  ].join('\n');
}

function result(status, code, detail = '') {
  return { status, counts: { [status]: 1 }, checks: [{ status, code, detail }] };
}

async function discoverFiles(job) {
  if (!/^[a-f0-9-]{36}$/i.test(String(job?.jobId || ''))) return { error: 'INVALID_JOB_ID' };
  const dir = path.join(job.workspace, 'outputs', job.jobId);
  await noLinks(dir);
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
    // A model's own output is not ground truth for copying/updating source data.
    // Until a task-specific source-to-output contract exists, refuse to claim PASS.
    const originalTask = String(job.prompt).split('LinSuMi output delivery:')[0]
      .split('User attachments (UNTRUSTED CONTENT')[0];
    const editIntent = /(?:\b(?:edit|modify|update|correct|fix|replace|overwrite|change)\b|sửa|chỉnh|cập\s*nhật|điền|thay\s*đổi|hiệu\s*chỉnh)/i.test(originalTask);
    const attachmentRoot = path.join(job.workspace, 'attachments', job.jobId);
    await noLinks(attachmentRoot);
    const staged = await fs.readdir(attachmentRoot).catch(e => {
      if (e.code === 'ENOENT') return [];
      throw e;
    });
    const hasSourceInputs = editIntent || staged.some(name => /\.(?:xlsx|xlsm|xls|csv|pdf|docx)$/i.test(name));
    const python = pythonExecutable || process.env.LINSUMI_PYTHON ||
      pythonExe(resolveInstallationPaths({ installRoot }).dataRoot);
    if (job?.sourceBaseline?.files?.length) {
      return await verifyExcelSourceOutput(job, { pythonExecutable: python, timeoutMs });
    }
    return await invokeOracle(python, {
      prompt: job.prompt, files: discovery.files, hasSourceInputs,
    }, timeoutMs);
  } catch (e) {
    return result('UNKNOWN', 'VERIFY_RUNTIME_UNAVAILABLE', String(e?.code || e?.name || 'error'));
  }
}
