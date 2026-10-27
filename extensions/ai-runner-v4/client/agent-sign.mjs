import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, sign } from 'node:crypto';
function agentProofMessage(operation, provisionDeviceId, requestId, eventTime, jobId = '') {
  return JSON.stringify(['linsumi-ai-agent-v1', operation, provisionDeviceId, requestId, eventTime, jobId]) + '\n';
}

export async function loadDeviceIdentity(root) {
  const raw = await fs.readFile(path.join(root, 'extensions', 'secrets', 'device.json'), 'utf8');
  const id = JSON.parse(raw);
  if (!id?.deviceId || !id?.privateKeyPem) throw new Error('DEVICE_IDENTITY_MISSING');
  return id;
}

export function signAgentRequest(privateKeyPem, operation, provisionDeviceId, jobId = '') {
  const requestId = randomUUID();
  const eventTime = Math.floor(Date.now() / 1000);
  const message = agentProofMessage(operation, provisionDeviceId, requestId, eventTime, jobId);
  const signature = sign('sha256', Buffer.from(message), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return { provisionDeviceId, requestId, eventTime, signature, jobId: jobId || undefined };
}
