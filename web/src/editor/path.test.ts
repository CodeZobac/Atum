import { it, expect } from "vitest";
import { Vector3, Quaternion } from "three";
import { extend, losses, route } from "./path";
import { blank, piece } from "./scene";
import { follow, lens, standardLED } from "./led";
import { parse, validate } from "./model";
import type { Project, Vec, LED } from "./types";
const positions: Vec[] = [
  [-0.13, 0.09, 0.03],
  [0.05, -0.08, 0.032],
  [0.18, 0.08, 0.029],
];
const project: Project = {
  ...blank,
  pieces: positions.map((position, i) => ({
    ...piece(i + 1),
    width: 0.04,
    height: 0.045,
    position,
  })),
};
function check(p: Project) {
  validate(p);
  let from = lens(p.width, p.led!);
  for (const [i, item] of p.pieces.entries()) {
    const c = new Vector3(...item.position),
      n = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(...item.q));
    const ray = c.clone().sub(from).normalize();
    expect(ray.dot(n)).toBeLessThan(0);
    const next = p.pieces[i + 1];
    const expected = next
      ? new Vector3(...next.position).sub(c).normalize()
      : new Vector3(0, 0, 1);
    expect(ray.reflect(n).distanceTo(expected)).toBeLessThan(1e-10);
    from = c;
  }
}
const led = project.pieces.reduce<LED>(
  (l, m) => extend(project, l, m),
  standardLED,
);
it("reflects through three centres and keeps the real mirror losses", () => {
  const p = follow({ ...project, led });
  check(p);
  check(parse(JSON.stringify(p)));
  const power = losses(p, led);
  expect(power[2].power).toBeCloseTo(0.729);
  check(
    follow({
      ...p,
      led: { ...p.led!, y: -0.06 },
      pieces: p.pieces.map((x, i) =>
        i === 1 ? { ...x, position: [0.04, -0.05, 0.025] } : x,
      ),
    }),
  );
});
it("truncates deleted links, prevents loops and rejects conflicting mirror owners", () => {
  expect(
    route(
      follow({
        ...project,
        led,
        pieces: project.pieces.filter((x) => x.id !== 2),
      }).led!,
    ),
  ).toEqual([1]);
  expect(() => extend(project, led, project.pieces[0])).toThrow();
  expect(() =>
    follow({ ...project, led, extraLEDs: [{ ...led, y: 0.1 }] }),
  ).toThrow(/outro percurso/);
});
