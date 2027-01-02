# WASM ↔ Three.js · v9

Right-handed metres, +Y up, board XY at Z=0, +Z into room. Directions describe propagation. `contract_version() = 9`, `vector_probe() = 5`. Use the memory returned by generated `init()`. The loader verifies the legacy golden record, a two-leg mirror record, a seven-entry glass probe, a solar wall record and darkness before mounting.

## Room placement and fine spectrum (additive v9 API)

Frame-local metres are retained. `mount.x` is the horizontal offset from the wall centre; `mount.height` is the centre height above the floor. Missing values default to x=0, height=2. Room limits are translated by the negative offset and all surface objectives are stored in that coordinate space. The physical panel at z=0 is UI surface 6, distinguished from the rear wall at z=-0.1 in bin 4.

`trace_fine(input,directions,count,limit)` takes the same records as `trace_aimed` with up to 400 shared launches and a 320-leg budget per launch. The first glass event splits into 31 bands, 400..700 nm by 10 nm, using a normalised illustrative mixture of a 450 nm pump and broad 570 nm phosphor. The same glass dispersion curve is evaluated at every wavelength. The legacy diagnostics remain at their anchor wavelengths; 380 nm is absent in fine mode. No absolute lux, calibration or furniture interactions are implied. Hit and segment strides are unchanged.

## Integrated LED

`trace_aimed(input, directions, count, limit)` accepts the same lens records as `trace_led` plus one finite nonzero XYZ direction per module in a separate Float32Array. The lens centre is the emitter pivot plus the gap along that direction. Both the emitter disk and aperture rotate with the optical axis. Invalid directions fail before publishing. The original axial API remains available.

`trace_led(Float32Array([lensX,y,z,axis,diameter,focal,gap,emitterDiameter]),count,limit)` uses metres, axis +1 or −1 along X. Set `set_solar_mode(true)` before editing non-manual optics to suppress dormant manual-grid checks. The focal length is **positive**. Rays start at the convex lens principal plane. For transverse aperture vector h and emitter offset u, outgoing slope is (h−u)/gap − h/focal. Equal-area aperture samples and a small circular white emitter approximate a thin lens. Concatenate 1–8 eight-float records. The ray budget is rounded down to a multiple of module count and samples are interleaved. Each active module emits one relative unit for nonzero count; budget must be zero or at least the number of modules. The same hit, spectral, interaction and energy limits apply. No absolute illuminance, spectral calibration, losses, housing shadows or return paths through the lens are modelled.

## Solar and hit extension

`set_solar_mode(bool)` changes setter validation only. Set true **before** editing solar optics to ignore the dormant manual lattice, false before manual edits. It does not publish a frame. `trace` always validates the requested manual lattice, `trace_solar` always validates actual solar origins; neither reuses the other’s count. Solar calls never overwrite manual direction. The viewer submits a fresh trace on each switch.

`trace_solar(Float32Array([cx,cy,width,height]), dx,dy,dz,count,limit)` takes finite, positive dimensions on Z=maxZ, a finite nonzero f64 propagation vector normalized after rescaling, and the same integer bounds as trace. Reject windows within 40 µm of the outline or optics intersecting their 40 µm expanded launch box. Launch 20 µm along the ray, not along Z. Validate geometry, finite power and representability. Zero count or normalized dy≥0 or −dz≤10⁻⁷ clears both active lengths and energy on success. The UI explicitly sends zero count in darkness. Invalid inputs retain both buffers and statistics.

For N>0 take `round(sqrt(N×height/width))` rows clamped to 1…N. The first remainder rows get one extra column over the integer quotient. Row height is proportional to column count; cell centres have equal weight `width × height × (−dz) / N`. Apply only when publishing legs, hits, terminal totals and source-0 band powers, **after** unit-power threshold decisions. Manual weight is 1. [Solar convention and examples](solar.md).

`hit_ptr_bytes()`, `hit_active_floats()`, `hit_capacity()` follow the segment pointer, active-float and record-capacity rules. Hit stride 10 f32: `[x,y,z,r,g,b,power,face,bandNm,sourceId]`. One exact incoming wall termination rounded from f64 geometry, no render bias. Faces 0…5 = −X,+X,−Y (floor),+Y (ceiling),−Z,+Z. White = 0 nm. Zero-based source ID. No hit for any non-wall terminal, and `generate` clears the hit count. Reject overlapping ranges; never read inactive tails.

`energy()` copies seven f64 values `[emitted,...six received powers in face order]`. Face sum plus diagnostics 1…6 equals emitted within `1e−6 × max(1,emitted)`; tests compare summed rounded hits separately at this tolerance. Do not sum legs. Both arrays together occupy 10,240,000 bytes. JS copies 216 + 56 summary bytes per physical update plus scalar counters, not the paths. WASM input copies include the 16-byte window, 24-byte room on setup and 44 bytes per changed optic record (48 for an explicit prism profile), plus 16 for a changed frame. GPU instance buffers add up to 10,240,000 bytes when both uploaded, excluding static geometry, textures, driver and framebuffer costs. Growth, relocation or capacity changes replace affected views and geometries after WASM calls. `canvas.dataset.stats` includes counts, `draws`/`hitDraws`, `views`/`hitViews`, memoryBytes, traceMs, renderMs (CPU submission only), energy and diagnostics.

