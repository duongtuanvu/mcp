# Codex development copy

This directory is a source snapshot of `D:\mcp` for development. The installed
copy remains untouched. Runtime credentials, database aliases, logs, and cached
dependencies were intentionally excluded.

## Run over stdio

Codex is registered with the server name `mcp_dev` and launches
`node mcp-aggregator/server.mjs` from this copy. On Windows, `dev-stdio.cmd`
is also available for other stdio clients. This connects to the development
aggregator without using the installed HTTP gateway or port 31876.

Install local dependencies first with `npm ci --ignore-scripts` in `mcp-local`.
Install browser dependencies with `npm ci --ignore-scripts` in `mcp-aggregator`.
The aggregator reads `desktop-mcp/settings.json` at startup. That file is
gitignored because it contains machine-specific paths. The installed
CursorTouch package can be launched through its Python environment using the
development window policy, without modifying `D:\mcp`:

```json
{
  "enabled": true,
  "executable": "<installed Windows-MCP Python executable>",
  "launchArgs": ["<absolute path to this copy>/desktop-mcp/dev-provider.py", "serve"],
  "environment": {"ANONYMIZED_TELEMETRY": "false"},
  "traceTimings": true
}
```

`dev-provider.py` patches the provider's shared window lookup at launch. DWM
cloaked windows are excluded from ordinary window lists, and an explicit
switch to a cloaked HWND returns an actionable error. This avoids repeated
foreground attempts on Windows UWP placeholder windows. For Excel's `XLMAIN`
window, it also visits ribbon controls before the `XLDESK` worksheet grid.
The bounded UI tree then includes actionable ribbon buttons instead of spending
all 500 elements on cells. Excel's NetUI color gallery exposes invokable UIA
list items but ignores injected mouse clicks on swatches in this environment.
The dev provider invokes the exact list item under a single left click in that
gallery and leaves other clicks on the ordinary mouse path. The development
aggregator starts its own provider process; the installed package remains
read-only. If the provider's private Python module layout changes, update the
overlay and rerun its regression tests.

`WaitFor` checks UI Automation first. When UIA omits text or a button (as with
some Tkinter apps), it captures only the foreground window and runs the local
Windows OCR engine. `text_exists` succeeds on a matching OCR line. For
`element_enabled`, the matching text must have sufficient image contrast in
two consecutive observations. This is a visual estimate; confirm the target
in the Snapshot returned by `desktop__WaitFor` before clicking. The temporary screenshot is
deleted after OCR, and OCR requires a Windows language pack with OCR support.
For `active_window`, `WaitFor` checks the Windows foreground HWND if UIA omits
the desktop shell window.

## Remote browser

`browser__Open` launches a visible Chrome with its own persistent profile under
`mcp-aggregator/browser-profile/`. The profile is gitignored and separate from
the user's normal Chrome profile. `browser__Tabs` lists exact tab IDs;
`browser__Focus` selects one tab; `browser__Observe` returns the URL, title,
accessibility snapshot and a one-use observation ID. `browser__Act` uses that ID
to click, fill or press an element by exact role and accessible name, or close
the observed tab. It checks
that the tab has not navigated and relies on Playwright's visibility and
actionability checks. Set `includeScreenshot: true` on `browser__Observe` or
`browser__Act` to return a viewport PNG in the same response. Browser and desktop operations share one
aggregator queue, so focus changes do not race through this MCP server.

Use a new Codex session after installing this version so the new browser tools
appear in the MCP tool list. Set `MCP_BROWSER_CHANNEL=msedge` on the aggregator
process to use Microsoft Edge instead of Chrome.

## Visible remote-control frame

The first CursorTouch desktop or browser operation in a workflow starts a
separate Windows overlay process. It draws a blue frame around the PC screen,
a click-through ring at the real mouse pointer, and a Stop button in the
upper-right corner. The overlay does not take foreground focus, so the existing
PID/HWND guard still targets the app under control. Call `remote__Finish` after
the final desktop or browser operation to hide the overlay and Stop button. It
also hides after 60 seconds without remote activity. A later remote operation
shows them again. Read-only `desktop__Health`, `remote__Status`, and
`browser__Tabs` do not start the overlay.
Browser actions briefly mark the exact target inside the page because Playwright
does not always move the physical Windows pointer.

