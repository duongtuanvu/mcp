// Read-only, independent source-to-output verification for Excel edits.
// Never derive truth from the model's final text or generated verification scripts.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { noLinks } from './safe-files.mjs';

const ORACLE = fileURLToPath(new URL('./source-output-verifier.py', import.meta.url));
const SOURCE_FORMAT = /\.xlsx$/i;
const MAX_INPUTS = 5;
const MAX_BYTES = 20 * 1024 * 1024;

function unknown(code, detail = '') {
  return { status: 'UNKNOWN', counts: { UNKNOWN: 1 }, checks: [{ status: 'UNKNOWN', code, detail }] };
}
function fail(code, detail = '') {
  return { status: 'FAIL', counts: { FAIL: 1 }, checks: [{ status: 'FAIL', code, detail }] };
}
function sha256(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
function snapshotDirectory(dataDir, jobId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(jobId))) throw Error('INVALID_JOB_ID');
  return path.join(dataDir, 'jobs', jobId, 'source-baseline');
}

/**
 * Take a trusted pre-execution snapshot in the JobStore, outside agent workspace.
 * Input attachments are verified by pc-agent-core before the runner is started.
 */
export async function prepareExcelSourceBaseline(job, dataDir) {
  const dir = snapshotDirectory(dataDir, job.jobId);
  const manifestPath = path.join(dir, 'manifest.json');
  const previous = await fs.readFile(manifestPath, 'utf8').catch(e => {
    if (e.code === 'ENOENT') return null;
    throw e;
  });
  if (previous) {
    const manifest = JSON.parse(previous);
    if (!Array.isArray(manifest.files) || !manifest.files.length) throw Error('SOURCE_BASELINE_INVALID');
    for (const entry of manifest.files) {
      if (!entry.name || path.basename(entry.name) !== entry.name || !SOURCE_FORMAT.test(entry.name))
        throw Error('SOURCE_BASELINE_INVALID');
      const file = path.join(dir, entry.name);
      await noLinks(file);
      if (sha256(await fs.readFile(file)) !== entry.sha256) throw Error('SOURCE_BASELINE_TAMPERED');
    }
    return { files: manifest.files, directory: dir };
  }
  const attachments = path.join(job.workspace, 'attachments', job.jobId);
  await noLinks(attachments);
  const names = await fs.readdir(attachments).catch(e => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  const candidates = names.filter(name => SOURCE_FORMAT.test(name)).sort();
  if (!candidates.length) return null;
  if (candidates.length > MAX_INPUTS) throw Error('SOURCE_BASELINE_INPUT_LIMIT');
  const staging = dir + '.' + randomUUID() + '.tmp';
  await fs.mkdir(staging, { recursive: true });
  try {
    const files = [];
    for (const name of candidates) {
      if (name.startsWith('.') || name !== path.basename(name)) throw Error('SOURCE_BASELINE_NAME_INVALID');
      const original = path.join(attachments, name);
      await noLinks(original);
      const st = await fs.lstat(original);
      if (!st.isFile() || st.isSymbolicLink() || st.size < 100 || st.size > MAX_BYTES)
        throw Error('SOURCE_BASELINE_FILE_INVALID');
      const bytes = await fs.readFile(original);
      if (bytes.length !== st.size) throw Error('SOURCE_BASELINE_READ_INCONSISTENT');
      const dest = path.join(staging, name);
      await fs.writeFile(dest, bytes, { flag: 'wx', mode: 0o600 });
      files.push({ name, sha256: sha256(bytes), size: bytes.length });
    }
    await fs.writeFile(path.join(staging, 'manifest.json'), JSON.stringify({ version: 1, files }), { flag: 'wx', mode: 0o600 });
    await fs.rename(staging, dir);
    return { files, directory: dir };
  } catch (error) {
    await fs.rm(staging, { recursive: true, force: true });
    throw error;
  }
}

function runOracle(python, payload, timeoutMs) {
  return new Promise(resolve => {
    let settled = false;
    let output = '';
    const proc = spawn(python, [ORACLE], { stdio: ['pipe', 'pipe', 'pipe'], shell: false, windowsHide: true });
    const done = result => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => { proc.kill(); done(unknown('SOURCE_COMPARE_TIMEOUT')); }, timeoutMs);
    proc.on('error', () => done(unknown('SOURCE_COMPARE_PYTHON_UNAVAILABLE')));
    proc.stdout.on('data', chunk => { output += chunk.toString('utf8'); if (output.length > 240000) proc.kill(); });
    proc.stderr.on('data', () => {}); // Do not persist untrusted paths/content or environment.
    proc.on('close', code => {
      if (settled) return;
      if (code !== 0) return done(unknown('SOURCE_COMPARE_PROCESS_FAILED'));
      try {
        const result = JSON.parse(output);
        if (!['PASS', 'FAIL', 'UNVERIFIED'].includes(result.status) ||
          !Array.isArray(result.checks) || !result.checks.length) return done(unknown('SOURCE_COMPARE_INVALID_REPORT'));
        const status = result.status === 'UNVERIFIED' ? 'UNKNOWN' : result.status;
        done({ ...result, status, checks: result.checks.map(c => ({...c, status: c.status === 'UNVERIFIED' ? 'UNKNOWN' : c.status})),
          counts: { PASS: result.counts?.PASS || 0, FAIL: result.counts?.FAIL || 0, UNKNOWN: result.counts?.UNVERIFIED || 0 } });
      } catch { done(unknown('SOURCE_COMPARE_INVALID_JSON')); }
    });
    proc.stdin.on('error', () => {});
    proc.stdin.end(JSON.stringify(payload));
  });
}

