"""Test-only mouse event against the Stop button of OUR isolated overlay.

This helper is never imported by the shipped Desktop MCP or Python plan runtime.
It targets a unique top-level Tk panel belonging to the overlay Python subprocess
of the explicit test aggregator PID. It refuses ambiguous targets and never
injects events into a generic desktop location.
"""
from __future__ import annotations

import ctypes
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
overlays = []
for process in root.children(recursive=True):
    try:
        cmd = " ".join(process.cmdline()).lower().replace("\\", "/")
        if "desktop-mcp/remote-overlay.py" in cmd:
            overlays.append(process.pid)
    except (psutil.NoSuchProcess, psutil.AccessDenied):
        continue
if len(overlays) != 1:
    raise SystemExit("OVERLAY_NOT_UNIQUE_IN_TEST_PROCESS_TREE")

target_pid = overlays[0]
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
    if pid.value == target_pid:
        found.append(panel)
    else:
        other_panels.append(panel)
    return True

callback = ENUMPROC(scan)
user32.EnumWindows(callback, 0)
if len(found) != 1:
    raise SystemExit("STOP_PANEL_NOT_UNIQUE")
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
