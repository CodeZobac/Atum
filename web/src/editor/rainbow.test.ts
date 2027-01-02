import { it, expect } from "vitest";
import { measure, spacing, resolved } from "./spectrum";
import { blank, piece } from "./scene";
import { parse, validate } from "./model";
import { follow } from "./led";
import { assembly } from "./assembly";
import { guidePdf } from "./guidePdf";
import { PDFDocument } from "pdf-lib";
import { candidates, aimPoint } from "./rainbow";
import type { Piece, Project } from "./types";
import { Quaternion, Vector3 } from "three";
function sample(id: number, x: number, nm: number, z = 0) {
  return [x, 0, z, 1, 1, 1, 0.02, 4, nm, id];
}
it("requires related spectral samples on a single receiving plane", () => {
  expect(
    measure(
      new Float32Array([
        ...sample(1, 0, 450),
        ...sample(2, 0.01, 530),
        ...sample(3, 0.02, 620),
      ]),
      0.1,
    ),
  ).toBeUndefined();
  expect(
    measure(
      new Float32Array([
        ...sample(1, 0, 450),
        ...sample(1, 0.01, 530, -0.1),
        ...sample(1, 0.02, 620),
      ]),
      0.1,
    ),
  ).toBeUndefined();
  expect(measure(new Float32Array(sample(1, 0, 0)), 0.1)).toBeUndefined();
});
it("measures actual spread, distinguishes overlap and adapts sampling radius", () => {
  const hits = (pitch: number) =>
    new Float32Array(
      Array.from({ length: 20 }, (_, i) => [
        ...sample(i, i * pitch, 450),
        ...sample(i, i * pitch + 0.01, 530),
        ...sample(i, i * pitch + 0.02, 620),
      ]).flat(),
    );
  const narrow = hits(0.0001),
    wide = hits(0.01);
  const m = measure(narrow, 0.05)!;
  expect(m.face).toBe(6);
  expect(m.span).toBeCloseTo(0.02);
  expect(resolved(m)).toBe(true);
  expect(resolved(measure(wide, 0.05))).toBe(false);
  expect(spacing(narrow, 20)).toBeLessThan(spacing(wide, 20));
});
const mirror: Piece = {
  ...piece(1),
  width: 0.035,
  height: 0.045,
  position: [0.14, -0.08, 0.03],
};
const prism: Piece = {
  ...piece(2, true),
  width: 0.035,
  height: 0.05,
  position: [-0.05, 0.08, 0.03],
};
const p: Project = {
  ...blank,
  led: { ...blank.led!, targetId: 1, via: [2] },
  pieces: [mirror, prism],
};
it("reorients the mirror, not the prism, with repeatable JSON and unchanged physical sizes", () => {
  for (const sweet of candidates(p.pieces)) {
    const next = follow({ ...p, led: { ...p.led!, sweet } });
    validate(next);
    const [m, g] = next.pieces;
    expect(g).toBe(prism);
    expect(m.position).toEqual(mirror.position);
    expect(m.width).toBe(mirror.width);
    expect(m.height).toBe(mirror.height);
    const normal = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(...m.q));
    const at = new Vector3(...m.position);
    const ray = at
      .clone()
      .sub(new Vector3(-0.3 + next.led!.inset!, 0, 0.03))
      .normalize()
      .reflect(normal);
    expect(ray.distanceTo(aimPoint(g, sweet).sub(at).normalize())).toBeLessThan(
      1e-6,
    );
    expect(parse(JSON.stringify(next)).pieces[0].q).toEqual(m.q);
  }
});
it("creates a centimetre guide and paginated A4 PDF from the same snapshot", async () => {
  const steps = assembly(p);
  const text = JSON.stringify(steps);
  expect(text).toContain("X 44,000   Y 12,000   Z 3,000 cm");
  expect(text).toContain("60,000 × 40,000");
  expect(text).toContain("LED 1 > #1 > #2");
  const pdf = await PDFDocument.load(await guidePdf(p));
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  expect(pdf.getPage(0).getWidth()).toBe(595);
});
