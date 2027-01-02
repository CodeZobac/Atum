import { Matrix4, Quaternion, Vector3 } from "three";
import type { LED, Piece, Project } from "./types";

export function route(l: LED): number[] {
  return l.targetId === undefined ? [] : [l.targetId, ...(l.via ?? [])];
}
export function extend(p: Project, l: LED, part: Piece): LED {
  const ids = route(l);
  if (ids.includes(part.id))
    throw Error("Escolhe outra peça. O percurso já passa por esta.");
  if (!ids.length && part.type !== "mirror")
    throw Error("Escolhe um espelho para iniciar o percurso.");
  if (
    ids.length &&
    p.pieces.find((x) => x.id === ids.at(-1))?.type !== "mirror"
  )
    throw Error("O percurso termina no prisma.");
  const path = [...ids, part.id];
  if (path.length - (part.type === "prism" ? 1 : 0) > p.light.limit)
    throw Error(
      "Aumenta o limite de interações para acrescentar outro espelho.",
    );
  return { ...l, targetId: path[0], via: path.slice(1) };
}
export function losses(p: Project, l: LED) {
  let power = 1;
  return route(l).map((id) => {
    const item = p.pieces.find((x) => x.id === id);
    if (item?.type === "mirror") power *= item.rho;
    return { id, power, glass: item?.type === "prism" };
  });
}
// The reflective face is local +Z. The bisector of the two outward directions
// reflects the incident ray toward the next centre. Roll keeps local Y parallel
// to the frame plane so the short side usually sets the required depth.
export function steer(
  p: Project,
  part: Piece,
  from: Vector3,
  to?: Piece,
): Piece {
  const c = new Vector3(...part.position),
    back = from.clone().sub(c).normalize();
  const outgoing = to
    ? new Vector3(...to.position).sub(c).normalize()
    : new Vector3(0, 0, 1);
  const n = back.clone().add(outgoing);
  if (n.lengthSq() < 1e-8)
    throw Error(
      `Espelho #${part.id}: o feixe passaria a rasar. Desloca uma das peças.`,
    );
  n.normalize();
  const vertical = new Vector3(0, 0, 1);
  const y = vertical.clone().cross(n);
  if (y.lengthSq() < 1e-12) y.set(0, 1, 0);
  else y.normalize();
  const x = y.clone().cross(n).normalize();
  y.copy(n).cross(x).normalize();
  const q = new Quaternion()
    .setFromRotationMatrix(new Matrix4().makeBasis(x, y, n))
    .normalize()
    .toArray();
  // Preserve the bounce centre. Shrink only where a rotated corner would protrude.
  const available = [
    p.width / 2 - Math.abs(c.x),
    p.height / 2 - Math.abs(c.y),
    Math.min(c.z, (p.frame?.depth ?? 4) - c.z),
  ];
  const scale = Math.min(
    1,
    ...available.map((gap, k) => {
      const span =
        (Math.abs(x.getComponent(k)) * part.width +
          Math.abs(y.getComponent(k)) * part.height) /
        2;
      return span < 1e-12 ? 1 : Math.max(0, gap - 0.00005) / span;
    }),
  );
  if (scale < 1 && scale * Math.min(part.width, part.height) < 0.001)
    throw Error(`Espelho #${part.id}: afasta o centro do limite da moldura.`);
  return { ...part, q, width: part.width * scale, height: part.height * scale };
}
