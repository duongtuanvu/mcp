"""Bring only a browser window with a unique LinSuMi-owned tab to foreground.

This helper never opens profiles, injects input, approves dialogs, or switches
to an unrelated Chrome/Edge window. Called after the user requests Browser Open.
"""
import ctypes
from ctypes import wintypes
import json
import os
import sys
import time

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
MARKER_PREFIX = 'linsumi-'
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


def matching_windows(marker, executable):
    found = []

    def inspect(hwnd, unused):
        try:
            if not win32gui.IsWindowVisible(hwnd):
                return
            if marker.lower() not in win32gui.GetWindowText(hwnd).lower():
                return
            if win32gui.GetWindow(hwnd, win32con.GW_OWNER):
                return
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            if expected_process(pid, executable):
                found.append((hwnd, pid))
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
    channel, marker, executable = sys.argv[1:]
    expected_name = 'chrome.exe' if channel == 'chrome' else 'msedge.exe'
    if (channel not in ('chrome', 'msedge')
            or not marker.startswith(MARKER_PREFIX)
            or len(marker) != len(MARKER_PREFIX) + 32
            or any(ch not in '0123456789abcdef' for ch in marker[len(MARKER_PREFIX):])
            or os.path.basename(executable).lower() != expected_name
            or not os.path.isfile(executable)):
        emit('invalid_target')
        return

    until = time.monotonic() + WAIT_SECONDS
    while time.monotonic() < until:
        matches = matching_windows(marker, executable)
        if len(matches) > 1:
            emit('ambiguous_browser_window')
            return
        if matches:
            hwnd, pid = matches[0]
            if activate(hwnd):
                foreground = user32.GetForegroundWindow()
                _, focused_pid = win32process.GetWindowThreadProcessId(foreground)
                if focused_pid == pid and expected_process(pid, executable):
                    emit('focused')
                    return
            emit('windows_refused_foreground')
            return
        time.sleep(.15)
    emit('verification_tab_not_visible')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        emit('focus_error_' + type(error).__name__)
