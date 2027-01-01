# Phase 2 verification · 2027-01-01

Base `main` matched `23a25e4` exactly. Tested from a source-only checkout with no target, generated bindings, dependencies or dist. Rust 1.88.0, wasm-pack 0.13.1, wasm-bindgen 0.2.100, Node 24.24.0, npm 11.21.3.

- `cargo test --workspace`: 13 passed, including the three legacy regressions. Geometry uses 10⁻⁴ m endpoint and 10⁻⁵ direction tolerances. Coverage: walls, finite misses, front/back, nearest and ID ties, diagonal/edge, parallel, near-parallel, behind and self hits, specular angles, invalid inputs, late lattice failure, fixed pointer and deterministic replay. Opposing acrylic: 14 legs, last 0.05498; mixed: 1 → 0.90 → 0.72. Perfect mirrors at 0/1/16 bounces: 1/2/17 legs. Full frame: 340,000 active floats.
- In `web/`: `npm ci`, `npm run wasm`, `npm test` (10 passed), `npm run typecheck`, `npm run build` passed. The view suite exercises real WebAssembly memory growth and simulated relocation/capacity changes. Startup runs both binding probes against generated WASM. No separate engine mock exists.
- Development: `npm run dev` and `npm run check:browser -- http://localhost:5173`. Clean production build: `npm run preview -- --port 4199` and `SHOT=/tmp/final.png npm run check:browser -- http://localhost:4199 --bench`. [Captured reset frame](preview.svg) is a WebP inside SVG.
- Both browser modes: reset yielded `(3,0,0.49999994)` and intensities 1 → 0.90. A 1 m mirror centred at Z=0 and tilted 45° extends to Z=−0.35355 m, outside the default room. Containment is enforced: the native `(3,0,0)` test moves the rear wall to −1 m; the interactive preset keeps the original room and moves the mirror to Z=0.5 m. The native head-on reference still uses Z=0.
- Browser assertions cover clear miss, opposing acrylic, zero direction hiding results, reset, orbit and resize without retracing, stable view, termination sums and beam draw deltas. Sources 0 → 2,000 → 1 → 0 produced 0 → 3,730 → 2 → 0 instances and 0 → 1 → 1 → 0 beam draws. Empty canvas captures matched byte-for-byte and differed from both nonempty captures.

## Production benchmark

Linux x86_64, 2 vCPUs, Playwright Chromium 141.0.7390.37, 1280 × 800, ANGLE Vulkan SwiftShader **software WebGL**. Ordinary: 2,000 sources with direction X and mirror X changing. Worst: 2,000 sources between perfect mirrors, changing mirror Z with 34,000 instances. Frame values are requestAnimationFrame intervals in ms, not GPU timings. Mean trace is wall time around the synchronous WASM trace (including preflight), averaged over actual calculations, excluding setters and rendering. Input events may coalesce or repeat a slider value.

| Scene | Seconds | Intervals | Mean | Median | p95 | Max | Calculations | Mean trace | Rebindings |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Ordinary | 30.05 | 177 | 169.77 | 133.4 | 416.7 | 733.3 | 177 | 0.506 | 0 |
| Full capacity | 31.27 | 36 | 868.48 | 233.3 | 2983.2 | 3016.5 | 35 | 7.811 | 0 |

Both ended with one beam draw. Full capacity reported 32,000 reflections and 2,000 limit stops. Interaction was slow, especially at capacity (~1.15 fps). An earlier run before caching unchanged mirror inputs averaged 137.67 / 1322.41 ms per frame, with a worst interval of 8.05 s. High variability and different workloads preclude a direct speedup claim against Phase 1 (477.3 ms mean for 2,000 synthetic segments). No hardware GPU, mobile, Firefox or Safari validation. No deployment.

Compared with Phase 1, WASM grew from 27.61 to 60.14 kB and minified JS from 695.56 to 700.79 kB. Vite still warns about the >500 kB chunk. npm warned about transitive uuid@10 and install-script policy for SWC and esbuild. No browser errors or failed final checks.
