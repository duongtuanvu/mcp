import { signAgentRequest } from './agent-sign.mjs';

export class CloudJobTransport {
  constructor({ monitorBaseUrl, identity, fetchFn = fetch }) {
    this.base = monitorBaseUrl.replace(/\/$/, '');
    this.identity = identity;
    this.fetch = fetchFn;
    this.sessionToken = null;
    this.sessionId = null;
    this.expiresAt = 0;
  }

  async post(path, body) {
    const res = await this.fetch(`${this.base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(json.error || `HTTP_${res.status}`);
      err.status = res.status;
      err.code = json.error;
      throw err;
    }
    return json;
  }

  async ensureSession() {
    if (this.sessionToken && Date.now() < this.expiresAt - 60_000) return;
    this.sessionToken = null;
    const signed = signAgentRequest(this.identity.privateKeyPem, 'session', this.identity.deviceId);
    const out = await this.post('/api/ai/agent/session', {
      ...signed,
      sessionToken: undefined,
    });
    this.sessionToken = out.sessionToken;
    this.sessionId = out.sessionId;
    this.expiresAt = Number(out.expiresAt) * 1000;
  }

  async claimJob() {
    await this.ensureSession();
    return this.withSession(async () => {
      const signed = signAgentRequest(this.identity.privateKeyPem, 'claim', this.identity.deviceId);
      return this.post('/api/ai/agent/claim', { ...signed, sessionToken: this.sessionToken });
    });
  }

  async agentPost(jobId, operation, payload) {
    await this.ensureSession();
    return this.withSession(async () => {
      const signed = signAgentRequest(this.identity.privateKeyPem, operation, this.identity.deviceId, jobId);
      return this.post(`/api/ai/agent/jobs/${jobId}/${operation}`, {
        ...signed,
        sessionToken: this.sessionToken,
        ...payload,
      });
    });
  }

  async updateCheck({ channel, currentVersion, currentPackVersion = '0.0.0' }) {
    await this.ensureSession();
    return this.withSession(async () => {
      const payload = { channel, currentVersion, currentPackVersion };
      const signed = signAgentRequest(this.identity.privateKeyPem, 'update-check', this.identity.deviceId, '', payload);
      return this.post('/api/ai/agent/update/check', {
        ...signed,
        sessionToken: this.sessionToken,
        channel,
        currentVersion,
        currentPackVersion,
      });
    });
  }

  async reportHealth(report) {
    await this.ensureSession();
    return this.withSession(async () => {
      const signed = signAgentRequest(this.identity.privateKeyPem, 'health', this.identity.deviceId, '', { report });
      return this.post('/api/ai/agent/health', {
        ...signed,
        sessionToken: this.sessionToken,
        report,
      });
    });
  }

  async withSession(send) {
    try { return await send(); } catch (error) {
      // The rejected request was not executed; a fresh proof and session make one retry safe.
      if (![401, 403].includes(error.status) || error.code !== 'invalid_session') throw error;
      this.sessionToken = null;
      this.expiresAt = 0;
      await this.ensureSession();
      return send();
    }
  }
}
