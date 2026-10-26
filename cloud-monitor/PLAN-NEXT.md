# Cloud Monitor — next work

Updated 2026-10-26. Current verified baseline is [LIVE-STATUS.md](LIVE-STATUS.md). Account flows, signed live client/session lifecycle, filters, automatic refresh, unit/Gateway/browser/local Wrangler and REAL remote staging E2E have passed. Dedicated staging is deployed, not production.

1. Install latest 125-file ZIP on a disposable Windows V2 clone; verify interactive consent ON/OFF and LocalService permissions. No V1/R3 changes.
2. Validate real phone usage and a deliberate real-device enrollment plan; the staging registry currently has only isolated test trust, not production provisioning records.
3. Review production authorization, password/recovery handling, rate-limit housekeeping and retention schedule; production deploy requires explicit release approval.
4. Screenshots are not implemented and need a separate explicit on-PC consent/indicator design.

Multi-PC Router is deferred. Test-runner is cancelled; do not recreate it. Never stop/restart V1/R3 or change existing services, ports or tunnels.
