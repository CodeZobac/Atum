import { it, expect } from "vitest";
import { blank, example, piece } from "./scene";
import { standardLED, description, ledInput } from "./led";
import { parse, validate } from "./model";
it("uses a positive lens on new frames without changing older projects", () => {
  const p = parse(JSON.stringify(blank));
  expect(ledInput(p)?.[0]).toBeCloseTo(-0.268);
  expect(ledInput(example)).toBeUndefined();
  expect(description(standardLED)).toContain("0.95°");
  expect(description({ ...standardLED, gap: 0.06 })).toContain("60 mm");
  expect(
    ledInput({ ...p, led: { ...standardLED, axis: -1 } })?.[0],
  ).toBeCloseTo(0.268);
});
it("reserves the lens space and rejects incompatible optics", () => {
  for (const patch of [
    { focal: -0.03 },
    { gap: 0 },
    { axis: 0 },
    { z: -1 },
    { diameter: 0 },
    { emitter: 0.02 },
  ])
    expect(() =>
      parse(JSON.stringify({ ...blank, led: { ...standardLED, ...patch } })),
    ).toThrow();
  expect(() =>
    validate({ ...blank, light: { ...blank.light, solar: true } }),
  ).toThrow();
  expect(() =>
    validate({
      ...blank,
      pieces: [
        { ...piece(1), width: 0.01, height: 0.01, position: [-0.28, 0, 0.03] },
      ],
    }),
  ).toThrow(/LED/);
});
it("keeps each factory lamp on its own rail and rejects overlapping modules", () => {
  const second = { ...standardLED, inset: 0.04, y: 0.08 };
  const p = parse(JSON.stringify({ ...blank, extraLEDs: [second] }));
  const records = ledInput(p)!;
  expect(records).toHaveLength(16);
  expect(records[8]).toBeCloseTo(-0.23);
  expect(records[9]).toBeCloseTo(0.08);
  expect(() => validate({ ...blank, extraLEDs: [standardLED] })).toThrow(
    /separados/,
  );
  expect(() =>
    validate({ ...blank, extraLEDs: Array(8).fill(second) }),
  ).toThrow();
});
