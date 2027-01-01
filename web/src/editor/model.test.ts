import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import { lisbon } from "../engine/solar";
import {
  angles,
  metres,
  mm,
  parse,
  quaternion,
  validate,
  vertices,
} from "./model";
import type { Piece, Project, Vec } from "./types";

function mirror(id = 1, extra: Partial<Piece> = {}): Piece {
  return {
    id,
    name: `Espelho ${id}`,
    type: "mirror",
    position: [0, 0, 0.2],
    q: [0, 0, 0, 1],
    width: 0.1,
    height: 0.08,
    material: "silver",
    rho: 0.9,
    ...extra,
  };
}
function glass(id = 2): Piece {
  return mirror(id, { name: "Vidro", type: "prism", material: "F2" });
}
function board(...pieces: Piece[]): Project {
  return {
    version: "atum.project.v1",
    units: "m",
    revision: 0,
    name: "Oficina",
    grid: true,
    width: 1.2,
    height: 0.8,
    pieces,
    light: {
      ...lisbon,
      wx: 0,
      wy: 1,
      width: 0.8,
      apertureHeight: 0.6,
      solar: false,
      dx: 0,
      dy: 0,
      dz: -1,
      beams: true,
      spots: true,
      exposure: 1,
      radius: 0.08,
      count: 200,
      limit: 16,
    },
  };
}

describe("Referencial de montagem", () => {
  it("measures from the lower left, not the camera", () => {
    const p = mirror(1, { position: [-0.4, -0.1, 0.1] });
    const project = board(p);
    mm(project, p).forEach((n, i) =>
      expect(n).toBeCloseTo([200, 300, 100][i], 10),
    );
    metres(project, mm(project, p)).forEach((n, i) =>
      expect(n).toBeCloseTo(p.position[i], 12),
    );
  });
  it("reflects -Z to +X at +45° yaw with cyclic mirror corners", () => {
    const [a, b, c] = vertices(mirror(1, { q: quaternion([0, 45, 0]) }));
    const normal = b.sub(a).cross(c.sub(a)).normalize();
    expect(normal.x).toBeCloseTo(Math.SQRT1_2, 10);
    expect(normal.z).toBeCloseTo(Math.SQRT1_2, 10);
    expect(
      new Vector3(0, 0, -1).reflect(normal).distanceTo(new Vector3(1, 0, 0)),
    ).toBeLessThan(1e-12);
  });
  it("matches the two contract triangles in bottom/top order", () => {
    const p = glass(),
      r = p.width / Math.sqrt(12);
    expect(vertices(p).map((v) => v.toArray())).toEqual(
      [-0.04, 0.04].flatMap((y) => [
        [-0.05, y, 0.2 - r],
        [0.05, y, 0.2 - r],
        [0, y, 0.2 + 2 * r],
      ]),
    );
  });
  it.each([89.99999, 90, -90, 117])(
    "preserves rotation and all vertices at yaw %d",
    (yaw) => {
      const p = { ...glass(), q: quaternion([25, yaw, 39]) };
      const saved = parse(JSON.stringify(board(p))).pieces[0];
      const original = new Quaternion(...p.q);
      expect(
        original.angleTo(new Quaternion(...quaternion(angles(saved)))),
      ).toBeLessThan(1e-5);
      const points = vertices(p);
      vertices(saved).forEach((v, i) =>
        expect(v.distanceTo(points[i])).toBeLessThan(1e-5),
      );
    },
  );
});

