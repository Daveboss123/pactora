#!/usr/bin/env bash
# Dedicated, non-customer Onyx wallets. This script never accepts a mnemonic.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
base="${PACTORA_TOOLS_DIR:-$HOME/.local/share/pactora}"
home="$base/onyx-release/gnokey"
export PATH="$base/bin:$PATH"
rpc='https://rpc.onyx.testnets.gno.land:443'
chain='onyx-1'

public_key() {
  gnokey list -home "$home" | awk -v role="$1" '$2 == role {for(i=1;i<=NF;i++) if($i=="addr:") print $(i+1)}'
}
sign() {
  gnokey "$@" -home "$home" -insecure-password-stdin < "$home/local-keybase-password"
}
if [[ ${1:-} == init ]]; then
  mkdir -p "$home"
  if [[ ! -f "$home/local-keybase-password" ]]; then
    (set -o noclobber; python3 -c 'import secrets; print(secrets.token_hex(24))' > "$home/local-keybase-password")
  fi
  for name in buyer supplier; do
    if [[ -z $(public_key "$name") ]]; then
      password=$(< "$home/local-keybase-password")
      gnokey add -home "$home" -nobackup -quiet -insecure-password-stdin "$name" < <(printf '%s\n%s\n' "$password" "$password") >/dev/null 2>&1
      unset password
    fi
  done
fi

buyer=$(public_key buyer)
supplier=$(public_key supplier)
[[ "$buyer" =~ ^g1[0-9a-z]{38}$ && "$supplier" =~ ^g1[0-9a-z]{38}$ && "$buyer" != "$supplier" ]] || { echo 'Run scripts/onyx.sh init to generate isolated public test addresses.' >&2; exit 2; }
realm="gno.land/r/$buyer/pactora"

case "${1:-}" in
  init|addresses)
    printf 'PACTORA_ONYX_BUYER=%s\nPACTORA_ONYX_SUPPLIER=%s\nPACTORA_ONYX_REALM=%s\n' "$buyer" "$supplier" "$realm" ;;
  balances)
    for wallet in "$buyer" "$supplier"; do
      printf '%s\n' "$wallet"
      gnokey query "bank/balances/$wallet" -remote "$rpc"
    done ;;
  simulate-deploy|deploy)
    pkg=$(mktemp -d "$base/onyx-release/pactora-package.XXXXXXXX")
    cp "$here/../contracts/gno/realm/pactora.gno" "$pkg/"
    printf 'module = "%s"\ngno = "0.9"\n' "$realm" > "$pkg/gnomod.toml"
    mode=only; if [[ $1 == deploy ]]; then mode=test; fi
    # Onyx only. Defaults are ceilings; inspect simulation before broadcasting.
    gnokey maketx addpkg -home "$home" -insecure-password-stdin -remote "$rpc" -chainid "$chain" \
      -pkgpath "$realm" -pkgdir "$pkg" -simulate "$mode" -gas-wanted "${ONYX_DEPLOY_GAS:-200000000}" \
      -gas-fee "${ONYX_DEPLOY_FEE:-200000ugnot}" -max-deposit "${ONYX_DEPLOY_MAX_DEPOSIT:-8000000ugnot}" buyer < "$home/local-keybase-password" ;;
  call)
    [[ "${2:-}" == buyer || "${2:-}" == supplier ]] || exit 2
    python3 - "$home" "$rpc" "$chain" "$realm" "$2" "$3" <<'PY'
import base64
import json
import pathlib
import subprocess
import sys
home, rpc, chain, realm, alias, encoded = sys.argv[1:]
args = json.loads(base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4)))
assert len(args) == 9 and all(isinstance(x, str) for x in args)
cmd = ['gnokey','maketx','call','-home',home,'-remote',rpc,'-chainid',chain,'-pkgpath',realm,'-func','Apply',
       '-gas-wanted','150000000','-gas-fee','150000ugnot','-max-deposit','1000000ugnot','-simulate','test','-insecure-password-stdin']
cmd += ['-args=' + arg for arg in args] + [alias]
p = subprocess.run(cmd, input=(pathlib.Path(home) / 'local-keybase-password').read_text(), text=True)
sys.exit(p.returncode)
PY
    ;;
  *) echo 'Usage: scripts/onyx.sh {init|addresses|balances|simulate-deploy|deploy|call}' >&2; exit 2 ;;
esac
