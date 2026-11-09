"""Focus the Chrome/Edge window after the real requested URL was opened.

No temporary localhost page, no generic dialog click, no profile switching.
Never choose arbitrarily between several browser windows.
"""
import ctypes
from ctypes import wintypes
import json
import os
import sys
import time
from urllib.parse import urlsplit

import psutil
import win32con
import win32gui
import win32process

user32 = ctypes.windll.user32
kernel32 = ctypes.windll.kernel32
user32.GetForegroundWindow.restype = wintypes.HWND
user32.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
user32.AttachThreadInput.restype = wintypes.BOOL
kernel32.GetCurrentThreadId.restype = wintypes.DWORD
WAIT_SECONDS = 9.0


def emit(status):
    print(json.dumps({'status': status}, separators=(',', ':')), flush=True)


def expected_process(pid, executable):
    try:
        found = os.path.normcase(os.path.realpath(psutil.Process(pid).exe()))
        expected = os.path.normcase(os.path.realpath(executable))
        return found == expected
    except (psutil.Error, OSError, ValueError):
        return False


def matching_windows(executable):
    found = []
    def inspect(hwnd, unused):
        try:
            if not win32gui.IsWindowVisible(hwnd):
                return
            if win32gui.GetWindow(hwnd, win32con.GW_OWNER):
                return
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            if expected_process(pid, executable):
                found.append((hwnd, pid, win32gui.GetWindowText(hwnd)))
        except Exception:
            pass
    win32gui.EnumWindows(inspect, None)
    return found


def activate(hwnd):
    if not win32gui.IsWindow(hwnd):
        return False
    if win32gui.IsIconic(hwnd):
        win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
    target = hwnd
    if not win32gui.IsWindowEnabled(hwnd):
        modal = win32gui.GetWindow(hwnd, win32con.GW_ENABLEDPOPUP)
        if modal and modal != hwnd and win32gui.IsWindowVisible(modal):
            target = modal
    for attempt in range(3):
        if user32.GetForegroundWindow() == target:
            return True
        try:
            win32gui.BringWindowToTop(target)
            win32gui.SetForegroundWindow(target)
        except Exception:
            pass
        if user32.GetForegroundWindow() == target:
            return True
        foreground = user32.GetForegroundWindow()
        own_tid = kernel32.GetCurrentThreadId()
        fg_tid = win32process.GetWindowThreadProcessId(foreground)[0] if foreground else 0
        target_tid = win32process.GetWindowThreadProcessId(target)[0]
        attached = []
        try:
            for thread in (fg_tid, target_tid):
                if thread and thread != own_tid and thread not in attached:
                    if user32.AttachThreadInput(own_tid, thread, True):
                        attached.append(thread)
            win32gui.BringWindowToTop(target)
            win32gui.SetForegroundWindow(target)
        except Exception:
            pass
        finally:
            for thread in reversed(attached):
                user32.AttachThreadInput(own_tid, thread, False)
        if user32.GetForegroundWindow() == target:
            return True
        time.sleep(.15)
    return False


def main():
    if len(sys.argv) != 4:
        emit('invalid_arguments')
        return
    channel, target_url, executable = sys.argv[1:]
    expected_name = 'chrome.exe' if channel == 'chrome' else 'msedge.exe'
    try:
        parsed = urlsplit(target_url)
        valid_url = ((parsed.scheme in ('http', 'https') and parsed.hostname
                      and not parsed.username and not parsed.password)
                     or target_url == 'about:blank')
    except (ValueError, TypeError):
        valid_url = False
    if (channel not in ('chrome', 'msedge') or not valid_url
            or len(target_url) > 4096
            or os.path.basename(executable).lower() != expected_name
            or not os.path.isfile(executable)):
        emit('invalid_target')
        return

    deadline = time.monotonic() + WAIT_SECONDS
    while time.monotonic() < deadline:
        windows = matching_windows(executable)
        if not windows:
            time.sleep(.15)
            continue
        # Chrome's window title is the PAGE TITLE, not the URL hostname.
        # When multiple windows exist, prefer the currently active Chrome
        # window (including its modal), otherwise the topmost Chrome window
        # in Win32 z-order. The selected personal profile is validated by CDP
        # AFTER consent; do not guess a tab/profile from window titles here.
        foreground = int(user32.GetForegroundWindow() or 0)
        active = [item for item in windows
                  if item[0] == foreground
                  or win32gui.GetWindow(item[0], win32con.GW_ENABLEDPOPUP) == foreground]
        hwnd, pid, _ = (active or windows)[0]
        if activate(hwnd):
            fg = int(user32.GetForegroundWindow() or 0)
            if fg and win32gui.IsWindow(fg):
                _, focused_pid = win32process.GetWindowThreadProcessId(fg)
                if expected_process(focused_pid, executable):
                    emit('focused')
                    return
        # Foreground transitions can temporarily return NULL, especially
        # while Chrome is displaying a native permission modal.
        time.sleep(.15)
    emit('windows_refused_foreground' if matching_windows(executable)
         else 'browser_window_not_visible')

if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        emit('focus_error_' + type(error).__name__)
