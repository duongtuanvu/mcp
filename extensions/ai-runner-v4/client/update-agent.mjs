import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { verifyUpdateManifest, stageUpdate, activateUpdate, snapshotExternal, commitUpdate, recoverUpdate, rollbackUpdate, transactionState } from '../lib/update-transaction.mjs';
import { checkedRoot, noLinks, writeJson, readJson, atomicWrite, acquireMaintenanceLock } from '../lib/safe-files.mjs';
import { resolveInstallationPaths, skillInstallManifestPath } from '../runtime/paths.mjs';
import { provisionLinSuMiSkills } from '../runtime/skill-installer.mjs';

// Persist only diagnostic identifiers, never Doctor command output, paths,
// gateway credentials, environment variables or sensitive skill details.
export function summarizeDoctorFailure(report, exitCode) {
  const items = value => Array.isArray(value)
    ? value.filter(x => typeof x === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(x)).slice(0, 32)
    : [];
  return {
    healthStatus: ['healthy','degraded','failed','unknown'].includes(report?.healthStatus)
      ? report.healthStatus : 'unknown',
    exitCode: Number.isInteger(exitCode) ? exitCode : null,
    requiredMissing: items(report?.requiredMissing),
    requiredDegraded: items(report?.requiredDegraded),
    requiredUnknown: items(report?.requiredUnknown),
    skillsInvalid: items(report?.skillsInvalid),
    failedCapabilities: Array.isArray(report?.capabilities) ? report.capabilities
      .filter(x => x && typeof x.id === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(x.id)
        && ['MISSING','UNSUPPORTED','DEGRADED','NOT_TESTED','UNKNOWN'].includes(x.status))
      .slice(0, 32).map(x => ({ id: x.id, status: x.status })) : [],
  };
}

export class UpdateAgent {
  constructor({ installRoot, stateDir, channel = 'stable', isJobActive = () => false, fetchFn = fetch, onState = async () => {}, ...context }) {
    this.context = resolveInstallationPaths({ ...context, installRoot });
    this.installRoot = this.context.installRoot;
    if (/^d:\\mcp(?:\\|$)/i.test(this.installRoot)) throw Error('PROTECTED_PRODUCTION_ROOT');
    if (!['stable', 'staging'].includes(channel)) throw Error('INVALID_CHANNEL');
    this.stateDir = path.resolve(stateDir);
    this.channel = channel;
    this.isJobActive = isJobActive;
    this.fetch = fetchFn;
    this.onState = onState;
    this.stateFile = path.join(this.stateDir, 'update-state.json');
    this.downloadDir = path.join(this.stateDir, 'downloads');
    this.inFlight = false;
  }

  async loadState() { return (await readJson(this.stateFile)) || { status: 'idle' }; }
  async saveState(state) {
    await writeJson(this.stateFile, state);
    // Cloud health is best effort; a network outage cannot invalidate a local commit.
    try { await this.onState(state); } catch { /* Next heartbeat retries cloud delivery. */ }
  }
  async sha256File(file) { return createHash('sha256').update(await fs.readFile(await noLinks(file))).digest('hex'); }

  async verifyDownload(file, manifest) {
    await verifyUpdateManifest(manifest, this.installRoot, this.channel);
    if ((await fs.stat(await noLinks(file))).size !== manifest.artifactSize) throw Error('ARTIFACT_SIZE_MISMATCH');
    if (await this.sha256File(file) !== manifest.sha256) throw Error('ARTIFACT_HASH_MISMATCH');
  }

  async downloadArtifact(manifest, state) {
    // Authenticate metadata BEFORE using its URL or release ID.
    await verifyUpdateManifest(manifest, this.installRoot, this.channel);
    await noLinks(this.downloadDir);
    await fs.mkdir(this.downloadDir, { recursive: true });
    const dest = path.join(this.downloadDir, `${manifest.releaseId}.zip`);
    if (state.downloadPath === dest) {
      try { await this.verifyDownload(dest, manifest); return dest; } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    state.status = 'downloading';
    state.downloadBytes = 0;
    await this.saveState(state);
    const res = await this.fetch(manifest.artifactUrl, { signal: AbortSignal.timeout(120_000), redirect: 'error' });
    if (!res.ok) throw Error(`DOWNLOAD_HTTP_${res.status}`);
    if (!res.body) throw Error('DOWNLOAD_BODY_MISSING');
    const reader = res.body.getReader(), chunks = [];
    let size = 0;
    let lastProgressAt = Date.now();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > manifest.artifactSize) throw Error('ARTIFACT_SIZE_MISMATCH');
        chunks.push(value);
        // Persist measured bytes at most once per second, and only while
        // receiving real data. Older clients lack this streaming telemetry.
        if (Date.now() - lastProgressAt >= 1000) {
          state.downloadBytes = size;
          await this.saveState(state);
          lastProgressAt = Date.now();
        }
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (size !== manifest.artifactSize) throw Error('ARTIFACT_SIZE_MISMATCH');
    await atomicWrite(dest, Buffer.concat(chunks, size));
    await this.verifyDownload(dest, manifest);
    Object.assign(state, { downloadPath: dest, status: 'verified', downloadBytes: size });
    await this.saveState(state);
    return dest;
  }

