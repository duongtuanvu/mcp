import { account, ApiError, type ResultPayload } from '../api';

/**
 * Finished sessions are written to this queue first and only removed once the server confirms.
 * A dropped connection in the middle of a game therefore never loses the result: it is re-sent on
 * the next app start, when the network comes back, or after the next finished game. The server
 * de-duplicates by playId, so re-sending is always safe.
 */
const KEY = 'monster-math-pending-results-v1';
const MAX_PENDING = 60;

function read(): ResultPayload[] {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) || '[]');
    return Array.isArray(parsed) ? (parsed as ResultPayload[]) : [];
  } catch {
    return [];
  }
}

function write(list: ResultPayload[]) {
  try {
    if (list.length) window.localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_PENDING)));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: results are still attempted once below */
  }
}

export function pendingResultCount(): number {
  return read().length;
}

let flushing: Promise<number> | null = null;

/** Send everything that is waiting. Resolves with the number of results still pending. */
export function flushResults(): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    for (const item of read()) {
      try {
        await account.saveResult(item);
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0;
        // Offline, signed out, rate limited or server trouble: keep it and try again later.
        if (status === 0 || status === 401 || status === 429 || status >= 500) break;
        // 400/404: the server will never accept this one (e.g. the profile was deleted) — drop it.
      }
      write(read().filter((x) => x.playId !== item.playId));
    }
    return read().length;
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

export function enqueueResult(payload: ResultPayload): Promise<number> {
  const list = read().filter((x) => x.playId !== payload.playId);
  list.push(payload);
  write(list);
  return flushResults();
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void flushResults());
}
