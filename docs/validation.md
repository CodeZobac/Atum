# Phase 3 verification · 2027-01-01

Base `9c73d0200c70c6c9203f45111892a615c0f8579c` (Phase 2 merge). Rust 1.88.0, wasm-pack 0.13.1, wasm-bindgen 0.2.100, Node 24.24.0, npm 11.21.3. No deployment.

- `cargo fmt --check`, `cargo test --workspace`: **23 passed**. Normal and 30° incidence, 4% synthetic reflectance, critical angle brackets, TIR followed by exit, cached mesh topology and winding, caps, diagonals and ambiguous edges, active lattice clearance, ID/contact rejection and atomic output. Mirror losses on either side of glass, tagged re-entry, deterministic replay, forced one-leg budget across two sources, 128,000 actual legs and removal back to 34,000 mirror legs.
- `python docs/fit.py`: [supplier comparison](materials.md) on held-out lines and 321 wavelengths including 380 nm. Maximum grid errors 0.00007801 and 0.00019626 (rounded up). Native minimum deviation `2 asin(n/2)−60°` and independent scalar two-face Snell checks passed within 0.01° for all 14 grade/band pairs using fitted n. This tests the tracer, not the accuracy of the glass fit.
- In `web/`: `npm ci`, `npm run wasm`, `npm test` (**10 passed**), `npm run typecheck`, `npm run build` passed. Vite reports a large JS chunk (>500 kB); no bundling changes attempted.
- `npm run check:browser -- http://127.0.0.1:5173` (dev) and `SHOT=/tmp/spectrum.png TIR=/tmp/reflection.png npm run check:browser -- http://127.0.0.1:4173 --glass-bench` (production preview) passed with `CHROMIUM` pointing to Chromium 141.0.7390.0. All six presets, material switch, reset, rejected position and zero direction preserving output, exposure, orbit and resize without retrace, mirror identities, zero/one beam draws, real WASM growth and rebind. H-K9L 0 → 1 → 200 → 2,000 → 0 sources gave 0 → 50 → 10,000 → 100,000 → 0 records. WASM linear memory 6,356,992 bytes before forced growth, 6,422,528 after one 64 KiB page. Includes the 5,120,000-byte segment allocation, not GPU, JS or process memory.

## Optical results

Reference: one white ray from `(0,0,2)` toward −X, 1 m side and extrusion, yaw −38°, base midpoint `(−0.6,0,2)`. Both grades enter at 52°, exit the adjacent left face away from the caps and reach the boundary. The seven primary exits are not all exits: 21 includes weaker branches. [F2 capture](spectrum.svg) · [H-K9L TIR capture](reflection.svg) (lossless WebP inside SVG; open locally if needed).

|One source|380 nm¹|700 nm¹|Spread|Legs|TIR|Wall power|Floor loss|Budget loss|
|---|---:|---:|---:|---:|---:|---:|---:|---:|
|H-K9L|40.209°|38.444°|1.766°|50|0|0.99989838|0.010162%|0|
|F2|52.569°|47.546°|5.022°|50|0|0.99963056|0.036944%|0|
|H-K9L internal reflection|110°|110°|≈0°|64|20|0.99875511|0.006475%|0.118014%|

¹ Deviation at 380 and 700 nm relative to the incoming direction, strongest exit per band. Spreads computed before rounding. TIR preset: five pending paths discarded; six positive children below threshold. Loss here means omitted power, not absorption. Maximum reported per-interface conservation error in these three frames ≤ 2.78 × 10⁻¹⁷. Every source passed the 10⁻⁶ ledger check.

## Production preview performance

1280 × 800, Linux x86-64, ANGLE Vulkan SwiftShader **software WebGL**, no hardware GPU. Alternate yaw by 1° and return to preset, ≥10 seconds per case. Times are means in ms: synchronous trace includes preflight but not setters; frame is requestAnimationFrame elapsed per completed edit, not a GPU timer. Counts and omitted fractions are the final preset frame, not an average. One beam draw in both. Sub-millisecond samples have limited clock resolution.

|H-K9L scene|Edits|Sources|Segments|Trace ms|Frame ms|Truncated|
|---|---:|---:|---:|---:|---:|---:|
|Dispersion −39°/−38°|140|1|50|0.040|71.66|0.01016%|
|Internal reflection −66°/−65°|16|2,000|128,000|78.56|713.51|0.12449%|

Full capacity was slow. Of 2,000 emitted units, 1,997.51022 reached walls, 0.12949 fell below threshold and 2.36029 remained queued. No depth, edge or absorption loss there. No hardware, mobile or cross-browser performance claim. Seven illustrative bands, Schlick, one homogeneous prism and a hard branch budget; no real sun or projection model. Results below are historical, not v3 checks.

---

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
