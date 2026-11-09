import { verifyClaimProof } from './device-api.mjs';
import { attested, changed, sha, UUID } from './monitor-security.mjs';

const encoder = new TextEncoder();
const MAX_PROMPT_LEN = 8000;
const LEASE_SECONDS = 120;
const SESSION_SECONDS = 3600;
const HEARTBEAT_STALE_SECONDS = 180;

export { MAX_PROMPT_LEN, LEASE_SECONDS, SESSION_SECONDS, HEARTBEAT_STALE_SECONDS };

export function agentProofMessage(operation, provisionDeviceId, requestId, eventTime, jobId = '', payloadHash = null) {
  const fields = ['linsumi-ai-agent-v1', operation, provisionDeviceId, requestId, eventTime, jobId];
  if (payloadHash) fields.push(payloadHash);
  return JSON.stringify(fields) + '\n';
}

export async function verifyAiAgentBody(env, body, operation, t, { requireJobId = false } = {}) {
  if (!body || !UUID.test(body.provisionDeviceId) || !UUID.test(body.requestId)
    || !Number.isSafeInteger(body.eventTime) || Math.abs(t - body.eventTime) > 120
    || typeof body.signature !== 'string') {
    return null;
  }
  if (requireJobId && !UUID.test(body.jobId)) return null;

  const d = await env.DB.prepare(
    'SELECT id,owner_user_id,provision_device_id,public_key_jwk,key_fingerprint FROM monitor_devices WHERE provision_device_id=? AND disabled_at IS NULL',
  ).bind(body.provisionDeviceId).first();
  if (!d) return null;
  let key;
  try { key = JSON.parse(d.public_key_jwk); } catch { return null; }
  if (!await attested(env, body.provisionDeviceId, key)) return null;
  if (d.key_fingerprint !== await sha(key.x + '.' + key.y)) return null;

  // Existing V4 PCs must still be able to obtain the hardened client. A v1 proof
  // remains identity/session-bound; new clients additionally bind their payload.
  if (['update-check', 'health', 'update-outcome'].includes(operation) && body.payloadHash !== undefined) {
    const payload = operation === 'health' ? { report: body.report } : operation === 'update-outcome'
      ? { releaseId: body.releaseId, status: body.status, currentVersion: body.currentVersion, lastErrorCode: body.lastErrorCode }
      : { channel: body.channel, currentVersion: body.currentVersion, currentPackVersion: body.currentPackVersion };
    if (!/^[a-f0-9]{64}$/.test(body.payloadHash) || body.payloadHash !== await sha(JSON.stringify(payload))) return null;
  }
  const message = agentProofMessage(operation, body.provisionDeviceId, body.requestId, body.eventTime, body.jobId || '', body.payloadHash || null);
  if (!await verifyClaimProof(key, body.signature, message)) return null;

  const nonce = await env.DB.prepare(
    'INSERT OR IGNORE INTO device_request_nonces(provision_device_id,request_id,expires_at) SELECT provision_device_id,?,? FROM monitor_devices WHERE id=? AND provision_device_id=? AND disabled_at IS NULL',
  ).bind(body.requestId, t + 120, d.id, body.provisionDeviceId).run();
  if (!changed(nonce)) return null;
  await env.DB.prepare('DELETE FROM device_request_nonces WHERE expires_at<?').bind(t).run();

  return { device: d, publicKey: key };
}

export async function verifySessionToken(env, body, t) {
  if (!body?.sessionToken || typeof body.sessionToken !== 'string' || !/^[a-f0-9]{64}$/.test(body.sessionToken)) {
    return null;
  }
  const hash = await sha(body.sessionToken);
  const row = await env.DB.prepare(
    'SELECT s.id,s.device_id,s.provision_device_id,s.owner_user_id FROM ai_agent_sessions s JOIN monitor_devices d ON d.id=s.device_id AND d.owner_user_id=s.owner_user_id AND d.provision_device_id=s.provision_device_id AND d.disabled_at IS NULL WHERE s.token_hash=? AND s.expires_at>=?',
  ).bind(hash, t).first();
  if (!row || row.provision_device_id !== body.provisionDeviceId) return null;
  return row;
}

export function sanitizeEventPayload(payload, maxBytes = 4000) {
  if (payload == null) return {};
  try {
    const raw = (typeof payload === 'string' ? payload : JSON.stringify(payload)).slice(0, maxBytes);
    const cleaned = raw.replace(/Bearer\s+\S+/gi, '[REDACTED]').replace(/sk-[A-Za-z0-9_-]+/g, '[REDACTED]');
    return JSON.parse(cleaned);
  } catch {
    return { note: 'sanitized' };
  }
}
