// Stop expensive loops when Codex repeatedly calls the SAME failing browser
// operation. This observes only SDK tool results; it never navigates Chrome,
// changes its personal profile, foreground handling, or the CDP UIA helper.
const TERMINAL_BROWSER_ERRORS = /CDP_ATTACH_BLOCKED|PERSONAL_BROWSER_UNAVAILABLE|PERSONAL_BROWSER_PROFILE_UNAVAILABLE|PERSONAL_BROWSER_TARGET_NOT_VISIBLE|BROWSER_RETRY_BLOCKED|Unknown tool/i;
const CONSENT_PROGRESS = /CDP_ALLOW_REQUIRED/i;

function argsOf(value) {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function createBrowserRetryGuard() {
  const failures = new Map();
  let consecutiveFailures = 0;
  return {
    observe(event) {
      if (event?.type !== 'item.completed' || event.item?.type !== 'mcp_tool_call') return null;
      return this.observeTool(event.item);
    },
    observeTool(item) {
      if (item?.type !== 'mcp_tool_call') return null;
      const match = String(item.tool || '').match(/(?:^|__)browser__(Open|Tabs)$/);
      if (!match) return null; // Never interfere with Desktop/UIA Allow actions.
      const args = argsOf(item.arguments);
      const target = match[1] === 'Open'
        ? String(args.tabId || args.url || 'about:blank').slice(0,1000)
        : 'tabs';
      const key = match[1] + ':' + target;
      // Cloud logs must not contain signed URLs, query tokens or tab IDs.
      let displayTarget = match[1] === 'Tabs' ? 'tabs' : 'personal_browser';
      if (match[1] === 'Open' && !args.tabId && args.url) {
        try { displayTarget = new URL(args.url).hostname || displayTarget; } catch {}
      }
      const raw = JSON.stringify(item.error || item.result || '').slice(0,12000);

      // A verified Chrome Allow popup is real progress, not a failed retry.
      // The next browser__Open with identical arguments MUST remain allowed.
      if (CONSENT_PROGRESS.test(raw)) {
        failures.delete(key);
        consecutiveFailures = 0;
        return null;
      }
      const blocker = raw.match(TERMINAL_BROWSER_ERRORS)?.[0] || null;
      const unresolved = /CDP_ATTACH_PENDING|CDP_CONSENT_UNRESOLVED/i.test(raw);
      const failed = item.status !== 'completed' || Boolean(item.error) ||
        item.result?.isError === true || Boolean(blocker) || unresolved;
      if (!failed) {
        failures.delete(key);
        consecutiveFailures = 0;
        return null;
      }
      const current = failures.get(key) || {count:0,lastReason:null,sameCount:0};
      const reason = blocker || (unresolved ? 'CDP_ATTACH_PENDING' : 'browser_tool_failed');
      current.count++;
      current.sameCount = reason === current.lastReason ? current.sameCount + 1 : 1;
      current.lastReason = reason;
      failures.set(key,current);
      consecutiveFailures++;

      // A clearly unavailable CDP/profile cannot be fixed by calling
      // browser__Open again with the same URL and no intervening progress.
      // Ordinary transient failures get one extra attempt.
      if ((blocker && current.sameCount >= 2) ||
          current.count >= 3 || consecutiveFailures >= 5) {
        return {
          code:'BROWSER_RETRY_EXHAUSTED',
          tool:'browser__' + match[1],
          target: displayTarget,
          reason:reason.slice(0,120),
          failuresForTarget:current.count,
          consecutiveFailures
        };
      }
      return null;
    }
  };
}
