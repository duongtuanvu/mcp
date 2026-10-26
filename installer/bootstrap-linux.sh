#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NODE=""
usable_node() {
  local version major
  version="$("$1" --version 2>/dev/null || true)"
  major="${version#v}"; major="${major%%.*}"
  [[ "$major" =~ ^[0-9]+$ && "$major" -ge 20 ]]
}
if command -v node >/dev/null 2>&1 && usable_node "$(command -v node)"; then
  NODE="$(command -v node)"
elif [[ -x "$ROOT/runtime/node/bin/node" ]] && usable_node "$ROOT/runtime/node/bin/node"; then
  NODE="$ROOT/runtime/node/bin/node"
fi
if [[ -z "$NODE" ]]; then
  version='v24.11.1'
  case "$(uname -m)" in
    x86_64|amd64) arch=x64 ;;
    aarch64|arm64) arch=arm64 ;;
    *) echo '[ERROR] Unsupported Linux CPU architecture (needs amd64 or arm64)' >&2; exit 1 ;;
  esac
  stem="node-${version}-linux-${arch}"
  url="https://nodejs.org/dist/${version}"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo '[NODE] Installing portable Node.js (SHA-256 verified) ...'
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --retry 3 "$url/$stem.tar.xz" -o "$tmp/node.tar.xz"
    curl -fsSL --retry 3 "$url/SHASUMS256.txt" -o "$tmp/checksums"
  elif command -v wget >/dev/null 2>&1; then
    wget -q "$url/$stem.tar.xz" -O "$tmp/node.tar.xz"
    wget -q "$url/SHASUMS256.txt" -O "$tmp/checksums"
  else
    echo '[ERROR] curl or wget required to bootstrap Node.js' >&2; exit 1
  fi
  expected="$(awk -v n="$stem.tar.xz" '$2 == n {print $1}' "$tmp/checksums")"
  if [[ ! "$expected" =~ ^[a-fA-F0-9]{64}$ ]]; then echo '[ERROR] Node.js checksum missing' >&2; exit 1; fi
  if command -v sha256sum >/dev/null 2>&1; then
    actual="$(sha256sum "$tmp/node.tar.xz" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    actual="$(shasum -a 256 "$tmp/node.tar.xz" | awk '{print $1}')"
  else echo '[ERROR] sha256sum or shasum required' >&2; exit 1; fi
  if [[ "$actual" != "$expected" ]]; then echo '[ERROR] Node.js SHA-256 mismatch' >&2; exit 1; fi
  mkdir -p "$ROOT/runtime/node"
  tar -xJf "$tmp/node.tar.xz" --strip-components=1 -C "$ROOT/runtime/node"
  NODE="$ROOT/runtime/node/bin/node"
fi
if [[ "$NODE" == "$ROOT/runtime/node/bin/node" ]]; then
  export PATH="$ROOT/runtime/node/bin:$PATH"
fi
exec "$NODE" "$ROOT/installer/setup.mjs" "$@"
