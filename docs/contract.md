# WASM ↔ Three.js · v3

Right-handed metres, +Y up, board XY at Z=0, +Z into room. Directions describe propagation. `contract_version() = 3`, `vector_probe() = 5`. Use the memory returned by generated `init()`. The loader verifies the legacy golden record, a two-leg mirror record and a seven-entry glass probe before mounting.

## Scene inputs

- `set_room(Float32Array)` takes `[minX,minY,minZ,maxX,maxY,maxZ]`, default `[-3,-2,-0.1,3,2,4]`. Strictly ordered finite bounds must enclose the current source and all mirror corners. Six absorbing quads, including floor and ceiling. To relocate to disjoint bounds, expand first, move contents, then shrink.
- `set_source(x,y,z)` defaults to `(0,0,2)`. Linear white, intensity 1. `set_direction(dx,dy,dz)` normalizes finite nonzero vectors after scaling. Without an explicit direction, trace uses −Z; legacy generate retains +Z.
- `set_mirrors(Float32Array)` replaces all mirrors; empty is valid. Eleven finite f32 values per mirror: `[id,cx,cy,cz,qx,qy,qz,qw,width,height,reflectivity]`. Unique integer IDs 0…2²⁴; validate IDs before f32 conversion because rounding is irreversible. Nonzero normalized XYZW rotation, positive dimensions, reflectivity in [0,1]. Corners of the local XY rectangle must lie strictly inside. Local +Z reflects; the back absorbs. Faces and triangles are cached on edits. No setter commits partial input.
- `trace(source_count,max_bounces)` takes integers 0…2000 and 0…16 (viewer default 16). Odd counts begin at centre. Remaining rays use opposite pairs from a world XY half-grid, pitch 0.8/45 m, 45 columns, first row half a pitch above centre. Every origin must be inside. Paths are contiguous in source order.

## Geometry and publication

Two-sided Möller–Trumbore in f64 on f32 inputs. Reject |det| ≤ 10⁻⁷ × doubled triangle area, barycentric overshoot > 10⁻⁹ or t ≤ 10⁻⁵ m. Rank by `(t, surface ID, triangle index)`; walls use IDs above the mirror range. Continue from the exact hit without excluding previous surfaces. Metre-scale scenes only: gaps at or below the forward tolerance may be skipped. A missing hit is an error.

### Mirror-only mode (unchanged v2)

Emit the incident leg first. Stop at a wall, back, exhausted bounce budget or next intensity strictly below 0.05, in that order. Otherwise normalize `d − 2(d·n)n` and multiply intensity once by reflectivity. RGB unchanged. Silvered glass 0.90 and acrylic 0.80 are design presets. `walls()+backs()+limits()+cutoffs() = sources()`; `segments() = sources()+reflections()`. Only traced outgoing legs count. Successful legacy generation clears physical statistics.

Mirror-only maximum: 2,000 × 17 = **34,000 segments** × 10 f32 = **340,000 floats / 1,360,000 bytes (~1.30 MiB)**. This is active data, not the allocation.

### Glass mode

`set_prisms(Float32Array)` accepts zero (remove) or one `[id,cx,cy,cz,qx,qy,qz,qw,sideLength,extrusionLength,materialId]`. The ID shares the mirror namespace. All values finite; unit quaternion within 10⁻⁵, renormalized; both lengths > 2 × 10⁻⁵ m. Grade 1 = CDGM H-K9L, 2 = SCHOTT F2. Local XZ vertices `(−s/2,−r),(s/2,−r),(0,2r)` with `r=s/√12` at `Y=±extrusionLength/2`. Eight triangles, five outward normals. Viewer yaw is around Y; API supports full rotation.

Check room margins, separating axes against mirrors and half-space clearance of the source lattice (last active count at edit and requested count on trace). Clearance must exceed 10⁻⁵ m. Reject rather than infer a starting medium. A hit within that tolerance of a second optical face has no unique face normal: terminate and charge **edge** power. Internal triangle diagonals are not edges. The nearer triangle wins with the same tie rules as mirrors. Wrong-way medium transitions or missed internal exits fail preflight.

First glass hit replaces white with seven equal spectral contributions. Each interface uses [cached indices](materials.md), Snell and Schlick. For opposing normal N and incident cosine c, `k=1−(n1/n2)²(1−c²)`. Below −10⁻¹² reflect all power without switching medium. Otherwise clamp k at zero, use c on entry and √k on exit for Schlick, and omit zero-power children. Grazing limit R=1; parallel intersections are already filtered. Only transmission changes medium. Wavelength survives mirrors and re-entry.

