"""Read-only diagnostic for a window's Windows virtual desktop membership."""
import json
import sys
import ctypes

from windows_mcp.tools._window_identity import window_info
from windows_mcp.vdm.core import get_current_desktop, get_window_desktop_id, is_window_on_current_desktop


def inspect(hwnd):
    info = window_info(hwnd)
    if not info:
        return {"hwnd": hwnd, "exists": False}
    cloak = ctypes.c_int(0)
    status = ctypes.windll.dwmapi.DwmGetWindowAttribute(
        hwnd, 14, ctypes.byref(cloak), ctypes.sizeof(cloak)
    )
    return {
        "hwnd": hwnd,
        "pid": info["pid"],
        "process": info["process"],
        "title": info["title"],
        "visible": info["visible"],
        "minimized": info["minimized"],
        "cloaked": bool(cloak.value) if status == 0 else None,
        "onCurrentDesktop": is_window_on_current_desktop(hwnd),
        "desktopId": get_window_desktop_id(hwnd),
    }


print(json.dumps({
    "currentDesktop": get_current_desktop(),
    "windows": [inspect(int(arg)) for arg in sys.argv[1:]],
}, ensure_ascii=False, default=str))
