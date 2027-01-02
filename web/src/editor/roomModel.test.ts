import { it, expect } from "vitest";
import { roomBounds, surface, clampMount } from "./roomModel";
import { blank } from "./scene";
import { parse, resizeProject, validate } from "./model";
import { assembly } from "./assembly";
it("moves the room relative to the optical origin and keeps room dimensions", () => {
  const p = { ...blank, mount: { x: 1, height: 1.4 } };
  const b = roomBounds(p);
  expect(b[0]).toBe(-4);
  expect(b[3]).toBe(2);
  expect(b[1]).toBeCloseTo(-1.4);
  expect(b[4]).toBeCloseTo(2.6);
  expect(parse(JSON.stringify(p)).mount).toEqual(p.mount);
  expect(JSON.stringify(assembly(p))).toContain("400,000 cm da esquerda");
});
it("projects screen strokes onto the seven distinct planes", () => {
  for (let f = 0; f < 7; f++) {
    const { width, height, toWorld, toScreen } = surface(blank, f);
    const xy = toScreen(toWorld(width * 0.33, height * 0.75));
    expect(xy[0]).toBeCloseTo(width * 0.33);
    expect(xy[1]).toBeCloseTo(height * 0.75);
  }
  expect(surface(blank, 6).toWorld(0, 0)).toEqual([-0.3, 0.2, 0]);
  expect(surface(blank, 4).toWorld(0, 0)[2]).toBeCloseTo(-0.1);
});
it("constrains the entire rim after resizing and rejects invalid imports", () => {
  const p = { ...blank, mount: clampMount(blank, 5, 7) };
  validate(p);
  const q = resizeProject(p, { width: 1.3, height: 1.1 });
  expect(q.mount!.x).toBeLessThan(p.mount.x);
  expect(q.mount!.height).toBeLessThan(p.mount.height);
  validate(q);
  expect(() =>
    parse(JSON.stringify({ ...p, mount: { x: 9, height: 1 } })),
  ).toThrow();
});
