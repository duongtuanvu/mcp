"""Start Windows-MCP with local desktop fixes when their upstream hooks exist.

Clean installs may use a published Windows-MCP release that does not expose
the private window-identity modules used by our optional UIA patches.
In that case, use the upstream provider unchanged rather than failing Setup.
"""
import importlib.util
import sys

def _has_dev_hooks():
    try:
        return (importlib.util.find_spec("windows_mcp.tools._window_identity") is not None
                and importlib.util.find_spec("windows_mcp.tools._snapshot_helpers") is not None
                and importlib.util.find_spec("windows_mcp.tree.cache_utils") is not None)
    except (ModuleNotFoundError, AttributeError):
        return False

if _has_dev_hooks():
    from dev_window_policy import install as install_window_policy
    from dev_excel_tree import install as install_excel_tree
    from dev_excel_gallery_click import install as install_excel_gallery_click
    from dev_app_resize import install as install_app_resize
    from dev_uwp_launch import install as install_uwp_launch
    from dev_launch_wait import install as install_launch_wait
    from dev_visual_wait import install as install_visual_wait

    install_window_policy()
    install_excel_tree()
    install_excel_gallery_click()
    install_app_resize()
    install_uwp_launch()
    install_launch_wait()
    install_visual_wait()
else:
    print("[DESKTOP] Private Windows-MCP UIA hooks absent; running the published provider without optional local patches.", file=sys.stderr)

# Preserve a verified Win32 foreground PID/HWND even when published UIA returns None.
from dev_snapshot_identity import install as install_snapshot_identity
install_snapshot_identity()

from windows_mcp.__main__ import main  # noqa: E402

if __name__ == "__main__":
    main()
