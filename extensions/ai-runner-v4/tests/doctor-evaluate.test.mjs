import assert from 'node:assert/strict';
import { evaluateDoctorReport } from '../runtime/evaluate-report.mjs';

const manifest = {
  capabilities: [
    { id: 'python.runtime', required: true },
    { id: 'mcp.gateway', required: true },
    { id: 'media.opencv', required: false },
  ],
};

const failReport = {
  capabilities: [
    { id: 'python.runtime', status: 'MISSING' },
    { id: 'mcp.gateway', status: 'NOT_TESTED' },
  ],
  skills: [{ id: 'excel', ok: true }],
};
const fail = evaluateDoctorReport(failReport, manifest);
assert.equal(fail.ok, false);
assert.ok(fail.requiredMissing.includes('python.runtime'));

const passReport = {
  capabilities: [
    { id: 'python.runtime', status: 'READY' },
    { id: 'mcp.gateway', status: 'NOT_TESTED' },
  ],
  skills: [{ id: 'excel', ok: true }],
};
const unknown = evaluateDoctorReport(passReport, manifest);
assert.equal(unknown.ok, false, 'a required check that did not run cannot certify health');
assert.equal(unknown.healthStatus, 'unknown');
passReport.capabilities[1].status = 'READY';
const pass = evaluateDoctorReport(passReport, manifest);
assert.equal(pass.ok, true);

console.log(JSON.stringify({ ok: true, tests: 3 }));
