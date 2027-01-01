import { it, expect } from "vitest";
import { SegmentView } from "./view";
it("aliases output, follows growth, relocation, capacity and invalidation", () => {
  const m = new WebAssembly.Memory({ initial: 1 }),
    s = new SegmentView();
  const a = s.read(m, 4, 10, 2).view;
  new Float32Array(m.buffer, 4, 1)[0] = 7;
  expect(a[0]).toBe(7);
  expect(s.read(m, 4, 0, 2).view).toBe(a);
  m.grow(1);
  const b = s.read(m, 4, 10, 2).view;
  expect(b === a).toBe(false);
  expect(b.buffer).toBe(m.buffer);
  expect(b[0]).toBe(7);
  const c = s.read(m, 8, 10, 2).view;
  expect(c).not.toBe(b);
  expect(c.byteOffset).toBe(8);
  expect(s.read(m, 8, 10, 3).view.length).toBe(30);
  s.invalidate();
  s.read(m, 8, 0, 3);
  expect(s.revisions).toBe(5);
});
it.each([
  [0, 0, 1],
  [3, 0, 1],
  [4, 1, 1],
  [4, -10, 1],
  [4, 20, 1],
  [65500, 10, 1],
  [4, 0, NaN],
  [4, 0, 1.1],
])("rejects bad metadata %i %i %i", (p, a, c) => {
  expect(() =>
    new SegmentView().read(new WebAssembly.Memory({ initial: 1 }), p, a, c),
  ).toThrow();
});
it("keeps a full physical allocation across count changes", () => {
  const m = new WebAssembly.Memory({ initial: 80 }),
    cache = new SegmentView();
  const first = cache.read(m, 4, 1280000, 128000);
  expect(first.count).toBe(128000);
  expect(cache.read(m, 4, 0, 128000).view).toBe(first.view);
  expect(() => cache.read(m, 4, 0, 128001)).toThrow();
});
