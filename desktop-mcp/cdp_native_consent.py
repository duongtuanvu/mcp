"""One-shot Windows UIA handler for Chrome's native CDP consent dialog.

No fixed screen coordinates, generic buttons, website DOM, or auto-browser
fallback. '--probe' is read-only; '--approve' invokes exactly one verified
Chrome permission button after re-checking its owner and exact dialog content.
Only the LinSuMi user-initiated browser__Open path may pass '--approve'.
"""
import json
import os
import sys
import time
from collections import deque

import psutil
import win32gui
import win32process
import windows_mcp.uia as uia

HEADING = 'Allow remote debugging?'
EXPLANATION = 'an external app wants full control over this chrome session'
MAX_SECONDS = 8.0

def result(status, **fields):
    print(json.dumps({'status': status, **fields}, separators=(',', ':')), flush=True)

def is_chrome(pid):
    try:
        p = psutil.Process(int(pid))
        executable = os.path.normcase(os.path.normpath(p.exe()))
        return (p.name().lower() == 'chrome.exe'
                and executable.endswith(os.path.normcase(os.path.join('Chrome', 'Application', 'chrome.exe'))))
    except (psutil.Error, OSError, ValueError):
        return False

def nodes_bfs(control, max_depth=11, max_nodes=1500):
    todo = deque([(control, 0)])
    visited = 0
    while todo and visited < max_nodes:
        node, depth = todo.popleft()
        visited += 1
        yield node, depth
        if depth < max_depth:
            try:
                todo.extend((child, depth+1) for child in node.GetChildren()[:90])
            except Exception:
                continue

def find_dialog():
    deadline = time.monotonic() + MAX_SECONDS
    candidates = []
    root = uia.GetRootControl()
    for top in root.GetChildren():
        if time.monotonic() > deadline:
            break
        try:
            pid = int(top.ProcessId)
            if not is_chrome(pid):
                continue
            for pane, depth in nodes_bfs(top, max_depth=4, max_nodes=220):
                if time.monotonic() > deadline:
                    break
                try:
                    if (str(pane.Name).strip() != HEADING
                            or str(getattr(pane, 'ControlTypeName', '')) != 'PaneControl'):
                        continue
                    hwnd = int(pane.NativeWindowHandle or 0)
                    if hwnd <= 0 or not win32gui.IsWindow(hwnd) or not win32gui.IsWindowVisible(hwnd):
                        continue
                    _, owner = win32process.GetWindowThreadProcessId(hwnd)
                    if int(owner) != pid:
                        continue
                    candidates.append((pane, pid, hwnd))
                except Exception:
                    continue
        except Exception:
            continue
    if len(candidates) != 1:
        return None, 'no_unique_native_chrome_dialog'
    pane, pid, hwnd = candidates[0]
    heading = False
    explanation = False
    buttons = {'Allow': [], 'Cancel': [], 'Turn off in settings': []}
    for node, depth in nodes_bfs(pane, max_depth=11, max_nodes=1200):
        try:
            if int(node.ProcessId) != pid:
                continue
            name = str(node.Name or '').strip()
            kind = str(getattr(node, 'ControlTypeName', ''))
            if kind in ('TextControl', 'WindowControl') and name == HEADING:
                heading = True
            if kind == 'TextControl' and EXPLANATION in name.lower():
                explanation = True
            if kind == 'ButtonControl' and name in buttons:
                buttons[name].append(node)
        except Exception:
            continue
    if not heading or not explanation or any(len(x) != 1 for x in buttons.values()):
        return None, 'chrome_dialog_controls_not_verified'
    allow = buttons['Allow'][0]
    try:
        if not allow.IsEnabled or allow.IsOffscreen:
            return None, 'chrome_allow_not_actionable'
        if allow.GetInvokePattern() is None:
            return None, 'chrome_allow_invoke_not_supported'
    except Exception:
        return None, 'chrome_allow_validation_failed'
    # Use the actual UIA button rectangle to describe the expected action.
    # The click is later performed by InvokePattern, not by raw coordinates.
    try:
        rect = allow.BoundingRectangle
        left, top, right, bottom = (int(rect.left), int(rect.top),
                                    int(rect.right), int(rect.bottom))
        if right <= left or bottom <= top:
            return None, 'chrome_allow_geometry_invalid'
        loc = [(left + right) // 2, (top + bottom) // 2]
    except Exception:
        return None, 'chrome_allow_geometry_unavailable'
    return {'pid': pid, 'hwnd': hwnd, 'button': allow, 'loc': loc}, 'verified'

def main():
    probe = len(sys.argv) == 2 and sys.argv[1] == '--probe'
    approve = len(sys.argv) == 6 and sys.argv[1] == '--approve'
    if not (probe or approve):
        result('invalid_arguments')
        return
    try:
        expected = None
        if approve:
            expected = {'pid': int(sys.argv[2]), 'hwnd': int(sys.argv[3]),
                        'loc': [int(sys.argv[4]), int(sys.argv[5])]}
            if expected['pid'] <= 0 or expected['hwnd'] <= 0:
                result('invalid_expected_chrome_identity')
                return
        first, status = find_dialog()
        if not first:
            result(status)
            return
        if probe:
            result('verified', native=True, invoke_supported=True,
                   pid=first['pid'], hwnd=first['hwnd'], loc=first['loc'])
            return
        if any(first[key] != expected[key] for key in ('pid', 'hwnd', 'loc')):
            result('consent_dialog_changed_before_action')
            return
        second, status = find_dialog()
        if not second or any(second[key] != expected[key] for key in ('pid', 'hwnd', 'loc')):
            result('dialog_changed_before_action')
            return
        # Re-check that Chrome still owns this exact visible native HWND.
        _, owner = win32process.GetWindowThreadProcessId(second['hwnd'])
        if not (win32gui.IsWindow(second['hwnd']) and
                win32gui.IsWindowVisible(second['hwnd']) and int(owner) == second['pid']):
            result('dialog_not_live')
            return
        invocation = second['button'].GetInvokePattern()
        if invocation is None:
            result('chrome_allow_invoke_not_supported')
            return
        clicked = invocation.Invoke(waitTime=0)
        result('consent_clicked' if clicked else 'invoke_returned_false',
               pid=second['pid'], hwnd=second['hwnd'])
    except Exception as exc:
        result('uia_error', error=type(exc).__name__)

if __name__ == '__main__':
    main()
