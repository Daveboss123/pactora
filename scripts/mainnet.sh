#!/usr/bin/env bash
# Publish the Pactora realm to Gno.land mainnet (gnoland-1).
#
# Mainnet is permanent and locks a storage deposit, so broadcasting needs the
# explicit PACTORA_MAINNET_CONFIRM=deploy guard. The key is the same
# non-customer release wallet that deployed the Onyx realm; this script never
# accepts a mnemonic and never prints key material.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
base="${PACTORA_TOOLS_DIR:-$HOME/.local/share/pactora}"
home="$base/onyx-release/gnokey"
export PATH="$base/bin:$PATH"
rpc="${MAINNET_RPC:-https://rpc.gno.land:443}"
chain="${MAINNET_CHAIN_ID:-gnoland-1}"
min="${MAINNET_MIN_BALANCE:-5000000}"
gas="${MAINNET_GAS:-300000000}"
fee="${MAINNET_FEE:-500000ugnot}"
deposit="${MAINNET_MAX_DEPOSIT:-4000000ugnot}"

buyer=$(gnokey list -home "$home" 2>/dev/null | awk '$2 == "buyer" {for (i = 1; i <= NF; i++) if ($i == "addr:") print $(i+1)}')
[[ "$buyer" =~ ^g1[0-9a-z]{38}$ ]] || { echo 'The release wallet is missing; run scripts/onyx.sh init first.' >&2; exit 2; }
realm="gno.land/r/$buyer/pactora"

balance() {
  gnokey query "bank/balances/$buyer" -remote "$rpc" 2>/dev/null \
    | sed -n 's/^data: "\(.*\)"$/\1/p' \
    | sed -n 's/.*\([0-9][0-9]*\)ugnot.*/\1/p'
}

case "${1:-}" in
  addresses)
    printf 'MAINNET_DEPLOYER=%s\nMAINNET_REALM=%s\nMAINNET_RPC=%s\nMAINNET_CHAIN_ID=%s\n' \
      "$buyer" "$realm" "$rpc" "$chain" ;;
  balance)
    have=$(balance); have=${have:-0}
    printf '%s holds %s ugnot on %s (%s)\n' "$buyer" "$have" "$chain" "$realm"
    (( have >= min )) || printf 'below the %s ugnot deployment floor\n' "$min" ;;
  simulate-deploy|deploy)
    mkdir -p "$base/mainnet-release"
    pkg=$(mktemp -d "$base/mainnet-release/pactora-package.XXXXXXXX")
    trap 'rm -rf "$pkg"' EXIT
    cp "$here/../contracts/gno/realm/pactora.gno" "$pkg/"
    printf 'module = "%s"\ngno = "0.9"\n' "$realm" > "$pkg/gnomod.toml"
    mode=only
    if [[ $1 == deploy ]]; then
      mode=test
      [[ ${PACTORA_MAINNET_CONFIRM:-} == deploy ]] || {
        echo 'Refusing to broadcast: set PACTORA_MAINNET_CONFIRM=deploy to publish permanently.' >&2
        exit 2
      }
      have=$(balance); have=${have:-0}
      (( have >= min )) || {
        echo "Refusing to broadcast: $buyer holds ${have}ugnot on $chain, below the ${min}ugnot floor." >&2
        echo 'The deploy needs gas plus a storage deposit, and mainnet has no faucet.' >&2
        exit 2
      }
    fi
    # Namespace is the deployer address, so only this key can publish here.
    # The deposit is capped: a transaction that needs more is refused by chain.
    gnokey maketx addpkg -home "$home" -insecure-password-stdin -remote "$rpc" -chainid "$chain" \
      -pkgpath "$realm" -pkgdir "$pkg" -simulate "$mode" \
      -gas-wanted "$gas" -gas-fee "$fee" -max-deposit "$deposit" buyer < "$home/local-keybase-password" ;;
  verify)
    gnokey query "vm/qrender" -data "$realm:" -remote "$rpc" ;;
  *)
    echo 'Usage: scripts/mainnet.sh {addresses|balance|simulate-deploy|deploy|verify}' >&2
    echo 'Deploying needs PACTORA_MAINNET_CONFIRM=deploy and funded GNOT.' >&2
    exit 2 ;;
esac
