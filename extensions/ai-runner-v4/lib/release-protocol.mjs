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
export const STAGING_TEST_PUBLIC_X = 'XYje2aZt7rznabwMjwHvKh1N0DYo0pbMkn8ZIE4X1NQ';
export function releaseKeyAllowed(key, channel, keys = []) {
  if (!key?.publicJwk || key.publicJwk.d || !Array.isArray(key.channels) || !key.channels.includes(channel)) return false;
  if (channel !== 'stable') return true;
  return !/staging|test/i.test(key.id) && !key.channels.includes('staging') && key.publicJwk.x !== STAGING_TEST_PUBLIC_X && !keys.some(k => k.channels?.includes('staging') && k.publicJwk?.x === key.publicJwk.x);
}

export function canonicalReleaseBytes(manifest) {
  const payload = {};
  for (const key of MANIFEST_FIELDS) {
    if (manifest[key] === undefined) throw new Error(`MANIFEST_FIELD_MISSING:${key}`);
    payload[key] = manifest[key];
  }
  // Optional in schema 1 for backwards compatibility; always signed when present.
  if (manifest.packVersion !== undefined) payload.packVersion = manifest.packVersion;
  payload.schemaVersion = RELEASE_SCHEMA_VERSION;
  return new TextEncoder().encode(JSON.stringify(payload));
}

export function validateManifestShape(manifest) {
  if (!manifest || typeof manifest !== 'object') return 'invalid_manifest';
  for (const key of MANIFEST_FIELDS) {
    if (manifest[key] === undefined || manifest[key] === null) return `missing_${key}`;
  }
  if (!CHANNELS.has(manifest.channel)) return 'invalid_channel';
  if (manifest.schemaVersion !== undefined && manifest.schemaVersion !== RELEASE_SCHEMA_VERSION) return 'invalid_schema';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(manifest.releaseId)) return 'invalid_release_id';
  if (!validSemver(manifest.version) || !validSemver(manifest.minimumSupportedVersion)) return 'invalid_version';
  if (manifest.updateType === 'skills' && !validSemver(manifest.packVersion)) return 'invalid_pack_version';
  if (manifest.packVersion !== undefined && !validSemver(manifest.packVersion)) return 'invalid_pack_version';
  // Keep the baseline INSIDE signed rolloutPolicy. Older 4.0.20 clients
  // already sign that object, so they can verify newly published delta ZIPs.
  if (manifest.rolloutPolicy?.baseVersion !== undefined && (!validSemver(manifest.rolloutPolicy.baseVersion) || manifest.updateType !== 'patch' || compareSemver(manifest.rolloutPolicy.baseVersion, manifest.version) >= 0)) return 'invalid_base_version';
  if (!Number.isSafeInteger(manifest.publishedAt) || manifest.publishedAt <= 0) return 'invalid_published_at';
  try {
    const url = new URL(manifest.artifactUrl);
    if (url.username || url.password || url.hash || (url.protocol !== 'https:' && !(manifest.channel === 'staging' && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))) return 'invalid_artifact_url';
  } catch { return 'invalid_artifact_url'; }
  const rollout = manifest.rolloutPolicy;
  if (!rollout || !Number.isInteger(rollout.percent) || rollout.percent < 0 || rollout.percent > 100 || typeof rollout.paused !== 'boolean' || !Array.isArray(rollout.pilotDeviceIds) || rollout.pilotDeviceIds.some(id => typeof id !== 'string')) return 'invalid_rollout';
  if (!Array.isArray(manifest.healthChecks) || manifest.rollbackPolicy?.automatic !== true) return 'invalid_safety_policy';
  if (!UPDATE_TYPES.has(manifest.updateType)) return 'invalid_update_type';
  if (manifest.platform !== 'win32' || manifest.architecture !== 'x64') return 'invalid_platform';
  if (!/^[a-f0-9]{64}$/.test(manifest.sha256)) return 'invalid_sha256';
  if (!Number.isSafeInteger(manifest.artifactSize) || manifest.artifactSize < 1 || manifest.artifactSize > 1024 * 1024 * 1024) return 'invalid_artifact_size';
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
  try {
  const key = await importEd25519Public(publicJwk);
  const data = canonicalReleaseBytes(manifest);
  const sig = b64urlToBytes(manifest.signature);
  const valid = await crypto.subtle.verify('Ed25519', key, sig, data);
  return valid ? { ok: true } : { ok: false, reason: 'bad_signature' };
  } catch { return { ok: false, reason: 'bad_signature' }; }
}

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
export const validSemver = v => typeof v === 'string' && SEMVER.test(v);
export function compareSemver(a, b) {
  if (!validSemver(a) || !validSemver(b)) throw Error('INVALID_SEMVER');
  const pa = a.match(SEMVER), pb = b.match(SEMVER);
  for (let i = 1; i <= 3; i++) {
    const x = BigInt(pa[i]), y = BigInt(pb[i]);
    if (x !== y) return x > y ? 1 : -1;
  }
  if (!pa[4] || !pb[4]) return pa[4] === pb[4] ? 0 : pa[4] ? -1 : 1;
  const aa = pa[4].split('.'), bb = pb[4].split('.');
  for (let i = 0; i < Math.max(aa.length, bb.length); i++) {
    if (aa[i] === bb[i]) continue;
    if (aa[i] === undefined) return -1;
    if (bb[i] === undefined) return 1;
    const an = /^\d+$/.test(aa[i]), bn = /^\d+$/.test(bb[i]);
    if (an && bn) return BigInt(aa[i]) > BigInt(bb[i]) ? 1 : -1;
    if (an !== bn) return an ? -1 : 1;
    return aa[i] > bb[i] ? 1 : -1;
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
