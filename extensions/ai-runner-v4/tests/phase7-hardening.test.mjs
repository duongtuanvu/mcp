import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { installFixture, artifactFixture, zipFiles, repoRoot, signingPem } from './phase7-fixtures.mjs';
import { UpdateAgent } from '../client/update-agent.mjs';
import { readUpdateArchive, crc32 } from '../lib/update-archive.mjs';
import { stageUpdate, activateUpdate, rollbackUpdate, recoverUpdate, verifyUpdateManifest, transactionState } from '../lib/update-transaction.mjs';
import { acquireMaintenanceLock, writeJson } from '../lib/safe-files.mjs';
import { verifyManifestWithPinnedKeys } from '../client/release-trust.mjs';
import { signReleaseManifest } from '../lib/release-sign-node.mjs';
import { compareSemver, validateManifestShape } from '../lib/release-protocol.mjs';
import { provisionLinSuMiSkills, recoverSkillProvision } from '../runtime/skill-installer.mjs';
import { buildMasterManifest, validateMasterManifest, verifyInstalledSkill } from '../runtime/skill-manifest.mjs';
import { resolveInstallationPaths } from '../runtime/paths.mjs';
import { buildHealthReport } from '../client/health-report.mjs';
import { evaluateDoctorReport } from '../runtime/evaluate-report.mjs';
import { runCapabilityDoctor } from '../runtime/capability-doctor.mjs';
import { LocalJobRunner } from '../lib/job-runner.mjs';
import { PcAgent } from '../client/pc-agent-core.mjs';

const agentFor = (root, options = {}) => new UpdateAgent({ installRoot: root, stateDir: path.join(root, 'state'), channel: 'staging', ...options });
const apply = (agent, artifact, transport = null) => agent.maybeApplyFromCheck(transport, { updateAvailable: true, manifest: artifact.manifest });

test('staging key cannot sign stable; metadata is checked before fetching; semver is strict', async () => {
  const root = await installFixture();
  const a = await artifactFixture(root);
  await assert.rejects(rollbackUpdate(root), /NO_LKG/);
  const stable = signReleaseManifest({ ...a.manifest, channel: 'stable', artifactUrl: 'https://example.invalid/a.zip' }, signingPem);
  assert.equal((await verifyManifestWithPinnedKeys(stable, root)).ok, false);
  const downgrade = signReleaseManifest({ ...a.manifest, version: '3.9.0', minimumSupportedVersion: '3.0.0' }, signingPem);
  await assert.rejects(verifyUpdateManifest(downgrade, root, 'staging'), /DOWNGRADE/);
  let fetched = 0;
  const agent = agentFor(root, { fetchFn: async () => { fetched++; throw Error('should not fetch'); } });
  await assert.rejects(apply(agent, { manifest: { ...a.manifest, releaseId: '../escape' } }));
  await assert.rejects(apply(agent, { manifest: { ...a.manifest, channel: 'stable' } }));
  assert.equal(fetched, 0);
  assert.equal(validateManifestShape({ ...a.manifest, version: '01.2.3' }), 'invalid_version');
  assert.ok(compareSemver('4.0.0-rc.2', '4.0.0-rc.10') < 0);
  assert.ok(compareSemver('4.0.0', '4.0.0-rc.10') > 0);
  assert.equal(compareSemver('4.0.0+build.1', '4.0.0+build.2'), 0);
  const trustFile = path.join(root, 'extensions/ai-runner-v4/runtime/trusted-release-keys.json');
  const original = JSON.parse(await fs.readFile(trustFile));
  const alias = { ...original.keys[0], id: 'production-key', channels: ['stable'] };
  await writeJson(trustFile, { schemaVersion: 1, keys: [alias] });
  const aliased = signReleaseManifest({ ...stable, signingKeyId: alias.id }, signingPem);
  assert.equal((await verifyManifestWithPinnedKeys(aliased, root)).ok, false, 'renaming a staging key cannot grant stable trust');
  const production = generateKeyPairSync('ed25519');
  await writeJson(trustFile, { schemaVersion: 1, keys: [{ id: 'production-key', channels: ['stable'], publicJwk: production.publicKey.export({ format: 'jwk' }) }] });
  const signed = signReleaseManifest({ ...stable, signingKeyId: 'production-key' }, production.privateKey.export({ format: 'pem', type: 'pkcs8' }));
  assert.equal((await verifyManifestWithPinnedKeys(signed, root)).ok, true, 'a separately provisioned production key works');
});

