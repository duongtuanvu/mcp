import fs from 'node:fs/promises';
import path from 'node:path';
import { verifyReleaseSignature, releaseKeyAllowed } from '../lib/release-protocol.mjs';
import { noLinks } from '../lib/safe-files.mjs';

export async function loadTrustedReleaseKeys(installRoot) {
  const file = path.join(installRoot, 'extensions', 'ai-runner-v4', 'runtime', 'trusted-release-keys.json');
  const parsed = JSON.parse(await fs.readFile(await noLinks(file), 'utf8'));
  if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.keys)) throw Error('INVALID_TRUST_STORE');
  return parsed.keys;
}

export async function verifyManifestWithPinnedKeys(manifest, installRoot) {
  const keys = await loadTrustedReleaseKeys(installRoot);
  const hit = keys.find((k) => k.id === manifest.signingKeyId);
  if (!hit) return { ok: false, reason: 'unknown_signing_key' };
  if (!releaseKeyAllowed(hit, manifest.channel, keys)) return { ok: false, reason: 'channel_not_trusted' };
  return verifyReleaseSignature(manifest, hit.publicJwk);
}