  async runDoctor({ allowUnhealthy = false } = {}) {
    const doctor = path.join(this.installRoot, 'extensions/ai-runner-v4/runtime/capability-doctor.mjs');
    const c = this.context;
    const result = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [doctor, '--check', '--json'], {
        cwd: this.installRoot, windowsHide: true,
        env: { ...process.env, LINSUMI_MCP_ROOT: c.installRoot, LINSUMI_V4_LIBRARY_DIR: c.dataRoot, LINSUMI_CODEX_WORKSPACE: c.workspace, LINSUMI_CODEX_HOME: c.codexHome, CODEX_HOME: c.codexHome },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '';
      child.stdout.on('data', bytes => { stdout += bytes; if (stdout.length > 1024 * 1024) child.kill(); });
      child.stderr.resume();
      const timer = setTimeout(() => child.kill(), 120_000);
      child.on('error', e => { clearTimeout(timer); reject(e); });
      child.on('close', code => { clearTimeout(timer); resolve({ code, stdout }); });
    });
    let report;
    try { report = JSON.parse(result.stdout); } catch { throw Error('POST_UPDATE_DOCTOR_INVALID'); }
    if (Object.entries(c).some(([key, value]) => path.resolve(report[key] || '.') !== value)) throw Error('POST_UPDATE_DOCTOR_CONTEXT_MISMATCH');
    if (!allowUnhealthy && (result.code !== 0 || report.ok !== true || report.healthStatus !== 'healthy')) {
      this.lastDoctorFailure = summarizeDoctorFailure(report, result.code);
      throw Error('POST_UPDATE_DOCTOR_FAILED');
    }
    this.lastDoctorFailure = null;
    return report;
  }

  async applyViaHelper(manifest, artifactPath, state) {
    // Keep transaction code in memory so replacing helper files cannot break rollback.
    state.status = 'applying';
    state.targetVersion = manifest.version;
    state.targetReleaseId = manifest.releaseId;
    await this.saveState(state);
    const tx = await stageUpdate({ installRoot: this.installRoot, artifactPath, manifest, channel: this.channel });
    const c = this.context;
    const masters = await readJson(path.join(this.installRoot, 'extensions/ai-runner-v4/skill-packs/manifest.json'));
    const external = [skillInstallManifestPath(c.dataRoot), path.join(c.dataRoot, 'skill-packs-lkg')];
    const refreshRuntime = tx.entries.some(e => e.rel.startsWith('runtime/bundled/python-win64/') || e.rel === 'extensions/ai-runner-v4/runtime/python/requirements.txt');
    if (refreshRuntime) external.push(path.join(c.dataRoot, 'python-venv'), path.join(this.installRoot, 'runtime/bundled/python-win64/embed'));
    const ledger = await readJson(skillInstallManifestPath(c.dataRoot));
    for (const root of [path.join(c.workspace, '.agents/skills'), path.join(c.codexHome, 'skills')]) {
      for (const skill of masters?.skills || []) {
        if (!/^[a-z][a-z-]*$/.test(skill.id)) throw Error('SKILL_ID_INVALID');
        const dest = await noLinks(path.join(root, skill.id));
        const marker = await fs.readFile(path.join(dest, '.linsumi-skill-owner'), 'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; return null; });
        const key = createHash('sha256').update(path.resolve(dest).toLowerCase()).digest('hex');
        const owned = marker?.trim() === 'linsumi-v4-pack' || (!marker && ledger?.targets?.[key]?.owner === 'linsumi-v4-pack');
        if (owned || !(await fs.lstat(dest).catch(() => null))) external.push(dest);
      }
    }
    await snapshotExternal(this.installRoot, [...new Set(external)]);
    await activateUpdate(this.installRoot);
    if (refreshRuntime) {
      await fs.rm(await noLinks(path.join(c.dataRoot, 'python-venv/.linsumi-venv-ready')), { force: true });
      const bootstrap = path.join(this.installRoot, 'extensions/ai-runner-v4/runtime/python/bootstrap-venv.mjs');
      const code = await new Promise((resolve, reject) => {
        const script = "const m=await import(process.argv[1]);await m.ensurePythonVenv({installRoot:process.argv[2],dataRoot:process.argv[3],allowInstall:true});";
        const child = spawn(process.execPath, ['--input-type=module', '-e', script, pathToFileURL(bootstrap).href, this.installRoot, c.dataRoot], { cwd: this.installRoot, windowsHide: true, stdio: 'ignore', env: { ...process.env, LINSUMI_MCP_ROOT: this.installRoot, LINSUMI_V4_LIBRARY_DIR: c.dataRoot, LINSUMI_ALLOW_ONLINE_PIP: '0' } });
        const timer = setTimeout(() => child.kill(), 300000);
        child.on('error', e => { clearTimeout(timer); reject(e); });
        child.on('close', code => { clearTimeout(timer); resolve(code); });
      });
      if (code !== 0) throw Error('OFFLINE_RUNTIME_PROVISION_FAILED');
    }
    if (masters) await provisionLinSuMiSkills({ ...c, maintenanceLockHeld: true });
    state.status = 'health_check';
    await this.saveState(state);
    try {
      state.doctorSummary = await this.runDoctor();
      state.doctorFailure = null;
    } catch (error) {
      // The old updater discarded Doctor's useful JSON before rollback. Save
      // bounded, non-sensitive failure IDs while the full report is in memory.
      if (error.message === 'POST_UPDATE_DOCTOR_FAILED' && this.lastDoctorFailure) {
        state.doctorFailure = this.lastDoctorFailure;
        await this.saveState(state);
      }
      throw error;
    }
    await commitUpdate(this.installRoot);
    Object.assign(state, { status: 'completed', lastSuccessAt: Math.floor(Date.now() / 1000), lastErrorCode: null });
    await this.saveState(state);
  }

  async rollback(state, reason, { maintenanceLockHeld = false } = {}) {
    if (this.isJobActive()) throw Error('UPDATE_JOB_ACTIVE');
    const unlock = maintenanceLockHeld ? null : await acquireMaintenanceLock(this.installRoot);
    try {
      Object.assign(state, { failureStage: state.failureStage || state.status,
        status: 'rolling_back', lastFailureAt: Math.floor(Date.now() / 1000), lastErrorCode: reason });
      await this.saveState(state);
      try {
        await rollbackUpdate(this.installRoot);
        state.status = 'rolled_back';
      } catch (e) { state.status = 'needs_attention'; state.rollbackError = e.message; }
      await this.saveState(state);
      return state.status === 'rolled_back';
    } finally { await unlock?.(); }
  }

  async recover() {
    const unlock = await acquireMaintenanceLock(this.installRoot);
    try {
      const state = await this.loadState();
      const journal = await transactionState(this.installRoot);
      if (await recoverUpdate(this.installRoot)) {
        Object.assign(state, { status: 'rolled_back', lastErrorCode: 'INTERRUPTED_UPDATE_RECOVERED', lastFailureAt: Math.floor(Date.now() / 1000) });
        await this.saveState(state);
      } else if (journal?.phase === 'committed' && state.targetReleaseId === journal.manifest.releaseId && ['applying', 'health_check'].includes(state.status)) {
        Object.assign(state, { status: 'completed', lastErrorCode: null });
        await this.saveState(state);
      } else if (['checking', 'downloading', 'applying', 'health_check', 'rolling_back'].includes(state.status)) {
        Object.assign(state, { status: 'idle', lastErrorCode: 'INTERRUPTED_BEFORE_ACTIVATION' });
        await this.saveState(state);
      }
    } finally { await unlock(); }
  }

  async maybeApplyFromCheck(transport, checkResponse) {
    if (this.inFlight) return this.loadState();
    this.inFlight = true;
    let unlock;
    try {
      await checkedRoot(this.installRoot);
      if (this.isJobActive()) {
        const state = await this.loadState();
        if (checkResponse?.updateAvailable) { state.status = 'waiting_for_idle'; await this.saveState(state); }
        return state;
      }
      await this.recover();
      if (!checkResponse?.updateAvailable || !checkResponse.manifest) return this.loadState();
      const manifest = checkResponse.manifest;
      await verifyUpdateManifest(manifest, this.installRoot, this.channel);
      const state = await this.loadState();
      Object.assign(state, { status: 'available', manifest, targetVersion: manifest.version,
        targetReleaseId: manifest.releaseId, lastErrorCode: null, failureStage: null,
        doctorFailure: null });
      await this.saveState(state);
      const artifactPath = await this.downloadArtifact(manifest, state);
      unlock = await acquireMaintenanceLock(this.installRoot);
      if (this.isJobActive()) { state.status = 'waiting_for_idle'; await this.saveState(state); return state; }
      // Recheck approval after download, so pause/revoke/rollout changes take effect.
      if (transport?.updateCheck) {
        const { version, packVersion } = await import('./health-report.mjs').then(m => m.readInstallVersion(this.installRoot));
        const fresh = await transport.updateCheck({ channel: this.channel, currentVersion: version, currentPackVersion: packVersion || '0.0.0' });
        if (!fresh.updateAvailable || fresh.manifest?.releaseId !== manifest.releaseId || fresh.manifest?.signature !== manifest.signature) throw Error('RELEASE_NO_LONGER_APPROVED');
      }
      await this.applyViaHelper(manifest, artifactPath, state);
      return this.loadState();
    } catch (error) {
      const state = await this.loadState();
      state.failureStage = state.status;
      const tx = await transactionState(this.installRoot);
      if (unlock && tx && !['committed', 'rolled_back'].includes(tx.phase)) await this.rollback(state, error.message, { maintenanceLockHeld: true });
      else { Object.assign(state, { status: error.message === 'MAINTENANCE_BUSY' ? 'waiting_for_idle' : 'needs_attention', lastErrorCode: error.message }); await this.saveState(state); }
      throw error;
    } finally { await unlock?.(); this.inFlight = false; }
  }
}
