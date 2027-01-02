import init, {
  Engine,
  contract_version,
  vector_probe,
} from "../generated/optics/optics_engine";
import { SegmentView } from "./view";
async function start() {
  const { memory } = await init();
  if (contract_version() !== 7 || vector_probe() !== 5)
    throw Error("Incompatible optics module");
  const e = new Engine(),
    s = new SegmentView();
  try {
    e.set_objects(new Float32Array([1, 0, 0, 0, 0, 0, 0, 1]));
    e.set_direction(0, 0, -2);
    e.generate(1);
    const read = () =>
      s.read(memory, e.ptr_bytes(), e.active_floats(), e.capacity());
    const { view, count } = read();
    if (
      count !== 1 ||
      view.buffer !== memory.buffer ||
      view.byteOffset !== e.ptr_bytes() ||
      ![0, 0, 0, 0, 0, -2, 1, 0, 0, 0.5].every((v, i) => v === view[i])
    )
      throw Error("Reference segment mismatch");
    e.set_direction(0, 0, 1);
    e.generate(1);
    if (read().view !== view || view[5] !== 2)
      throw Error("WASM view not reused");
    e.set_direction(0, 0, -1);
    e.set_mirrors(new Float32Array([1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0.9]));
    e.trace(1, 16);
    const physical = read();
    if (
      e.capacity() !== 128000 ||
      physical.count !== 2 ||
      physical.view[15] !== 4 ||
      physical.view[19] !== Math.fround(0.9) ||
      e.reflections() !== 1 ||
      e.walls() !== 1
    )
      throw Error("Physical binding mismatch");
    const hits = new SegmentView();
    const wall = () =>
      hits.read(
        memory,
        e.hit_ptr_bytes(),
        e.hit_active_floats(),
        e.hit_capacity(),
      );
    if (
      wall().count !== 1 ||
      wall().view[7] !== 5 ||
      e.hit_capacity() !== e.capacity()
    )
      throw Error("Wall binding mismatch");
    e.set_mirrors(new Float32Array());
    e.set_solar_mode(true);
    const window = new Float32Array([0, 1, 0.8, 0.6]);
    e.trace_solar(window, 0, -1, -2, 1, 16);
    if (
      wall().count !== 1 ||
      wall().view[7] !== 4 ||
      Math.abs(e.energy()[0] - (0.48 * 2) / Math.sqrt(5)) > 1e-6
    )
      throw Error("Solar binding mismatch");
    e.trace_solar(window, 0, 1, -2, 1, 16);
    if (wall().count || read().count) throw Error("Stale solar frame");
    e.set_solar_mode(false);
    hits.invalidate();
    e.set_prisms(new Float32Array([3, 0, 0, 2.8, 0, 0, 0, 1, 1, 1, 1]));
    e.set_direction(0, 0, 1);
    e.trace(1, 16);
    if (e.diagnostics()[7] !== 7 || read().count > 64)
      throw Error("Glass binding mismatch");
    e.set_prisms(new Float32Array());
  } finally {
    s.invalidate();
    e.free();
  }
  return { memory, Engine };
}
let pending: ReturnType<typeof start> | undefined;
export const load = () => (pending ??= start());
