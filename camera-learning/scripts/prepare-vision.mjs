import fs from 'node:fs/promises';
import path from 'node:path';
import { models } from './vision-models.mjs';
import { ensureModel } from './vision-download.mjs';

const target = path.join(process.cwd(), 'public', 'vision');
await fs.mkdir(target, {recursive:true});
await fs.cp(
  path.join(process.cwd(), 'node_modules', '@mediapipe', 'tasks-vision', 'wasm'),
  path.join(target, 'wasm'), {recursive:true, force:true}
);
// Both bundles are required. Do not run Vite or deploy an incomplete camera build.
const results = await Promise.allSettled(models.map(model => ensureModel(target, model)));
const failed = results.filter(result => result.status === 'rejected');
if (failed.length) {
  for (const result of failed) console.error(result.reason.message);
  process.exitCode = 1;
} else {
  console.log('MediaPipe Pose + Hand models and WASM are verified local static assets');
}
