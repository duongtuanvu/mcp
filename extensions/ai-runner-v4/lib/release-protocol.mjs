/**
 * Signed release manifest — shared by Monitor Worker and PC Update Agent.
 */
const MANIFEST_FIELDS = [
  'releaseId',
  'version',
  'channel',
  'platform',
  'architecture',
  'publishedAt',
  'minimumSupportedVersion',
  'artifactUrl',
  'artifactSize',
  'sha256',
  'signingKeyId',
  'rolloutPolicy',
  'updateType',
  'healthChecks',
  'rollbackPolicy',
];

export const RELEASE_SCHEMA_VERSION = 1;
export const UPDATE_TYPES = new Set(['full', 'patch', 'skills', 'runtime', 'security']);
export const CHANNELS = new Set(['staging', 'stable']);

export function canonicalReleaseBytes(manifest) {
  const payload = {};
  for (const key of MANIFEST_FIELDS) {
    if (manifest[key] === undefined) throw new Error(`MANIFEST_FIELD_MISSING:${key}`);
    payload[key] = manifest[key];
  }
  payload.schemaVersion = RELEASE_SCHEMA_VERSION;
  return new TextEncoder().encode(JSON.stringify(payload));
}

export function validateManifestShape(manifest) {
  if (!manifest || typeof manifest !== 'object') return 'invalid_manifest';
  for (const key of MANIFEST_FIELDS) {
    if (manifest[key] === undefined || manifest[key] === null) return `missing_${key}`;
  }
  if (!CHANNELS.has(manifest.channel)) return 'invalid_channel';
  if (!UPDATE_TYPES.has(manifest.updateType)) return 'invalid_update_type';
  if (manifest.platform !== 'win32' || manifest.architecture !== 'x64') return 'invalid_platform';
  if (!/^[a-f0-9]{64}$/.test(manifest.sha256)) return 'invalid_sha256';
  if (!Number.isFinite(manifest.artifactSize) || manifest.artifactSize < 1) return 'invalid_artifact_size';
  if (typeof manifest.signature !== 'string' || manifest.signature.length < 80) return 'invalid_signature';
  if (typeof manifest.signingKeyId !== 'string' || !manifest.signingKeyId) return 'invalid_signing_key_id';
  return null;
}

function b64urlToBytes(s) {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/') + pad);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function importEd25519Public(jwk) {
  return crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'Ed25519' },
    false,
    ['verify'],
  );
}

export async function verifyReleaseSignature(manifest, publicJwk) {
  const shape = validateManifestShape(manifest);
  if (shape) return { ok: false, reason: shape };
  const key = await importEd25519Public(publicJwk);
  const data = canonicalReleaseBytes(manifest);
  const sig = b64urlToBytes(manifest.signature);
  const valid = await crypto.subtle.verify('Ed25519', key, sig, data);
  return valid ? { ok: true } : { ok: false, reason: 'bad_signature' };
}

export function compareSemver(a, b) {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

export function rolloutBucket(provisionDeviceId) {
  let h = 0;
  for (let i = 0; i < provisionDeviceId.length; i++) {
    h = (h * 31 + provisionDeviceId.charCodeAt(i)) >>> 0;
  }
  return h % 100;
}
