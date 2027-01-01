# WASM ↔ Three.js · v1

Metres, right-handed. +Y up, XY frame at Z=0; +Z points into the room. Direction is propagation, not the direction to the light. No optical behaviour.

- `contract_version() = 1`, `vector_probe() = 5` (length of 3,4,0). `init()` supplies the memory for the generated bindings. One cached initialization promise per page.
- `set_objects(Float32Array)` copies eight floats per record: `type px py pz qx qy qz qw`. Types 1 (red) and 2 (cyan) are test labels. Reject incomplete records, unknown types, non-finite components or zero quaternion. `set_direction(dx,dy,dz)` rejects zero and non-finite vectors. Both orientations and directions are normalized. The UI converts XYZ Euler degrees to a quaternion.
- `generate(n)` accepts integers 0…4096 (UI limit 2000). Nonzero output requires objects. Rejected calls leave the prior output intact. Round-robin distribution, row-major local unit square per object, centred singleton, rotated then translated. Each endpoint is 2 m along the normalized direction.
- `ptr_bytes()` is a 4-byte aligned address, `active_floats()` is the published float length, `capacity()` is in segments. Ten f32 values (40 bytes) per instance: `x1 y1 z1 x2 y2 z2 r g b intensity`. Linear RGB, intensity 0.5. The inactive tail is unspecified. Validate safe integers, alignment, full buffer bounds, stride and active ≤ capacity × 10. Never draw the inactive tail.
- Rust owns a fixed boxed allocation. After all engine calls, bind `new Float32Array(memory.buffer, ptrBytes, capacity * 10)`; never mutate the engine before drawing. Reuse until buffer identity, pointer or capacity changes; memory growth can detach the old buffer. Replace the interleaved geometry on rebind. No output staging array or per-vertex expansion; WebGL still uploads data. Dispose GPU resources and invalidate the view before freeing Rust. Do not share this memory with independent writers.

Reference: `[1,0,0,0,0,0,0,1]`, direction `(0,0,-2)`, n=1 → `[0,0,0,0,0,-2,1,0,0,0.5]`.

[Memory growth](https://developer.mozilla.org/en-US/docs/WebAssembly/Reference/JavaScript_interface/Memory/grow) · [LineSegments](https://threejs.org/docs/#api/en/objects/LineSegments) · [InstancedBufferGeometry](https://threejs.org/docs/#api/en/core/InstancedBufferGeometry) · [InstancedInterleavedBuffer](https://threejs.org/docs/#api/en/core/InstancedInterleavedBuffer)
