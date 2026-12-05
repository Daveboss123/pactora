#!/usr/bin/env bash
# Test-fixture controller. Only ever creates local keys and contacts loopback.
set -euo pipefail
umask 077
base="${PACTORA_TOOLS_DIR:-$HOME/.local/share/pactora}"
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
export PATH="$base/bin:$PATH"
if [[ "${1:-}" == init ]]; then
  mkdir -p "$base/tests"
  home=$(mktemp -d "$base/tests/gnokey.XXXXXXXX")
  python3 -c 'import secrets; print(secrets.token_hex(20))' > "$home/fixture-password"
  pw=$(cat "$home/fixture-password")
  for alias in buyer supplier receiver; do
    gnokey add -home "$home" -nobackup -quiet -insecure-password-stdin "$alias" < <(printf '%s\n%s\n' "$pw" "$pw") >/dev/null 2>&1
  done
  printf '%s\n' "$home"
  gnokey list -home "$home"
  exit 0
fi

home="$2"
port="$3"
[[ "$home" == "$base"/tests/gnokey.* && -f "$home/fixture-password" && "$port" =~ ^[0-9]{4,5}$ ]] || exit 2
case "$1" in
  serve)
    printf '%s\n' "$$" > "$home/node.pid"
    export PACTORA_GNO_PORT="$port"
    exec bash "$here/local-gno.sh" -home "$home" -empty-blocks ;;
  sign)
    [[ "$4" == buyer || "$4" == supplier || "$4" == receiver ]] || exit 2
    python3 - "$home" "$port" "$4" "$5" <<'PY'
import base64
import json
import pathlib
import subprocess
import sys
home, port, alias, encoded = sys.argv[1:]
args = json.loads(base64.urlsafe_b64decode(encoded + '=' * (-len(encoded) % 4)))
assert len(args) == 9 and all(isinstance(x, str) for x in args)
pwd = (pathlib.Path(home) / 'fixture-password').read_text()
cmd = ['gnokey', 'maketx', 'call', '-home', home, '-pkgpath', 'gno.land/r/dev/pactora', '-func', 'Apply',
       '-remote', 'http://127.0.0.1:' + port, '-chainid', 'dev', '-gas-wanted', '120000000', '-gas-fee', '120000ugnot',
       '-max-deposit', '20000000ugnot', '-insecure-password-stdin', '-simulate', 'skip', alias]
cmd[-1:-1] = ['-args=' + arg for arg in args]
sys.exit(subprocess.run(cmd, input=pwd, text=True, check=False).returncode)
PY
    ;;
  stop)
    if [[ -f "$home/node.pid" ]]; then
      pid=$(cat "$home/node.pid")
      if [[ "$pid" =~ ^[1-9][0-9]*$ && -r "/proc/$pid/cmdline" ]] && tr '\0' '\n' < "/proc/$pid/cmdline" | grep -Fxq "$home"; then kill "$pid"; fi
    fi ;;
  *) exit 2 ;;
esac