describe("Geometria", () => {
  it("checks rotated corners, board contact and room boundaries", () => {
    const check = (position: Vec, q = quaternion([0, 0, 0])) =>
      validate(board(mirror(1, { position, q })));
    expect(check([0.55, 0.36, 0])).toEqual([]);
    expect(check([0, 0, -1e-10])).toEqual([]);
    expect(() => check([0.55, 0, 0.1], quaternion([0, 0, 45]))).toThrow(
      /#1.*fora do quadro/,
    );
    expect(() => check([0, 0, 0.049], quaternion([0, 90, 0]))).toThrow(
      /frente/,
    );
    expect(() => check([0, 0, 4])).toThrow(/sala/);
    expect(() =>
      validate(board({ ...glass(), position: [0, 0, 0.01] })),
    ).toThrow(/frente/);
  });
  it("detects coplanar and perpendicular intersections but not parallel offsets", () => {
    for (const yaw of [0, 90, 180])
      expect(() =>
        validate(board(mirror(), mirror(2, { q: quaternion([0, yaw, 0]) }))),
      ).toThrow(/#1 e #2.*colisão/);
    expect(
      validate(board(mirror(), mirror(2, { position: [0, 0, 0.21] }))),
    ).toHaveLength(1);
  });
  it("does not confuse overlapping AABBs with overlapping tilted strips", () => {
    const strip = { q: quaternion([0, 0, 45]), width: 0.4, height: 0.02 };
    expect(
      validate(
        board(
          mirror(1, strip),
          mirror(2, { ...strip, position: [0.02, -0.02, 0.2] }),
        ),
      ),
    ).toEqual([]);
  });
  it("distinguishes disjoint collinear edge-on projections", () => {
    const q = quaternion([0, 90, 0]);
    expect(
      validate(
        board(mirror(1, { q }), mirror(2, { q, position: [0, 0.1, 0.4] })),
      ),
    ).toEqual([]);
  });
  it("respects prism face clearance without treating its bounding box as solid", () => {
    const test = (position: Vec) =>
      validate(board(mirror(1, { position, width: 0.01 }), glass()));
    expect(() => test([0, 0, 0.2])).toThrow(/colisão/);
    expect(() => test([0, 0, 0.2 - 0.1 / Math.sqrt(12) - 0.000009])).toThrow(
      /folga/,
    );
    expect(test([0.04, 0, 0.24])).toHaveLength(1);
  });
});

describe("Importação", () => {
  it("accepts inclusive ID bounds and rejects duplicates or a second prism", () => {
    expect(
      validate(board(mirror(0), mirror(2 ** 24, { position: [0.2, 0, 0.2] }))),
    ).toEqual([]);
    expect(() => validate(board(mirror(), glass(1)))).toThrow(/duplicado/);
    expect(() => validate(board(glass(), glass(3)))).toThrow(/segundo prisma/);
  });
  it("rejects malformed JSON, wrong field types, missing or extra keys and invalid optics", () => {
    const p = board(mirror());
    expect(() => parse("{")).toThrow(/JSON/);
    for (const bad of [
      null,
      [],
      { ...p, version: "v2" },
      { ...p, units: "mm" },
      { ...p, grid: 1 },
      { ...p, camera: {} },
      { ...p, name: undefined },
      { ...p, revision: -1 },
      ...[
        { id: 2 ** 24 + 1 },
        { id: 0.5 },
        { position: [0, 0] },
        { q: [0, 0, 0, 2] },
        { rho: 1.1 },
        { width: 0 },
        { material: "F2" },
        { type: "lens" },
        { extra: true },
      ].map((v) => ({ ...p, pieces: [{ ...mirror(), ...v }] })),
      ...[
        { count: 2001 },
        { limit: 16.1 },
        { dx: "0" },
        { dz: 0 },
        { solar: 0 },
        { latitude: 0 },
        { wx: 3 },
        { radius: null },
        { beams: "false" },
      ].map((v) => ({ ...p, light: { ...p.light, ...v } })),
    ])
      expect(() => parse(JSON.stringify(bad))).toThrow();
    expect(() => validate(board(mirror(1, { height: Infinity })))).toThrow(
      /dimensões/,
    );
  });
  it("allows night and zero samples but rejects skipped and repeated Lisbon times", () => {
    const p = board(mirror());
    Object.assign(p.light, { solar: true, time: "00:00", count: 0 });
    expect(parse(JSON.stringify(p))).toEqual(p);
    for (const date of ["2027-03-28", "2027-10-31"]) {
      Object.assign(p.light, { date, time: "01:30" });
      expect(() => validate(p)).toThrow(/hora local/);
    }
  });
});
