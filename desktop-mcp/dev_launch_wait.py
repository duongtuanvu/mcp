"""Allow a launched GUI process time to create its first window."""

import time

from windows_mcp.tools import app as app_tools


_EXTRA_WAIT_SECONDS = 10.0
_POLL_SECONDS = 0.2


def install() -> None:
    original = app_tools._resolve_launched
    if getattr(original, "_dev_launch_wait", False) is True:
        return

    def resolve_launched(name, launch_pid, previous_hwnds):
        try:
            return original(name, launch_pid, previous_hwnds)
        except ValueError as error:
            if "No matching application window" not in str(error) or not launch_pid:
                raise
            last_error = error

        deadline = time.monotonic() + _EXTRA_WAIT_SECONDS
        while time.monotonic() < deadline:
            try:
                candidate = app_tools.resolve_window(
                    pid=launch_pid, previous_hwnds=previous_hwnds
                )
                if candidate["hwnd"] not in previous_hwnds:
                    return candidate
            except ValueError as error:
                last_error = error
                if "No matching application window" not in str(error):
                    raise
            time.sleep(_POLL_SECONDS)
        raise ValueError(f"Launched process {launch_pid} created no new GUI window: {last_error}")

    resolve_launched._dev_launch_wait = True
    app_tools._resolve_launched = resolve_launched
