"""Compatibility shim for published Windows-MCP snapshot window metadata.

The published DesktopState.active_window_to_string() renders a table with a
Handle column, but LinSuMi's observed-action guard requires explicit PID/HWND.
Do not fabricate IDs: verify the actual Win32 foreground HWND and its owning
process every time a snapshot is rendered.
"""

import psutil
import time
import win32gui
import win32process


def install():
    from windows_mcp.desktop.views import DesktopState

    original = DesktopState.active_window_to_string

    def active_window_with_identity(self):
        window = self.active_window
        if window is None:
            # If UI Automation misses the window, query Win32 foreground identity.
            # Never synthesize an identity when Win32 does not validate it.
            try:
                hwnd = 0
                # Win32 can briefly report NULL during a focus transition.
                # Retry a few times; never invent PID/HWND values.
                for attempt in range(4):
                    hwnd = int(win32gui.GetForegroundWindow() or 0)
                    if hwnd > 0 and win32gui.IsWindow(hwnd) and win32gui.IsWindowVisible(hwnd):
                        break
                    if attempt < 3:
                        time.sleep(0.05)
                if hwnd > 0 and win32gui.IsWindow(hwnd) and win32gui.IsWindowVisible(hwnd):
                    _, pid = win32process.GetWindowThreadProcessId(hwnd)
                    pid = int(pid)
                    if pid > 0:
                        process_name = psutil.Process(pid).name()
                        if process_name:
                            return (
                                f"Name: {win32gui.GetWindowText(hwnd)}\n"
                                f"Process: {process_name}\n"
                                f"PID: {pid}\n"
                                f"HWND: {hwnd}\n"
                                f"Foreground: true\n"
                                + original(self)
                            )
            except (OSError, ValueError, TypeError, psutil.Error):
                pass
            return original(self)
        try:
            hwnd = int(window.handle)
            if hwnd <= 0 or not win32gui.IsWindow(hwnd):
                return "No active window found (invalid HWND)"
            actual_hwnd = int(win32gui.GetForegroundWindow() or 0)
            if actual_hwnd != hwnd:
                for _ in range(3):
                    time.sleep(0.05)
                    actual_hwnd = int(win32gui.GetForegroundWindow() or 0)
                    if actual_hwnd == hwnd:
                        break
            if actual_hwnd != hwnd:
                return "No active window found (foreground changed)"
            _, pid = win32process.GetWindowThreadProcessId(hwnd)
            pid = int(pid)
            if pid <= 0 or pid != int(window.process_id):
                return "No active window found (PID mismatch)"
            process_name = psutil.Process(pid).name()
            if not process_name:
                return "No active window found (process unavailable)"
            return (
                f"Name: {window.name}\n"
                f"Process: {process_name}\n"
                f"PID: {pid}\n"
                f"HWND: {hwnd}\n"
                f"Foreground: true\n"
                + original(self)
            )
        except (OSError, ValueError, TypeError, psutil.Error):
            return "No active window found (identity unavailable)"

    DesktopState.active_window_to_string = active_window_with_identity
