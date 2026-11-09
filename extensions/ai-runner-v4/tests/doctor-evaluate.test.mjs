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

// Windows LocalService regression: Git smoke must not require global identity.
// Run only the Git fixture; the other smoke cases are exercised by Doctor.
{
  const { spawnSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const script = join(dirname(fileURLToPath(import.meta.url)), '../runtime/python/smoke_runner.py');
  const pythonScript = [
    'import importlib.machinery, json, sys',
    'm = importlib.machinery.SourceFileLoader("smoke", sys.argv[1]).load_module()',
    'm.test_git()',
    'print(json.dumps(m.RESULTS))',
  ].join('; ');
  const environment = { ...process.env, GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null' };
  for (const key of ['GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL']) delete environment[key];
  const check = spawnSync('python', ['-c', pythonScript, script], {
    encoding: 'utf8', windowsHide: true, env: environment,
  });
  assert.equal(check.status, 0, 'Git smoke subprocess must run: ' + check.stderr);
  assert.equal(JSON.parse(check.stdout)[0].name, 'git.repo');
  assert.equal(JSON.parse(check.stdout)[0].ok, true);
}