## Scene inputs

- `set_frame(Float32Array([openingWidth, openingHeight, railWidth, depth]))` or an empty array for no frame. The sleeve surrounds XY at 0 ≤ Z ≤ depth. A matte backing intercepts rays at Z=0 in the opening. Its impacts preserve Z=0 and use rear face 4 for energy and rendering; no diffuse bounce is simulated. Ten analytic planes clip rays against the front, back, inside and outside. Rail hits contribute to absorption, not room impacts. The editor constrains optics to the opening; custom callers must keep sources and optics clear of the rails.

- `set_room(Float32Array)` takes `[minX,minY,minZ,maxX,maxY,maxZ]`, default `[-3,-2,-0.1,3,2,4]`. Strictly ordered finite bounds must enclose the current manual source in manual mode and all mirror corners. Six absorbing quads, including floor and ceiling. To relocate to disjoint bounds, expand first, move contents, then shrink.
- `set_source(x,y,z)` defaults to `(0,0,2)`. Linear white, intensity 1. `set_direction(dx,dy,dz)` normalizes finite nonzero vectors after scaling. Without an explicit direction, trace uses −Z; legacy generate retains +Z.
- `set_mirrors(Float32Array)` replaces all mirrors; empty is valid. Eleven finite f32 values per mirror: `[id,cx,cy,cz,qx,qy,qz,qw,width,height,reflectivity]`. Unique integer IDs 0…2²⁴; validate IDs before f32 conversion because rounding is irreversible. Nonzero normalized XYZW rotation, positive dimensions, reflectivity in [0,1]. Corners of the local XY rectangle must lie strictly inside. Local +Z reflects; the back absorbs. Faces and triangles are cached on edits. No setter commits partial input.
- `trace(source_count,max_bounces)` takes integers 0…2000 and 0…16 (viewer default 16). Odd counts begin at centre. Remaining rays use opposite pairs from a world XY half-grid, pitch 0.8/45 m, 45 columns, first row half a pitch above centre. Every origin must be inside. Paths are contiguous in source order.

## Geometry and publication

Two-sided Möller–Trumbore in f64 on f32 inputs. Reject |det| ≤ 10⁻⁷ × doubled triangle area, barycentric overshoot > 10⁻⁹ or t ≤ 10⁻⁵ m. Rank by `(t, surface ID, triangle index)`; walls use IDs above the mirror range. Continue from the exact hit without excluding previous surfaces. Metre-scale scenes only: gaps at or below the forward tolerance may be skipped. A missing hit is an error.

### Mirror-only mode (unchanged v2)

Emit the incident leg first. Stop at a wall, back, exhausted bounce budget or next intensity strictly below 0.05, in that order. Otherwise normalize `d − 2(d·n)n` and multiply intensity once by reflectivity. RGB unchanged. Silvered glass 0.90 and acrylic 0.80 are design presets. Without a frame `walls()+backs()+limits()+cutoffs() = sources()`; `segments() = sources()+reflections()`. Only traced outgoing legs count. Successful legacy generation clears physical statistics.

Mirror-only maximum: 2,000 × 17 = **34,000 segments** × 10 f32 = **340,000 floats / 1,360,000 bytes (~1.30 MiB)**. This is active data, not the allocation.

### Glass mode

`set_prisms(Float32Array)` accepts zero (remove) or up to 16 records `[id,cx,cy,cz,qx,qy,qz,qw,sideLength,extrusionLength,materialId,profile]`. Stride is always 12 except for a single legacy 11-float record. Profile: 0 (default) equilateral, 1 right isosceles, 2 right scalene. Base length s is the hypotenuse for profiles 1 and 2. The ID shares the mirror namespace. All values finite; unit quaternion within 10⁻⁵, renormalized; both lengths > 2 × 10⁻⁵ m. Grade 1 = CDGM H-K9L, 2 = SCHOTT F2. Local XZ vertices `(−s/2−d,−r),(s/2−d,−r),(2d,2r)` with `(d,r)=(0,s/√12),(0,s/6),(s/12,s/(2√12))` respectively at `Y=±extrusionLength/2`. Eight triangles, five outward normals. Viewer yaw is around Y; API supports full rotation.

Sort by ID. Reject duplicate IDs, touching or overlapping solids using face normals and pairwise edge cross products. In air, test the closest room/mirror/frame hit once and cull glass using bounding spheres before triangle tests. Inside a solid only its own exit is eligible. The wavelength survives subsequent glass entries; the refractive index comes from the current solid. The 64-leg budget applies across all interactions per source.

