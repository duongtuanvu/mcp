#!/usr/bin/env node
/**
 * Admin-only: sign and publish a release manifest to Monitor (staging).
 * Requires MONITOR_RELEASE_ADMIN_KEY and MONITOR_URL env vars. Never run on user PCs.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signReleaseManifest } from '../../extensions/ai-runner-v4/lib/release-sign-node.mjs';

const monitorUrl = (process.env.MONITOR_URL || process.env.LINSUMI_MONITOR_URL || '').replace(/\/$/, '');
const adminKey = process.env.MONITOR_RELEASE_ADMIN_KEY;
const privateKeyPath = process.env.RELEASE_SIGNING_PRIVATE_KEY_PEM || path.join(path.dirname(fileURLToPath(import.meta.url)), '../test/fixtures/release-signing-key.pem');

if (!monitorUrl || !adminKey || adminKey.length < 32) {
  console.error('Set MONITOR_URL and MONITOR_RELEASE_ADMIN_KEY (32+ chars).');
  process.exit(1);
}

const manifestPath = process.argv[2];
if (!manifestPath) {
  console.error('Usage: node scripts/publish-release.mjs <unsigned-manifest.json>');
  process.exit(1);
}

const unsigned = JSON.parse(await fs.readFile(manifestPath, 'utf8'));
const privateKeyPem = await fs.readFile(privateKeyPath, 'utf8');
const manifest = signReleaseManifest(unsigned, privateKeyPem);

const res = await fetch(`${monitorUrl}/api/admin/releases/publish`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    'x-monitor-release-admin-key': adminKey,
  },
  body: JSON.stringify({ manifest }),
});
const body = await res.text();
if (!res.ok) {
  console.error(res.status, body);
  process.exit(1);
}
console.log(body);
