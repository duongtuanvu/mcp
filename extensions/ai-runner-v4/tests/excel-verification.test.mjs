import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { ProviderRouter } from '../lib/provider-router.mjs';
import { requiresExcelSemanticVerification, verifyExcelJob } from '../lib/excel-verification.mjs';

test('Excel output intent is isolated from ordinary questions and read-only analysis', () => {
  for (const prompt of [
    'What is an Excel formula?',
    'Explain how Excel charts work',
    'Đọc file Excel rồi trả lời câu hỏi',
    'Phân tích spreadsheet và tóm tắt trong chat',
    'Summarize the attached Excel workbook in chat',
    'Create a PowerPoint chart',
  ]) assert.equal(requiresExcelSemanticVerification(prompt), false, prompt);
  for (const prompt of [
    'Hãy tạo và xử lý một file Excel gồm 3.000 dòng dữ liệu',
    'Create an Excel workbook with 3000 rows',
    'Sửa bảng tính theo dữ liệu nguồn',
    'Cập nhật sheet Balance Sheet trong file Excel',
    'Modify the attached .xlsx workbook',
  ]) assert.equal(requiresExcelSemanticVerification(prompt), true, prompt);
});

test('Output is mandatory: missing Excel output FAILS without calling Python', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-excel-missing-'));
  try {
    const report = await verifyExcelJob({
      jobId: randomUUID(), workspace: root,
      prompt: 'Create an Excel workbook with 3000 rows',
    }, { pythonExecutable: '/does/not/exist/python' });
    assert.equal(report.status, 'FAIL');
    assert.equal(report.checks[0].code, 'XLSX_OUTPUT_MISSING');
  } finally { await fs.rm(root, { recursive: true, force: true }); }
});

async function runScripted({ prompt, outcomes, maxRepairs = 2 }) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-excel-gate-'));
  const calls = [], traces = [];
  const provider = {
    async createContext() { return { async close() {} }; },
    resumeThread(_ctx, id) { return { id }; },
    async runTurn({ prompt: turnPrompt, thread }) {
      calls.push({ prompt: turnPrompt, thread });
      const used = thread || { id: 'same-thread-1' };
      return { thread: used, threadId: used.id, log: {
        turnCompleted: true, turnFailed: null, finalResponse: 'Model says PASS', mcpToolCalls: [],
      }};
    },
  };
  let i = 0;
  const scripted = async () => {
    const status = outcomes[Math.min(i++, outcomes.length - 1)];
    traces.push(status);
    return { status, counts: { [status]: 1 },
      checks: [{ status, code: status === 'FAIL' ? 'ROW_TOTAL_MISMATCH' : 'CHECKED', cell: 'Orders!G17' }] };
  };
  const runner = new LocalJobRunner({
    dataDir: path.join(root, 'jobs'), useMock: true, enforceExcelVerify: true,
    excelVerifier: scripted, excelRepairAttempts: maxRepairs,
    providerRouter: new ProviderRouter({ pi: provider }),
  });
  await runner.init();
  const job = await runner.createJob({
    prompt, workspace: path.join(root, 'workspace'), aiProvider: 'openai',
    aiRuntime: 'pi', model: 'gpt-5.6-terra', remoteToolsEnabled: false,
  });
  try {
    const done = await runner.runJob(job.jobId);
    return { done, calls, traces, events: runner.getEvents(job.jobId) };
  } finally { await fs.rm(root, { recursive: true, force: true }); }
}

test('Both stages: same SDK thread repairs FAIL, rechecks independently and completes only after PASS', async () => {
  const x = await runScripted({
    prompt: 'Create an Excel workbook with 3000 rows', outcomes: ['FAIL', 'PASS'],
  });
  assert.equal(x.done.state, 'completed');
  assert.equal(x.calls.length, 2);
  assert.equal(x.calls[1].thread, x.calls[0].thread || undefined);
  // First call has no thread; repair must resume the first provider-returned thread.
  assert.equal(x.calls[1].thread.id, 'same-thread-1');
  assert.match(x.calls[1].prompt, /ROW_TOTAL_MISMATCH/);
  assert.deepEqual(x.traces, ['FAIL', 'PASS']);
  assert.equal(x.done.verificationReport.status, 'PASS');
  assert.ok(x.events.some(e => e.type === 'excel.repair.completed'));
});

test('Persistent semantic failures never publish false PASS and stop after two repairs', async () => {
  const x = await runScripted({
    prompt: 'Create an Excel workbook with 3000 rows', outcomes: ['FAIL','FAIL','FAIL'],
  });
  assert.equal(x.done.state, 'needs_review');
  assert.equal(x.done.errorCode, 'EXCEL_VERIFY_FAILED');
  assert.equal(x.calls.length, 3);
  assert.equal(x.events.some(e => e.type === 'job.completed'), false);
});

test('Missing independent evidence becomes UNKNOWN with no guessing or repair', async () => {
  const x = await runScripted({
    prompt: 'Create an Excel workbook with 3000 rows', outcomes: ['UNKNOWN'],
  });
  assert.equal(x.done.state, 'needs_review');
  assert.equal(x.done.errorCode, 'EXCEL_VERIFY_UNKNOWN');
  assert.equal(x.calls.length, 1);
});

test('Plain Q&A still completes without invoking Excel verification', async () => {
  const x = await runScripted({
    prompt: 'What does Excel SUMIFS mean?', outcomes: ['FAIL'],
  });
  assert.equal(x.done.state, 'completed');
  assert.equal(x.calls.length, 1);
  assert.deepEqual(x.traces, []);
});