Check room margins, separating axes against mirrors and half-space clearance of the source lattice (last successful manual count at manual edit and requested count on trace). Clearance must exceed 10⁻⁵ m. Reject rather than infer a starting medium. A hit within that tolerance of a second optical face has no unique face normal: terminate and charge **edge** power. Internal triangle diagonals are not edges. The nearer triangle wins with the same tie rules as mirrors. Wrong-way medium transitions or missed internal exits fail preflight.

First glass hit replaces white with seven equal spectral contributions. Each interface uses [cached indices](materials.md), Snell and Schlick. For opposing normal N and incident cosine c, `k=1−(n1/n2)²(1−c²)`. Below −10⁻¹² reflect all power without switching medium. Otherwise clamp k at zero, use c on entry and √k on exit for Schlick, and omit zero-power children. Grazing limit R=1; parallel intersections are already filtered. Only transmission changes medium. Wavelength survives mirrors and re-entry.

`trace` now counts up to 16 interactions per path including transmission; an outgoing leg may still reach the wall. Process each source independently, highest power first, ties ascending band, previous object ID then creation order. Drop positive children below 0.0001. Stop at 64 emitted legs, debit all pending power and continue with the next source. Use a single reusable binary heap: at most 14 pending after white split plus 63 possible net additions = 77 slots. No recursion, output staging or per-path allocation.

`diagnostics()` copies 27 f64 values per call, zero after legacy generation; mirror-only now also fills powers 0…6:

|Offsets|Values|
|---|---|
|0…6|Wall, mirror back, mirror absorption, cutoff, depth, budget, ambiguous edge power|
|7…12|Transmitted entries, transmitted exits, TIR events, budget-discarded paths, edge stops, maximum absolute pre-prune interface error|
|13…26|Seven (deviation degrees, transmitted power) pairs in ascending wavelength order for source 0. Strongest exit before pruning, relative to original propagation. Zero power means missing.|

Sum only fields 0…6; they balance to one per unit source within 10⁻⁶ before scaling. Check each spectral interface to 10⁻¹² before pruning. Truncation fraction = sum(3…6)/energy()[0] or 0 when empty. `cutoffs` and `limits` count pruned children and depth stops. Glass `reflections` counts generated reflection events including TIR, not necessarily drawn legs. Mirror-mode identities do not apply.

### Memory and publication

Fixed capacity **per output** = 2,000 × 64 = **128,000 records / 1,280,000 floats / 5,120,000 bytes**. Additional storage includes 77 heap entries (each contains a ray, power, medium, band and ordering/depth metadata), cached room and optics, the ledger and 216-byte summary, wasm-bindgen input copies, stack and allocator overhead. Mirrors and legacy objects scale with edits, not ray count. The segment allocation is not total linear memory; see [measurements](validation.md).

A dry trace validates the immutable frame before replay directly into two fixed allocations. This trades extra intersection work for preserving the previous bytes and statistics on late errors without a staging buffer. Publish both active lengths at completion. No per-bounce allocations. On invalid edits the viewer restores inputs, retains the last valid trace and displays an error.

- `ptr_bytes()` is a 4-byte aligned address, `active_floats()` is the published float length, `capacity()` is in segments. Ten f32 values (40 bytes) per instance: `x1 y1 z1 x2 y2 z2 r g b intensity`. Linear RGB and current leg intensity. The inactive tail is unspecified. Validate safe integers, alignment, full buffer bounds, stride and active ≤ capacity × 10. Never draw the inactive tail.
- Rust owns a fixed boxed allocation. After all engine calls, bind `new Float32Array(memory.buffer, ptrBytes, capacity * 10)`; never mutate the engine before drawing. Reuse until buffer identity, pointer or capacity changes; memory growth can detach the old buffer. Replace the interleaved geometry on rebind. No output staging array or per-vertex expansion; WebGL still uploads data. Dispose GPU resources and invalidate the view before freeing Rust. Do not share this memory with independent writers.


## Legacy fixture only

- `set_objects(Float32Array)` copies eight floats per record: `type px py pz qx qy qz qw`. Types 1 (red) and 2 (cyan) are test labels. Reject incomplete records, unknown types, non-finite components or zero quaternion. `set_direction(dx,dy,dz)` rejects zero and non-finite vectors. Both orientations and directions are normalized. The UI converts XYZ Euler degrees to a quaternion.
- `generate(n)` accepts integers 0…4096. Nonzero output requires objects. Rejected calls leave the prior output intact. Round-robin distribution, row-major local unit square per object, centred singleton, rotated then translated. Each endpoint is 2 m along the normalized direction, intensity 0.5.

Reference: `[1,0,0,0,0,0,0,1]`, direction `(0,0,-2)`, n=1 → `[0,0,0,0,0,-2,1,0,0,0.5]`.

[Memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) · [LineSegments](https://threejs.org/docs/#api/en/objects/LineSegments) · [InstancedBufferGeometry](https://threejs.org/docs/#api/en/core/InstancedBufferGeometry) · [InstancedInterleavedBuffer](https://threejs.org/docs/#api/en/core/InstancedInterleavedBuffer)