test('archive rejects traversal, ADS, aliases, symlink entries, corrupt CRC and ZIP bombs', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
  for (const name of ['../escape', '/absolute', 'D:/escape', 'a\\b', 'runtime/../escape', 'a:stream', 'CON.txt', 'a./x']) assert.throws(() => readUpdateArchive(zipFiles({ [name]: 'bad' })));
  assert.throws(() => readUpdateArchive(zipFiles({ 'a.txt': '1', 'A.txt': '2' })), /DUPLICATE/);
  assert.throws(() => readUpdateArchive(zipFiles({ 'a': '1', 'a/b': '2' })), /CONFLICT/);
  assert.throws(() => readUpdateArchive(zipFiles({ 'link': 'target' }, { modes: { link: 0xa1ff } })), /LINK/);
  assert.throws(() => readUpdateArchive(zipFiles({ 'bomb': Buffer.alloc(2 * 1024 * 1024) }, { compress: true })), /BOMB/);
  const corrupt = zipFiles({ 'file': 'bytes' }); corrupt[34] ^= 1;
  assert.throws(() => readUpdateArchive(corrupt), /CONTENT/);
  assert.equal(readUpdateArchive(zipFiles({ 'file': 'hello' }, { compress: true })).get('file').toString(), 'hello');
});

for (const type of ['full', 'patch', 'runtime', 'security', 'skills']) {
  test(`${type}: rollback restores every changed file and removes newly added files`, async () => {
    const root = await installFixture();
    const prefix = type === 'runtime' ? 'runtime/bundled' : type === 'skills' ? 'extensions/ai-runner-v4/skill-packs' : 'extensions/hybrid';
    const rel = type === 'skills' ? `${prefix}/excel/SKILL.md` : `${prefix}/existing.txt`, added = type === 'skills' ? `${prefix}/excel/added.txt` : `${prefix}/added.txt`;
    await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    const original = type === 'skills' ? await fs.readFile(path.join(root, rel), 'utf8') : 'original';
    await fs.writeFile(path.join(root, rel), original);
    const changed = type === 'skills' ? original + '\n<!-- Admin update -->\n' : 'changed';
    const deleted = type === 'skills' ? `${prefix}/excel/obsolete.txt` : `${prefix}/obsolete.txt`;
    await fs.writeFile(path.join(root, deleted), 'restore-deleted');
    if (type === 'skills') {
      const oldMaster = await buildMasterManifest(path.join(root, prefix));
      await writeJson(path.join(root, prefix, 'manifest.json'), oldMaster);
    }
    const a = await artifactFixture(root, { type, files: { [rel]: changed, [added]: 'added' }, deleteFiles: [deleted] });
    await stageUpdate({ installRoot: root, ...a, channel: 'staging' });
    await activateUpdate(root);
    assert.equal(await fs.readFile(path.join(root, rel), 'utf8'), changed);
    await assert.rejects(fs.access(path.join(root, deleted)));
    await rollbackUpdate(root);
    assert.equal(await fs.readFile(path.join(root, rel), 'utf8'), original);
    assert.equal(await fs.readFile(path.join(root, deleted), 'utf8'), 'restore-deleted');
    await assert.rejects(fs.access(path.join(root, added)), { code: 'ENOENT' });
    const version = JSON.parse(await fs.readFile(path.join(root, 'runtime/linsumi-version.json')));
    assert.equal(version.version, '4.0.0');
    assert.equal(version.packVersion, '1.0.0');
  });
}