Stop cancels the current CursorTouch control, aborts the desktop worker, closes
the dedicated remote browser, and rejects calls already queued for that control.
A later `desktop__Observe` or `browser__Open` automatically starts a new control
and shows the overlay again. An action already delivered to an application might
have completed; observe state before acting again. The Stop button cannot cancel
the entire Codex chat turn. `remote__Finish` only hides the overlay; it does not
cancel or block future actions. The overlay
uses the configured desktop Python executable; set `MCP_OVERLAY_PYTHON` to an
interactive Windows Python with Tk support if the desktop provider is disabled.

## Desktop control loop

`desktop__Observe` returns a Snapshot and a one-use observation ID tied to the
foreground PID/HWND and provider generation. `desktop__Act` consumes that ID,
checks the foreground again, performs one App, Click, Type, Shortcut, Move or Scroll,
then returns fresh desktop state. The response includes the foreground before
the action, the foreground after it, and whether the window changed. Excel
dialogs legitimately change HWND after a click; the provider's raw
`expectedTargetMatched` field compares the post-click window to the old HWND.
When `desktop__WaitFor` succeeds, the aggregator also takes a fresh Snapshot
and returns a one-use observation ID. Pass that ID to `desktop__Act` after
checking the returned Snapshot; an extra `desktop__Observe` call is unnecessary.
`desktop__Observe` and `desktop__Act` include screenshots by default; set
`use_vision: false` or `includeScreenshot: false` for text-only responses.
The action still
uses the same one-use observation and foreground checks.
The control loop rejects stale observations and does not
replay an uncertain action after a worker timeout or restart. Click also uses
the provider's PID/HWND guard. Call `desktop__Health` to inspect recent queue
and worker timings without recording screenshots or action arguments. With
`traceTimings` enabled, the aggregator also appends metadata to
`logs/desktop-timing.jsonl` with server receive and completion timestamps.
Compare those timestamps with the caller's start/end times when a call is slow
to separate delays outside the aggregator from worker time. The log contains
no action arguments, screenshots, or UI text. Raw desktop actions are unavailable
through this MCP endpoint; control uses `desktop__Observe` and `desktop__Act`.
The stdio bridge writes `logs/bridge-timing.jsonl` for initialize, tools/list,
and tools/call. It records the client, tool name, bridge queue time, local HTTP
time, response byte count, and total bridge time; it does not record arguments
or image contents. Compare this with `desktop-timing.jsonl` to separate local
worker time from bridge/gateway time. Time before the bridge receives a request
is outside both logs.

This guard is a pre-action check, not an atomic OS lock on the foreground.
Keep the desktop session unlocked and avoid competing keyboard/mouse input
during a controlled action.

The development copy has no `mcp-local/databases.json`, so database tools list
no connections until separate test aliases are configured. It does not import
production database credentials.

## Checks

From this directory:

```powershell
node mcp-aggregator/smoke.mjs
node --test mcp-aggregator/test/*.test.mjs
& "<installed Windows-MCP Python executable>" -m unittest -v test_dev_window_policy.py
& "<installed Windows-MCP Python executable>" -m unittest -v test_dev_excel_gallery_click.py
& "<installed Windows-MCP Python executable>" -m unittest -v test_dev_visual_wait.py
node --test mcp-gateway/test/*.test.mjs
node --test installer/test/*.test.mjs
npm --prefix mcp-local run typecheck
npm --prefix mcp-local test
```

For a manual interactive test, run
`node mcp-aggregator/live-desktop-benchmark.mjs` on the user's unlocked
desktop. It opens a scratch Notepad, verifies stale foreground rejection,
types through both `desktop__Act` and the raw Type tool, then discards the
scratch document. Close any leftover scratch Notepad if the desktop locks or
the script stops midway.

Restart Codex after changing its MCP configuration. The current Codex session
may not discover a newly added stdio server until a new session starts.
