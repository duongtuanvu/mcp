# LinSuMi V4 — React frontend

## Runtime

V4 Chat, Login, device selection, Settings, 2FA, conversation history, job timeline, Logs,
WebSocket viewer and theme state now run through **React 19 hooks/components** instead of the
previous imperative `public/ui-v4-live.mjs` controller.

- `src/main.tsx` — React entry (mounts `MonitorView`).
- `src/useMonitorApp.jsx` — authenticated API, forms, D1 chat state, idempotent job submission,
  recovery, WS reconnect, presence, logs, device selection, 2FA and session lifecycle.
- `src/ReactViews.jsx` — React-rendered dynamic views: tabs, messages, AI progress, logs,
  devices, saved history and mobile navigation. Text from users/agents is rendered as
  React text, **not inserted as HTML**.
- `src/useMobileViewport.ts` — iOS keyboard visual viewport control.
- `../public/ui-v4-speech.mjs` — reusable Web Speech adapter, bound from React lifecycle.
- `shell.html` — **static visual skeleton retained** during the final JSX markup cleanup.
  This is turned into React elements; it does not execute scripts.
- `../public/ui-v4-live.mjs` — legacy controller **not imported or executed**, retained
  temporarily in the repository for diagnosing migration regressions only.

The backend Cloudflare Worker, D1 schema, signed WebSocket PC Agent, Codex SDK runtime,
OAuth credentials and approval policy are **unchanged**. The default Worker still serves
the built React assets from `cloud-monitor/public/`.

## Build and tests

```bash
cd cloud-monitor
npm ci --ignore-scripts --no-audit --no-fund
npm run test:frontend
```

The frontend test builds React and verifies its entrypoints and security-critical route
contracts. GitHub Actions runs an iPhone SE 375 × 667 Chromium smoke test of login,
voice dictation, WS job result, reconnection, conversation reload, mobile navigation,
token logs, theme, devices, 2FA setup/disable and logout against a **local mock backend**.
Those mocks do **not** prove production Cloudflare or hardware microphone behavior.

Wrangler configurations run `npm ci` and build React before publishing assets.
Do **not** deploy to Cloudflare product until browser tests pass and account/session flows
have been validated against staging. The `v4-backup` branch preserves the entire repository snapshot prior to
release-cleanup. The old imperative UI controller is retained as development
compatibility source but is not used as the React application entrypoint.

## Pending cleanup

The remaining `shell.html` static design template and obsolete `ui-v4-live.mjs` file
can be removed in a separate, reviewed cleanup after staging parity. This is a
maintainability-only task; no legacy controller executes in the new React build.

## One-tap 2FA enrollment modal

Authenticated users click **Bật 2FA** to open a QR modal with a
"Không quét được? Nhập khóa thủ công" disclosure, same-device Authenticator
link, and six-digit confirmation input/button. Successful verification
unmounts the dialog, leaving eight one-time backup codes in Settings.

Removing password reauthentication at /api/2fa/start trades some session
takeover resistance for easier setup. Valid session, Origin, rate limit,
10-minute pending secret, TOTP proof and other-session revocation remain.
Consider step-up authorization before broader remote-control deployment.

## Real Chat attachments

The V4 composer accepts **five files per message**, at most **8 MiB each**,
**20 MiB total**. Types: PNG/JPEG/WEBP/GIF, PDF, TXT, Markdown, CSV, JSON,
XLSX, DOCX and PPTX. Each tab holds its own in-memory File objects, filename
chips (ellipsis), image object-URL thumbnails and X/remove controls.

Upload is not a mock: after Send, the React app transmits each file as a
binary authenticated `POST /api/ai/uploads`, then dispatches the normal
idempotent job with `attachmentIds`. Failed uploads do NOT dispatch Codex;
a failed definite job creation restores the typed prompt and keeps file chips.
Uncertain job submissions use the existing receipt recovery instead of
repeating a potentially destructive remote action.

On the PC, the signed agent downloads each owned attachment into
`<conversation workspace>/attachments/<job UUID>/` with UUID-prefixed names,
checks exact byte length/SHA-256, and adds the verified paths to the Codex
prompt. File contents are untrusted data; Codex should not run embedded code,
scripts, macros or other attached instructions solely because they appear in a
file.

**Deployment prerequisites:** An R2 private bucket bound to `AI_UPLOADS` and
the D1 migration `migration-ai-uploads.sql` are mandatory for real uploads.
See `cloud-monitor/README.md`. Do not deploy a config with a missing bucket.
Uploads are not stored in browser localStorage or sessionStorage; they are
kept in memory until submission. The server retains abandoned uploads for
one hour and files attached to a job for seven days, then daily cleanup
removes them from R2.

Note: the 1-hour/7-day cleanup applies to **Cloudflare R2 copies** only.
Verified files in the PC's local conversation workspace follow its existing
workspace retention policy and are **not** deleted automatically by the R2
cleanup. Never promise users that all local copies disappear after 7 days.
