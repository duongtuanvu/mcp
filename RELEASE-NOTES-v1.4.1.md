# MCP All-in-One v1.4.1 — Windows Aggregator startup hotfix

## What changed
- Replaced the production Aggregator → MCP Local launcher. Instead of
  `cmd.exe /d /c "run-mcp.cmd"` (which fails with escaped quotes under
  Windows `child_process.spawn`), the Aggregator starts the local child as:
  `process.execPath --import tsx src/index.ts`, using `mcp-local/` as cwd.
- This also removes an unnecessary shell wrapper on Linux. A separate
  `local-launch.mjs` module makes Windows and Linux launch resolution testable.
- Added regression tests covering Windows spaces/Unicode paths and Linux.
- No changes to the tools themselves, Postgres aliases, Gateway protocol,
  OpenAI Tunnel ID, authentication, or Desktop tools.

## Safe install and migration
1. Extract into a NEW folder. Do not overwrite a running MCP Local or tunnel.
2. Keep existing credentials and database URLs OUT of the ZIP. Back them up
   and migrate them separately only after checking the new folder.
3. Execute `setup.cmd` on a Windows console (requires Node/npm and network).
   Setup may auto-register installed AI clients; review this behavior before
   running it against an existing production environment.
4. Verify `check-mcp.cmd` lists Local and Desktop tools on Windows.
5. Test `start.cmd`, `status.cmd`, and Gateway on localhost independently.
6. Repoint one existing OpenAI Tunnel profile only in a separately approved
   cutover window; do not run two tunnel clients against the same Tunnel ID.
7. Retain the previous install as rollback until a real ChatGPT tunnel test passes.

## Verification scope
- The earlier Windows E2E run validated the same direct-Node Local launcher:
  38 MCP Local tools + 20 CursorTouch tools and real Gateway HTTP listing.
- This release also includes automated launcher/unit tests. These tests do
  **not** prove an OpenAI Tunnel end-to-end connection.
- The ZIP contains only source/scripts/docs and no tokens, secret files,
  installed dependencies or real database connection strings.
