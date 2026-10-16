// Manual Windows desktop benchmark. Opens only a scratch Notepad window.
// Run while the desktop is unlocked and no one else is using mouse or keyboard.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = { ...process.env };
if (process.argv.includes('--no-telemetry')) env.ANONYMIZED_TELEMETRY = 'false';
if (process.argv.includes('--no-watchdog')) env.WINDOWS_MCP_WATCHDOG = 'off';
const child = spawn(process.execPath, [path.join(root, 'mcp-aggregator', 'server.mjs')], {
  env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
});
let nextId = 0;
const pending = new Map();
createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', line => {
  let packet;
  try { packet = JSON.parse(line); } catch { return; }
  const entry = pending.get(packet.id);
  if (!entry) return;
  pending.delete(packet.id);
  clearTimeout(entry.timer);
  packet.error ? entry.reject(new Error(packet.error.message)) : entry.resolve(packet.result);
});
// Drain provider diagnostics without putting them on stdout (MCP uses stdout).
child.stderr.resume();
child.on('exit', (code, signal) => {
  for (const entry of pending.values()) {
    clearTimeout(entry.timer);
    entry.reject(new Error(`stdio server exited: ${code ?? signal}`));
  }
  pending.clear();
});
function rpc(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`${method} timed out`)); }, 60000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
}
async function call(name, args = {}) {
  const started = performance.now();
  const response = await rpc('tools/call', { name: `desktop__${name}`, arguments: args });
  const elapsedMs = Math.round(performance.now() - started);
  if (response.isError) throw new Error(`${name}: ${response.content?.[0]?.text}`);
  return { elapsedMs, response, text: response.content?.find(item => item.type === 'text')?.text ?? '' };
}
async function lastTrace() {
  const response = await rpc('tools/call', { name: 'desktop__Health', arguments: {} });
  return response.structuredContent?.recent?.at(-1) ?? null;
}
async function state() {
  const result = await call('Snapshot', { use_vision: false, use_ui_tree: true });
  let text = result.text;
  try { text = JSON.parse(text).join('\n'); } catch {}
  return { ...result, text };
}
function matchOne(text, regex, label) {
  const match = text.match(regex);
  if (!match) throw new Error(`${label} missing from desktop state`);
  return match;
}
const rows = [];
let scratchPid = null;
try {
  await rpc('initialize', {
    protocolVersion: '2025-03-26', capabilities: {},
    clientInfo: { name: 'desktop-live-benchmark', version: '1.0' },
  });
  await rpc('tools/list');
  const priorObservation = (await call('Observe')).response.structuredContent;
  const cloakedHwnd = process.argv.find(arg => arg.startsWith('--cloaked-hwnd='))?.split('=')[1];
  if (cloakedHwnd) {
    const checked = await call('App', { mode: 'switch', hwnd: Number(cloakedHwnd) });
    rows.push({
      action: 'cloaked-window-check', ms: checked.elapsedMs,
      rejectedAsCloaked: checked.text.includes('cloaked by Windows'),
      trace: await lastTrace(),
    });
  }
  const launched = await call('App', {
    mode: 'launch_executable', executable: 'C:\\Windows\\System32\\notepad.exe',
  });
  rows.push({ action: 'launch', ms: launched.elapsedMs, trace: await lastTrace() });
  const launchedWindow = JSON.parse(launched.text).window;
  const hwnd = launchedWindow?.hwnd;
  scratchPid = launchedWindow?.pid ?? null;
  if (!hwnd) throw new Error('Notepad HWND was not verified');
  let staleActionRejected = false;
  try {
    await call('Act', { observationId: priorObservation.observationId, tool: 'Type', arguments: { text: 'MUST_NOT_APPEAR' } });
  } catch (error) {
    staleActionRejected = /Foreground changed/.test(error.message);
  }
  rows.push({ action: 'stale-observation-guard', verified: staleActionRejected, trace: await lastTrace() });
  if (!staleActionRejected) throw new Error('Stale foreground action was not rejected');
  let observed = await state();
  if (!observed.text.includes(`HWND: ${hwnd}\nForeground: true`)) {
    throw new Error('Scratch Notepad is not foreground');
  }
  const edit = matchOne(observed.text, /\((\d+),(\d+)\) edit "Text Editor"/, 'Notepad editor');
  const loc = [Number(edit[1]), Number(edit[2])];
  for (const [label, text] of [
    ['long-paste', 'MCP_DEV_LONG_TEXT_1234567890_ABC'],
    ['short-keys', 'OK'],
  ]) {
    observed = await state();
    if (!observed.text.includes(`HWND: ${hwnd}\nForeground: true`)) {
      throw new Error('Scratch Notepad lost foreground');
    }
    const typed = label === 'long-paste'
      ? await (async () => {
        const observation = (await call('Observe')).response.structuredContent;
        return call('Act', { observationId: observation.observationId, tool: 'Type', arguments: { loc, text, clear: true } });
      })()
      : await call('Type', { loc, text, clear: true });
    const trace = await lastTrace();
    const verified = await state();
    rows.push({ action: label, ms: typed.elapsedMs, trace, verified: verified.text.includes(`value:"${text}"`) });
  }
  observed = await state();
  const close = matchOne(observed.text, /\((\d+),(\d+)\) button "Close"/, 'Notepad Close button');
  const closeResult = await call('Click', {
    loc: [Number(close[1]), Number(close[2])], expected_hwnd: hwnd,
  });
  rows.push({ action: 'close', ms: closeResult.elapsedMs, trace: await lastTrace() });
  observed = await state();
  const dialog = matchOne(observed.text, /Focused Window:\s+Name: Notepad\s+Process: notepad\.exe\s+PID: \d+\s+HWND: (\d+)/, 'Notepad save dialog');
  const discard = matchOne(observed.text, /\((\d+),(\d+)\) button "Don't Save"/, "Don't Save button");
  const discardResult = await call('Click', {
    loc: [Number(discard[1]), Number(discard[2])], expected_hwnd: Number(dialog[1]),
  });
  rows.push({ action: 'discard-scratch', ms: discardResult.elapsedMs, trace: await lastTrace() });
  observed = await state();
  const closed = !observed.text.includes('Untitled - Notepad');
  rows.push({ action: 'closed', verified: closed });
  if (closed) scratchPid = null;
} catch (error) {
  rows.push({ action: 'error', message: error.message });
  process.exitCode = 1;
} finally {
  if (scratchPid) {
    try {
      process.kill(scratchPid);
      rows.push({ action: 'cleanup-scratch-process', pid: scratchPid, verified: true });
    } catch (error) {
      rows.push({ action: 'cleanup-scratch-process', pid: scratchPid, verified: false, message: error.message });
    }
  }
  console.log(JSON.stringify({ rows }, null, 2));
  child.stdin.end();
  child.kill('SIGTERM');
}
