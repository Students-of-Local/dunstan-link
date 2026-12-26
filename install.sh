#!/bin/sh
# Install a single verified binary. Set DSL_BIN_DIR to override ~/.local/bin.
set -eu
version=v0.2.0
base="https://github.com/Students-of-Local/dunstan-link/releases/download/$version"
case "$(uname -s)" in
  Darwin) os=macos ;;
  Linux) os=linux ;;
  *) printf '%s\n' 'Use install.ps1 on Windows.' >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64|amd64) arch=x64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) printf '%s\n' 'Requires x86-64 or ARM64.' >&2; exit 1 ;;
esac
if [ "$os" = macos ] && [ "$(sysctl -in sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then
  arch=arm64
fi
bundle=dsl-$os-$arch.tar.gz
dest=$(printenv DSL_BIN_DIR || true)
if [ -z "$dest" ]; then dest="$HOME/.local/bin"; fi
mkdir -p "$dest"
dest=$(cd "$dest" && pwd)
tmp=$(mktemp -d "$dest/.dsl-install.XXXXXXXX")
trap 'rm -f "$tmp/$bundle" "$tmp/SHA256SUMS" "$tmp/dsl"; rmdir "$tmp"' EXIT
cd "$tmp"
curl -fLsS --retry 3 "$base/$bundle" -o "$bundle"
curl -fLsS --retry 3 "$base/SHA256SUMS" -o SHA256SUMS
expected=$(awk -v name="$bundle" '$2==name {print $1}' SHA256SUMS)
if command -v sha256sum >/dev/null 2>&1; then
  actual=$(sha256sum "$bundle" | cut -d' ' -f1)
else
  actual=$(shasum -a 256 "$bundle" | cut -d' ' -f1)
fi
[ "$actual" = "$expected" ] || { echo 'Checksum mismatch' >&2; exit 1; }
tar xzf "$bundle" dsl
chmod 755 dsl
./dsl --version
mv -f dsl "$dest/dsl"
cd "$dest"
printf 'Installed %s/dsl\n' "$dest"
case ":$PATH:" in
  *:"$dest":*) ;;
  *) printf 'Add %s to PATH or run "%s/dsl" directly.\n' "$dest" "$dest" ;;
esac