`trace` now counts up to 16 interactions per path including transmission; an outgoing leg may still reach the wall. Process each source independently, highest power first, ties ascending band, previous object ID then creation order. Drop positive children below 0.0001. Stop at 64 emitted legs, debit all pending power and continue with the next source. Use a single reusable binary heap: at most 14 pending after white split plus 63 possible net additions = 77 slots. No recursion, output staging or per-path allocation.

`diagnostics()` copies 27 f64 values per call, zero in mirror-only/legacy mode:

|Offsets|Values|
|---|---|
|0…6|Wall, mirror back, mirror absorption, cutoff, depth, budget, ambiguous edge power|
|7…12|Transmitted entries, transmitted exits, TIR events, budget-discarded paths, edge stops, maximum absolute pre-prune interface error|
|13…26|Seven (deviation degrees, transmitted power) pairs in ascending wavelength order for source 0. Strongest exit before pruning, relative to original propagation. Zero power means missing.|

Sum only fields 0…6; they balance to one per source within 10⁻⁶. Check each spectral interface to 10⁻¹² before pruning. Truncation fraction = sum(3…6)/sources or 0 when empty. `cutoffs` and `limits` count pruned children and depth stops. Glass `reflections` counts generated reflection events including TIR, not necessarily drawn legs. Mirror-mode identities do not apply.

### Memory and publication

Fixed capacity = 2,000 × 64 = **128,000 records / 1,280,000 floats / 5,120,000 bytes**. Additional storage includes 77 heap entries (each contains a ray, power, medium, band and ordering/depth metadata), cached room and optics, the ledger and 216-byte summary, wasm-bindgen input copies, stack and allocator overhead. Mirrors and legacy objects scale with edits, not ray count. The segment allocation is not total linear memory; see [measurements](validation.md).

A dry trace validates the immutable frame before replay directly into one fixed allocation. This trades extra intersection work for preserving the previous bytes and statistics on late errors without a staging buffer. Publish active length at completion. No per-bounce allocations. On invalid edits the viewer restores inputs, retains the last valid trace and displays an error.

- `ptr_bytes()` is a 4-byte aligned address, `active_floats()` is the published float length, `capacity()` is in segments. Ten f32 values (40 bytes) per instance: `x1 y1 z1 x2 y2 z2 r g b intensity`. Linear RGB and current leg intensity. The inactive tail is unspecified. Validate safe integers, alignment, full buffer bounds, stride and active ≤ capacity × 10. Never draw the inactive tail.
- Rust owns a fixed boxed allocation. After all engine calls, bind `new Float32Array(memory.buffer, ptrBytes, capacity * 10)`; never mutate the engine before drawing. Reuse until buffer identity, pointer or capacity changes; memory growth can detach the old buffer. Replace the interleaved geometry on rebind. No output staging array or per-vertex expansion; WebGL still uploads data. Dispose GPU resources and invalidate the view before freeing Rust. Do not share this memory with independent writers.


## Legacy fixture only

- `set_objects(Float32Array)` copies eight floats per record: `type px py pz qx qy qz qw`. Types 1 (red) and 2 (cyan) are test labels. Reject incomplete records, unknown types, non-finite components or zero quaternion. `set_direction(dx,dy,dz)` rejects zero and non-finite vectors. Both orientations and directions are normalized. The UI converts XYZ Euler degrees to a quaternion.
- `generate(n)` accepts integers 0…4096. Nonzero output requires objects. Rejected calls leave the prior output intact. Round-robin distribution, row-major local unit square per object, centred singleton, rotated then translated. Each endpoint is 2 m along the normalized direction, intensity 0.5.

Reference: `[1,0,0,0,0,0,0,1]`, direction `(0,0,-2)`, n=1 → `[0,0,0,0,0,-2,1,0,0,0.5]`.

[Memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) · [LineSegments](https://threejs.org/docs/#api/en/objects/LineSegments) · [InstancedBufferGeometry](https://threejs.org/docs/#api/en/core/InstancedBufferGeometry) · [InstancedInterleavedBuffer](https://threejs.org/docs/#api/en/core/InstancedInterleavedBuffer)
