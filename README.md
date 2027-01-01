# Atum · Phase 1

Interactive synthetic beam viewer. Move or rotate the square, change the propagation vector, switch test types, and sweep from 0 to 2,000 parallel segments. Drag to orbit, scroll to zoom. Reset restores the camera and controls. A zero vector hides the beams with a validation message until corrected. No physical optics are simulated.

## Run from a clean checkout

Use a native linker (e.g. GCC), rustup, Node 24.24.0 with npm 11.21.3 and a modern ESNext/WebGL2 browser. From the repository root:

```sh
rustup toolchain install 1.88.0 --profile minimal --target wasm32-unknown-unknown
cargo install wasm-pack --version 0.13.1 --locked
cargo install wasm-bindgen-cli --version 0.2.100 --locked
cargo test --workspace
cd web
npm ci
npm run dev
```

Matching prebuilt CLI binaries also work. Keep wasm-bindgen CLI and crate versions identical. Do not rely on an unlocked CLI install. Both `dev` and `build` invoke [wasm-pack build](https://rustwasm.github.io/wasm-pack/book/commands/build.html) from the repository root, targeting `web/src/generated/optics`. No generated files belong in git. Rerun `npm run wasm` after Rust edits.

## Verify (from web/)

```sh
npm run wasm
npm test
npm run typecheck
npm run build
npm run preview
```

With the relevant server running, in another terminal under `web/`:

```sh
npx playwright install chromium
npm run check:browser -- http://localhost:5173
SHOT=/tmp/atum.png npm run check:browser -- http://localhost:4173 --bench
```

Set `CHROMIUM` to use an installed executable instead. The check uses software WebGL for reproducibility. The canvas `data-stats` attribute reports calculations, beam-only draw calls, view bindings, active instances and rendered frames. React holds settings only. Input changes coalesce on the next animation frame; camera and resize events request redraw without generation.

[Memory contract](docs/contract.md) · [Validation and limitations](docs/validation.md) · [Captured preview (open locally)](docs/preview.svg)
