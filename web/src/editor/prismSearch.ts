import { Quaternion, Vector3 } from "three";
import type { Piece, Project, Vec, LED } from "./types";
import { type Aim, targetGeometry } from "./rainbow";
import { follow, modules, pack, origin } from "./led";
import { validate, vertices } from "./model";
export type Choice = { prism: Piece; aim?: Aim };
export function searchPath(p: Project, l: LED) {
  const first = p.pieces.find((x) => x.id === l.targetId);
  return first?.type === "prism" ? [first] : targetGeometry(p, l);
}
export function pose(p: Project, lamp: number, { prism, aim }: Choice) {
  const list = modules(p),
    l = { ...list[lamp] };
  if (aim) l.sweet = aim;
  else delete l.sweet;
  list[lamp] = l;
  const next = follow({
    ...p,
    pieces: p.pieces.map((x) => (x.id === prism.id ? prism : x)),
    ...pack(list),
  });
  if (
    next.pieces.some(
      (x, i) =>
        x.width !== p.pieces[i].width || x.height !== p.pieces[i].height,
    )
  )
    throw Error("Peça sem folga");
  validate(next);
  return next;
}
const y = new Vector3(0, 1, 0),
  z = new Vector3(0, 0, 1),
  x = new Vector3(1, 0, 0);
export function rotated(part: Piece, axis: Vector3, angle: number): Piece {
  return {
    ...part,
    q: new Quaternion()
      .setFromAxisAngle(axis, (angle * Math.PI) / 180)
      .multiply(new Quaternion(...part.q))
      .normalize()
      .toArray(),
  };
}
export function sweep(p: Project, l: LED, path: Piece[]) {
  const prism = path.at(-1)!;
  const source =
    path.length > 1
      ? new Vector3(...path.at(-2)!.position)
      : origin(p.width, l);
  const beam = new Vector3(...prism.position).sub(source).normalize();
  const upright = z.clone().cross(beam);
  if (upright.lengthSq() < 1e-8) upright.copy(y);
  upright.normalize();
  const axial = y.clone().applyQuaternion(new Quaternion(...prism.q));
  const options: Piece[] = [];
  for (const axis of [axial, x, y, z])
    for (let a = -180; a < 180; a += 10)
      if (a) options.push(rotated(prism, axis, a));
  // Also align the prism cross-section with the incoming ray, even if it was end-on.
  const aligned = {
    ...prism,
    q: new Quaternion()
      .setFromUnitVectors(axial, upright)
      .multiply(new Quaternion(...prism.q))
      .normalize()
      .toArray(),
  };
  for (let a = -180; a < 180; a += 5)
    options.push(rotated(aligned, upright, a));
  return options;
}
export function refine(part: Piece) {
  const axial = y.clone().applyQuaternion(new Quaternion(...part.q));
  const variants = [part];
  for (const a of [-4, -2, -1, 1, 2, 4]) variants.push(rotated(part, axial, a));
  for (const axis of [x, y, z])
    for (const step of [-0.01, -0.005, 0.005, 0.01])
      variants.push({
        ...part,
        position: new Vector3(...part.position)
          .addScaledVector(axis, step)
          .toArray() as Vec,
      });
  return variants;
}

// Translate by the minimum clearance needed for a rotated vertex. Never rescale.
export function inside(p: Project, original: Piece, candidate: Piece) {
  const v = vertices(candidate),
    lo = [-p.width / 2, -p.height / 2, 0],
    hi = [p.width / 2, p.height / 2, p.frame?.depth ?? 4];
  const pos = candidate.position.map((value, k) => {
    const points = v.map((x) => x.getComponent(k));
    const min = lo[k] + 0.00005 - Math.min(...points),
      max = hi[k] - 0.00005 - Math.max(...points);
    if (min > max) throw Error("Fora da moldura");
    return value + Math.max(min, Math.min(0, max));
  }) as Vec;
  if (
    new Vector3(...pos).distanceTo(new Vector3(...original.position)) >
    0.010000001
  )
    throw Error("Deslocação superior a 1 cm");
  return { ...candidate, position: pos };
}
