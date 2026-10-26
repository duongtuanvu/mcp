# Desktop Control (Windows only)

Managed by `setup.cmd` through `installer/desktop.mjs`. The installer installs
Astral uv into `runtime/uv` (when missing), obtains managed Python 3.13, and
installs the pinned CursorTouch `windows-mcp` Python package into `desktop-mcp/.uv-tools`
with an executable in `desktop-mcp/bin/windows-mcp.exe`.

The aggregator loads `desktop-mcp/settings.json` and starts `provider.py` with
the installed tool Python and `serve` through stdio. This applies the local
window-focus and Excel fixes. The same Python runs the overlay with Tkinter.
A separate tunnel or a separate Windows scheduled task is
**not** needed. Tools are exposed as `desktop__<upstream name>` to avoid conflicts.

Requires interactive, unlocked Windows desktop. Windows-MCP does not support
native Linux desktops; the local source/DB/Git/Terminal MCP still runs on Linux.

Security: desktop tools can click, type and open applications as the Windows user.
They are not sandboxed. Review proposed actions and protect sensitive applications.

Project: https://github.com/CursorTouch/Windows-MCP
