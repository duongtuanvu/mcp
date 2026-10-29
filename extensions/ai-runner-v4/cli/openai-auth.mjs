#!/usr/bin/env node
import { loadOpenAiAuth, productionAuthPath, publicAuthView, resolveAuthInstallRoot, saveProductionApiKey } from '../lib/openai-auth.mjs';

const command = process.argv[2] || 'status';
const installRoot = resolveAuthInstallRoot();

if (command === 'status') {
  const auth = await loadOpenAiAuth({ installRoot });
  console.log(JSON.stringify(publicAuthView(auth)));
} else if (command === 'set') {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const apiKey = Buffer.concat(chunks).toString('utf8').trim();
  await saveProductionApiKey(productionAuthPath(installRoot), apiKey);
  console.log(JSON.stringify({ ok: true, stored: 'production' }));
} else {
  console.error('usage: node cli/openai-auth.mjs status|set');
  process.exitCode = 2;
}
