// CDP-only continuation guard for the existing Codex SDK thread.
// Never initiate a Desktop action ourselves. Codex must call Observe, then a
// verified Act, and retry the original browser tool. This module only decides
// whether the job may finish or needs another Codex turn.
export const MAX_CDP_RECOVERY_TURNS = 2;

const PENDING = /CDP_ATTACH_PENDING|CDP_CONSENT_UNRESOLVED|CDP_CONSENT_REQUIRED|CDP_ALLOW_REQUIRED|CHROME_FOREGROUND_REQUIRED/;
const OTHER_FAILURE = /Unknown tool|PERSONAL_BROWSER_(?:FOREGROUND_FAILED|PROFILE_UNAVAILABLE|TARGET_NOT_VISIBLE)/;

function toolKind(tool) {
  const name = String(tool || '');
  const match = name.match(/(?:^|__)(browser__(?:Open|Tabs)|desktop__(?:Observe|Act)|remote__Finish)$/);
  return match?.[1] || '';
}

function readArguments(value) {
  if (typeof value === 'string') {
    if (value.length > 20000) return {};
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function decode(value, depth = 0) {
  if (depth > 5 || value == null) return {};
  if (typeof value === 'string') {
    if (value.length > 40000) return {};
    try { return decode(JSON.parse(value), depth + 1); } catch { return {}; }
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const result = decode(entry, depth + 1);
      if (Object.keys(result).length) return result;
    }
    return {};
  }
  if (typeof value !== 'object') return {};
  if (value.cdpConsentStatus || value.expectedAction || value.actionCompleted ||
      value.status === 'CDP_ATTACH_PENDING' || value.status === 'CDP_ALLOW_REQUIRED' || value.status === 'CHROME_FOREGROUND_REQUIRED' || value.status === 'CDP_CONSENT_UNRESOLVED' ||
      value.code === 'CDP_CONSENT_REQUIRED') return value;
  if (value.structuredContent) return decode(value.structuredContent, depth + 1);
  if (value.content) return decode(value.content, depth + 1);
  if (value.text) return decode(value.text, depth + 1);
  if (value.result) return decode(value.result, depth + 1);
  return value;
}

function rawResponse(call) {
  try { return JSON.stringify(call?.error || call?.result || '').slice(0, 100000); }
  catch { return ''; }
}

function successful(call) {
  return call?.status === 'completed' && !call.error &&
    call.result?.isError !== true && !PENDING.test(rawResponse(call)) &&
    !OTHER_FAILURE.test(rawResponse(call));
}

function sameAction(args, expected) {
  const actual = readArguments(args);
  const actionArgs = readArguments(actual.arguments);
  return actual.observationId === expected.observationId &&
    actual.tool === 'Click' &&
    actionArgs.button === 'left' && actionArgs.clicks === 1 &&
    Array.isArray(actionArgs.loc) &&
    actionArgs.loc.join(',') === expected.arguments.loc.join(',');
}

export function newCdpRecoveryState() {
  return { pending: null, stage: null, verifiedAction: null,
    hadPending: false, recovered: false, blockedReason: null };
}

export function recordCdpEvent(state, event) {
  if (event?.type !== 'item.completed' || event.item?.type !== 'mcp_tool_call') return;
  return recordCdpToolResult(state, event.item);
}

// Provider-neutral MCP result; the Codex wrapper above preserves its API.
export function recordCdpToolResult(state, item) {
  if (item?.type !== 'mcp_tool_call') return;
  const kind = toolKind(item.tool);
  const response = rawResponse(item);
  const payload = decode(item.result);
  if ((kind === 'browser__Open' || kind === 'browser__Tabs') && PENDING.test(response)) {
    const requestedUrl = kind === 'browser__Open'
      ? readArguments(item.arguments).url || 'about:blank' : null;
    // Never let a different pending site replace the original task target.
    if (state.pending && (state.pending.kind !== kind ||
        state.pending.requestedUrl !== requestedUrl)) {
      state.blockedReason = 'different_browser_target_pending';
      return;
    }
    state.pending = { kind, requestedUrl };
    const nativeAction=payload.status==='CDP_ALLOW_REQUIRED'?payload.expectedAction:null;
    const nativeLoc=nativeAction?.arguments?.loc;
    const validNative=nativeAction?.tool==='Click' && typeof nativeAction.observationId==='string' &&
      Array.isArray(nativeLoc) && nativeLoc.length===2 && nativeLoc.every(Number.isSafeInteger);
    state.stage = validNative?'act':payload.status==='CHROME_FOREGROUND_REQUIRED'?'focus_observe':'observe';
    state.verifiedAction = validNative?nativeAction:null;
    state.hadPending = true;
    state.recovered = false;
    state.blockedReason = null;
    return;
  }
  if (!state.pending) return;

  if (kind === 'desktop__Observe') {
    if (item.status === 'completed' && !item.error && item.result?.isError !== true &&
        payload.status === 'CHROME_FOREGROUND_REQUIRED') {
      state.stage = 'focus_act';
      state.verifiedAction = null;
      state.blockedReason = null;
      return;
    }
    if (successful(item) && payload.cdpConsentStatus === 'already_connected') {
      state.stage = 'retry_open';
      state.verifiedAction = null;
      state.blockedReason = null;
      return;
    }
    // A post-click observation with no modal must not undo a verified Allow.
    // The next required step is still the original browser tool retry.
    if (state.stage === 'retry_open' && payload.cdpConsentStatus !== 'verified') return;
    if (successful(item) && payload.cdpConsentStatus === 'verified') {
      const action = payload.expectedAction;
      const loc = action?.arguments?.loc;
      if (action?.tool === 'Click' && typeof action.observationId === 'string' &&
          Array.isArray(loc) && loc.length === 2 && loc.every(Number.isSafeInteger)) {
        state.verifiedAction = action;
        state.stage = 'act';
        return;
      }
    }
    state.verifiedAction = null;
    state.stage = 'observe';
    if (payload.cdpConsentStatus && payload.cdpConsentStatus !== 'verified')
      state.blockedReason = String(payload.cdpConsentStatus).slice(0, 70);
    return;
  }
  if (kind === 'desktop__Act') {
    if (state.stage === 'focus_act') {
      state.stage = 'focus_observe'; // Observe again after focusing Chrome.
      state.blockedReason = payload.chromeForeground === true && successful(item)
        ? null : 'chrome_not_verified_foreground';
      return;
    }
    if (state.stage === 'act' && state.verifiedAction && successful(item) &&
        sameAction(item.arguments, state.verifiedAction) && payload.actionCompleted === true) {
      state.stage = 'retry_open';
      state.verifiedAction = null;
      state.blockedReason = null;
    }
    return;
  }
  if (kind === state.pending.kind && successful(item) && state.stage === 'retry_open') {
    if (kind === 'browser__Open') {
      if ((readArguments(item.arguments).url || 'about:blank') !== state.pending.requestedUrl) return;
      // A completed SDK tool event is not sufficient: the actual Browser
      // result must carry a verified tab identity and navigated URL.
      if (typeof payload.tabId !== 'string' || !payload.tabId.trim() ||
          typeof payload.url !== 'string' || !payload.url.trim()) return;
    } else if (!Array.isArray(payload.tabs)) {
      return;
    }
    state.pending = null;
    state.stage = null;
    state.verifiedAction = null;
    state.recovered = true;
    state.blockedReason = null;
  }
}

export function cdpRecoveryPrompt(state, attempt, max = MAX_CDP_RECOVERY_TURNS) {
  if (!state.pending) return '';
  const common = [
    'LinSuMi CDP RECOVERY: The original browser request is UNFINISHED. Do not say it succeeded, do not call remote__Finish, do not repeat other file/desktop side effects.',
    'Continue in this SAME Codex thread. You are required to attempt the next safe tool action before ending your turn.',
    'The browser tool already verified the real native Chrome Allow dialog using UIA and supplied expectedAction. Never guess coordinates or click unrelated dialogs. Do not call desktop__Observe for CDP recovery.',
  ];
  if (state.stage === 'focus_act') {
    common.push('NEXT: call desktop__Act Click using the FRESH observationId and observed Chrome taskbar/window control. If Chrome windows are grouped, inspect the group, never guess. Call desktop__Observe AGAIN after the focus click.');
  } else if (state.stage === 'focus_observe') {
    common.push('NEXT: call desktop__Observe({use_vision:true,use_ui_tree:true}). If VS Code remains foreground, click the observed Chrome window or taskbar icon with desktop__Act, then observe again. No tab identification needed.');
  } else if (state.stage === 'act') {
    common.push('NEXT: call desktop__Act with exactly expectedAction (observationId, Click and loc) returned by browser__Open/browser__Tabs. UIA re-verifies the SAME Chrome dialog before invoking Allow. If the action expired, report blocker; do not use desktop__Observe.');
  } else if (state.stage === 'retry_open') {
    common.push('NEXT: retry the ORIGINAL ' + state.pending.kind + ' tool using exactly its original arguments. Do not create a new URL or browser profile. Verify the browser call succeeds.');
  } else {
    common.push('NEXT: do not call desktop__Observe. CDP consent must be verified by native UIA inside the browser tool; if there is no browser-supplied expectedAction, report the blocker instead of continuing to retry.');
  }
  if (state.blockedReason)
    common.push('Native CDP recovery blocker (' + state.blockedReason + '). Report browser access BLOCKED; never click anything unverified.');
  common.push('Recovery turn ' + attempt + '/' + max + '. If you cannot safely proceed, explain the blocker instead of claiming the task is complete.');
  return common.join('\n\n');
}



