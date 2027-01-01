import { it, expect } from "vitest";
import { solar, lisbon, propagation } from "./solar";
it.each([
  [0, 0, 0, 0, 0, -1],
  [90, 0, 0, 1, 0, 0],
  [135, 30, 90, Math.sqrt(3 / 8), -0.5, -Math.sqrt(3 / 8)],
])("propagates %i/%i at B=%i", (a, h, b, ...expected) => {
  const { direction } = propagation(a, h, b);
  direction.forEach((v, i) => expect(v).toBeCloseTo(expected[i], 10));
  expect(Math.hypot(...direction)).toBeCloseTo(1, 12);
});
it("distinguishes dark and empty states", () => {
  expect(propagation(0, 0, 0).state).toBe("Night");
  for (const [a, h] of [
    [90, 30],
    [180, 30],
    [0, 90],
  ])
    expect(propagation(a, h, 0).state).toBe("Sun behind window");
  expect(solar(lisbon, 0).state).toBe("Zero samples");
});
it.each([
  ["2027-12-21", "12:30", "12:30", 178.833581, 27.862509],
  ["2027-06-21", "10:00", "09:00", 91.713691, 41.602063],
] as const)("matches NREL SPA %s", (date, time, utc, a, h) => {
  let s = solar({ ...lisbon, date, time }, 1);
  expect(s.instant).toBe(`${date}T${utc}:00.000Z`);
  expect(Math.abs(s.azimuth - a)).toBeLessThan(0.5);
  expect(Math.abs(s.altitude - h)).toBeLessThan(0.5);
});
it.each([
  { time: "01:30", date: "2027-03-28" },
  { time: "01:30", date: "2027-10-31" },
  { date: "2027-02-29" },
  { zone: "+00:00" },
  { zone: "Unknown" },
  { latitude: "NaN" },
  { longitude: "Infinity" },
  { latitude: "91" },
  { longitude: "-181" },
  { bearing: "" },
])("rejects invalid civil inputs %o", (edit) =>
  expect(() => solar({ ...lisbon, ...edit }, 1)).toThrow(),
);
