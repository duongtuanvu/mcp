#!/usr/bin/env node
import path from 'node:path';
import { readJson, acquireMaintenanceLock } from '../ai-runner-v4/lib/safe-files.mjs';
import { stageUpdate, activateUpdate, rollbackUpdate, recoverUpdate } from '../ai-runner-v4/lib/update-transaction.mjs';

// Commit belongs to the agent after the installed Doctor succeeds.
const [operation, first, second, manifestFile, channel] = process.argv.slice(2);
const root = operation === '--apply' ? second : first;
let unlock;
try {
  unlock = await acquireMaintenanceLock(root);
  if (operation === '--rollback') await rollbackUpdate(root);
  else if (operation === '--recover') await recoverUpdate(root);
  else if (operation === '--apply') {
    if (!manifestFile || !channel) throw Error('SIGNED_MANIFEST_AND_CHANNEL_REQUIRED');
    await stageUpdate({ installRoot: root, artifactPath: path.resolve(first), manifest: await readJson(manifestFile), channel });
    await activateUpdate(root);
  } else throw Error('USAGE');
} catch (error) {
  if (unlock && operation === '--apply') await recoverUpdate(root).catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally { await unlock?.(); }
