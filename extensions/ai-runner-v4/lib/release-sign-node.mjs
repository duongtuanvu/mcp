/** Node-only release signing for admin CLI (never ship private keys to PCs). */
import { sign, createPrivateKey } from 'node:crypto';
import { canonicalReleaseBytes, validateManifestShape } from './release-protocol.mjs';

export function signReleaseManifest(manifest, privateKeyPem) {
  const probe = { ...manifest, signature: 'A'.repeat(86) };
  const shape = validateManifestShape(probe);
  if (shape) throw new Error(shape);
  const data = canonicalReleaseBytes(manifest);
  const sig = sign(null, data, createPrivateKey(privateKeyPem));
  return { ...manifest, signature: sig.toString('base64url') };
}
