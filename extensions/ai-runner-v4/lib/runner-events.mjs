import { sanitizeEventPayload } from './sanitize.mjs';

export function createEventEmitter(jobId, store) {
  let seq = store.getJob(jobId)?.lastEventSeq || 0;

  async function emit(type, payload = {}) {
    seq += 1;
    const event = {
      seq,
      jobId,
      type,
      at: new Date().toISOString(),
      payload: sanitizeEventPayload(payload),
    };
    await store.appendEvent(jobId, event);
    return event;
  }

  return { emit, getSeq: () => seq };
}
