import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyReleaseSignature } from '../lib/release-protocol.mjs';

export async function loadTrustedReleaseKeys(installRoot) {
  const file = path.join(installRoot, 'extensions', 'ai-runner-v4', 'runtime', 'trusted-release-keys.json');
  const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
  return parsed.keys || [];
}

export async function verifyManifestWithPinnedKeys(manifest, installRoot) {
  const keys = await loadTrustedReleaseKeys(installRoot);
  const hit = keys.find((k) => k.id === manifest.signingKeyId);
  if (!hit) return { ok: false, reason: 'unknown_signing_key' };
  if (hit.channels && !hit.channels.includes(manifest.channel)) return { ok: false, reason: 'channel_not_trusted' };
  return verifyReleaseSignature(manifest, hit.publicJwk);
}