test('hash, patch identity/type, path scope and junction escape reject before mutation', async () => {
  const root = await installFixture();
  const a = await artifactFixture(root);
  await fs.appendFile(a.artifactPath, 'bad');
  await assert.rejects(stageUpdate({ installRoot: root, ...a, channel: 'staging' }), /ARTIFACT/);
  for (const options of [{ patchOverrides: { version: '9.0.0' } }, { patchOverrides: { type: 'full' } }, { files: { 'runtime/user.txt': 'bad' } }, { files: { 'extensions/ai-runner-v4/runtime/trusted-release-keys.json': '{}' } }, { files: { 'mcp-local/settings.json': '{}' } }]) {
    const b = await artifactFixture(root, options);
    await assert.rejects(stageUpdate({ installRoot: root, ...b, channel: 'staging' }), /MISMATCH|FORBIDDEN/);
  }
  const outside = path.join(root, 'outside'); await fs.mkdir(outside);
  await fs.mkdir(path.join(root, 'extensions/hybrid'), { recursive: true });
  await fs.symlink(outside, path.join(root, 'extensions/hybrid/link'), process.platform === 'win32' ? 'junction' : 'dir');
  const b = await artifactFixture(root, { files: { 'extensions/hybrid/link/escape.txt': 'bad' } });
  await assert.rejects(stageUpdate({ installRoot: root, ...b, channel: 'staging' }), /SYMLINK/);
  await assert.rejects(fs.access(path.join(outside, 'escape.txt')));
});

test('killed activation is recovered by a fresh agent even without an available release', async () => {
  const root = await installFixture();
  const a = await artifactFixture(root);
  const manifestFile = path.join(root, 'signed.json'); await writeJson(manifestFile, a.manifest);
  const moduleUrl = new URL('../lib/update-transaction.mjs', import.meta.url).href;
  const lockUrl = new URL('../lib/safe-files.mjs', import.meta.url).href;
  const script = `import fs from 'node:fs/promises';import {stageUpdate,activateUpdate} from ${JSON.stringify(moduleUrl)};import {acquireMaintenanceLock} from ${JSON.stringify(lockUrl)};const [r,z,m]=process.argv.slice(1);await acquireMaintenanceLock(r);await stageUpdate({installRoot:r,artifactPath:z,manifest:JSON.parse(await fs.readFile(m)),channel:'staging'});await activateUpdate(r);process.kill(process.pid,'SIGKILL');`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', script, root, a.artifactPath, manifestFile], { encoding: 'utf8' });
  assert.notEqual(child.status, 0, child.stderr);
  assert.equal((await transactionState(root)).phase, 'health_check');
  await agentFor(root).maybeApplyFromCheck(null, { updateAvailable: false });
  assert.equal((await transactionState(root)).phase, 'rolled_back');
  await assert.rejects(fs.access(path.join(root, 'extensions/hybrid/phase7.txt')));
  await assert.rejects(fs.access(path.join(root, 'runtime/maintenance.lock')));
});

test('partial apply and interrupted pre-activation state recover without changing previous committed files', async () => {
  const root = await installFixture();
  const rel = 'extensions/hybrid/original.txt';
  await fs.mkdir(path.dirname(path.join(root, rel)), { recursive: true });
  await fs.writeFile(path.join(root, rel), 'original');
  const a = await artifactFixture(root, { files: { [rel]: 'changed', 'extensions/hybrid/new.txt': 'new' } });
  const tx = await stageUpdate({ installRoot: root, ...a, channel: 'staging' });
  await fs.writeFile(path.join(root, 'runtime/update-transaction', tx.id, 'staged/extensions/hybrid/new.txt'), 'corrupt');
  await assert.rejects(activateUpdate(root), /STAGING_CORRUPT/);
  assert.equal(await fs.readFile(path.join(root, rel), 'utf8'), 'changed');
  await recoverUpdate(root);
  assert.equal(await fs.readFile(path.join(root, rel), 'utf8'), 'original');
  const agent = agentFor(root);
  await agent.saveState({ status: 'applying', targetReleaseId: 'not-yet-staged' });
  await agent.maybeApplyFromCheck(null, { updateAvailable: false });
  assert.equal((await agent.loadState()).status, 'idle');
});

