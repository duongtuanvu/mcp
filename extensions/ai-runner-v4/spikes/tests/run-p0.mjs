#!/usr/bin/env node
/**
 * Default Phase 0 entry: FREE tests only (no OpenAI API).
 * Paid Codex tests: npm run p0:ai with explicit approval — see docs/v4/AI-API-USAGE-POLICY.md
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const child = spawn(process.execPath, [path.join(here, 'run-p0-free.mjs')], {
  stdio: 'inherit',
  env: process.env,
});
child.on('exit', (code) => process.exit(code ?? 1));
