#!/usr/bin/env bash
# Local dev only. For manual use run this from anywhere in Bash (WSL on Windows).
set -euo pipefail
base="${PACTORA_TOOLS_DIR:-$HOME/.local/share/pactora}"
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
export PATH="$base/bin:$PATH"
cd "$here/../contracts/gno/realm"
exec gnodev local -unsafe-api=false -no-watch -no-web -node-rpc-listener "127.0.0.1:${PACTORA_GNO_PORT:-26657}" "$@" .
