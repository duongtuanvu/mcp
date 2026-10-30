// Anthropic credentials remain on the PC. The same DPAPI + ACL store as Codex is reused.
import fs from 'node:fs';
import path from 'node:path';
import { classifyKeyMaterial, devEnvCandidates, parseEnvAssignments, readProductionApiKey, saveProductionApiKey } from './openai-auth.mjs';

export function anthropicAuthPath(installRoot) {
  return path.join(installRoot, 'runtime', 'v4-agent', 'anthropic-auth.json');
}
export async function saveAnthropicApiKey(installRoot, apiKey) {
  return saveProductionApiKey(anthropicAuthPath(installRoot), apiKey);
}
export async function loadAnthropicApiKey(installRoot, env = process.env) {
  const stored = await readProductionApiKey(anthropicAuthPath(installRoot));
  if (stored.present) {
    if (stored.status !== 'usable' || stored.unreadable) throw Object.assign(Error('ANTHROPIC_API_KEY_MISSING'), {code:'ANTHROPIC_API_KEY_MISSING'});
    return stored.value;
  }
  let raw = env.ANTHROPIC_API_KEY;
  if (raw === undefined) for (const file of devEnvCandidates(installRoot)) {
    if (!fs.existsSync(file)) continue;
    const parsed = parseEnvAssignments(fs.readFileSync(file, 'utf8'));
    if (parsed.ANTHROPIC_API_KEY !== undefined) { raw = parsed.ANTHROPIC_API_KEY; break; }
  }
  const key = classifyKeyMaterial(raw);
  if (key.status !== 'usable') throw Object.assign(Error('ANTHROPIC_API_KEY_MISSING'), {code:'ANTHROPIC_API_KEY_MISSING'});
  return key.value;
}
