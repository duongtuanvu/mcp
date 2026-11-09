import { sanitizeEventPayload } from './sanitize.mjs';

export function createEventEmitter(jobId, store) {
  async function emit(type, payload = {}) {
    const event = {
      jobId,
      type,
      at: new Date().toISOString(),
      payload: sanitizeEventPayload(payload),
    };
    return store.appendEvent(jobId, event);
  }

  return { emit, getSeq: () => store.getJob(jobId)?.lastEventSeq || 0 };
}