test('Doctor failure rolls back; environment bypass has no effect; validation failure does not roll back previous success', async () => {
  const root = await installFixture({ doctor: 'failed' });
  const a = await artifactFixture(root);
  const agent = agentFor(root, { fetchFn: async () => new Response(a.bytes) });
  process.env.LINSUMI_SKIP_POST_UPDATE_DOCTOR = '1';
  try { await assert.rejects(apply(agent, a), /DOCTOR_FAILED/); } finally { delete process.env.LINSUMI_SKIP_POST_UPDATE_DOCTOR; }
  assert.equal((await agent.loadState()).status, 'rolled_back');
  await assert.rejects(fs.access(path.join(root, 'extensions/hybrid/phase7.txt')));
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'runtime/linsumi-version.json'))).version, '4.0.0');
});

test('active jobs defer updates, maintenance gate blocks new jobs, and update resumes with approval recheck', async () => {
  const root = await installFixture();
  const a = await artifactFixture(root);
  let active = true, downloads = 0;
  const agent = agentFor(root, { isJobActive: () => active, fetchFn: async () => { downloads++; return new Response(a.bytes); } });
  assert.equal((await apply(agent, a)).status, 'waiting_for_idle');
  assert.equal(downloads, 0);
  active = false;
  const unlock = await acquireMaintenanceLock(root);
  const runner = new LocalJobRunner({ dataDir: path.join(root, 'jobs'), installRoot: root, useMock: true });
  await runner.init(); const job = await runner.createJob({ prompt: 'mock only', workspace: path.join(root, 'workspace'), toolProfile: 'file' });
  await assert.rejects(runner.runJob(job.jobId), /MAINTENANCE_BUSY/);
  await unlock();
  let checks = 0;
  await apply(agent, a, { updateCheck: async () => { checks++; return { updateAvailable: true, manifest: a.manifest }; } });
  assert.equal(checks, 1); assert.equal((await agent.loadState()).status, 'completed');
  const b = await artifactFixture(root, { version: '4.0.2' });
  agent.fetch = async () => new Response(b.bytes);
  await assert.rejects(apply(agent, b, { updateCheck: async () => ({ updateAvailable: false }) }), /NO_LONGER_APPROVED/);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'runtime/linsumi-version.json'))).version, '4.0.1');
});

test('skills-only release advances pack version independently of application version', async () => {
  const root = await installFixture();
  const context = resolveInstallationPaths({ installRoot: root });
  await provisionLinSuMiSkills(context);
  const rel = 'extensions/ai-runner-v4/skill-packs/excel/SKILL.md';
  const changed = await fs.readFile(path.join(root, rel), 'utf8') + '\n<!-- Admin upgrade -->\n';
  const a = await artifactFixture(root, { type: 'skills', files: { [rel]: changed } });
  const agent = agentFor(root, { fetchFn: async () => new Response(a.bytes) });
  await apply(agent, a);
  const version = JSON.parse(await fs.readFile(path.join(root, 'runtime/linsumi-version.json')));
  assert.equal(version.version, '4.0.0'); assert.equal(version.packVersion, '1.0.1');
  assert.equal(await fs.readFile(path.join(context.workspace, '.agents/skills/excel/SKILL.md'), 'utf8'), changed);
  assert.equal(await fs.readFile(path.join(context.codexHome, 'skills/excel/SKILL.md'), 'utf8'), changed);
  await assert.rejects(verifyUpdateManifest(a.manifest, root, 'staging'), /NOT_NEWER|ALREADY/);
});

test('queued jobs allow update; starting and running jobs still block mutations',async()=>{
  const root=await installFixture();
  const runner=new LocalJobRunner({dataDir:path.join(root,'jobs'),installRoot:root,useMock:true});await runner.init();
  const job=await runner.createJob({prompt:'queued test',workspace:path.join(root,'workspace'),toolProfile:'file'});
  const pc=new PcAgent({runner,transport:{},installRoot:root,dataDir:path.join(root,'agent'),updateChannel:'staging'});
  const a=await artifactFixture(root);pc.updater.fetch=async()=>new Response(a.bytes);
  assert.equal(pc.updater.isJobActive(),false);
  assert.equal((await apply(pc.updater,a)).status,'completed');
  assert.equal(runner.getJob(job.jobId).state,'queued');
  await runner.store.transition(job.jobId,'starting');
  assert.equal(pc.updater.isJobActive(),true);
  const b=await artifactFixture(root,{version:'4.0.2'});
  assert.equal((await apply(pc.updater,b)).status,'waiting_for_idle');
  await runner.store.transition(job.jobId,'running');
  assert.equal(pc.updater.isJobActive(),true);
});

