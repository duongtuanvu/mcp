// Regression: the updater state ACL step must never leave child files with an
// empty protected DACL (D:PAI), and must repair files damaged by older installers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const helper = path.join(here, 'updater-state-acl.ps1');
const windows = process.platform === 'win32';

function ps(script) {
  const r = spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive',
    '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8', windowsHide: true });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
const q = s => "'" + s.replaceAll("'", "''") + "'";
const sddl = p => ps(`(Get-Acl -LiteralPath ${q(p)}).Sddl`).out.trim();
const userSid = () => ps('[Security.Principal.WindowsIdentity]::GetCurrent().User.Value').out.trim();
const grants = sid => `@('*S-1-5-18:(OI)(CI)F','*S-1-5-32-544:(OI)(CI)F',${q('*' + sid + ':(OI)(CI)M')})`;

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'linsumi-state-acl-'));
  fs.writeFileSync(path.join(dir, 'update-state.json'), '{}');
  fs.mkdirSync(path.join(dir, 'downloads'));
  fs.writeFileSync(path.join(dir, 'downloads', 'part.bin'), 'x');
  return dir;
}
function cleanup(dir) {
  ps(`icacls.exe ${q(dir)} /reset /T /Q | Out-Null`);
  fs.rmSync(dir, { recursive: true, force: true });
}
function assertInherits(file, sid) {
  const s = sddl(file);
  assert.doesNotMatch(s, /D:PAI?$/, `empty DACL on ${file}: ${s}`);
  assert.match(s, new RegExp(`\\(A;ID;[^;]*;;;${sid}\\)`), `user does not inherit access on ${file}: ${s}`);
  assert.match(s, /\(A;ID;FA;;;BA\)/, `Administrators lack inherited full control on ${file}: ${s}`);
  fs.readFileSync(file); // readable by the installing user
}

test('legacy single icacls /T call empties child file DACLs (documents the bug)', { skip: !windows }, () => {
  const dir = fixture();
  try {
    const sid = userSid();
    const r = ps(`& icacls.exe ${q(dir)} /inheritance:r /grant:r @${grants(sid).slice(1)} /T /Q | Out-Null; exit $LASTEXITCODE`);
    assert.equal(r.code, 0, r.out);
    assert.match(sddl(path.join(dir, 'update-state.json')), /D:PAI$/);
  } finally { cleanup(dir); }
});

test('Set-LinSuMiStateDirectoryAcl keeps fresh and nested state files accessible', { skip: !windows }, () => {
  const dir = fixture();
  try {
    const sid = userSid();
    const r = ps(`$ErrorActionPreference='Stop'; . ${q(helper)}; Set-LinSuMiStateDirectoryAcl -Path ${q(dir)} -Grants ${grants(sid)} -Name Updater -SkipTakeOwnership`);
    assert.equal(r.code, 0, r.out);
    const top = sddl(dir);
    assert.match(top, /D:PAI/, top); // explicit, protected on the directory itself
    assert.match(top, new RegExp(`\\(A;OICI;[^;]*;;;${sid}\\)`), top);
    assertInherits(path.join(dir, 'update-state.json'), sid);
    assertInherits(path.join(dir, 'downloads', 'part.bin'), sid);
  } finally { cleanup(dir); }
});

test('Set-LinSuMiStateDirectoryAcl repairs files locked with an empty DACL by older installers', { skip: !windows }, () => {
  const dir = fixture();
  try {
    const sid = userSid();
    const file = path.join(dir, 'update-state.json');
    // Reproduce the damaged state found on upgraded machines.
    ps(`icacls.exe ${q(file)} /inheritance:r /Q | Out-Null`);
    assert.match(sddl(file), /D:PAI$/);
    const r = ps(`$ErrorActionPreference='Stop'; . ${q(helper)}; Set-LinSuMiStateDirectoryAcl -Path ${q(dir)} -Grants ${grants(sid)} -Name Updater -SkipTakeOwnership`);
    assert.equal(r.code, 0, r.out);
    assertInherits(file, sid);
  } finally { cleanup(dir); }
});

test('install-update-permissions uses the helper and no longer recurses the explicit grant', () => {
  const src = fs.readFileSync(path.join(here, 'install-update-permissions.ps1'), 'utf8');
  assert.match(src, /updater-state-acl\.ps1/);
  assert.match(src, /Set-LinSuMiStateDirectoryAcl/);
  assert.doesNotMatch(src, /\/inheritance:r[^\r\n]*\/T/i);
  const helperSrc = fs.readFileSync(helper, 'utf8');
  for (const line of helperSrc.split(/\r?\n/).filter(l => /^\s*&\s*icacls/i.test(l)))
    assert.ok(!(/\/inheritance:r/i.test(line) && /\/T\b/.test(line)), line);
});
