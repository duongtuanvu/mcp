import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { verifyExcelJob } from '../lib/excel-verification.mjs';

const PYTHON = process.env.LINSUMI_TEST_PYTHON || 'python';

function makeWorkbook(filename, scenario) {
  const py = String.raw`
import sys
from openpyxl import Workbook
wb=Workbook(); ws=wb.active; ws.title="Orders"
ws.append(["Order ID","Customer","Product","Category","Quantity","Unit Price","Total Amount","Order Date","Status","Validation Flags"])
for n in range(1,3001):
    amount = 9 if sys.argv[2]=="wrong_amount" and n==17 else 10
    ws.append([f"ORD-{n:05d}", f"Customer {n%25:02d}", "Widget", "Tools", 2, 5, amount, "2026-01-01", "Completed", ""])
if sys.argv[2]=="wrong_formula":
    ws["G18"]="=E18*F19"
if sys.argv[2]=="uncached_formula":
    ws["G18"]="=E18*F18"
if sys.argv[2]!="missing_summary":
    sm=wb.create_sheet("Summary")
    sm["A4"]="Valid Revenue"
    sm["B4"]=29000 if sys.argv[2]=="wrong_summary" else 30000
wb.save(sys.argv[1])
`;
  const result = spawnSync(PYTHON, ['-c', py, filename, scenario], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

async function withWorkbook(scenario, fn, prompt = 'Create an Excel workbook with 3000 rows, with Orders and Summary sheets showing valid revenue') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'linsumi-oracle-'));
  const jobId = randomUUID(), dir = path.join(root, 'outputs', jobId);
  await fs.mkdir(dir, { recursive: true });
  const filename = path.join(dir, 'orders.xlsx');
  try {
    makeWorkbook(filename, scenario);
    const job = {
      jobId, workspace: root,
      prompt,
    };
    await fn(await verifyExcelJob(job, { pythonExecutable: PYTHON }));
  } finally { await fs.rm(root, { recursive: true, force: true }); }
}

test('Independent full 3000-row ledger and summary passes when correct', async () => {
  await withWorkbook('valid', report => {
    assert.equal(report.status, 'PASS', JSON.stringify(report));
    assert.equal(report.counts.FAIL || 0, 0);
    assert.equal(report.counts.UNKNOWN || 0, 0);
  });
});

for (const scenario of ['wrong_amount', 'wrong_summary', 'wrong_formula', 'missing_summary']) {
  test('Independent oracle rejects ' + scenario, async () => {
    await withWorkbook(scenario, report => {
      assert.equal(report.status, 'FAIL', JSON.stringify(report));
      assert.ok(report.checks.some(c => c.status === 'FAIL'), JSON.stringify(report));
    });
  });
}

test('Unrecalculated Excel formula is UNKNOWN, never a false PASS', async () => {
  await withWorkbook('uncached_formula', report => {
    assert.equal(report.status, 'UNKNOWN', JSON.stringify(report));
    assert.ok(report.checks.some(c => c.code === 'ROW_FORMULA_CACHE_MISSING'));
  });
});

test('Editing source-based Excel cannot PASS without independent input reconciliation', async () => {
  await withWorkbook('valid', report => {
    assert.equal(report.status, 'UNKNOWN', JSON.stringify(report));
    assert.ok(report.checks.some(c => c.code === 'SOURCE_DATA_NOT_RECONCILED'));
  }, 'Update the existing Excel workbook with 3000 rows, with Orders and Summary sheets showing valid revenue');
});