test('update phases deliver truthful health; failed cloud delivery cannot roll back a successful local update',async()=>{
  const root=await installFixture();const reports=[];
  const runner=new LocalJobRunner({dataDir:path.join(root,'jobs'),installRoot:root,useMock:true});await runner.init();
  const pc=new PcAgent({runner,transport:{reportHealth:async r=>{reports.push(r);if(r.updateStatus==='verified')throw Error('NETWORK_UNAVAILABLE');}},installRoot:root,dataDir:path.join(root,'agent'),updateChannel:'staging'});
  const a=await artifactFixture(root);pc.updater.fetch=async()=>new Response(a.bytes);
  assert.equal((await apply(pc.updater,a)).status,'completed');
  for(const phase of ['downloading','verified','applying','health_check','completed'])assert.ok(reports.some(r=>r.updateStatus===phase),phase);
  for(const report of reports.filter(r=>['applying','health_check'].includes(r.updateStatus)))assert.equal(report.doctorOk,null);
  assert.equal(reports.at(-1).doctorOk,true);
});

test('failed skill upgrade restores source pack, both installed targets and their ledger', async () => {
  const root = await installFixture({ doctor: 'failed' });
  const c = resolveInstallationPaths({ installRoot: root });
  await provisionLinSuMiSkills(c);
  const rel = 'extensions/ai-runner-v4/skill-packs/excel/SKILL.md';
  const original = await fs.readFile(path.join(root, rel), 'utf8');
  const a = await artifactFixture(root, { type: 'skills', files: { [rel]: original + '\n<!-- upgrade -->\n' } });
  const agent = agentFor(root, { fetchFn: async () => new Response(a.bytes) });
  await assert.rejects(apply(agent, a), /DOCTOR_FAILED/);
  for (const file of [path.join(root, rel), path.join(c.workspace, '.agents/skills/excel/SKILL.md'), path.join(c.codexHome, 'skills/excel/SKILL.md')]) assert.equal(await fs.readFile(file, 'utf8'), original);
  const ledger = JSON.parse(await fs.readFile(path.join(c.dataRoot, 'skills-install.json')));
  assert.equal(ledger.packVersion, '1.0.0');
  assert.ok(Object.values(ledger.targets).every(target => target.version === '1.0.0'));
});

