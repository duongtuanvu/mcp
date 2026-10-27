# LinSuMi V2 — Portable release (2026-10-26)

## Install on a separate Windows PC

1. Extract `MCP-All-in-One-V2-Portable.zip` to a permanent folder, e.g. `C:\MCP-All-in-One-V2`.
2. Run `setup.cmd` as the signed-in user; approve Windows UAC if requested.
3. Setup downloads Node.js/npm, the Windows-MCP Python runtime and supporting tools if missing. Internet is required.
4. Setup creates a Monitor account, signs in automatically and opens the cloud dashboard. Set your new username/password, then use the per-device MCP URL/token. The local Control Center remains available for OAuth configuration.

See `README-V2.md` for Cloudflare registration, repair/retry and service requirements.

## V2 features verified on test PC

- Core MCP runs as a Windows service; Desktop/Browser run under the interactive user session.
- Device auto-registration and per-device Cloudflare Tunnel.
- Personal Chrome CDP reuse for sequential browser tab actions.
- When a user requests browser navigation and Chrome prompts for remote-debugging consent, the GUI Agent identifies the genuine native Chrome prompt before invoking Allow.
- After CDP attachment, the GUI Agent dismisses the specific `Chrome is being controlled by automated test software` notification via its Close control; it never uses `Turn off in settings`.
- Desktop foreground PID/HWND compatibility for the published Windows-MCP runtime.
- No fallback into a different Chrome profile on failed personal CDP consent.

## Clean portable package

This ZIP intentionally excludes runtime identity, credentials, database passwords, tokens, logs,
browser profiles, locally installed binaries, `node_modules`, Python environments, and development tests.
It is **not an offline installer**. Do not share machine-specific `runtime`, `logs` or `extensions/secrets` folders.

Version note: this is the LinSuMi V2 portable distribution built from the V2 source; it does not modify
any existing V1 installation.

## Integrated Monitor

Automatic account enrollment and one-use sign-in link; required initial username/password change keeps the session signed in. Dashboard shows masked/revealable MCP token, live screen and friendly action steps. Screen capture starts with Play on Home and stops with Pause; no floating PC widget is launched; images stay in RAM without history. Credentials use user-bound Windows DPAPI locally and token encryption in the dedicated Monitor backend. Original MCP and running R3 were not upgraded. Full clean-PC installer/reboot acceptance remains pending.
