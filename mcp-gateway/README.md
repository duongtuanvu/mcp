# Provider-agnostic, multi-client Gateway

Gateway is local HTTP + MCP sessions + stdio bridge. No npm dependencies for Gateway itself. The only upstream process is the existing `mcp-aggregator/server.mjs`, kept alive and shared among clients. Child MCP tools are authoritative.

Security: bound to 127.0.0.1 only, bearer auth, secrets directory, optional per-client tokens, origin and host checks, audit metadata. Desktop is exclusively leased to one MCP session; tool calls are serialized, not whole UI workflows (lease is the workflow guard). Mutations recognized by name are queued; this is not a sandbox or transaction coordinator.

Client setup: `node mcp-gateway/cli.mjs init`, `node mcp-gateway/cli.mjs start`, `node mcp-gateway/bridge.mjs --client=<name>`. OpenAI tunnel profile runs `run-aggregate.cmd` / `.sh` which now launch the stdio bridge to this persistent gateway.

The stdio bridge appends request timing metadata to `logs/bridge-timing.jsonl` (method, tool name, queue/local HTTP/total milliseconds, response byte count, status). It records no tool arguments or response bodies. The log cannot measure time spent in the upstream tunnel or the model before a command reaches the bridge.
The gateway audit log also records `durationMs` for each tool call. This works
with already-running tunnel clients because the gateway is a separate process.

A separate HTTP MCP client may use `http://127.0.0.1:31876/mcp` with a generated Bearer token; for remote access terminate TLS and enforce user authorization in a trusted reverse proxy. GET SSE is not offered.
