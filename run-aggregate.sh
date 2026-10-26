#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NODE="$ROOT/runtime/node/bin/node"
if [[ ! -x "$NODE" ]]; then NODE="$(command -v node)"; fi
exec "$NODE" "$ROOT/mcp-gateway/bridge.mjs" --client=chatgpt
