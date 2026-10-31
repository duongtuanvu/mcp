# LinSuMi V4 — React migration

This is a compatibility-preserving first migration phase:
- React 19 + TypeScript + Vite renders the existing V4 screens from a source-controlled static template.
- The floating mobile menu is a real React stateful component.
- Login, 2FA, Chat, Logs, Settings, Voice to Text and WebSocket still use `public/ui-v4-live.mjs` as a temporary controller, bound after the React tree mounts.
- Backend (Cloudflare Worker, D1), PC Agent, Codex and Approval configuration are untouched.
- `v4-backup` keeps the complete vanilla HTML/JS version.

Build before deployment:

```bash
cd cloud-monitor
npm ci --ignore-scripts --no-audit --no-fund
npm run test:frontend
```

Vite outputs `public/index.html` and `public/react-assets/`, preserving other existing `public` files.
Then deploy the Cloudflare Worker with its existing Wrangler configuration.
This commit does NOT claim a complete rewrite of the legacy imperative controller: migrate those
behaviors to React hooks/components with regression coverage before removing it.

The React mobile keyboard viewport stabilizer is in `frontend/src/useMobileViewport.ts`. The previous `public/ui-v4-mobile-input.js` remains for the archived vanilla UI but is no longer loaded by React.
Wrangler automatically runs the pinned React build before deploying assets; launch it from `cloud-monitor/`.
