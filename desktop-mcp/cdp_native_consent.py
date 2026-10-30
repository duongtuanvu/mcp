"""Read-only probe / targeted approval of Chrome's 'Allow remote debugging?' popup.

Search only visible Chrome windows using native UIAutomation FindFirst by the
exact popup heading. No whole-desktop UI tree, screenshot, dialog-role/own-HWND
requirements, or attempts to change the personal Chrome profile.
"""
import json
import os
import sys

import psutil
import win32gui
import win32process
import windows_mcp.uia as uia

HEADING = 'Allow remote debugging?'
ALLOW = 'Allow'
SCOPE = uia.TreeScope.TreeScope_Descendants


def emit(status, **data):
    print(json.dumps({'status': status, **data}, separators=(',', ':')), flush=True)


def chrome_process(pid):
    try:
        process = psutil.Process(int(pid))
        executable = os.path.normcase(process.exe())
        return (process.name().lower() == 'chrome.exe'
                and executable.endswith(os.path.normcase(
                    os.path.join('Chrome', 'Application', 'chrome.exe'))))
    except (psutil.Error, OSError, ValueError):
        return False


def visible_chrome_windows():
    windows = []
    foreground = int(win32gui.GetForegroundWindow() or 0)

    def collect(hwnd, ignored):
        try:
            if not win32gui.IsWindowVisible(hwnd) or win32gui.IsIconic(hwnd):
                return
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            if chrome_process(pid):
                windows.append((int(hwnd), int(pid)))
        except Exception:
            pass

    win32gui.EnumWindows(collect, None)
    windows.sort(key=lambda item: item[0] != foreground)
    # User's personal Chrome is normally in foreground after browser__Open.
    # Do not scan the entire Windows UI tree or every background application.
    return windows[:6]


def center(control):
    r = control.BoundingRectangle
    left, top, right, bottom = int(r.left), int(r.top), int(r.right), int(r.bottom)
    if right <= left or bottom <= top:
        return None
    return [(left + right) // 2, (top + bottom) // 2]


def popup_in_window(hwnd, pid, heading_condition, allow_condition):
    root = uia.ControlFromHandle(hwnd)
    if root is None:
        return None
    # Native provider search is significantly faster than recursive GetChildren
    # across Facebook/YouTube and the desktop's other applications.
    heading = root.FindFirst(SCOPE, heading_condition)
    if heading is None:
        return None
    heading_loc = center(heading)
    if heading_loc is None:
        return None
    # Search near the heading; no PaneControl role, secondary buttons or popup
    # NativeWindowHandle are required.
    scope = heading
    for _ in range(4):
        scope = scope.GetParentControl()
        if scope is None:
            break
        allow = scope.FindFirst(SCOPE, allow_condition)
        if allow is None:
            continue
        loc = center(allow)
        if loc is None:
            continue
        if abs(loc[0] - heading_loc[0]) > 850 or abs(loc[1] - heading_loc[1]) > 550:
            continue
        if not allow.IsEnabled:
            continue
        if allow.GetInvokePattern() is None:
            continue
        return {'pid': pid, 'hwnd': hwnd, 'loc': loc, 'button': allow}
    return None


def find_dialog():
    windows = visible_chrome_windows()
    if not windows:
        return None, 'chrome_window_not_visible'
    title = uia.CreatePropertyCondition(uia.PropertyId.NameProperty, HEADING)
    allow = uia.CreatePropertyCondition(uia.PropertyId.NameProperty, ALLOW)
    for hwnd, pid in windows:
        try:
            found = popup_in_window(hwnd, pid, title, allow)
            if found:
                return found, 'verified'
        except Exception:
            continue
    return None, 'chrome_allow_popup_not_found'


def main():
    probe = len(sys.argv) == 2 and sys.argv[1] == '--probe'
    approve = len(sys.argv) == 6 and sys.argv[1] == '--approve'
    if not (probe or approve):
        emit('invalid_arguments')
        return
    try:
        expected = None
        if approve:
            expected = {'pid': int(sys.argv[2]), 'hwnd': int(sys.argv[3]),
                        'loc': [int(sys.argv[4]), int(sys.argv[5])]}
        found, status = find_dialog()
        if not found:
            emit(status)
            return
        if probe:
            emit('verified', pid=found['pid'], hwnd=found['hwnd'], loc=found['loc'])
            return
        # Keep the same browser window and button from the probe. Avoid clicking
        # a different permission or webpage element if the dialog changed.
        if any(found[key] != expected[key] for key in ('pid', 'hwnd', 'loc')):
            emit('consent_dialog_changed_before_action')
            return
        invoked = found['button'].GetInvokePattern().Invoke(waitTime=0)
        emit('consent_clicked' if invoked else 'invoke_returned_false',
             pid=found['pid'], hwnd=found['hwnd'])
    except Exception as exc:
        emit('uia_error', error=type(exc).__name__)


if __name__ == '__main__':
    main()