test('unmarked foreign skills survive; owned missing markers repair; target backups are independent', async () => {
  const root = await installFixture(); const c = resolveInstallationPaths({ installRoot: root });
  const excel = path.join(c.workspace, '.agents/skills/excel');
  await fs.mkdir(excel, { recursive: true }); await fs.writeFile(path.join(excel, 'user.txt'), 'keep');
  await fs.writeFile(path.join(excel, 'SKILL.md'), 'user-owned skill without a marker');
  await writeJson(path.join(c.dataRoot, 'skills-install.json'), { version: 3, packVersion: '1.0.0', workspaceSkillsRoot: path.dirname(excel), codexHomeSkillsRoot: path.join(c.codexHome, 'skills'), skills: { excel: { owner: 'linsumi-v4-pack', version: '1.0.0' } } });
  const result = await provisionLinSuMiSkills(c);
  assert.ok(result.skipped.some(s => s.path === excel));
  assert.equal(await fs.readFile(path.join(excel, 'user.txt'), 'utf8'), 'keep');
  const homeExcel = path.join(c.codexHome, 'skills/excel');
  await fs.rm(path.join(homeExcel, '.linsumi-skill-owner'));
  await fs.writeFile(path.join(homeExcel, 'SKILL.md'), 'corrupt');
  const repaired = await provisionLinSuMiSkills(c); assert.ok(repaired.repaired.includes('excel'));
  const master = JSON.parse(await fs.readFile(path.join(root, 'extensions/ai-runner-v4/skill-packs/manifest.json')));
  assert.equal((await verifyInstalledSkill(master.skills.find(s => s.id === 'excel'), homeExcel)).status, 'READY');
  const wordWs = path.join(c.workspace, '.agents/skills/word'), wordHome = path.join(c.codexHome, 'skills/word');
  await fs.writeFile(path.join(wordWs, 'SKILL.md'), 'workspace-original');
  await fs.writeFile(path.join(wordHome, 'SKILL.md'), 'home-original');
  await provisionLinSuMiSkills({ ...c, force: true });
  const journal = JSON.parse(await fs.readFile(path.join(c.dataRoot, 'skill-packs-lkg/journal.json')));
  const originals = await Promise.all(journal.entries.filter(e => [wordWs, wordHome].includes(e.dest)).map(e => fs.readFile(path.join(c.dataRoot, 'skill-packs-lkg', journal.id, e.key, 'SKILL.md'), 'utf8')));
  assert.deepEqual(new Set(originals), new Set(['workspace-original', 'home-original']));
  await writeJson(path.join(c.dataRoot, 'skill-packs-lkg/journal.json'), { ...journal, phase: 'prepared' });
  await recoverSkillProvision(c.dataRoot);
  assert.equal(await fs.readFile(path.join(wordWs, 'SKILL.md'), 'utf8'), 'workspace-original');
  assert.equal(await fs.readFile(path.join(wordHome, 'SKILL.md'), 'utf8'), 'home-original');
  assert.equal(await fs.readFile(path.join(excel, 'SKILL.md'), 'utf8'), 'user-owned skill without a marker');
  const deferred = await provisionLinSuMiSkills({ ...c, isJobActive: () => true }); assert.equal(deferred.deferred, true);
});

test('manifest validates complete inventory, hashes, dependencies, platform, and Admin semver bumps', async () => {
  const root = await installFixture(); const pack = path.join(root, 'extensions/ai-runner-v4/skill-packs');
  const original = await buildMasterManifest(pack);
  for (const change of [m => delete m.manifestContentHash, m => m.skills[0].files = [], m => m.skills[0].platforms = ['linux-x64'], m => m.skills[0].path = '../escape', m => m.skills[0].contentHash = '0'.repeat(64), m => m.skills[0].files.push({ ...m.skills[0].files[0] })]) {
    const m = structuredClone(original); change(m); assert.equal((await validateMasterManifest(m, pack)).ok, false);
  }
  await fs.appendFile(path.join(pack, 'excel/SKILL.md'), '\nAdmin change\n');
  await assert.rejects(buildMasterManifest(pack, { previous: original }), /VERSION_BUMP/);
  const next = await buildMasterManifest(pack, { previous: original, packVersion: '1.0.1', skillVersions: { excel: '1.0.1' } });
  assert.equal((await validateMasterManifest(next, pack)).ok, true);
  assert.equal(next.skills.find(s => s.id === 'excel').version, '1.0.1');
});

test('Doctor checks selected installation and unknown/degraded required checks never become healthy', async () => {
  const root = await installFixture({ doctor: 'real' });
  const c = resolveInstallationPaths({ installRoot: root, dataRoot: path.join(root, 'custom-data'), codexHome: path.join(root, 'custom-home'), workspace: path.join(root, 'custom-work') });
  const report = await runCapabilityDoctor({ ...c, checkOnly: true });
  for (const [key, value] of Object.entries(c)) assert.equal(report[key], value);
  assert.equal(report.ok, false); assert.ok(report.requiredMissing.length > 0);
  const manifest = { capabilities: [{ id: 'required', required: true }] };
  assert.equal(evaluateDoctorReport({ capabilities: [{ id: 'required', status: 'NOT_TESTED' }] }, manifest).healthStatus, 'unknown');
  assert.equal(evaluateDoctorReport({ capabilities: [{ id: 'required', status: 'DEGRADED' }] }, manifest).healthStatus, 'degraded');
  const health = await buildHealthReport({ installRoot: root, dataRoot: c.dataRoot, updateState: { status: 'idle' } });
  assert.equal(health.doctorOk, null); assert.equal(health.healthStatus, 'unknown'); assert.equal(health.skillIntegrityStatus, 'unknown');
});
