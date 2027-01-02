import { Matrix4, Quaternion, Vector3 } from "three";
import type { Piece, Project, Vec, LED } from "./types";
import { section } from "./profiles";
import { route } from "./path";
export type Aim = [number, number, number, number, number];
// Barycentric triangle weights u,v and relative extrusion y. Last two values
// select a bounce within the final mirror when a preceding mirror can feed it.
export function validAim(a: Aim) {
  return (
    Array.isArray(a) &&
    a.length === 5 &&
    a.every(Number.isFinite) &&
    a[0] >= 0 &&
    a[1] >= 0 &&
    a[0] + a[1] <= 1 &&
    Math.abs(a[2]) <= 0.5 &&
    Math.abs(a[3]) <= 0.45 &&
    Math.abs(a[4]) <= 0.45
  );
}
export function aimPoint(part: Piece, [u, v, y]: Aim) {
  const [a, b, c] = section(part);
  const f = (k: number) => a[k] * (1 - u - v) + b[k] * u + c[k] * v;
  return new Vector3(f(0), part.height * y, f(1))
    .applyQuaternion(new Quaternion(...part.q))
    .add(new Vector3(...part.position));
}
export function targetGeometry(p: Project, l: LED) {
  const list = route(l).map((id) => p.pieces.find((x) => x.id === id));
  return list.length >= 2 &&
    list.at(-1)?.type === "prism" &&
    list.slice(0, -1).every((x) => x?.type === "mirror")
    ? (list as Piece[])
    : undefined;
}
const z = new Vector3(0, 0, 1);
function turn(part: Piece, from: Vector3, at: Vector3, to: Vector3) {
  const n = from
    .clone()
    .sub(at)
    .normalize()
    .add(to.clone().sub(at).normalize());
  if (n.length() < 1e-4) throw Error("Incidência rasante.");
  n.normalize();
  const y = z.clone().cross(n);
  if (y.lengthSq() < 1e-12) y.set(0, 1, 0);
  else y.normalize();
  const x = y.clone().cross(n).normalize();
  y.copy(n).cross(x).normalize();
  return {
    ...part,
    q: new Quaternion()
      .setFromRotationMatrix(new Matrix4().makeBasis(x, y, n))
      .normalize()
      .toArray(),
  };
}
// Tilt about fixed centres, with a repeatable frame-relative roll. Never resize
// optics in a search. Reject poorly converged off-centre bounces.
export function tune(path: Piece[], source: Vector3, a: Aim) {
  const n = path.length - 2,
    mirror = path[n],
    last = new Vector3(...mirror.position),
    target = aimPoint(path[n + 1], a);
  const from = n ? new Vector3(...path[n - 1].position) : source;
  let hit = last.clone(),
    turned = turn(mirror, from, hit, target);
  if (n && (a[3] || a[4])) {
    for (let i = 0; i < 12; i++) {
      const h = new Vector3(a[3] * mirror.width, a[4] * mirror.height, 0)
        .applyQuaternion(new Quaternion(...turned.q))
        .add(last);
      const change = h.distanceTo(hit);
      hit = h;
      turned = turn(mirror, from, hit, target);
      if (change < 1e-8) break;
    }
    const local = hit
      .clone()
      .sub(last)
      .applyQuaternion(new Quaternion(...turned.q).invert());
    if (
      Math.abs(local.z) > 1e-6 ||
      Math.abs(local.x) > mirror.width / 2 ||
      Math.abs(local.y) > mirror.height / 2
    )
      throw Error("Fora do espelho.");
  }
  const result = [turned];
  if (n)
    result.push(
      turn(
        path[n - 1],
        n > 1 ? new Vector3(...path[n - 2].position) : source,
        from,
        hit,
      ),
    );
  return result;
}
export function candidates(path: Piece[]) {
  const list: Aim[] = [];
  for (const [x, h] of path.length > 2
    ? [
        [0, 0],
        [0.33, 0],
        [-0.33, 0],
        [0, 0.33],
        [0, -0.33],
      ]
    : [[0, 0]]) {
    for (const y of [0, -0.2, 0.2, -0.38, 0.38])
      for (const [u, v] of [
        [1 / 3, 1 / 3],
        [0.06, 0.08],
        [0.86, 0.08],
        [0.08, 0.84],
        [0.46, 0.08],
        [0.1, 0.45],
        [0.45, 0.45],
      ])
        list.push([u, v, y, x, h]);
  }
  return list;
}
