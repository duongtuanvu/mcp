"""Compatibility shim for Windows-MCP App.resize on pywin32 builds without IsZoomed."""

import win32con
from windows_mcp.tools import app as app_tools


def is_zoomed(hwnd: int) -> bool:
    """Read the window's show state using the pywin32 API available here."""
    return app_tools.win32gui.GetWindowPlacement(hwnd)[1] == win32con.SW_SHOWMAXIMIZED


def install() -> None:
    if not hasattr(app_tools.win32gui, "IsZoomed"):
        app_tools.win32gui.IsZoomed = is_zoomed
