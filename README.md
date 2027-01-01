# Atum · Phase 2

Tilt a finite mirror and follow a beam from the amber source to the absorbing room boundary. Drag to orbit, scroll to zoom, or reset the camera and controls. The source is a world-space test fixture, not a solar model.

- **Single mirror** starts at +45° about Y, Z = 0.5 m. The ray turns toward +X. Try 0° to see why overlapping additive lines are a poor brightness meter: read the intensity sequence instead.
- **Clear miss** moves the mirror sideways; the source stays put. The ray reaches the rear wall at Z = −0.1 m.
- **Opposing mirrors** starts with acrylic. Compare the 14 legs against perfect mirrors at the default 16-bounce limit. The controls move mirror 1; reflectivity applies to both. Source count and segment count are independent.

Raise Z before tilting a mirror close to the rear wall. Invalid placements or a zero direction hide the paths until corrected. Presets are idealized, not measured. No scatter, distance falloff, prisms or projection maps.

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

Set `CHROMIUM` to use an installed executable instead. The check uses software WebGL for reproducibility. The canvas `data-stats` attribute reports calculations, beam-only draw calls, view bindings, active instances and rendered frames. React holds settings and a compact diagnostic summary, not paths. Input changes coalesce on the next animation frame; camera and resize events request redraw without retracing.

[Memory contract](docs/contract.md) · [Validation and limitations](docs/validation.md) · [Captured preview (open locally)](docs/preview.svg)
