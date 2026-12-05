#!/usr/bin/env bash
# Run under WSL Linux. No Windows PATH or shell profile changes.
set -euo pipefail
base="${PACTORA_TOOLS_DIR:-$HOME/.local/share/pactora}"
go_version=1.26.11
go_sha=9849f4e04ee35303714e34fbc3ac8ab44ea3e448a95aa182f91e3b9b79c710ec
commit=296f29ac3a70e2110bdc84c0975aa43625b31132
[[ $(uname -m) == x86_64 ]] || { echo 'This installer pins the Linux amd64 Go archive.' >&2; exit 1; }
mkdir -p "$base/bin" "$base/go$go_version" "$base/source-$commit"
cd "$base"
if [[ ! -x "go$go_version/go/bin/go" ]]; then
  curl -fL --retry 2 --max-time 300 "https://go.dev/dl/go$go_version.linux-amd64.tar.gz" -o "go$go_version.tar.gz"
  echo "$go_sha  go$go_version.tar.gz" | sha256sum -c
  tar -xzf "go$go_version.tar.gz" -C "go$go_version"
fi
if [[ ! -f "source-$commit/go.mod" ]]; then
  curl -fL --retry 2 --max-time 300 "https://codeload.github.com/gnolang/gno/tar.gz/$commit" -o "source-$commit.tar.gz"
  tar -xzf "source-$commit.tar.gz" --strip-components=1 -C "source-$commit"
fi
export PATH="$base/go$go_version/go/bin:$base/bin:$PATH"
export GNOROOT="$base/source-$commit"
export GOBIN="$base/bin"
export GOTOOLCHAIN=local
go version
make -C "$GNOROOT" install.gno install.gnokey install.gnodev
gno version
gnokey version
gnodev --help | head -20
echo "GNOROOT=$GNOROOT"
