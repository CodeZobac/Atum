# Atum · 3D frame workshop

```sh
make start
```

Run at the repository root. Open the **Local** URL printed by Vite, which opens on a blank 600 × 400 mm frame. Set the opening under **Moldura** in millimetres (Enter or blur). Set the rail width and depth. **Resultado** hides editing guides; **Ver sala** shows the room. Pick a glass and cross-section (60/60/60, 45/45/90 or 30/60/90) and drag a prism or mirror onto the frame, or tap for automatic placement. **Ver luz** shows the simulated beams and spots. **Projeto e ficheiros → Abrir exemplo** loads a Lisbon example with a silvered mirror and an F2 prism. **← Laboratório** opens the technical viewer. Drag a handle, or type a dimension and press Enter. Move the local time slider, then choose **Ficha → Guardar JSON** or **Imprimir / PDF** (A4, 100%, no browser headers). **Abrir JSON** reopens a saved design. Nothing is saved to a server; export before closing the tab.

[Workshop file](docs/oficina.json) · [A4 example](docs/oficina.pdf) · [Front](docs/front.svg) · [3D](docs/inspection.svg) · [Mounting convention](docs/workshop.md) · [Validation](docs/validation.md)

## Positioning parts

Drag a part directly. In **Rodar**, drag horizontally for yaw and vertically for pitch; use the on-canvas buttons for all three axes and depth. The white back and front lip constrain the full rotated part. Oversize assets scale down to fit, including when changing frame dimensions. Review final measurements in **Ficha**. Add up to eight independent convex-lens modules with **+ Módulo LED**, slide their bases along the four wooden rails or choose a rail under **Luz → Montagem no aro**. The frame camera stops 80° from straight ahead in either axis.

## Explore a day

Choose **Experimentar Tríptico · 3 prismas → Dia solar → Analisar o dia inteiro**. Click a predicted interval to inspect its strongest sampled spread or play the day at 5, 15 or 30 minutes per frame. [Sample JSON](docs/triptico.json) · [Method and caveats](docs/workshop.md#dia-solar). Up to 16 glass solids can exchange rays through air and mirrors. The example uses Lisbon on 21 December 2027, not your actual window or room.

## Local setup

Use a POSIX shell (Linux, macOS or WSL), Make, a native C toolchain and linker (`cc`, e.g. GCC or Xcode Command Line Tools), rustup with its cargo shim on PATH, Node 24+ with npm (tested with 11), network access for installation and a modern WebGL2 browser. Allow npm install scripts. No sudo, global npm packages or toolchain replacement. Stop with Ctrl+C.

`make prepare` uses Rust 1.88.0 from `rust-toolchain.toml`, adds `wasm32-unknown-unknown`, and installs the locked web packages including wasm-pack 0.15.2. The stamp in node_modules tracks both manifests, runtime, platform and npm. Delete the stamp to force a clean install. The matching wasm-bindgen CLI 0.2.100 is reused if available, otherwise installed in `.tools/` (checksum-verified release on Linux x86_64 with curl/tar/sha256sum; `cargo install --locked` elsewhere, which can take several minutes). `make start` also compiles WASM into `web/src/generated/optics` and starts Vite. Subsequent builds reuse Cargo's output. Run `npm run wasm` in `web/` after editing Rust.

For native checks use `rustup component add rustfmt`, `cargo fmt --check` and `cargo test --workspace` at the root. The web verification commands below assume `make prepare` has run. Set `EDITOR_DIR` to an existing directory for screenshots, project JSON and A4 PDFs during `check:browser`.

## Laboratory · solar presets


Choose **Solar → Sun → prism**. Switch the glass to F2, turn **Beams** off and click **Inspect**. Change Lisbon time from 12:30 to 13:00 to move the spectrum, then to 00:30 to clear it. Only the Sun moves. Compare **Window only** with **Sun → mirror** to measure the 90% return. The power readout is normalized projected area, not lux.

[Daylight](docs/day.svg) · [12:30 F2](docs/solar-spectrum.svg) · [13:00 F2](docs/later.svg) · [Solar model, coordinates and limitations](docs/solar.md)

## Manual spectral paths

Start with **White-light dispersion**. One ray travels along −X from the amber source; look down the Y extrusion and follow seven paths to the room boundary. Switch CDGM H-K9L to SCHOTT F2 without moving the apparatus: the violet-to-red angular spread grows from 1.766° to 5.022°. The engine computes every direction. The wireframe and exposure never bend a ray.

- **Internal reflection** tilts the prism for a 25° entry and total internal reflection. The strongest exits overlap. Check TIR and the truncation readout rather than counting pixels.
- **Mirror → prism** turns the beam from −Z to +X before entering glass. Change reflectivity or move the mirror. Choosing a mirror-only scene removes the prism.
- With glass, the depth control counts all surface interactions. Every source gets at most 64 segments; the 0.0001 floor and depth, budget and edge stops are reported separately from absorption. Select one source to read each strongest exit's angle relative to the original source and its power in source units. Seven equal samples and Schlick reflectance are approximations, not a calibrated spectrum.

[Captured F2 spectrum](docs/spectrum.svg) · [Captured H-K9L internal reflection](docs/reflection.svg) · [Material fits](docs/materials.md)

## Mirror presets
 Drag to orbit, scroll to zoom, or reset the camera and controls. The source is a world-space test fixture, not a solar model.

- **Single mirror** starts at +45° about Y, Z = 0.5 m. The ray turns toward +X. Try 0° to see why overlapping additive lines are a poor brightness meter: read the intensity sequence instead.
- **Clear miss** moves the mirror sideways; the source stays put. The ray reaches the rear wall at Z = −0.1 m.
- **Opposing mirrors** starts with acrylic. Compare the 14 legs against perfect mirrors at the default 16-bounce limit. The controls move mirror 1; reflectivity applies to both. Source count and segment count are independent.

Raise Z before tilting a mirror close to the rear wall. Rejected edits leave the last valid paths on screen with a warning. Presets are idealized, not measured. No scatter, distance falloff, nested glass or calibrated irradiance maps.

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
SHOT=/tmp/spectrum.png TIR=/tmp/reflection.png npm run check:browser -- http://localhost:4173 --glass-bench
```

Use `--solar-bench` for the nine Phase 4 configurations. Set `SOLAR_SHOTS` to an existing directory for captures. Use `--bench` for the optional Phase 2 mirror benchmark. Set `CHROMIUM` to use an installed executable instead. The check uses software WebGL for reproducibility. The canvas `data-stats` attribute reports calculations, separate beam and projection draw calls, view bindings, active instances and rendered frames. React holds settings and a compact diagnostic summary, not paths. Input changes coalesce on the next animation frame; camera and resize events request redraw without retracing.

[Memory contract](docs/contract.md) · [Validation and limitations](docs/validation.md)

### LED spectrum and assembly guide

Import [the fixed-prism example](docs/dispersion-study.json), select **Maximizar arco-íris**, then **Ver projeção**. The search can rotate and shift the target prism by up to 1 cm while adjusting mirrors. Disable **Permitir mover o prisma** for a fixed prism. **Action** opens a step-by-step centimetre guide with an A4 guide and a full-size tiled PDF template. See [workshop notes](docs/workshop.md) for the coordinate convention, search constraints and display model.
