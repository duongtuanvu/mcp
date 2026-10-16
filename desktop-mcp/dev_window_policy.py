"""Dev-only window visibility policy layered over the installed Windows-MCP.

Windows reports some UWP HWNDs as IsWindowVisible even while DWM has cloaked
them. Those stale HWNDs cannot take foreground focus. Keep the installed
provider untouched and filter them at its shared identity boundary.
"""

import ctypes
from ctypes import wintypes

import win32con
import win32gui


_DWMWA_CLOAKED = 14
_dwmapi = ctypes.WinDLL("dwmapi")
_dwmapi.DwmGetWindowAttribute.argtypes = [
    wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD
]
_dwmapi.DwmGetWindowAttribute.restype = ctypes.c_long


def is_cloaked(hwnd: int) -> bool:
    value = wintypes.DWORD(0)
    result = _dwmapi.DwmGetWindowAttribute(
        hwnd, _DWMWA_CLOAKED, ctypes.byref(value), ctypes.sizeof(value)
    )
    return result == 0 and value.value != 0


def blocking_modal(hwnd: int) -> int | None:
    """Return an enabled owned dialog that disables this window, if present."""
    if not win32gui.IsWindow(hwnd) or win32gui.IsWindowEnabled(hwnd):
        return None
    popup = win32gui.GetWindow(hwnd, win32con.GW_ENABLEDPOPUP)
    if (popup and popup != hwnd and win32gui.IsWindow(popup)
            and win32gui.IsWindowVisible(popup) and win32gui.IsWindowEnabled(popup)):
        return int(popup)
    return None


def install() -> None:
    from windows_mcp.tools import _window_identity as identity
    from windows_mcp.tools import _snapshot_helpers as snapshot_helpers
    from windows_mcp.tools import app as app_tools

    original_window_info = identity.window_info
    original_list_windows = identity.list_windows
    original_resolve_window = identity.resolve_window
    original_focus_window = identity.focus_window

    def window_info(hwnd):
        info = original_window_info(hwnd)
        if info is not None:
            info["cloaked"] = is_cloaked(hwnd)
        return info

    def list_windows():
        return [item for item in original_list_windows() if not item.get("cloaked")]

    def resolve_window(*, name=None, pid=None, hwnd=None, previous_hwnds=None,
                       allow_title_fallback=True):
        if hwnd is not None:
            info = window_info(hwnd)
            if info and info["cloaked"]:
                raise ValueError(
                    f"HWND {hwnd} is cloaked by Windows and cannot take focus; "
                    "launch or restore the application"
                )
        return original_resolve_window(
            name=name, pid=pid, hwnd=hwnd, previous_hwnds=previous_hwnds,
            allow_title_fallback=allow_title_fallback,
        )

    def focus_window(desktop, target, *, attempts=4):
        latest = window_info(target["hwnd"])
        if latest and latest["cloaked"]:
            raise ValueError(
                f"HWND {target['hwnd']} became cloaked and cannot take focus"
            )
        modal = blocking_modal(target["hwnd"])
        if modal is not None:
            raise ValueError(
                f"HWND {target['hwnd']} is blocked by modal HWND {modal}; "
                "focus the dialog or close it first"
            )
        focused = original_focus_window(desktop, target, attempts=attempts)
        if focused:
            return focused
        current = identity.foreground_info()
        if (current and current.get("process", "").casefold() == "applicationframehost.exe"
                and current.get("title", "").casefold() == "settings"):
            # This UWP frame can retain foreground eligibility after SetForegroundWindow.
            # A single Alt key releases it; then retry the idempotent focus operation.
            desktop.shortcut("alt")
            return original_focus_window(desktop, target, attempts=attempts)
        return None

    identity.window_info = window_info
    identity.list_windows = list_windows
    identity.resolve_window = resolve_window
    identity.focus_window = focus_window
    app_tools.list_windows = list_windows
    app_tools.resolve_window = resolve_window
    app_tools.focus_window = focus_window
    snapshot_helpers.list_windows = list_windows
