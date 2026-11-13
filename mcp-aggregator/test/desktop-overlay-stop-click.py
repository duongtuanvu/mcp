"""Test-only mouse event against the Stop button of OUR isolated overlay.

This helper is never imported by the shipped Desktop MCP or Python plan runtime.
It targets a unique top-level Tk panel belonging to the overlay Python subprocess
of the explicit test aggregator PID. It refuses ambiguous targets and never
injects events into a generic desktop location.
"""
from __future__ import annotations

import ctypes
import os
import sys
import time
from ctypes import wintypes

import psutil

user32 = ctypes.windll.user32
GA_ROOT = 2
GWL_EXSTYLE = -20
WS_EX_TOPMOST = 0x00000008
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004

if len(sys.argv) != 2 or not sys.argv[1].isdigit():
    raise SystemExit("TEST_AGGREGATOR_PID_REQUIRED")
root_pid = int(sys.argv[1])
root = psutil.Process(root_pid)
expected_script = os.path.normcase(os.path.abspath(os.path.join(
    os.path.dirname(__file__), "..", "..", "desktop-mcp", "remote-overlay.py"
)))
root_start = root.create_time()
same_user = root.username()
descendants = {p.pid for p in root.children(recursive=True)}
overlays = []
for process in psutil.process_iter(attrs=["pid", "cmdline", "create_time", "username"]):
    try:
        item = process.info
        # Windows venv launchers may re-parent the Python GUI process. Require
        # the exact test-worktree overlay script AND a fresh same-user process.
        if item["create_time"] < root_start - 1 or item["username"] != same_user:
            continue
        arguments = item["cmdline"] or []
        matched = any(
            str(arg).lower().endswith("remote-overlay.py")
            and os.path.normcase(os.path.abspath(str(arg).strip('"'))) == expected_script
            for arg in arguments
        )
        if matched:
            overlays.append(item["pid"])
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        continue
if not overlays:
    raise SystemExit("TEST_OVERLAY_SCRIPT_NOT_FOUND")

# Windows virtualenv's Python launchers may produce multiple entries with
# the exact same script command line. The real overlay is whichever matching
# process owns a single verified Stop panel, not necessarily a unique process.
candidate_pids = set(overlays)
rect_type = wintypes.RECT
found = []
other_panels = []

ENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumWindows.argtypes = [ENUMPROC, wintypes.LPARAM]
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetWindowThreadProcessId.restype = wintypes.DWORD
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(rect_type)]
user32.GetWindowRect.restype = wintypes.BOOL
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.GetWindowLongW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.GetWindowLongW.restype = ctypes.c_long

def scan(hwnd, _: int) -> bool:
    if not user32.IsWindowVisible(hwnd):
        return True
    rect = rect_type()
    if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        return True
    width, height = rect.right - rect.left, rect.bottom - rect.top
    if not 195 <= width <= 210 or not 35 <= height <= 45:
        return True
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    exstyle = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
    if not (exstyle & WS_EX_TOPMOST):
        return True
    panel = (int(hwnd), int(pid.value), rect.left, rect.top, width, height)
    if pid.value in candidate_pids:
        found.append(panel)
    else:
        other_panels.append(panel)
    return True

callback = ENUMPROC(scan)
user32.EnumWindows(callback, 0)
if len(found) != 1:
    raise SystemExit(
        f"TEST_OVERLAY_PANEL_NOT_UNIQUE: candidates={len(candidate_pids)}, "
        f"verified_panels={len(found)}, test_descendants={len(descendants)}"
    )
hwnd, pid, x, y, width, height = found[0]
# Refuse a click that could hit another overlay under/over this one.
if any(abs(p[2] - x) < 12 and abs(p[3] - y) < 12 for p in other_panels):
    raise SystemExit("OVERLAPPING_STOP_PANEL")
screen_width = user32.GetSystemMetrics(78)
screen_x = user32.GetSystemMetrics(76)
screen_y = user32.GetSystemMetrics(77)
if abs(x - (screen_x + screen_width - 202 - 16)) > 8 or abs(y - (screen_y + 16)) > 8:
    raise SystemExit("OVERLAY_LOCATION_UNEXPECTED")
# The Stop button occupies the right side of this fixed-size panel.
click_x, click_y = x + width - 30, y + height // 2
old = wintypes.POINT()
user32.GetCursorPos(ctypes.byref(old))
try:
    if not user32.SetCursorPos(click_x, click_y):
        raise SystemExit("CURSOR_MOVE_FAILED")
    time.sleep(0.045)
    user32.mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, 0)
    time.sleep(0.065)
    user32.mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, 0)
finally:
    user32.SetCursorPos(old.x, old.y)
print("TEST_OVERLAY_STOP_BUTTON_CLICKED")
