# WASM ↔ Three.js · v2

Right-handed metres, +Y up, board XY at Z=0, +Z into room. Directions describe propagation. `contract_version() = 2`, `vector_probe() = 5`. Use the memory returned by generated `init()`. The loader verifies the legacy golden record and a two-leg physical record before mounting.

## Scene inputs

- `set_room(Float32Array)` takes `[minX,minY,minZ,maxX,maxY,maxZ]`, default `[-3,-2,-0.1,3,2,4]`. Strictly ordered finite bounds must enclose the current source and all mirror corners. Six absorbing quads, including floor and ceiling. To relocate to disjoint bounds, expand first, move contents, then shrink.
- `set_source(x,y,z)` defaults to `(0,0,2)`. Linear white, intensity 1. `set_direction(dx,dy,dz)` normalizes finite nonzero vectors after scaling. Without an explicit direction, trace uses −Z; legacy generate retains +Z.
- `set_mirrors(Float32Array)` replaces all mirrors; empty is valid. Eleven finite f32 values per mirror: `[id,cx,cy,cz,qx,qy,qz,qw,width,height,reflectivity]`. Unique integer IDs 0…2²⁴; validate IDs before f32 conversion because rounding is irreversible. Nonzero normalized XYZW rotation, positive dimensions, reflectivity in [0,1]. Corners of the local XY rectangle must lie strictly inside. Local +Z reflects; the back absorbs. Faces and triangles are cached on edits. No setter commits partial input.
- `trace(source_count,max_bounces)` takes integers 0…2000 and 0…16 (viewer default 16). Odd counts begin at centre. Remaining rays use opposite pairs from a world XY half-grid, pitch 0.8/45 m, 45 columns, first row half a pitch above centre. Every origin must be inside. Paths are contiguous in source order.

## Geometry and publication

Two-sided Möller–Trumbore in f64 on f32 inputs. Reject |det| ≤ 10⁻⁷ × doubled triangle area, barycentric overshoot > 10⁻⁹ or t ≤ 10⁻⁵ m. Rank by `(t, surface ID, triangle index)`; walls use IDs above the mirror range. Continue from the exact hit without excluding previous surfaces. Metre-scale scenes only: gaps at or below the forward tolerance may be skipped. A missing hit is an error.

Emit the incident leg first. Stop at a wall, back, exhausted bounce budget or next intensity strictly below 0.05, in that order. Otherwise normalize `d − 2(d·n)n` and multiply intensity once by reflectivity. RGB unchanged. Silvered glass 0.90 and acrylic 0.80 are design presets. `walls()+backs()+limits()+cutoffs() = sources()`; `segments() = sources()+reflections()`. Only traced outgoing legs count. Successful legacy generation clears physical statistics.

Checked worst case: 2,000 × 17 = **34,000 segments** × 10 f32 = **340,000 floats / 1,360,000 bytes (~1.30 MiB)**. A dry trace validates the immutable frame before replay directly into one fixed allocation. This trades extra intersection work for preserving the previous bytes and statistics on late errors without a staging buffer. Publish active length at completion. No per-bounce allocations. Invalid UI settings hide old paths and readouts.

- `ptr_bytes()` is a 4-byte aligned address, `active_floats()` is the published float length, `capacity()` is in segments. Ten f32 values (40 bytes) per instance: `x1 y1 z1 x2 y2 z2 r g b intensity`. Linear RGB and current leg intensity. The inactive tail is unspecified. Validate safe integers, alignment, full buffer bounds, stride and active ≤ capacity × 10. Never draw the inactive tail.
- Rust owns a fixed boxed allocation. After all engine calls, bind `new Float32Array(memory.buffer, ptrBytes, capacity * 10)`; never mutate the engine before drawing. Reuse until buffer identity, pointer or capacity changes; memory growth can detach the old buffer. Replace the interleaved geometry on rebind. No output staging array or per-vertex expansion; WebGL still uploads data. Dispose GPU resources and invalidate the view before freeing Rust. Do not share this memory with independent writers.


## Legacy fixture only

- `set_objects(Float32Array)` copies eight floats per record: `type px py pz qx qy qz qw`. Types 1 (red) and 2 (cyan) are test labels. Reject incomplete records, unknown types, non-finite components or zero quaternion. `set_direction(dx,dy,dz)` rejects zero and non-finite vectors. Both orientations and directions are normalized. The UI converts XYZ Euler degrees to a quaternion.
- `generate(n)` accepts integers 0…4096. Nonzero output requires objects. Rejected calls leave the prior output intact. Round-robin distribution, row-major local unit square per object, centred singleton, rotated then translated. Each endpoint is 2 m along the normalized direction, intensity 0.5.

Reference: `[1,0,0,0,0,0,0,1]`, direction `(0,0,-2)`, n=1 → `[0,0,0,0,0,-2,1,0,0,0.5]`.

[Memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) · [LineSegments](https://threejs.org/docs/#api/en/objects/LineSegments) · [InstancedBufferGeometry](https://threejs.org/docs/#api/en/core/InstancedBufferGeometry) · [InstancedInterleavedBuffer](https://threejs.org/docs/#api/en/core/InstancedInterleavedBuffer)
