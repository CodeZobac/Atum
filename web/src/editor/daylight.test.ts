import { it, expect } from "vitest";
import { periods, spectra, scanKey, timeLabel } from "./daylight";
import { example, recordsFor, blank, piece } from "./scene";
import { parse, validate } from "./model";
import type { Piece } from "./types";
const hit = (x: number, nm: number, source = 1, face = 2) => [
  x,
  0,
  0,
  0,
  0,
  0,
  0.1,
  face,
  nm,
  source,
];
const detect = (...rows: number[][]) =>
  spectra(new Float32Array(rows.flat()), 0.02, 1);
it("compares ordered spectra from the same ray and face, not white or coincident spots", () => {
  const blue = hit(0, 450),
    green = hit(0.1, 530),
    red = hit(0.2, 620);
  expect(detect(blue, green, red)[0].span).toBeCloseTo(0.2);
  for (const peak of [
    hit(0.2, 620, 2),
    hit(0.2, 620, 1, 1),
    hit(0.2, 0),
    hit(0.005, 620),
    hit(0.04, 620),
  ])
    expect(detect(blue, green, peak)).toEqual([]);
  expect(detect(hit(0, 450), hit(0.002, 530), hit(0.004, 620))).toEqual([]);
});
it("groups only consecutive observations on each surface, choosing the strongest spread", () => {
  const spot = detect(hit(0, 450), hit(0.1, 530), hit(0.2, 620))[0];
  const samples = [0, 5, 15].map((minute) => ({
    minute,
    sun: true,
    spots: [{ ...spot, strength: minute + 1 }],
  }));
  expect(periods(samples).map((x) => [x.from, x.to, x.minute])).toEqual([
    [0, 5, 5],
    [15, 15, 15],
  ]);
  expect(timeLabel(1435)).toBe("23:55");
  expect(
    scanKey({ ...example, light: { ...example.light, time: "15:25" } }),
  ).toBe(scanKey(example));
  expect(
    scanKey({ ...example, light: { ...example.light, date: "2027-05-02" } }),
  ).not.toBe(scanKey(example));
});
it("exports sixteen independent prism records with explicit profiles and rejects a seventeenth", () => {
  const pieces: Piece[] = Array.from({ length: 17 }, (_, i) => ({
    ...piece(i, true),
    profile: i % 2 ? 1 : 0,
    width: 0.015,
    height: 0.022,
    position: [(i - 8) * 0.03, 0, 0.03],
  }));
  const valid = parse(
    JSON.stringify({ ...blank, pieces: pieces.slice(0, 16) }),
  );
  const { shape } = recordsFor(valid.pieces);
  expect(shape.length).toBe(192);
  expect(shape[11]).toBe(0);
  expect(shape[23]).toBe(1);
  expect(() => validate({ ...blank, pieces })).toThrow(/16 prismas/);
});
