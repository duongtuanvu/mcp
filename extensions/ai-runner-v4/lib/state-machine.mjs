export const JOB_STATES = [
  'queued',
  'starting',
  'running',
  'waiting_approval',
  'verifying',
  'completed',
  'failed',
  'cancelled',
  'needs_review',
];

export const TERMINAL_STATES = new Set(['completed', 'failed', 'cancelled', 'needs_review']);

const ALLOWED = {
  queued: new Set(['starting', 'cancelled']),
  starting: new Set(['running', 'failed', 'cancelled']),
  running: new Set(['waiting_approval', 'verifying', 'completed', 'failed', 'cancelled', 'needs_review']),
  waiting_approval: new Set(['running', 'cancelled', 'failed', 'needs_review']),
  verifying: new Set(['completed', 'failed', 'needs_review', 'cancelled']),
  completed: new Set(),
  failed: new Set(),
  cancelled: new Set(),
  needs_review: new Set(['running', 'cancelled', 'failed']),
};

export function assertTransition(from, to) {
  if (!ALLOWED[from]) throw new Error(`INVALID_STATE:${from}`);
  if (!ALLOWED[from].has(to)) {
    throw new Error(`INVALID_TRANSITION:${from}->${to}`);
  }
}

export function isTerminal(state) {
  return TERMINAL_STATES.has(state);
}
