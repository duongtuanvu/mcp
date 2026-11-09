---
name: browser
description: Automate browser via MCP V2 browser tools/CDP. Default to disposable profiles; personal Chrome only with explicit user consent and valid CDP consent flow.
---

# LinSuMi skill: browser

## When to use
- Navigation, form fill, scraping (allowed sites), testing web apps, screenshots for verification.
- Use MCP V2 `browser__*` tools — do not reimplement desktop automation outside MCP.

## Profile policy
- **Default:** ephemeral / disposable browser profile (no saved passwords from user daily browser).
- **Personal Chrome profile:** allowed **only when** the user explicitly requests it **and** MCP/CDP consent UI has been accepted on that PC. Never bypass consent prompts or copy profile paths from docs/examples without user approval.
- Do not exfiltrate cookies, storage, or credentials into logs or cloud job payloads.

## Workflow
1. Confirm target URLs, read-only vs interactive, and profile mode (disposable vs personal).
2. `browser__Tabs` / open / focus; `browser__Observe` snapshot before clicks.
3. Prefer accessibility snapshot over blind coordinates; use CDP only when dedicated tools insufficient.
4. Stop on login walls, CAPTCHA, or passkey — ask user to take over.
5. Verify outcome via URL/title/DOM snapshot; attach redacted evidence paths in workspace when needed.

## Tool selection
- MCP V2 browser namespace for all actions.
- File/Terminal only for saving artifacts (HTML, HAR exports) under workspace.

## User confirmation
Ask before: personal profile attach, submitting payments, posting content, or downloading executables.

## Errors and limits
- Iframes may be invisible to snapshot tools.
- CDP attachment requires live consent; if denied, report `MISSING` consent — do not retry aggressively.

## References
- Capability `mcp.desktop_browser` (optional; GUI session required)
- Doctor: `capability-doctor.mjs --check --json`
