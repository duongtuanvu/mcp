import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { verifyManifestWithPinnedKeys } from './release-trust.mjs';
import { compareSemver } from '../lib/release-protocol.mjs';
import { readInstallVersion } from './health-report.mjs';

const STATES = new Set([
  'idle', 'checking', 'available', 'downloading', 'verified', 'waiting_for_idle',
  'applying', 'health_check', 'completed', 'rolling_back', 'rolled_back', 'needs_attention',
]);

export class UpdateAgent {
  constructor({ installRoot, stateDir, channel = 'stable', isJobActive = () => false, fetchFn = fetch }) {
    this.installRoot = path.resolve(installRoot);
    if (this.installRoot.toLowerCase() === 'd:\\mcp') throw new Error('PROTECTED_PRODUCTION_ROOT');
    this.stateDir = stateDir;
    this.channel = channel;
    this.isJobActive = isJobActive;
    this.fetch = fetchFn;
    this.stateFile = path.join(stateDir, 'update-state.json');
    this.downloadDir = path.join(stateDir, 'downloads');
  }

  async loadState() {
    try {
      const s = JSON.parse(await fs.readFile(this.stateFile, 'utf8'));
      return STATES.has(s.status) ? s : { status: 'idle' };
    } catch {
      return { status: 'idle' };
    }
  }

  async saveState(state) {
    await fs.mkdir(this.stateDir, { recursive: true });
    const tmp = `${this.stateFile}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
    await fs.rename(tmp, this.stateFile);
  }

  async sha256File(file) {
    const hash = createHash('sha256');
    hash.update(await fs.readFile(file));
    return hash.digest('hex');
  }

  async verifyDownload(file, manifest) {
    const size = (await fs.stat(file)).size;
    if (size !== manifest.artifactSize) throw new Error('ARTIFACT_SIZE_MISMATCH');
    const digest = await this.sha256File(file);
    if (digest !== manifest.sha256) throw new Error('ARTIFACT_HASH_MISMATCH');
    const trusted = await verifyManifestWithPinnedKeys(manifest, this.installRoot);
    if (!trusted.ok) throw new Error(trusted.reason || 'MANIFEST_UNTRUSTED');
  }

  async downloadArtifact(manifest, state) {
    await fs.mkdir(this.downloadDir, { recursive: true });
    const dest = path.join(this.downloadDir, `${manifest.releaseId}.zip`);
    if (state.downloadPath === dest && state.status === 'verified') {
      await this.verifyDownload(dest, manifest);
      return dest;
    }
    state.status = 'downloading';
    state.downloadBytes = 0;
    await this.saveState(state);
    const res = await this.fetch(manifest.artifactUrl, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`DOWNLOAD_HTTP_${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length !== manifest.artifactSize) throw new Error('ARTIFACT_SIZE_MISMATCH');
    await fs.writeFile(dest, buf);
    state.downloadPath = dest;
    state.status = 'verified';
    state.downloadBytes = buf.length;
    await this.verifyDownload(dest, manifest);
    await this.saveState(state);
    return dest;
  }

  async waitForIdle(state) {
    state.status = 'waiting_for_idle';
    await this.saveState(state);
    for (let i = 0; i < 120; i++) {
      if (!this.isJobActive()) return;
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error('UPDATE_IDLE_TIMEOUT');
  }

  async applyViaHelper(manifest, artifactPath, state) {
    state.status = 'applying';
    state.targetVersion = manifest.version;
    state.targetReleaseId = manifest.releaseId;
    await this.saveState(state);
    const helper = path.join(this.installRoot, 'extensions', 'hybrid', 'update-helper.mjs');
    await fs.access(helper);
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [helper, '--apply', artifactPath, this.installRoot], {
        windowsHide: true,
        stdio: 'ignore',
      });
      child.on('error', reject);
      child.on('exit', resolve);
    });
    if (code !== 0) throw new Error(`APPLY_FAILED_${code}`);
    if (manifest.updateType === 'skills') {
      const provision = path.join(this.installRoot, 'extensions', 'ai-runner-v4', 'runtime', 'provision-all.mjs');
      const provisionCode = await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [provision, this.installRoot], {
          cwd: this.installRoot,
          windowsHide: true,
          env: { ...process.env, LINSUMI_MCP_ROOT: this.installRoot, LINSUMI_ALLOW_RUNTIME_INSTALL: '1' },
          stdio: 'ignore',
        });
        child.on('error', reject);
        child.on('exit', resolve);
      });
      if (provisionCode !== 0) throw new Error('POST_SKILLS_PROVISION_FAILED');
    }
    state.status = 'health_check';
    await this.saveState(state);
    const doctor = path.join(this.installRoot, 'extensions', 'ai-runner-v4', 'runtime', 'capability-doctor.mjs');
    const doctorCode = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [doctor, '--check'], {
        cwd: this.installRoot,
        windowsHide: true,
        env: { ...process.env, LINSUMI_MCP_ROOT: this.installRoot },
        stdio: 'ignore',
      });
      child.on('error', reject);
      child.on('exit', resolve);
    });
    if (process.env.LINSUMI_SKIP_POST_UPDATE_DOCTOR !== '1' && doctorCode !== 0) {
      throw new Error('POST_UPDATE_DOCTOR_FAILED');
    }
    state.status = 'completed';
    state.lastSuccessAt = Math.floor(Date.now() / 1000);
    state.lastErrorCode = null;
    await this.saveState(state);
  }

  async rollback(state, reason) {
    state.status = 'rolling_back';
    state.lastFailureAt = Math.floor(Date.now() / 1000);
    state.lastErrorCode = reason;
    await this.saveState(state);
    const helper = path.join(this.installRoot, 'extensions', 'hybrid', 'update-helper.mjs');
    const code = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [helper, '--rollback', this.installRoot], {
        windowsHide: true,
        stdio: 'ignore',
      });
      child.on('error', reject);
      child.on('exit', resolve);
    });
    state.status = code === 0 ? 'rolled_back' : 'needs_attention';
    await this.saveState(state);
    return code === 0;
  }

  async maybeApplyFromCheck(transport, checkResponse) {
    if (!checkResponse?.updateAvailable || !checkResponse.manifest) return this.loadState();
    let state = await this.loadState();
    if (['downloading', 'applying', 'rolling_back'].includes(state.status)) return state;

    const manifest = checkResponse.manifest;
    const version = await readInstallVersion(this.installRoot);
    if (compareSemver(version.version, manifest.version) >= 0) return state;

    state.status = 'available';
    state.manifest = manifest;
    await this.saveState(state);

    try {
      const artifactPath = await this.downloadArtifact(manifest, state);
      state = await this.loadState();
      await this.waitForIdle(state);
      state = await this.loadState();
      await this.applyViaHelper(manifest, artifactPath, state);
    } catch (error) {
      state = await this.loadState();
      await this.rollback(state, error.message);
      throw error;
    }
    return this.loadState();
  }
}
