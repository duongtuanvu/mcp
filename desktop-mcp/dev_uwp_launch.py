"""Verify the foreground frame when a launched Settings app is UWP hosted."""

from windows_mcp.tools import app as app_tools

from dev_window_policy import is_cloaked


def install() -> None:
    original = app_tools._resolve_launched
    if getattr(original, "_dev_uwp_launch", False) is True:
        return

    def resolve_launched(name, launch_pid, previous_hwnds):
        try:
            return original(name, launch_pid, previous_hwnds)
        except ValueError:
            if not isinstance(name, str) or name.casefold().strip() != "settings":
                raise
            current = app_tools.foreground_info()
            if (current and current.get("process", "").casefold() == "applicationframehost.exe"
                    and current.get("title", "").casefold() == "settings"
                    and current.get("visible") and not current.get("minimized")
                    and not is_cloaked(current["hwnd"])):
                return current
            raise

    resolve_launched._dev_uwp_launch = True
    app_tools._resolve_launched = resolve_launched