/**
 * Prefer a job-owned trusted contract, never an output generated by the agent.
 * No contract => UNKNOWN, even if the workbook opens and the diff is empty.
 */
export async function verifyExcelSourceOutput(job, { pythonExecutable, timeoutMs = 90000 } = {}) {
  const baseline = job.sourceBaseline;
  if (!baseline?.files?.length || !baseline.directory) return unknown('SOURCE_BASELINE_MISSING');
  const contract = job.verify?.sourceComparison;
  const chosenSource = contract?.sourceFile || (baseline.files.length === 1 ? baseline.files[0].name : null);
  if (!chosenSource) return unknown('SOURCE_SELECTION_AMBIGUOUS');
  const original = baseline.files.find(f => f.name === chosenSource);
  if (!original) return unknown('SOURCE_FILE_NOT_IN_BASELINE');
  const outputs = path.join(job.workspace, 'outputs', job.jobId);
  await noLinks(outputs);
  const names = (await fs.readdir(outputs)).filter(name => SOURCE_FORMAT.test(name));
  const outputName = contract?.outputFile || (names.length === 1 ? names[0] : null);
  if (!outputName) return names.length ? unknown('OUTPUT_SELECTION_AMBIGUOUS') : fail('XLSX_OUTPUT_MISSING');
  if (!names.includes(outputName) || path.basename(outputName) !== outputName) return fail('OUTPUT_FILE_NOT_FOUND');
  // Verify every captured input still equals the pre-execution snapshot,
  // including secondary BOM/reference workbooks, before using it as ground truth.
  for (const entry of baseline.files) {
    const stagedFile = path.join(job.workspace, 'attachments', job.jobId, entry.name);
    const frozenFile = path.join(baseline.directory, entry.name);
    await noLinks(stagedFile);
    await noLinks(frozenFile);
    const [stagedBytes, frozenBytes] = await Promise.all([
      fs.readFile(stagedFile).catch(() => null), fs.readFile(frozenFile).catch(() => null),
    ]);
    if (!stagedBytes || sha256(stagedBytes) !== entry.sha256) return fail('SOURCE_ATTACHMENT_CHANGED', entry.name);
    if (!frozenBytes || sha256(frozenBytes) !== entry.sha256) return fail('SOURCE_BASELINE_TAMPERED', entry.name);
  }
  const sourcePath = path.join(baseline.directory, chosenSource);
  const outputPath = path.join(outputs, outputName);
  await noLinks(sourcePath);
  await noLinks(outputPath);
  const refs = {};
  for (const [alias, filename] of Object.entries(contract?.references || {})) {
    if (typeof filename !== 'string' || !baseline.files.find(f => f.name === filename)) return unknown('REFERENCE_NOT_IN_BASELINE');
    refs[alias] = path.join(baseline.directory, filename);
  }
  return runOracle(pythonExecutable || process.env.LINSUMI_PYTHON || 'python', {
    source: sourcePath, sourceSha256: original.sha256, output: outputPath,
    references: refs, contract: contract || null,
  }, timeoutMs);
}
