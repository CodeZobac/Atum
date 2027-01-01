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
