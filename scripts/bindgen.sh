#!/bin/sh
# wasm-pack's fallback cargo install is unlocked; keep the v4 ABI reproducible.
set -eu
version=0.2.100
root="$PWD/.tools"
if [ "$("$root/bin/wasm-bindgen" --version 2>/dev/null || :)" = "wasm-bindgen $version" ]; then exit 0; fi
if [ "$(wasm-bindgen --version 2>/dev/null || :)" = "wasm-bindgen $version" ]; then exit 0; fi
if [ "$(uname -sm)" = 'Linux x86_64' ] && command -v curl >/dev/null && command -v sha256sum >/dev/null && command -v tar >/dev/null; then
    name=wasm-bindgen-$version-x86_64-unknown-linux-musl
    mkdir -p "$root/bin"
    temp=$(mktemp -d)
    trap 'rm -rf "$temp"' EXIT
    if curl -fsSL --retry 2 "https://github.com/wasm-bindgen/wasm-bindgen/releases/download/$version/$name.tar.gz" -o "$temp/cli"; then
        echo "63d6a38deb65bd7023c02bdf382ab66b0d2c0241c8582fd3413b5a808b8aeb5b  $temp/cli" | sha256sum -c -
        tar -xzf "$temp/cli" -C "$temp" "$name/wasm-bindgen"
        mv "$temp/$name/wasm-bindgen" "$root/bin/"
        exit 0
    fi
fi
cargo install --root "$root" wasm-bindgen-cli --version "=$version" --locked
