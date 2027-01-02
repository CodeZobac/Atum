import { expect, it } from "vitest";
import { example, recordsFor, step, fromLab } from "./scene";
import { parse, validate, quaternion } from "./model";
import { presets, solarPresets } from "../render/studio";
import { Vector3, Quaternion } from "three";
it("keeps a complete gesture in one reversible snapshot", () => {
  const h = { past: [], now: example, future: [] };
  const edited = step(h, { ...example, pieces: example.pieces.slice(1) });
  const back = step(edited, "undo");
  expect(back.now).toBe(example);
  expect(step(back, "redo")).toEqual(edited);
  expect(step(back, example).future).toEqual([]);
});
it("preserves v4 records after project export", () => {
  const p = parse(JSON.stringify(example));
  expect(recordsFor(p.pieces)).toEqual(recordsFor(example.pieces));
  expect(validate(p)).toEqual([]);
  expect(recordsFor(p.pieces).shape[10]).toBe(2);
});
it("keeps laboratory transforms independent of the board", () => {
  const p = fromLab(presets["Opposing mirrors"]);
  expect(() => validate(p)).toThrow();
  expect([...recordsFor(p.pieces).input.slice(11, 19)]).toEqual([
    2, 0, 0, 3, 0, 1, 0, 0,
  ]);
  expect(fromLab(solarPresets["Window only"]).pieces).toEqual([]);
});
it("orients the local reflecting surface toward +X at 45 degrees", () => {
  const n = new Vector3(0, 0, 1).applyQuaternion(
    new Quaternion(...quaternion([0, 45, 0])),
  );
  expect(n.x).toBeCloseTo(Math.SQRT1_2, 6);
  expect(new Vector3(0, 0, -1).reflect(n).x).toBeCloseTo(1, 7);
});

import { blank, piece } from "./scene";
import { vertices, fitPiece, resizeProject } from "./model";
it("maps the three cross sections to the engine and keeps the mounting point at the centroid", () => {
  for (const profile of [0, 1, 2] as const) {
    const item = { ...piece(1, true), profile };
    const pts = vertices(item);
    const angle = pts[1]
      .clone()
      .sub(pts[0])
      .angleTo(pts[2].clone().sub(pts[0]));
    expect((angle * 180) / Math.PI).toBeCloseTo([60, 45, 30][profile], 8);
    expect(
      pts
        .reduce((v, p) => v.add(p), new Vector3())
        .divideScalar(6)
        .distanceTo(new Vector3(...item.position)),
    ).toBeLessThan(1e-10);
    const p = parse(
      JSON.stringify({ ...blank, pieces: [fitPiece(blank, item)] }),
    );
    expect(recordsFor(p.pieces).shape[11] ?? 0).toBe(profile);
  }
});
it("checks trim dimensions, profile codes and protrusion without breaking flat projects", () => {
  expect(validate(blank)).toEqual([]);
  expect(() => validate({ ...blank, pieces: [piece(1)] })).toThrow(
    /profundidade/,
  );
  expect(parse(JSON.stringify(example))).toEqual(example);
  for (const frame of [
    { rim: -1, depth: 0.01 },
    { rim: 4, depth: 0.05 },
    { rim: 0.03, depth: 0 },
    null,
  ])
    expect(() => parse(JSON.stringify({ ...blank, frame }))).toThrow();
  for (const profile of [-1, 3, 0.5, "2"])
    expect(() =>
      parse(
        JSON.stringify({ ...blank, pieces: [{ ...piece(1, true), profile }] }),
      ),
    ).toThrow();
});
it("fits all rotated vertices, not just centres, including depth on thin frames", () => {
  for (const prism of [true, false])
    for (const yaw of [-172, -90, -36, 0, 45, 105, 180]) {
      const frame = {
        ...example,
        width: 0.057,
        height: 0.09,
        frame: { rim: 0.01, depth: 0.009 },
      };
      const original = { ...piece(3, prism), q: quaternion([36, yaw, 55]) };
      for (const sign of [-1, 1]) {
        const part = fitPiece(frame, {
          ...original,
          position: [sign, sign, sign],
        });
        expect(validate({ ...frame, pieces: [part] })).toEqual([]);
        expect(part.width / part.height).toBeCloseTo(
          original.width / original.height,
        );
        for (const v of vertices(part)) {
          expect(v.z).toBeGreaterThanOrEqual(0);
          expect(v.z).toBeLessThanOrEqual(0.009);
          expect(Math.abs(v.x)).toBeLessThan(0.0285);
          expect(Math.abs(v.y)).toBeLessThan(0.045);
        }
      }
    }
});
it("resizes existing glass and LED on a shallower frame, with no protrusion warnings", () => {
  const before = { ...blank, pieces: [fitPiece(blank, piece(1, true))] };
  const p = resizeProject(before, { frame: { rim: 0.022, depth: 0.01 } });
  expect(validate(p)).toEqual([]);
  expect(p.led!.z + p.led!.diameter / 2).toBeLessThanOrEqual(0.01);
  expect(p.pieces[0].width).toBeLessThan(before.pieces[0].width);
  expect(parse(JSON.stringify(p))).toEqual(p);
});
it("fits a pre-limit project on import without accepting negative depth", () => {
  const p = parse(JSON.stringify({ ...blank, pieces: [piece(1, true)] }));
  expect(validate(p)).toEqual([]);
  expect(() =>
    parse(
      JSON.stringify({
        ...blank,
        pieces: [{ ...piece(1), position: [0, 0, -1] }],
      }),
    ),
  ).toThrow();
});
