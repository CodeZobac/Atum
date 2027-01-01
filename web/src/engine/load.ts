import init, {
  Engine,
  contract_version,
  vector_probe,
} from "../generated/optics/optics_engine";
import { SegmentView } from "./view";
async function start() {
  const { memory } = await init();
  if (contract_version() !== 1 || vector_probe() !== 5)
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
  } finally {
    s.invalidate();
    e.free();
  }
  return { memory, Engine };
}
let pending: ReturnType<typeof start> | undefined;
export const load = () => (pending ??= start());
