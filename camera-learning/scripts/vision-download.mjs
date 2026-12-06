import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export function verified(bytes, model) {
  return bytes.length === model.bytes &&
    createHash('sha256').update(bytes).digest('hex') === model.sha256;
}

export function modelSources(model) {
  return [
    'https://storage.googleapis.com/mediapipe-models/' + model.object,
    model.mirror,
    'https://www.googleapis.com/storage/v1/b/mediapipe-models/o/' +
      encodeURIComponent(model.object) + '?alt=media',
  ];
}

/** No unverified partial files or silent fallback to a different model. */
export async function ensureModel(target, model, {
  fetchImpl = globalThis.fetch,
  sources = modelSources(model),
  rounds = 3,
  timeoutMs = 30000,
  sleep = delay,
  log = console.log,
} = {}) {
  const destination = path.join(target, model.file);
  try {
    if (verified(await fs.readFile(destination), model)) {
      log('[vision] verified cached ' + model.file);
      return 'cached';
    }
    log('[vision] cached ' + model.file + ' failed integrity check; replacing');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const failures = [];
  for (let round = 1; round <= rounds; round++) {
    for (const url of sources) {
      const host = new URL(url).hostname;
      try {
        log('[vision] ' + model.file + ' attempt ' + round + '/' + rounds + ' via ' + host);
        const response = await fetchImpl(url, {signal: AbortSignal.timeout(timeoutMs), redirect: 'follow'});
        if (!response.ok) {
          await response.body?.cancel();
          throw Error('HTTP ' + response.status);
        }
        // Reject oversized or malformed bodies before publishing them.
        const advertised = response.headers.get('content-length');
        if (advertised !== null && Number(advertised) !== model.bytes) {
          await response.body?.cancel();
          throw Error('unexpected content-length ' + advertised);
        }
        if (!response.body) throw Error('empty response');
        const reader = response.body.getReader();
        const bytes = Buffer.alloc(model.bytes);
        let offset = 0;
        try {
          for (;;) {
            const {done, value} = await reader.read();
            if (done) break;
            if (offset + value.length > bytes.length) throw Error('oversized model response');
            bytes.set(value, offset);
            offset += value.length;
          }
        } finally {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        }
        if (offset !== bytes.length || !verified(bytes, model)) throw Error('model size/SHA-256 mismatch');
        const temp = destination + '.' + randomUUID() + '.tmp';
        try {
          await fs.writeFile(temp, bytes, {flag:'wx'});
          await fs.rename(temp, destination);
        } finally {
          await fs.rm(temp, {force:true});
        }
        log('[vision] verified ' + model.file + ' (' + model.bytes + ' bytes) via ' + host);
        return 'downloaded';
      } catch (err) {
        const detail = err.cause?.code || err.code || err.message || String(err);
        const message = host + ': ' + detail;
        failures.push(message);
        log('[vision] ' + model.file + ' failed: ' + message);
      }
    }
    if (round < rounds) await sleep(1000 * 2 ** (round - 1));
  }
  throw Error('[vision] Unable to obtain verified ' + model.file + ': ' + failures.join('; '));
}
