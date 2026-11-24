# Emscripten official docs
See: https://emscripten.org/docs/getting_started/downloads.html

# TL;DR

## Install rust

1. Install rustup: https://rustup.rs/
2. Install Rust toolchain: 
```sh
rustup toolchain install stable
rustup toolchain install nightly
rustup +nightly target add wasm32-unknown-unknown
rustup +nightly component add rust-src
```
3. Verify installation: `rustup show` should show you the installed toolchains and targets, and `rustc --version` should confirm that Rust is installed correctly.

## Install emsdk

The required version is pinned in `.emsdk-version`.

1. Clone emsdk: `git clone https://github.com/emscripten-core/emsdk.git --depth 1 --recursive` (an existing checkout needs `git pull` to see new versions)
2. Install and activate the pinned SDK: `./emsdk install <version> && ./emsdk activate <version>`, where `<version>` is the content of `.emsdk-version`
3. Add to PATH: `source ./emsdk_env.sh` or see emsdk's package manager hint of how to do it permanently for your shell. Make sure no other `emcc` (e.g. Homebrew's) comes first
4. Verify installation: `emcc -v`
5. Warm up zlib cache (again after every emsdk update): `touch x.c && emcc -sUSE_ZLIB=1 x.c && rm a.* && rm x.c`

## Updating emsdk

`apps/web/postbuild.ts` patches the generated `gramax-wasm.js` by exact text match and fails the build when the text is not found. After bumping `.emsdk-version`, rebuild; if the patch fails, update its target to the new output.

`js/opfs-write-errors.js` replaces emscripten's `_wasmfs_opfs_write_access` with an edited copy of its body (taken from 6.0.9), so `postbuild.ts` also compares the SHA-256 of the original in the installed emscripten (`src/lib/libwasmfs_opfs.js`) with the one the copy was made from. When that check fails, carry the upstream change (`git diff <old>..<new> -- src/lib/libwasmfs_opfs.js` in emscripten) into the copy and put the new hash into `UPSTREAM_WRITE_ACCESS_SHA256`. The override stays until emscripten itself reports a full OPFS as `ENOSPC`.

A new version is verified in the web build, not by the page loading: create a catalog and reload — the pthreads touch OPFS only then. `js/opfs-pthread-sync.js` works around an emscripten 5.0.4+ regression (OPFS imports made async under `-pthread` + Asyncify, which corrupts memory on the first file operation); drop it once the pinned version includes emscripten-core/emscripten#27633.

## Compile the wasm module

Use: `bun run build:wasm`
