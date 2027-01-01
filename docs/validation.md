# Phase 1 handoff · 2027-01-01

## Reproduction and observed results

Source-only checkout (git checkout-index, no generated modules, node_modules, target or dist). Toolchain already provisioned with prebuilt CLIs as pinned in README. Package caches available. All final commands below passed.

- Root `cargo test --workspace`: 3 passed (reference, validation/atomic rejection, transformed grid and storage reuse).
- `cd web`, `npm ci --no-audit --no-fund`, `npm run wasm`, `npm test` (9 passed), `npm run typecheck`, `npm run build`. The view suite uses real WebAssembly.Memory.grow and simulated pointer/capacity changes, not forced relocation in the fixed Rust allocation. Vite warned about a 695.56 kB minified JS bundle (187.55 kB gzip); WASM 27.61 kB. npm warned about transitive uuid@10.
- `npm run dev` and `CHROMIUM=/tmp/chromium node check.mjs http://localhost:5173`; `npm run preview` and `CHROMIUM=/tmp/chromium SHOT=/tmp/atum.png node check.mjs http://localhost:4173 --bench`. Clean repeat: `npm run preview -- --port 4199` and `CHROMIUM=/tmp/chromium SHOT=/tmp/atum-clean.png npm run check:browser -- http://localhost:4199 --bench`.
- Both modes passed startup checks for vector length, v1 reference floats, memory identity, offset and live updates through the same view. Browser sequence 0 → 2000 → 1 → 0: beam draws 0 → 1 → 1 → 0 measured by renderer call deltas. Nonempty canvas captures differed from empty; first and last empty captures were byte-identical. Orbit drag increased rendered frames without a calculation. No browser errors. See [captured frame](preview.svg), WebP encoded in SVG from the clean preview screenshot.

## Production interaction measurement

Linux x86_64 VM, 2 vCPUs (Xeon 2.90 GHz), Chromium 141.0.7390.0 headless, ANGLE SwiftShader software WebGL, 1280 × 800. Playwright sends input events to direction X and position X each animation frame with 2000 segments. Wall-clock requestAnimationFrame intervals in ms, **not** isolated Rust timings or GPU timings. No performance target assumed.

| Run | seconds | intervals | mean | median | p95 | max | calculations | view recreations |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Initial | 31.27 | 50 | 625.3 | 566.7 | 1616.6 | 2216.7 | 50 | 0 |
| Clean | 30.55 | 64 | 477.3 | 500.0 | 833.3 | 1766.5 | 64 | 0 |

The clean run averaged about 2.1 fps: visibly slow in this environment. Both ended at 2000 instances with one beam draw and one initial view. These runs establish update correctness, not smooth hardware performance. No hardware GPU, mobile device, Firefox or Safari test. No production deployment.
