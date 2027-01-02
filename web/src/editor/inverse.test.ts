import { it, expect } from "vitest";
import study from "../../../docs/dispersion-study.json?raw";
import { parse } from "./model";
import { lineError, readSpectrum, solve } from "./inverse";
import type { Goal } from "./roomModel";
const goal: Goal = {
  face: 6,
  length: 0.02,
  quality: "fast",
  mode: "balanced",
  move: true,
  shift: false,
  mirrors: true,
  led: false,
};
const fast = [380, 450, 490, 530, 580, 620, 700];
const fine = Array.from({ length: 31 }, (_, i) => 400 + i * 10);
function hits(bands = fast, z = 0, pitch = 0.0005) {
  return new Float32Array(
    Array.from({ length: 8 }, (_, id) =>
      bands.flatMap((nm, k) => [
        id * pitch + (0.03 * k) / (bands.length - 1),
        0,
        z,
        1,
        1,
        1,
        0.5 / (8 * bands.length),
        4,
        nm,
        id,
      ]),
    ).flat(),
  );
}
it("separates the panel from the rear wall and sums power across bands", () => {
  const h = hits(),
    m = readSpectrum(h, 8, goal)!;
  expect(m.power).toBeCloseTo(0.5);
  expect(m.span).toBeCloseTo(0.03);
  expect(m.width).toBeGreaterThan(0);
  expect(readSpectrum(h, 8, { ...goal, face: 4 })).toBeUndefined();
  expect(readSpectrum(hits(fast, -0.1), 8, goal)).toBeUndefined();
  expect(readSpectrum(hits(fast, -0.1), 8, { ...goal, face: 4 })?.face).toBe(4);
});
it("requires complete ordered spectra for each launch, including fine wavelengths", () => {
  expect(readSpectrum(hits(fine), 8, goal, true)?.span).toBeCloseTo(0.03);
  expect(
    readSpectrum(hits(fine.filter((n) => n !== 510)), 8, goal, true),
  ).toBeUndefined();
  const shuffled = hits();
  for (let i = 0; i < shuffled.length; i += 70)
    shuffled[i + 20] = shuffled[i + 40];
  expect(readSpectrum(shuffled, 8, goal)).toBeUndefined();
  const unrelated = hits();
  for (let i = 0; i < unrelated.length; i += 70) unrelated[i + 29] += 20;
  expect(readSpectrum(unrelated, 8, goal)).toBeUndefined();
});
it("matches either direction of a drawn line, not just its midpoint or length", () => {
  const h = hits(),
    { start, end } = readSpectrum(h, 8, goal)!;
  expect(lineError(start, end, [end, start])).toBe(0);
  const exact = readSpectrum(h, 8, { ...goal, line: [end, start] })!;
  const off = readSpectrum(h, 8, {
    ...goal,
    line: [
      [start[0], 0.01, 0],
      [end[0], 0.01, 0],
    ],
  })!;
  expect(off.error).toBeCloseTo(0.01);
  expect(exact.score).toBeGreaterThan(off.score);
});
it("penalizes gaps, overlap and a length shortfall", () => {
  const m = readSpectrum(hits(), 8, goal)!;
  expect(
    readSpectrum(hits(fast, 0, 0.00001), 8, goal)!.continuity,
  ).toBeLessThan(m.continuity);
  expect(readSpectrum(hits(fast, 0, 0.005), 8, goal)!.score).toBeLessThan(
    m.score,
  );
  expect(readSpectrum(hits(), 8, { ...goal, length: 0.04 })!.error).toBeCloseTo(
    0.01,
  );
});
it("respects locked controls and still verifies the original at the fine budget", () => {
  const p = parse(study),
    calls: [number, boolean][] = [];
  const result = solve(
    p,
    0,
    { ...goal, face: 1, move: false, mirrors: false, quality: "fine" },
    (project, count, fine) => {
      expect(project).toBe(p);
      calls.push([count, fine]);
      return undefined;
    },
    () => {},
  );
  expect(result).toEqual({ tried: 1, solutions: [] });
  expect(calls).toEqual([
    [40, false],
    [400, true],
  ]);
});
