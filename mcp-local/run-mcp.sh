#!/usr/bin/env bash
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$HERE"
if [[ -x "$HERE/../runtime/node/bin/node" ]]; then
  NODE="$HERE/../runtime/node/bin/node"
else
  NODE="$(command -v node)"
fi
exec "$NODE" --import tsx src/index.ts
