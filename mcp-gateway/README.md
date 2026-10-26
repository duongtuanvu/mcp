# Provider-agnostic, multi-client Gateway

Gateway is local HTTP + MCP sessions + stdio bridge. No npm dependencies for Gateway itself. The only upstream process is the existing `mcp-aggregator/server.mjs`, kept alive and shared among clients. Child MCP tools are authoritative.

Security: bound to 127.0.0.1 only, bearer auth, secrets directory, optional per-client tokens, origin and host checks, audit metadata. Desktop is exclusively leased to one MCP session; tool calls are serialized, not whole UI workflows (lease is the workflow guard). Mutations recognized by name are queued; this is not a sandbox or transaction coordinator.

Client setup: `node mcp-gateway/cli.mjs init`, `node mcp-gateway/cli.mjs start`, `node mcp-gateway/bridge.mjs --client=<name>`. OpenAI tunnel profile runs `run-aggregate.cmd` / `.sh` which now launch the stdio bridge to this persistent gateway.

The stdio bridge appends request timing metadata to `logs/bridge-timing.jsonl` (method, tool name, queue/local HTTP/total milliseconds, response byte count, status). It records no tool arguments or response bodies. The log cannot measure time spent in the upstream tunnel or the model before a command reaches the bridge.
The gateway audit log also records `durationMs` for each tool call. This works
with already-running tunnel clients because the gateway is a separate process.

A separate HTTP MCP client may use `http://127.0.0.1:31876/mcp` with a generated Bearer token; for remote access terminate TLS and enforce user authorization in a trusted reverse proxy. GET SSE is not offered.

## Optional OAuth for remote Claude connectors

OAuth is **disabled by default**. In a trusted local terminal only, run:

```cmd
cd /d D:\mcp
node mcp-gateway\cli.mjs oauth:setup
node mcp-gateway\cli.mjs oauth:status
```

Save the printed one-time administrator passphrase securely, and restart the Gateway at a convenient time. Existing static Bearer tokens remain valid and are not converted. To revoke OAuth credentials and re-issue the administrator passphrase, run `node mcp-gateway\cli.mjs oauth:rotate`, restart the Gateway, and reconnect Claude.

For Claude Custom Connector, use public URL `https://mcp.linhsumi.io.vn/mcp`, **Sign in now** and **Register automatically** (Dynamic Client Registration / DCR). Do not use Claude's published identity (CIMD is not advertised). The browser opens the Gateway's consent page; verify the client name and exact callback URL and enter the administrator passphrase there, not in Claude chat. The default Claude callback URL is `https://claude.ai/api/mcp/auth_callback`.

Endpoints (only when opt-in OAuth is enabled and a public hostname is configured):
- `/.well-known/oauth-protected-resource/mcp` and `/.well-known/oauth-protected-resource` (RFC9728)
- `/.well-known/oauth-authorization-server` (RFC8414)
- `POST /oauth/register` (DCR for public clients)
- `GET/POST /oauth/authorize` (user consent and passphrase)
- `POST /oauth/token` (PKCE S256 authorization-code exchange and rotating refresh tokens)

Security: OAuth requires exact `resource` audience on authorization and token requests, checks JWT issuer/audience on every MCP request, and displays explicit consent for full `mcp:tools` scope (including potentially destructive tools). Tokens are not passed through to upstream providers. Access JWT expires in 1 hour; hashed refresh tokens expire in 30 days, are persisted and rotated. Registration is public but cannot authorize access without interactive approval. A failed admin passphrase is throttled. There is **no per-tool permission separation** in this version. Back up `mcp-gateway/secrets` securely but never commit OAuth configuration or credentials to Git. Gateway remains bound to `127.0.0.1`.

See the root [README](../README.md), section "OAuth cho Claude Web/Mobile" for user-facing steps and troubleshooting.
